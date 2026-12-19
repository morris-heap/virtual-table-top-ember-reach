// The GameSets a map can be made for (VTTER-127): which map properties each has, and which materials. The API only
// needs what it validates and what decides a player's view. The app's copy is app/src/engine/gameSets.ts.
import shipped from '../../data/gamesets/shipped.json'
import materialData from '../../data/materials.json'

export type ValueSpec = {
  type: string
  min?: number
  max?: number
  options?: string[]
  fields?: Record<string, ValueSpec>
  grants?: string[]
}

export type PropertyDef = { name: string; value: ValueSpec; effect?: string; requires?: string }

export interface GameSet {
  id: string
  properties: PropertyDef[]
  materials: Record<string, { label?: string; look?: object }>
}

const SHIPPED = new Set(materialData.materials.map(m => m.id))
const REGISTRY = new Map<string, GameSet>()

/** Adds a GameSet, and returns the way to take it out again. Shipped ones are added below; tests add their own. */
export function registerGameSet(set: GameSet): () => void {
  REGISTRY.set(set.id, set)
  return () => { REGISTRY.delete(set.id) }
}

// Every shipped GameSet with map rules (data/gamesets/shipped.json, generated from data/gamesets/<id>/map.json).
for (const entry of Object.values(shipped.gameSets) as { map?: unknown }[]) if (entry.map) registerGameSet(entry.map as GameSet)

export const findGameSet = (id: string) => REGISTRY.get(id)

/** The GameSet a stored map names. A map is only stored after `findGameSet` accepted it. */
export function gameSetOf(id: string): GameSet {
  const set = REGISTRY.get(id)
  if (!set) throw new Error(`Unknown GameSet "${id}"`)
  return set
}

export const propertyOf = (set: GameSet, name: string) => set.properties.find(p => p.name === name)

/** A shipped material, or one the GameSet adds with its own label and look. */
export const hasMaterial = (set: GameSet, id: string) =>
  SHIPPED.has(id) || (Object.hasOwn(set.materials, id) && !!set.materials[id].label && !!set.materials[id].look)
