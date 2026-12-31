// The maps that ship with the game (data/maps), for built-in adventures (VTTER-225), served only by the API like the
// adventures in built-in.ts. A new one is a new file in data/maps, gathered into data/gamesets/built-in-maps.json by
// tools/gameset-guard/shipped.mjs: no code changes. Never import this file in the app, nor from a file the app imports
// (adventure.ts, migrate.ts): a map holds GM-only objects and notes.
//
// Each file is already what `parseMap` makes of it (api/test/built-in-map.test.ts), so nothing is checked again here.
import builtInMaps from '../../data/gamesets/built-in-maps.json'
import { stageMapId, type Scene } from './adventure.ts'
import { withScale } from '../../app/src/engine/mapUnits.ts'
import { findGameSet } from './gameset.ts'
import type { MapDraft, MapRecord, MapSummary } from './map.ts'

/** A built-in map in full. Only a Game's GM is sent this; a player gets `playerViewOfMap`. */
export interface BuiltInMap extends MapDraft {
  id: string
  /** Ids it had before a rename, which saved adventures and live tables may still hold. Never sent. */
  formerIds?: string[]
}

/** What anyone may read of a built-in map before copying it: its name and size, no objects. */
export type BuiltInMapSummary = Omit<MapSummary, 'updatedAt'>

/** A map as the stage shows it, one of the GM's own or a built-in. */
export type StagedMap = Omit<MapRecord, 'createdAt' | 'updatedAt'>

const ALL = builtInMaps.maps as unknown as BuiltInMap[]

/** Ids of the built-in maps. An id one had before is in its file's `formerIds`. */
export const BUILT_IN_MAP_IDS: string[] = ALL.map(m => m.id)

const FORMER_IDS = new Map(ALL.flatMap(m => (m.formerIds ?? []).map(old => [old, m.id] as const)))

/** Today's id for a built-in map; any other id (a UUID, one of the author's own), as it is. */
export function builtInMapId(id: string): string {
  return FORMER_IDS.get(id) ?? id
}

/** A built-in map by id, or by one it had before a rename. */
export function findBuiltInMap(id: string): BuiltInMap | undefined {
  const now = builtInMapId(id)
  return ALL.find(m => m.id === now)
}

/** Field by field, so nothing else in the file ever rides along. */
export function builtInMapSummary(m: BuiltInMap): BuiltInMapSummary {
  return { id: m.id, name: m.name, size: m.size, width: m.width, height: m.height, gameSet: m.gameSet }
}

export function listBuiltInMaps(): BuiltInMapSummary[] {
  return ALL.map(builtInMapSummary)
}

/** Its own unit and scale, or its GameSet's where the file names none (VTTER-273). */
function scaleOf(m: BuiltInMap): Pick<MapDraft, 'unit' | 'scale'> {
  const { unit, scale } = withScale(findGameSet(m.gameSet)?.units, { unit: m.unit, scale: m.scale })
  return unit === undefined ? {} : { unit, scale }
}

/** The map itself, without its id: what a copy is saved from. */
export function builtInMapDraft(m: BuiltInMap): MapDraft {
  return { schemaVersion: m.schemaVersion, gameSet: m.gameSet, name: m.name, size: m.size, width: m.width, height: m.height, ...scaleOf(m), objects: m.objects }
}

/** The whole map, for the stage. */
export function fullBuiltInMap(m: BuiltInMap): StagedMap {
  return { id: m.id, ...builtInMapDraft(m) }
}

/** An adventure whose scenes name built-in maps by today's ids, whatever they were saved with. */
export function withMapIds<T extends { scenes: Scene[] }>(adventure: T): T {
  if (!FORMER_IDS.size || !adventure.scenes?.some(s => FORMER_IDS.has(stageMapId(s) ?? ''))) return adventure
  return {
    ...adventure,
    scenes: adventure.scenes.map(s => (s.stage?.kind === 'map' ? { ...s, stage: { kind: 'map', map: { ...s.stage.map, id: builtInMapId(s.stage.map.id) } } } : s)),
  }
}
