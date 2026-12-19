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

/**
 * What a GameSet says about an adventure (data/gamesets/<id>/adventure.json, VTTER-248): its levels, what a scene check
 * may name, and its foe stat block's fields. Shared code reads these and names none of them.
 */
export interface FoeField {
  id: string
  label: string
  type: 'number' | 'text' | 'lines'
  min?: number
  max?: number
  /** A number that may be left blank (null). */
  optional?: boolean
  default?: number | string
  /** What one line of a `lines` field is called ("Trait"). */
  item?: string
}

export interface AdventureRules {
  levels: { min: number; max: number }
  /** The Attribute names a check or a foe uses. A foe stores each under its lowercase name. */
  attributes: string[]
  checks: {
    skillLists: string[][]
    /** A check may name no skill (an Attribute-only Test). */
    attributeOnly?: boolean
    difficulties: { name: string; dc: number }[]
    default: { attribute: string; skill: string; difficulty: string }
  }
  foe: {
    tiers: string[]
    /** The tier a new foe, or one saved with none, starts at. */
    defaultTier: string
    /** The lowest Attribute, the highest by tier (`max`) and an NPC's highest. */
    attributeCaps: { min: number; max: Record<string, number>; npcMax: number }
    /** What the editor says about the stat block, and about its Attributes. */
    help?: string
    attributesHelp?: string
    /** The editor offers the enemy and NPC libraries, which are this GameSet's (data/bestiary.json). */
    library?: { searchHint: string }
    fields: FoeField[]
  }
}

const ADVENTURE_RULES = new Map<string, AdventureRules>()

/** Adds a GameSet's adventure rules, and returns the way to take them out again. Tests add their own. */
export function registerAdventureRules(id: string, rules: AdventureRules): () => void {
  ADVENTURE_RULES.set(id, rules)
  return () => { ADVENTURE_RULES.delete(id) }
}

for (const [id, entry] of Object.entries(shipped.gameSets) as [string, { adventure?: unknown }][]) {
  if (entry.adventure) registerAdventureRules(id, entry.adventure as AdventureRules)
}

/** The adventure rules of a GameSet, or undefined when adventures can't be written for it. */
export const adventureRulesOf = (id: string) => ADVENTURE_RULES.get(id)
