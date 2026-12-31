// The GameSets a map can be made for (VTTER-127, VTTER-141). A GameSet says which map object types and properties exist,
// what each material does, what moving costs and which generators it offers. The materials themselves (how they look) ship with the cartography app and are the same in
// every GameSet. Pure data: the engine reads what a property does from its definition, never from its name.

import shipped from '../../../data/gamesets/shipped.json'
import mapData from '../../../data/map.json'
import materialData from '../../../data/materials.json'
import type { MapUnit } from './mapUnits.ts'

export type PropScalar = boolean | number | string
export type PropValue = PropScalar | { [k: string]: PropScalar }

export interface ValueSpec {
  /** `audio` is an https link to an audio file (VTTER-290). The API never sends one to a player. */
  type: 'flag' | 'number' | 'text' | 'enum' | 'object' | 'audio'
  /** A number in the map's own unit (VTTER-273), whole or not. Its `min` and `max` are in the GameSet's first unit. */
  measured?: boolean
  min?: number
  max?: number
  options?: string[]
  /** What the editor shows for an option, when it isn't the option itself (`touch` is shown as Interact). */
  labels?: Record<string, string>
  fields?: Record<string, ValueSpec>
  grants?: string[]
}

/** The six kinds of map object. They are the app's own, because drawing, storage and hit testing depend on them. */
export type Kind = 'space' | 'enclosure' | 'route' | 'portal' | 'static' | 'entity'

/**
 * What the app does with a property. `enter-cost`: entering costs the GameSet's higher movement cost. `blocks-entry`:
 * the hex can't be entered. `blocks-edge`: its value lists what can't cross the edge. `shelter`: its value names the
 * properties from higher layers it stops. `starts-open`, `secret` (a player doesn't receive the object) and `trap`.
 * `lock`: it won't open until someone passes its Test. `patrol`: Entities linked to the Route walk it (VTTER-207).
 * `stops-sight`: you can't see through the hex. `modifier`: it changes other Properties of whoever is there, as its
 * `modifiers` say (VTTER-141).
 */
export type Effect = 'enter-cost' | 'blocks-entry' | 'blocks-edge' | 'shelter' | 'starts-open' | 'secret' | 'trap' | 'lock' | 'patrol'
  | 'stops-sight' | 'modifier'

/** One change a `modifier` property makes, in the rule format's words: Property `on`, e.g. cooling, `add` 2. */
export interface MapModifier { on: string; op: 'set' | 'add' | 'at-least' | 'at-most'; value: number }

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
  /** The value the editor gives it when the author adds it (a lock: Grace + Sleight vs DC 12). */
  default?: PropValue
  /** What a `modifier` property changes. Its own value says whether it applies. */
  modifiers?: MapModifier[]
  /** How a hex with it is filled when its type names no texture (a `Fill`). */
  fill?: string
}

/** How a material is used: `ground` underfoot, `barrier` on an edge, `thing` a Static Object. `all` is every use. */
export type Role = 'all' | 'ground' | 'barrier' | 'thing'

export type MaterialRules = Partial<Record<Role, Record<string, PropValue>>> & {
  /** Only for a material the GameSet adds itself. */
  label?: string
  look?: Look
}

export interface Look { color: string; texture: string }

export interface Material {
  id: string; label: string; look: Look; airy?: boolean
  /** The variant set an object made of it picks from (`variants` in data/map.json): stone gives rocks. VTTER-207. */
  variants?: string
}

/** The symbols the app can draw a type with. A GameSet picks one by name; a new one is new art, for every GameSet. */
export const SYMBOLS = ['panel', 'secret-panel', 'bars', 'raised-bars', 'pane', 'slit', 'jambs', 'deck', 'hatch', 'dashed'] as const
export type SymbolId = (typeof SYMBOLS)[number]

/** A map object type: a row of the GameSet's type table (VTTER-141). */
export interface TypeDef {
  id: string
  label: string
  kind: Kind
  /**
   * The material an object of this type is made of unless the author picks another. A Surface's is fixed by its type,
   * and an Entity has none.
   */
  material?: string
  line?: 'fill' | 'edge'
  placement?: 'edge' | 'hex'
  /** Built with straight sides: painted as a rectangle of columns and rows, it is drawn as one. */
  square?: boolean
  /** Drawn as a token with a letter (Start, Exit), not as part of the map's art. */
  marker?: boolean
  opens?: boolean
  covers?: string[]
  props?: Record<string, PropValue>
  /** What changes when it starts open: these override its properties (`false` turns one off). VTTER-129. */
  whenOpen?: Record<string, PropValue>
  /** The variant set it picks from (`variants` in data/map.json). VTTER-207. */
  variants?: string
  /** Linked in pairs with another of its type: you step in at one and out at the other. */
  pairs?: boolean
  /** False for an Entity that never joins combat. */
  combat?: boolean
  /** New objects of this type start GM-only. */
  gmOnly?: boolean
  /** Where play begins and where it leads: the generators and the "can it be crossed" check use these. */
  role?: 'start' | 'exit'
  /** The texture it is drawn with. Left out, it is drawn like its material. */
  texture?: string
  /** How a hex of it is filled when nothing else says (a `Fill`). */
  fill?: string
  /** How a Portal or an edge Route is drawn. */
  symbol?: SymbolId
  /** The letter or sign on its token. Left out, its variant's or label's first letter. */
  mark?: string
  /** An Entity's token colour: the CSS variable `--map-<color>`. */
  color?: 'hostile' | 'other'
  /** What an Entity points at: the field of `ref` that holds its name, and what the editor calls it. */
  ref?: { field: string; label: string }
  /** A line the editor shows with it. */
  help?: string
  /** No longer offered. Saved maps that use it still open and save, so a type is retired and never removed. */
  retired?: boolean
}

/** One kind of room in a `rooms` generator's plan (VTTER-213). */
export interface RoomSpec {
  label: string
  /** The map object type it becomes; the generator's `chamber` type if left out. */
  type?: string
  /** Sizes in hexes, across × along the side it is attached by; any may be turned the other way. */
  sizes: [number, number][]
  /** The rooms that attach to it. Empty: a dead end. */
  attach: string[]
  /** Always shares a wall with the room it serves; never on the way to anywhere. */
  small?: boolean
  /** The room lining both its long sides (a cell block's cells). */
  lined?: string
  /** The door it has instead of a plain one. */
  door?: string
  /** The materials its walls are picked from, instead of the plan's. */
  walls?: string[]
}

/** How many rooms of each sort a map of this area gets. Ranges are [fewest, most]. */
export interface RoomsAtArea {
  area: number
  rooms: [number, number]
  hubs: [number, number]
  /** The goal room, across × along the main axis. */
  goal: [number, number]
  /** The longest a hallway may be. */
  longest: number
  secrets: number
  caverns: [number, number]
}

export interface RoomPlan {
  /** Which room plays each part of the layout. */
  roles: { entrance: string; goal: string; approach: string; hub: string; secret: string; cavern: string }
  /** Hallways between two of these are 2 wide, and they meet a hallway with an open archway. */
  wide: string[]
  /** Rooms a district may repeat. */
  repeatable: string[]
  /** Rooms on the trunk between hubs. */
  trunk: string[]
  rooms: Record<string, RoomSpec>
  /** What walls are made of, by weight. */
  walls: [string, number][]
  sizes: RoomsAtArea[]
}

/** A generator the GameSet offers: one of the app's layouts, in the game's own types, names and materials. */
interface GeneratorBase { id: string; label: string }
export interface MazeGenerator extends GeneratorBase {
  layout: 'maze'
  types: { floor: string; barrier: string; start: string; exit: string }
  names: { floor: string; walls: string }
}
export interface ChambersGenerator extends GeneratorBase {
  layout: 'chambers'
  types: { whole: string; chamber: string; passage: string; barrier: string; start: string; exit: string }
  names: { whole: string; chamber: string; passage: string }
  /** What its walls are made of, if not the wall type's own material. */
  wallMaterial?: string
}
export interface RoomsGenerator extends GeneratorBase {
  layout: 'rooms'
  types: ChambersGenerator['types'] & { natural: string }
  names: ChambersGenerator['names'] & { natural: string }
  wallMaterial?: string
  /** What the walls of a natural tunnel are made of. */
  naturalMaterial?: string
  doors: { plain: string; secret: string }
  /** What lies in the middle of a cavern. `usual` is its variant about half the time. */
  pool?: { type: string; name: string; usual?: string }
  plan: RoomPlan
}
export type Generator = MazeGenerator | ChambersGenerator | RoomsGenerator

export interface GameSet {
  id: string
  label: string
  movement: { difficultCost: number; difficultCap?: number }
  /** What a hex is and what slow ground costs, in the game's words; `{cost}` is the cost. */
  scale?: string
  /** The units a map can be in (VTTER-273). A map starts in the first. */
  units?: MapUnit[]
  properties: PropertyDef[]
  materials: Record<string, MaterialRules>
  types: TypeDef[]
  generators?: Generator[]
  /** Tokens on a Game's stage map (VTTER-112), read by pieceRules.ts. */
  pieces?: unknown
}

export const MATERIALS = materialData.materials as Material[]

export const DEFAULT_GAME_SET: string = mapData.defaultGameSet

const REGISTRY = new Map<string, GameSet>()
const PROPERTY_INDEX = new WeakMap<GameSet, Map<string, PropertyDef>>()
const TYPE_INDEX = new WeakMap<GameSet, Map<string, TypeDef>>()

/** Adds a GameSet, and returns the way to take it out again. Shipped ones are added below; tests add their own. */
export function registerGameSet(set: GameSet): () => void {
  REGISTRY.set(set.id, set)
  return () => { REGISTRY.delete(set.id) }
}

// Every shipped GameSet with map rules (data/gamesets/shipped.json, generated from data/gamesets/<id>/map.json, with
// `movement` read from the /data file it points at).
for (const entry of Object.values(shipped.gameSets) as unknown as { map?: GameSet }[]) {
  if (entry.map) registerGameSet(entry.map)
}

export const gameSets = () => [...REGISTRY.values()]
export const findGameSet = (id: string) => REGISTRY.get(id)

/** The GameSet with this id, else the default one, so drawing an unknown map never crashes (saving it is refused). */
export const gameSetOf = (id: string | undefined): GameSet => REGISTRY.get(id ?? DEFAULT_GAME_SET) ?? REGISTRY.get(DEFAULT_GAME_SET)!

export function propertyDefOf(set: GameSet, name: string): PropertyDef | undefined {
  let index = PROPERTY_INDEX.get(set)
  if (!index) { index = new Map(set.properties.map(p => [p.name, p])); PROPERTY_INDEX.set(set, index) }
  return index.get(name)
}

/** A type of this GameSet, or undefined for one it doesn't have (another game's, or one from a newer app). */
export function typeDefOf(set: GameSet, id: string): TypeDef | undefined {
  let index = TYPE_INDEX.get(set)
  if (!index) { index = new Map(set.types.map(t => [t.id, t])); TYPE_INDEX.set(set, index) }
  return index.get(id)
}

export const generatorsOf = (set: GameSet): Generator[] => set.generators ?? []

/** The materials a map of this GameSet can use: the shipped ones, then any the GameSet adds. */
export function materialsOf(set: GameSet): Material[] {
  const shipped = new Set(MATERIALS.map(m => m.id))
  const own = Object.entries(set.materials)
    .filter(([id, m]) => !shipped.has(id) && m.label && m.look)
    .map(([id, m]) => ({ id, label: m.label!, look: m.look! }))
  return [...MATERIALS, ...own]
}

export const materialOf = (set: GameSet, id: string): Material | undefined => materialsOf(set).find(m => m.id === id)

/** What it costs to enter slow ground (`enter-cost`): one source or many, never more than the cap, if there is one. */
export const difficultCost = (set: GameSet) => Math.min(set.movement.difficultCost, set.movement.difficultCap ?? Infinity)
