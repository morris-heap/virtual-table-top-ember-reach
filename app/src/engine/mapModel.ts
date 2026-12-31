// The layered map model (docs/map-model/, ADR 0011): the stored shape, the GameSet's catalog, migration
// and editing. Pure. What a type or property is always comes from the map's GameSet (VTTER-141), so everything that
// looks one up takes the GameSet's id. The API validates every save; `mapWarnings` mirrors its checks so the
// editor can say what's wrong before saving.

import mapData from '../../../data/map.json'
import { migrateFoeRef } from '../../../api/src/migrate.ts'
import {
  DEFAULT_GAME_SET, findGameSet, gameSetOf, MATERIALS, materialOf, propertyDefOf, typeDefOf,
  type Effect, type Kind, type PropertyDef, type PropScalar, type PropValue, type Role, type TypeDef, type ValueSpec,
} from './gameSets.ts'
import { boundsOn, scaleProblem, startScale, unitOf, valueIn, withScale, type MapScale, type MapUnit } from './mapUnits.ts'
import { edgeCount, hexCount, neighbours, type Grid } from './hex.ts'
import { addToRuns, decodeRuns, removeFromRuns } from './runs.ts'

export type { Effect, Kind, PropertyDef, PropScalar, PropValue, TypeDef, ValueSpec }

/** A map's GameSet id. Undefined reads as the default GameSet, as a map from before GameSets does. */
export type GameSetId = string | undefined

export interface MapObject {
  id: string
  kind: Kind
  type: string
  /** What it is made of (data/materials.json), on a kind in `materialKinds`. Left out, it is its type's own. */
  material?: string
  name?: string
  at: number[]
  line?: 'fill' | 'edge'
  ends?: [number, number]
  on?: string
  links?: string[]
  covers?: string[]
  z?: number
  props?: Record<string, PropValue>
  gmOnly?: boolean
  note?: string
  /** What an Entity points at, under the field its type names (`ref.field`). */
  ref?: Record<string, string>
  /** Which one it is, from its type's variant set (a Tree: oak; Wildlife: deer). Looks only (VTTER-207). */
  variant?: string
  /** A Static Object's size (`staticSizes`): it sets the footprint the editor paints. VTTER-207. */
  size?: string
  /**
   * The shapes it is drawn as, in hex units, in the order they were drawn (VTTER-216, VTTER-269, ADR 0016). Never
   * empty: left out, it is drawn from its hexes. `at` is always worked out from all of them together (`mapShape.ts`),
   * and the rules read only `at`.
   */
  shapes?: Shape[]
}

/**
 * A drawn shape, in hex units (a hex's circumradius is 1, `hexCenter(g, i, 1)`). An area (`rect`, `ellipse`, `poly`
 * with flat `[x0, y0, x1, y1, …]` points) covers the hexes whose centres are inside it. A wall `line` is one or more
 * pieces of flat points and blocks the hex edges it crosses; a piece that ends where it starts is closed.
 */
export type Shape =
  | { t: 'rect'; x: number; y: number; w: number; h: number }
  | { t: 'ellipse'; cx: number; cy: number; rx: number; ry: number }
  | { t: 'poly'; pts: number[] }
  | { t: 'line'; parts: number[][] }

export interface MapDoc {
  schemaVersion: number
  id: string
  /** The GameSet the map is made for: its properties and what its materials do. Set once, when the map is made. */
  gameSet: string
  name: string
  size: string
  width: number
  height: number
  objects: MapObject[]
  /** What its measured values are in, and how much of it one hex covers (VTTER-273, `mapUnits.ts`). None in a GameSet with no units. */
  unit?: string
  scale?: number
  updatedAt: string
  /** The Mythos of yours it belongs to (VTTER-340), or null. Only its author is ever sent it. */
  mythosId?: string | null
}

/** An adventure of yours with a scene that shows a map (VTTER-340). */
export interface MapUse { id: string; title: string }

/** What a map list shows. */
export interface MapSummary { id: string; name: string; size: string; width: number; height: number; updatedAt: string; gameSet?: string; mythosId?: string | null; usedIn?: MapUse[] }

/** The map on a Game's stage: a built-in one has no date (VTTER-225). */
export type StageDoc = Omit<MapDoc, 'updatedAt'>

/** A map that ships with the game (VTTER-225), as `GET /maps` lists it: its name and size, never its objects. */
export type BuiltInMapSummary = Omit<MapSummary, 'updatedAt' | 'mythosId' | 'usedIn'>

/** What `GET /maps` sends. An API not yet updated (the app and the API deploy apart) sends no `builtIns`. */
export interface MapList { maps: MapSummary[]; limit: number; builtIns?: BuiltInMapSummary[] }

/** A map a scene or the stage can show, in a picker. */
export interface MapChoice { id: string; name: string; gameSet: string; builtIn?: boolean }

/** Every map there is to choose from: your own, then the built-in ones. */
export function mapChoices(list: MapList): MapChoice[] {
  const choice = (m: BuiltInMapSummary): MapChoice => ({ id: m.id, name: m.name, gameSet: m.gameSet ?? DEFAULT_GAME_SET })
  return [...list.maps.map(choice), ...(list.builtIns ?? []).map(m => ({ ...choice(m), builtIn: true }))]
}

/** How a picker names one. */
export const mapChoiceLabel = (m: Pick<MapChoice, 'name' | 'builtIn'>) => `${m.builtIn ? 'Built-in map' : 'Map'}: ${m.name || 'Untitled map'}`

export interface SizeDef { id: string; label: string; max: number; paidLater?: boolean }

/** A Static Object's size: the radius of its footprint in hexes around its centre, and how big a one-hex one is drawn. */
export interface StaticSizeDef { id: string; label: string; radius: number; scale?: number }

export interface VariantGroup { label: string; ids: string[] }
export interface VariantSet { label: string; groups: VariantGroup[]; /** A label where the id in words won't do ("nak" is NaK). */ labels?: Record<string, string> }

export const MAP_SCHEMA_VERSION = mapData.schemaVersion
export const KINDS = mapData.kinds as Kind[]
export const KIND_LABELS = mapData.kindLabels as Record<Kind, string>
export const SIZES = mapData.sizes as SizeDef[]
export const ALLOWED_SIZES = mapData.allowedSizes
export const MIN_SIDE = mapData.minSide
export const MAP_LIMITS = mapData.limits
export const STATIC_SIZES = mapData.staticSizes as StaticSizeDef[]
export const VARIANTS = mapData.variants as Record<string, VariantSet>

/** The variant set each shipped material picks from (stone: rocks, wood: trees), from data/materials.json. */
const MATERIAL_VARIANTS = new Map(MATERIALS.filter(m => m.variants).map(m => [m.id, m.variants!]))

/**
 * The variant set an object picks from, if any (VTTER-207). It follows what the object is made of: a stone altar can be
 * marble, a wooden table oak. An Entity has no material, so Wildlife's Animal list comes from its type.
 */
export const variantSetOf = (o: Pick<MapObject, 'kind' | 'type' | 'material'>, gameSet: GameSetId): VariantSet | undefined => {
  const id = typeDef(o.type, gameSet)?.variants ?? MATERIAL_VARIANTS.get(materialIdOf(o, gameSet))
  return id ? VARIANTS[id] : undefined
}

/** Every variant id of a set, in order. */
export const variantIds = (set: VariantSet | undefined) => set?.groups.flatMap(g => g.ids) ?? []

/** A variant's label: its id in words ("black-walnut" → "Black walnut"). */
export const variantLabel = (id: string, set?: VariantSet) => set?.labels?.[id] ?? (id.charAt(0).toUpperCase() + id.slice(1)).replace(/-/g, ' ')

export const staticSizeDef = (id: string | undefined) => STATIC_SIZES.find(s => s.id === id)

/** The group a variant belongs to (the tree's "Evergreens & conifers"), for drawing. */
export function variantGroupOf(o: Pick<MapObject, 'kind' | 'type' | 'material' | 'variant'>, gameSet: GameSetId): VariantGroup | undefined {
  return o.variant ? variantSetOf(o, gameSet)?.groups.find(g => g.ids.includes(o.variant!)) : undefined
}

/** The hexes a Static Object of this size covers around `centre`: one for Small and Medium, a ring more per step. */
export function footprint(g: Grid, centre: number, size: string | undefined): number[] {
  const radius = staticSizeDef(size)?.radius ?? 0
  const out = new Set([centre])
  let edge = [centre]
  for (let r = 0; r < radius; r++) {
    const next: number[] = []
    for (const i of edge) for (const nb of neighbours(g, i)) if (!out.has(nb)) { out.add(nb); next.push(nb) }
    edge = next
  }
  return [...out].sort((a, b) => a - b)
}

/** False for an Entity that never joins combat or the turn order (Wildlife, VTTER-207). */
export const joinsCombat = (o: Pick<MapObject, 'kind' | 'type'>, gameSet: GameSetId) =>
  o.kind === 'entity' && typeDef(o.type, gameSet)?.combat !== false

export const propertyDef = (name: string, gameSet: GameSetId) => propertyDefOf(gameSetOf(gameSet), name)
export const typeDef = (id: string, gameSet: GameSetId) => typeDefOf(gameSetOf(gameSet), id)
/** The types of a kind the editor offers: every one the GameSet hasn't retired. */
export const typesOfKind = (kind: Kind, gameSet: GameSetId) => gameSetOf(gameSet).types.filter(t => t.kind === kind && !t.retired)
export const sizeDef = (id: string) => SIZES.find(s => s.id === id)

/** What the editor calls an object: the author's name, else its type's label. */
export const objectLabel = (o: Pick<MapObject, 'name' | 'type'>, gameSet: GameSetId) => o.name || typeDef(o.type, gameSet)?.label || o.type

/** True when an object's `at` lists edge indexes rather than hexes: an edge Route, or a Portal placed on an edge. */
export function onEdges(o: Pick<MapObject, 'kind' | 'type' | 'line'>, gameSet: GameSetId): boolean {
  if (o.kind === 'route') return o.line === 'edge'
  if (o.kind === 'portal') return typeDef(o.type, gameSet)?.placement !== 'hex'
  return false
}

/** Whether the author picks what an object of this kind is made of. A Surface's type says it, and an Entity has none. */
export const picksMaterial = (kind: Kind) => (mapData.materialKinds as Kind[]).includes(kind)

/** What the object is made of: the material picked for it, else its type's. */
export const materialIdOf = (o: Pick<MapObject, 'kind' | 'type' | 'material'>, gameSet: GameSetId) =>
  (picksMaterial(o.kind) ? o.material : undefined) ?? typeDef(o.type, gameSet)?.material ?? 'none'

/** How this object uses its material. An Enclosure and an Entity take only what the material gives every use. */
export function materialRole(o: Pick<MapObject, 'kind' | 'type' | 'line'>, gameSet: GameSetId): Role | null {
  if (o.kind === 'static') return 'thing'
  if (o.kind === 'enclosure' || o.kind === 'entity') return null
  if (o.kind === 'space') return 'ground'
  return onEdges(o, gameSet) ? 'barrier' : 'ground'
}

export type PropSource = 'material' | 'type' | 'object'

export interface SourcedProp { value: PropValue; from: PropSource }

/**
 * The object's properties and where each comes from: what its material does in this GameSet, then its type's
 * defaults, then its own, and later wins. A flag set to `false` turns one off, and stays in the list as `false`.
 */
export function sourcedProps(o: MapObject, gameSet: GameSetId): Record<string, SourcedProp> {
  const out: Record<string, SourcedProp> = {}
  const add = (props: Record<string, PropValue> | undefined, from: PropSource) => {
    for (const [k, value] of Object.entries(props ?? {})) out[k] = { value, from }
  }
  const material = gameSetOf(gameSet).materials[materialIdOf(o, gameSet)]
  const role = materialRole(o, gameSet)
  add(material?.all, 'material')
  if (role) add(material?.[role], 'material')
  add(typeDef(o.type, gameSet)?.props, 'type')
  add(o.props, 'object')
  return out
}

/**
 * The object's properties (see `sourcedProps`), without the ones turned off. Something that starts open also takes
 * its type's `whenOpen` changes: an open door stops blocking sight.
 */
export function effectiveProps(o: MapObject, gameSet: GameSetId): Record<string, PropValue> {
  const type = typeDef(o.type, gameSet)
  const merged: Record<string, PropValue> = {}
  for (const [k, p] of Object.entries(sourcedProps(o, gameSet))) merged[k] = p.value
  if (type?.opens && type.whenOpen && withEffect(merged, 'starts-open', gameSet) === true) Object.assign(merged, type.whenOpen)
  for (const [k, v] of Object.entries(merged)) if (v === false) delete merged[k]
  return merged
}

/** The value of the first of these properties that has this effect in the GameSet, if any. */
export function withEffect(props: Record<string, PropValue>, effect: Effect, gameSet: GameSetId): PropValue | undefined {
  const name = Object.keys(props).find(n => propertyDef(n, gameSet)?.effect === effect)
  return name === undefined ? undefined : props[name]
}

/** Whether a type can carry a property: `open` only goes on something that opens. */
export function propertyAllowed(def: PropertyDef, type: string, gameSet: GameSetId): boolean {
  return def.requires !== 'opens' || typeDef(type, gameSet)?.opens === true
}

/** True when something that opens starts open (`open` on a type that opens). */
export const startsOpen = (o: MapObject, gameSet: GameSetId) =>
  typeDef(o.type, gameSet)?.opens === true && withEffect(effectiveProps(o, gameSet), 'starts-open', gameSet) === true

/** True when an object is a trap: it carries a Hazard, from its type or its own properties. */
export const isTrap = (o: MapObject, gameSet: GameSetId) => withEffect(effectiveProps(o, gameSet), 'trap', gameSet) !== undefined

/** True when something that opens is locked: it won't open until someone passes its Test (VTTER-207). */
export const isLocked = (o: MapObject, gameSet: GameSetId) =>
  typeDef(o.type, gameSet)?.opens === true && withEffect(effectiveProps(o, gameSet), 'lock', gameSet) !== undefined

/** True while a player doesn't see the object until it is found (a Hidden trap, a secret door). */
export const isSecret = (o: MapObject, gameSet: GameSetId) => withEffect(effectiveProps(o, gameSet), 'secret', gameSet) !== undefined

/** What the object covers for an Entity standing on it: its own list, else its type's. */
export const effectiveCovers = (o: MapObject, gameSet: GameSetId): string[] => o.covers ?? typeDef(o.type, gameSet)?.covers ?? []

export class MapTooNewError extends Error {
  constructor() { super('This map was saved by a newer version of the app. Update the app to open it.') }
}

/**
 * Bring a stored map up to the current schema, one step per version, and refuse maps from a newer app, never
 * half-reading them (data-model.md, "Versioning"). v1 → v2: maps made before GameSets are Emberreach's. v2 → v3: an
 * object's one `shape` is the first of its `shapes` (VTTER-269).
 */
export function migrateMap(raw: MapDoc): MapDoc {
  const v = raw.schemaVersion ?? 1
  if (v > MAP_SCHEMA_VERSION) throw new MapTooNewError()
  if (v < 2) raw = { ...raw, gameSet: DEFAULT_GAME_SET }
  return { ...withScale(findGameSet(raw.gameSet)?.units, raw), schemaVersion: MAP_SCHEMA_VERSION, objects: (raw.objects ?? []).map(o => toCurrentKind(v < 3 ? toShapes(o) : o, raw.gameSet)) }
}

function toShapes(o: MapObject & { shape?: Shape }): MapObject {
  const { shape, ...rest } = o
  return shape ? { ...rest, shapes: [shape] } : rest
}

/**
 * Start and Exit were Static Objects before VTTER-127. They are Portals now. A material on a kind that doesn't pick
 * one is dropped.
 */
function toCurrentKind(o: MapObject, gameSet: string): MapObject {
  const type = typeDef(o.type, gameSet)
  const out = type?.marker && o.kind === 'static' ? { ...o, kind: type.kind } : { ...o }
  if (!picksMaterial(out.kind)) delete out.material
  // An Entity keeps pointing at a foe its GameSet renamed (VTTER-200).
  return migrateFoeRef(out, gameSet)
}

/** An empty map: one cavern Enclosure with a rock floor would be presumptuous, so it really is empty. */
export function newMap(name: string, size: string, width?: number, height?: number, gameSet = DEFAULT_GAME_SET): Omit<MapDoc, 'id' | 'updatedAt'> {
  const max = sizeDef(size)?.max ?? SIZES[0].max
  const side = (n: number | undefined) => Math.min(max, Math.max(MIN_SIDE, Math.round(n ?? max)))
  return { schemaVersion: MAP_SCHEMA_VERSION, gameSet, name, size, width: side(width), height: side(height), ...startScale(unitsOf(gameSet)), objects: [] }
}

/** The units a map of this GameSet can be in. */
export const unitsOf = (gameSet: GameSetId): MapUnit[] => gameSetOf(gameSet).units ?? []

/**
 * The map in another unit (VTTER-273). Everything on it keeps its real size, so each measured value is written again in the new
 * unit. The scale goes to that unit's own start, because how much ground a hex covers is what the author is changing.
 */
export function withUnit<M extends Editable & Partial<MapScale>>(map: M, id: string): M {
  const units = unitsOf(map.gameSet)
  const from = unitOf(units, map)
  const to = units.find(u => u.id === id)
  if (!from || !to || from === to) return map
  const inUnit = (o: MapObject): MapObject => (o.props
    ? { ...o, props: Object.fromEntries(Object.entries(o.props).map(([name, v]) => [name, valueIn(propertyDef(name, map.gameSet)?.value, v, from, to)])) }
    : o)
  return { ...map, ...startScale(units, id), objects: map.objects.map(inUnit) }
}

/** A value written in the GameSet's first unit, such as a property's own default, in the map's. */
export function valueOn(spec: ValueSpec, value: PropValue, map: Partial<MapScale> & { gameSet?: string }): PropValue {
  const units = unitsOf(map.gameSet)
  const unit = unitOf(units, map)
  return unit ? valueIn(spec, value, units[0], unit) : value
}

/** The next free short id ("o1", "o2" …). */
export function nextObjectId(objects: readonly MapObject[]): string {
  let n = 0
  for (const o of objects) {
    const m = /^o(\d+)$/.exec(o.id)
    if (m) n = Math.max(n, Number(m[1]))
  }
  return `o${n + 1}`
}

/** A map being edited: its objects, and the GameSet their types belong to. */
export type Editable = Pick<MapDoc, 'objects'> & Partial<Pick<MapDoc, 'gameSet'>>

/** Add an object of a type, with its type's kind and line. Returns the new map and the object's id. */
export function addObject<M extends Editable>(map: M, type: string, init: Partial<MapObject> = {}): { map: M; id: string } {
  const t = typeDef(type, map.gameSet)
  if (!t) throw new Error(`Unknown map type "${type}"`)
  const id = nextObjectId(map.objects)
  const o: MapObject = { id, kind: t.kind, type, at: [], ...(t.gmOnly ? { gmOnly: true } : {}), ...init }
  if (t.kind === 'route') o.line = init.line ?? t.line ?? 'fill'
  return { map: { ...map, objects: [...map.objects, o] }, id }
}

export function updateObject<M extends Editable>(map: M, id: string, patch: Partial<MapObject>): M {
  return { ...map, objects: map.objects.map(o => (o.id === id ? clean({ ...o, ...patch }, map.gameSet) : o)) }
}

/** Drop empty optional fields so saved maps stay small. */
function clean(o: MapObject, gameSet: GameSetId): MapObject {
  const out = { ...o }
  if (!out.name) delete out.name
  if (out.material === undefined || out.material === typeDef(out.type, gameSet)?.material || !picksMaterial(out.kind)) delete out.material
  if (!out.note) delete out.note
  if (!out.gmOnly) delete out.gmOnly
  if (!out.on) delete out.on
  if (out.links && !out.links.length) delete out.links
  if (out.props && !Object.keys(out.props).length) delete out.props
  // A variant belongs to what the object is made of: a new material or type it doesn't fit drops it (VTTER-207).
  if (!out.variant || !variantIds(variantSetOf(out, gameSet)).includes(out.variant)) delete out.variant
  if (!out.size) delete out.size
  if (out.shapes?.some(s => !shapeAllowed(out, s))) out.shapes = out.shapes.filter(s => shapeAllowed(out, s))
  if (!out.shapes?.length) delete out.shapes
  return out
}

/** Whether an object of this kind (and line) may carry a shape of this sort (`shapeKinds`, VTTER-216). */
export function shapeAllowed(o: Pick<MapObject, 'kind' | 'line'>, shape: Pick<Shape, 't'>): boolean {
  const sort = (mapData.shapes as Record<string, string>)[shape.t]
  const kinds = (mapData.shapeKinds as Record<string, string[]>)[sort] ?? []
  const as = o.kind === 'route' ? `route:${o.line ?? 'fill'}` : o.kind
  return kinds.includes(as)
}

/**
 * Remove an object. What sat on it moves down to whatever it sat on, so nothing is orphaned,
 * and links to it are dropped.
 */
export function removeObject<M extends Editable>(map: M, id: string): M {
  const gone = map.objects.find(o => o.id === id)
  if (!gone) return map
  const objects = map.objects
    .filter(o => o.id !== id)
    .map(o => clean({
      ...o,
      on: o.on === id ? gone.on : o.on,
      links: o.links?.filter(l => l !== id),
    }, map.gameSet))
  return { ...map, objects }
}

/**
 * Paint (add) or erase indexes on an object's location. Its drawn shapes go (VTTER-216): its hexes no longer follow
 * them, and hexes and shapes must never disagree, so the object is drawn from its hexes from then on.
 */
export function paint<M extends Pick<MapDoc, 'objects'>>(map: M, id: string, indexes: number[], erase = false): M {
  return {
    ...map,
    objects: map.objects.map(o => {
      if (o.id !== id) return o
      const out = { ...o, at: erase ? removeFromRuns(o.at, indexes) : addToRuns(o.at, indexes) }
      delete out.shapes
      return out
    }),
  }
}

/** The objects sitting directly on `id` (or on nothing, for null), in map order. */
export const childrenOf = (map: Pick<MapDoc, 'objects'>, id: string | null) =>
  map.objects.filter(o => (o.on ?? null) === id)

/** The `on` chain from an object up to the top, the object itself first. Stops at a loop. */
export function chainOf(map: Pick<MapDoc, 'objects'>, id: string): MapObject[] {
  const byId = new Map(map.objects.map(o => [o.id, o]))
  const out: MapObject[] = []
  const seen = new Set<string>()
  let cur = byId.get(id)
  while (cur && !seen.has(cur.id)) {
    out.push(cur)
    seen.add(cur.id)
    cur = cur.on ? byId.get(cur.on) : undefined
  }
  return out
}

/** Whether an `audio` value can be played: an https link with no sign-in in it. The API's copy is in api/src/map.ts. */
export function isAudioLink(v: string): boolean {
  if (!URL.canParse(v)) return false
  const url = new URL(v)
  return url.protocol === 'https:' && !url.username && !url.password
}

function checkValue(spec: ValueSpec, v: unknown, where: string, out: string[], map: Partial<MapScale> & { gameSet?: string }) {
  switch (spec.type) {
    case 'flag':
      if (typeof v !== 'boolean') out.push(`${where} must be yes or no.`)
      return
    case 'number':
      if (spec.measured) {
        const units = unitsOf(map.gameSet)
        const { min, max } = boundsOn(units, spec, map)
        if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) out.push(`${where} must be from ${min} to ${max} ${unitOf(units, map)?.label ?? ''}`.trim() + '.')
        return
      }
      if (typeof v !== 'number' || !Number.isInteger(v) || v < (spec.min ?? -Infinity) || v > (spec.max ?? Infinity)) {
        out.push(`${where} must be a whole number from ${spec.min} to ${spec.max}.`)
      }
      return
    case 'text':
      if (typeof v !== 'string' || v.length > (spec.max ?? MAP_LIMITS.textMax)) out.push(`${where} must be text up to ${spec.max ?? MAP_LIMITS.textMax} characters.`)
      return
    case 'audio': {
      const max = spec.max ?? MAP_LIMITS.textMax
      if (typeof v !== 'string' || v.trim().length > max) out.push(`${where} must be a link up to ${max} characters.`)
      // Blank is a link not filled in yet.
      else if (v.trim() && !isAudioLink(v.trim())) out.push(`${where} must be a link to an audio file, starting with https://.`)
      return
    }
    case 'enum':
      if (typeof v !== 'string' || !spec.options?.includes(v)) out.push(`${where} must be one of: ${spec.options?.join(', ')}.`)
      return
    case 'object': {
      if (typeof v !== 'object' || v === null || Array.isArray(v)) { out.push(`${where} must be a group of values.`); return }
      for (const [k, x] of Object.entries(v)) {
        const field = spec.fields?.[k]
        if (field) checkValue(field, x, `${where} ${k}`, out, map)
        else if (spec.grants?.includes(k)) checkValue({ type: 'flag' }, x, `${where} ${k}`, out, map)
        else out.push(`${where} has an unknown field "${k}".`)
      }
    }
  }
}

/**
 * What an object's links mean, in words, for the layer tree (VTTER-207): a passage "Connects Room 1 ↔ Room 2", a Magic
 * portal "Leads to …", an Entity "Patrols …". Null when its links say nothing worth showing (a door to its walls).
 */
export function linksLine(map: Editable, o: MapObject): string | null {
  const byId = new Map(map.objects.map(x => [x.id, x]))
  const to = (o.links ?? []).map(id => byId.get(id)).filter((x): x is MapObject => !!x)
  if (!to.length) return null
  const label = (x: MapObject) => objectLabel(x, map.gameSet)
  if (typeDef(o.type, map.gameSet)?.pairs) return `Leads to ${label(to[0])}`
  if (o.kind === 'entity') { const p = patrolOf(map, o); return p ? `Patrols ${label(p)}` : null }
  const places = to.filter(x => x.kind === 'enclosure')
  if (o.kind === 'route' && o.line !== 'edge' && places.length) return `Connects ${places.map(label).join(' ↔ ')}`
  return null
}

/** True when a Route is a patrol path: it carries a `patrol` property, of its own or from its type. */
export const isPatrol = (o: MapObject, gameSet: GameSetId) =>
  o.kind === 'route' && withEffect(effectiveProps(o, gameSet), 'patrol', gameSet) !== undefined

/** The patrol Route an Entity walks: the first patrol it links to. */
export function patrolOf(map: Editable, entity: MapObject): MapObject | undefined {
  const byId = new Map(map.objects.map(o => [o.id, o]))
  return (entity.links ?? []).map(l => byId.get(l)).find(o => o && isPatrol(o, map.gameSet))
}

/** Set an Entity's patrol (or none), keeping its other links. */
export function setPatrol<M extends Pick<MapDoc, 'objects' | 'gameSet'>>(map: M, entityId: string, routeId: string | undefined): M {
  const entity = map.objects.find(o => o.id === entityId)
  if (!entity) return map
  const byId = new Map(map.objects.map(o => [o.id, o]))
  const others = (entity.links ?? []).filter(l => { const o = byId.get(l); return !o || !isPatrol(o, map.gameSet) })
  return updateObject(map, entityId, { links: routeId ? [...others, routeId] : others })
}

/** Link two Magic portals to each other (or unlink one, with `to` left out). Whatever either led to before is unlinked. */
export function linkPortals<M extends Editable>(map: M, id: string, to: string | undefined): M {
  const old = new Set([id, ...(to ? [to] : [])])
  let out = map
  for (const o of map.objects) {
    if (o.links?.some(l => old.has(l)) && !old.has(o.id) && typeDef(o.type, map.gameSet)?.pairs) out = updateObject(out, o.id, { links: [] })
  }
  out = updateObject(out, id, { links: to ? [to] : [] })
  return to ? updateObject(out, to, { links: [id] }) : out
}

/** What's wrong with an object's links: a Magic portal must lead to exactly one other, and a patrol must be one line. */
function pairWarnings(map: Pick<MapDoc, 'objects' | 'gameSet' | 'width' | 'height'>, o: MapObject): string[] {
  const out: string[] = []
  const label = objectLabel(o, map.gameSet)
  const type = typeDef(o.type, map.gameSet)
  if (type?.pairs) {
    const partner = o.links?.length === 1 ? map.objects.find(x => x.id === o.links![0]) : undefined
    if (!partner) out.push(`${label} doesn't lead anywhere yet: link it to another ${type.label}.`)
    else if (partner.type !== o.type || partner.links?.length !== 1 || partner.links[0] !== o.id) {
      out.push(`${label} must be linked with another ${type.label}, both ways.`)
    }
    if (decodeRuns(o.at).length > 1) out.push(`${label} must stand on one hex.`)
  }
  if (isPatrol(o, map.gameSet) && o.line !== 'edge') {
    const hexes = new Set(decodeRuns(o.at))
    const g: Grid = { width: map.width, height: map.height }
    const degrees = [...hexes].map(i => neighbours(g, i).filter(n => hexes.has(n)).length)
    const ends = degrees.filter(d => d === 1).length
    const connected = (() => {
      const first = hexes.values().next().value
      if (first === undefined) return true
      const seen = new Set([first])
      const todo = [first]
      while (todo.length) for (const n of neighbours(g, todo.pop()!)) if (hexes.has(n) && !seen.has(n)) { seen.add(n); todo.push(n) }
      return seen.size === hexes.size
    })()
    if (hexes.size > 1 && (!connected || degrees.some(d => d > 2) || (ends !== 0 && ends !== 2))) {
      out.push(`${label} must be one path or one loop, with no branches, for a patrol to follow it.`)
    }
  }
  return out
}

/**
 * Everything wrong with a map, in plain words. Empty means the API will accept it.
 * Same rules as api/src/map.ts (data-model.md, "Size and limits").
 */
export function mapWarnings(map: Omit<MapDoc, 'id' | 'updatedAt'> & Partial<Pick<MapDoc, 'id' | 'updatedAt'>>): string[] {
  const out: string[] = []
  const L = MAP_LIMITS
  const size = sizeDef(map.size)
  if (!size || !ALLOWED_SIZES.includes(map.size)) out.push(`Size must be one of: ${ALLOWED_SIZES.join(', ')}.`)
  const max = size?.max ?? 0
  for (const [label, n] of [['Width', map.width], ['Height', map.height]] as const) {
    if (!Number.isInteger(n) || n < MIN_SIDE || n > max) out.push(`${label} must be from ${MIN_SIDE} to ${max} hexes.`)
  }
  if (!map.name.trim()) out.push('Give the map a name.')
  if (map.name.length > L.nameMax) out.push(`The map's name can be at most ${L.nameMax} characters.`)
  if (map.objects.length > L.objects) out.push(`A map can hold at most ${L.objects} objects.`)

  const grid: Grid = { width: map.width, height: map.height }
  const gameSet = findGameSet(map.gameSet)
  if (!gameSet) out.push(`This app doesn't know the game "${map.gameSet}".`)
  const badScale = gameSet && scaleProblem(gameSet.units, map)
  if (badScale) out.push(`Fix the map's scale: ${badScale}.`)
  const ids = new Set<string>()
  for (const o of map.objects) {
    const label = o.name ? `"${o.name}"` : `${o.id} (${typeDef(o.type, map.gameSet)?.label ?? o.type})`
    if (ids.has(o.id)) out.push(`Object id ${o.id} is used twice.`)
    ids.add(o.id)
    const t = typeDef(o.type, map.gameSet)
    if (!KINDS.includes(o.kind)) out.push(`${label} has an unknown kind.`)
    if (!t) out.push(`${label} has an unknown type.`)
    else if (t.kind !== o.kind) out.push(`${label} is a ${KIND_LABELS[t.kind]} type on a ${KIND_LABELS[o.kind] ?? o.kind}.`)
    if ((o.name ?? '').length > L.nameMax) out.push(`${label}: a name can be at most ${L.nameMax} characters.`)
    if ((o.note ?? '').length > L.noteMax) out.push(`${label}: a note can be at most ${L.noteMax} characters.`)
    if (o.at.length > L.runNumbersMax) out.push(`${label} covers too many separate pieces. Merge some.`)
    const limit = onEdges(o, map.gameSet) ? edgeCount(grid) : hexCount(grid)
    for (const i of decodeRuns(o.at)) {
      if (i < 0 || i >= limit) { out.push(`${label} reaches outside the map.`); break }
    }
    if (o.line && o.kind !== 'route') out.push(`${label}: only a Route has a line.`)
    if (o.ends && o.kind !== 'route') out.push(`${label}: only a Route has ends.`)
    if (o.ref && o.kind !== 'entity') out.push(`${label}: only an Entity can point at something.`)
    if (o.ref && t && t.kind === 'entity' && !t.ref) out.push(`${label}: ${t.label} doesn't point at anything.`)
    if (o.variant !== undefined && !variantIds(variantSetOf(o, map.gameSet)).includes(o.variant)) out.push(`${label}: "${o.variant}" isn't a variant of what it is made of.`)
    if (o.size !== undefined && (o.kind !== 'static' || !staticSizeDef(o.size))) out.push(`${label}: only a Static Object has a size, one of: ${STATIC_SIZES.map(s => s.label).join(', ')}.`)
    if (o.material !== undefined && !materialOf(gameSetOf(map.gameSet), o.material)) out.push(`${label} has an unknown material "${o.material}".`)
    const props = Object.entries(o.props ?? {})
    if (props.length > L.propsPerObject) out.push(`${label} has more than ${L.propsPerObject} properties.`)
    for (const [k, v] of props) {
      const def = propertyDef(k, map.gameSet)
      if (!def) { out.push(`${label} has an unknown property "${k}".`); continue }
      if (!propertyAllowed(def, o.type, map.gameSet)) { out.push(`${label}: only something that opens can have ${def.label}.`); continue }
      if (v === false && def.value.type === 'flag') continue
      checkValue(def.value, v, `${label} ${def.label}`, out, map)
    }
    for (const c of o.covers ?? []) if (!propertyDef(c, map.gameSet)) out.push(`${label} covers an unknown property "${c}".`)
    if ((o.links ?? []).length > L.linksPerObject) out.push(`${label} has too many links.`)
  }
  for (const o of map.objects) {
    if (o.on && !ids.has(o.on)) out.push(`${o.id} sits on ${o.on}, which isn't on this map.`)
    for (const l of o.links ?? []) if (!ids.has(l)) out.push(`${o.id} links to ${l}, which isn't on this map.`)
    out.push(...pairWarnings(map, o))
    const chain = chainOf(map, o.id)
    const last = chain[chain.length - 1]
    if (last.on && ids.has(last.on)) out.push(`${o.id} sits on itself through its layers.`)
    else if (chain.length > L.onDepth) out.push(`${o.id} is more than ${L.onDepth} layers deep.`)
  }
  const bytes = new TextEncoder().encode(JSON.stringify(map)).length
  if (bytes > L.itemBytesMax) out.push(`This map is too big to save (${Math.ceil(bytes / 1000)} KB of ${L.itemBytesMax / 1000} KB). Merge areas or remove objects.`)
  return [...new Set(out)]
}
