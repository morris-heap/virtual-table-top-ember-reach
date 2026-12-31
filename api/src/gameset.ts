// The GameSets a map can be made for (VTTER-127): which map object types, properties and materials each has
// (VTTER-141). The API only needs what it validates and what decides a player's view. The app's copy is app/src/engine/gameSets.ts.
import shipped from '../../data/gamesets/shipped.json'
import materialData from '../../data/materials.json'
import type { MapUnit } from '../../app/src/engine/mapUnits.ts'

export type ValueSpec = {
  type: string
  /** A number in the map's own unit (VTTER-273). */
  measured?: boolean
  min?: number
  max?: number
  options?: string[]
  fields?: Record<string, ValueSpec>
  grants?: string[]
}

export type PropertyDef = { name: string; value: ValueSpec; effect?: string; requires?: string }

/** A map object type: what validation and a player's view need of it. The whole row is `TypeDef` in the app's copy. */
export type TypeDef = {
  id: string; kind: string; material?: string; line?: string; placement?: string; marker?: boolean; opens?: boolean
  props?: Record<string, unknown>; variants?: string; pairs?: boolean
  /** False for an Entity that never fights, so a player may see it. */
  combat?: boolean
  /** The field of `ref` an Entity of this type names what it is in. */
  ref?: { field: string }
}

export interface GameSet {
  id: string
  /** The units a map can be in (VTTER-273). */
  units?: MapUnit[]
  types: TypeDef[]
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

const TYPE_INDEX = new WeakMap<GameSet, Map<string, TypeDef>>()

/** A type of this GameSet, or undefined for one it doesn't have. */
export function typeOf(set: GameSet, id: string): TypeDef | undefined {
  let index = TYPE_INDEX.get(set)
  if (!index) { index = new Map(set.types.map(t => [t.id, t])); TYPE_INDEX.set(set, index) }
  return index.get(id)
}

/** Every field an Entity of this GameSet may name what it is in. */
export const refFields = (set: GameSet) => new Set(set.types.flatMap(t => (t.ref ? [t.ref.field] : [])))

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
  /** It may be left blank: a number is then null, and text or lines empty. */
  optional?: boolean
  default?: number | string
  /** What one line of a `lines` field is called ("Trait"). */
  item?: string
}

/**
 * How an NPC feels about the characters (VTTER-232): the steps, coldest first, where a new NPC and a foe start, and from
 * which step one may fight beside a character, and how many each character may have.
 */
export interface AttitudeRules {
  options: { id: string; label: string }[]
  default: string
  enemy: string
  allies?: { from: string; perCharacter: number }
}

/** A rest whoever runs the table can offer: the action of the version each character takes, and what is settled of it. */
export interface RestRule {
  id: string
  label: string
  help?: string
  action: string
  /** What the rest itself answers of what the action asks: an option, a number, or `min` or `max` for one. */
  answers?: Record<string, string | number>
  /** How its other questions are worded. */
  asks?: Record<string, string>
  /** Actions a character must be able to take first, and takes with it, such as a roll for food. */
  needs?: string[]
}

/**
 * What is over once a scene ends (VTTER-156): by live property id, the options taken out of it, or `true` to empty it.
 * `help` reminds the GM of what the app doesn't keep.
 */
export interface SceneEndRule { clears: Record<string, string[] | true>; help?: string }

/** An action a character may take by itself between fights. */
export interface RollRule { action: string; label: string; help?: string }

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
    fields: FoeField[]
  }
  /** Absent in a game whose NPCs have no attitude. */
  attitudes?: AttitudeRules
  rests?: RestRule[]
  rolls?: RollRule[]
  /** Absent in a game where nothing lasts a scene. */
  sceneEnd?: SceneEndRule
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
