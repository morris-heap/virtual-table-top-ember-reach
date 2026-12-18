// The adventures that ship with the game (data/adventures), served only by the API (VTTER-237).
// They used to be bundled into the app, which put every scene and secret in every browser. Add a new file here only:
// the app reads the list from `GET /built-ins`.
import pocketwarden from '../../data/adventures/pocketwarden.json'
import type { Enemy, Npc, Scene } from './adventure.ts'
import { builtInId, migrateAdventure } from './migrate.ts'

/** A built-in adventure in full: scenes, foes, NPCs with their secrets. Only a GM, a solo player or the spoiler button gets this. */
export interface BuiltInAdventure {
  id: string
  title: string
  summary: string
  levelMin: number
  levelMax: number
  hours: string
  soloPlayable: boolean
  scenes: Scene[]
  hooks: string[]
  enemies: Enemy[]
  npcs: Npc[]
}

/** What anyone may read of a built-in adventure before choosing it: no scenes, foes, NPCs or hooks. */
export type BuiltInSummary = Pick<BuiltInAdventure, 'id' | 'title' | 'summary' | 'levelMin' | 'levelMax' | 'hours' | 'soloPlayable'>

// A file may still write a scene's one `text` field (VTTER-222): it is read as GM notes, as a saved adventure's is.
const ALL: BuiltInAdventure[] = [pocketwarden].map(a => migrateAdventure(a as unknown as BuiltInAdventure))

/** Ids of the built-in adventures. Old ids are in `BUILT_IN_ALIASES` (migrate.ts). */
export const BUILT_IN_IDS: string[] = ALL.map(a => a.id)

/** A built-in adventure by id. An old id (a Game or a link from before a rename) finds the adventure it became. */
export function findBuiltIn(slug: string): BuiltInAdventure | undefined {
  const id = builtInId(slug.toLowerCase())
  return ALL.find(a => a.id === id)
}

/** Field by field, so a note in the data file (like `$comment`) or anything added later never rides along. */
export function builtInSummary(a: BuiltInAdventure): BuiltInSummary {
  return { id: a.id, title: a.title, summary: a.summary, levelMin: a.levelMin, levelMax: a.levelMax, hours: a.hours, soloPlayable: a.soloPlayable }
}

/** The whole adventure, field by field. */
export function fullBuiltIn(a: BuiltInAdventure): BuiltInAdventure {
  return { ...builtInSummary(a), scenes: a.scenes, hooks: a.hooks, enemies: a.enemies, npcs: a.npcs }
}

export function listBuiltIns(): BuiltInSummary[] {
  return ALL.map(builtInSummary)
}
