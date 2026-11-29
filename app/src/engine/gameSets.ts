// The GameSets a map can be made for (VTTER-127). A GameSet says which map properties exist, what each material does,
// and what moving costs. The materials themselves (how they look) ship with the cartography app and are the same in
// every GameSet. Pure data: the engine reads what a property does from its definition, never from its name.

import core from '../../../data/core.json'
import emberreach from '../../../data/gamesets/emberreach/map.json'
import mapData from '../../../data/map.json'
import materialData from '../../../data/materials.json'

export type PropScalar = boolean | number | string
export type PropValue = PropScalar | { [k: string]: PropScalar }

export interface ValueSpec {
  type: 'flag' | 'number' | 'text' | 'enum' | 'object'
  min?: number
  max?: number
  options?: string[]
  fields?: Record<string, ValueSpec>
  grants?: string[]
}

/**
 * What the app does with a property. `enter-cost`: entering costs the GameSet's higher movement cost. `blocks-entry`:
 * the hex can't be entered. `blocks-edge`: its value lists what can't cross the edge. `shelter`: its value names the
 * properties from higher layers it stops. `starts-open`, `secret` (a player doesn't receive the object) and `trap`.
 */
export type Effect = 'enter-cost' | 'blocks-entry' | 'blocks-edge' | 'shelter' | 'starts-open' | 'secret' | 'trap'

export interface PropertyDef {
  name: string
  label: string
  group: string
  value: ValueSpec
  acts: 'now' | 'later' | 'describes'
  stack: 'max' | 'top' | 'each' | 'sum' | 'none'
  help: string
  effect?: Effect
  /** True when a material may give it. Never anything that decides what a player receives or may do. */
  material?: boolean
  /** A flag that, when set, also gives these properties (Icy gives Difficult). */
  grants?: string[]
  /** A Shelter whose value is this stops the property coming from the layers above. */
  shelterable?: string
  /** Only types with this flag can carry the property (`open` needs a type that opens, VTTER-129). */
  requires?: 'opens'
}

/** How a material is used: `ground` underfoot, `barrier` on an edge, `thing` a Static Object. `all` is every use. */
export type Role = 'all' | 'ground' | 'barrier' | 'thing'

export type MaterialRules = Partial<Record<Role, Record<string, PropValue>>> & {
  /** Only for a material the GameSet adds itself. */
  label?: string
  look?: Look
}

export interface Look { color: string; texture: string }

export interface Material { id: string; label: string; look: Look; airy?: boolean }

export interface GameSet {
  id: string
  label: string
  movement: { difficultCost: number; difficultCap: number }
  properties: PropertyDef[]
  materials: Record<string, MaterialRules>
}

export const MATERIALS = materialData.materials as Material[]

export const DEFAULT_GAME_SET: string = mapData.defaultGameSet

const REGISTRY = new Map<string, GameSet>()
const PROPERTY_INDEX = new WeakMap<GameSet, Map<string, PropertyDef>>()

/** Adds a GameSet, and returns the way to take it out again. Shipped ones are added below; tests add their own. */
export function registerGameSet(set: GameSet): () => void {
  REGISTRY.set(set.id, set)
  return () => { REGISTRY.delete(set.id) }
}

registerGameSet({
  id: emberreach.id,
  label: emberreach.label,
  movement: core.movement,
  properties: emberreach.properties as PropertyDef[],
  materials: emberreach.materials as Record<string, MaterialRules>,
})

export const gameSets = () => [...REGISTRY.values()]
export const findGameSet = (id: string) => REGISTRY.get(id)

/** The GameSet with this id, else the default one, so drawing an unknown map never crashes (saving it is refused). */
export const gameSetOf = (id: string | undefined): GameSet => REGISTRY.get(id ?? DEFAULT_GAME_SET) ?? REGISTRY.get(DEFAULT_GAME_SET)!

export function propertyDefOf(set: GameSet, name: string): PropertyDef | undefined {
  let index = PROPERTY_INDEX.get(set)
  if (!index) { index = new Map(set.properties.map(p => [p.name, p])); PROPERTY_INDEX.set(set, index) }
  return index.get(name)
}

/** The materials a map of this GameSet can use: the shipped ones, then any the GameSet adds. */
export function materialsOf(set: GameSet): Material[] {
  const shipped = new Set(MATERIALS.map(m => m.id))
  const own = Object.entries(set.materials)
    .filter(([id, m]) => !shipped.has(id) && m.label && m.look)
    .map(([id, m]) => ({ id, label: m.label!, look: m.look! }))
  return [...MATERIALS, ...own]
}

export const materialOf = (set: GameSet, id: string): Material | undefined => materialsOf(set).find(m => m.id === id)

/** The zones it costs to enter a Difficult hex: one source or many, never more than the cap (core rules §6.3). */
export const difficultCost = (set: GameSet) => Math.min(set.movement.difficultCost, set.movement.difficultCap)
