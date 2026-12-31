// A map (VTTER-74): the layered map object model (docs/map-model/, ADR 0011) and its validation.
// Every kind is checked against data/map.json, every type, material and property against the map's GameSet, and every
// object is rebuilt field by field, so nothing the client invents reaches the table. The app repeats these
// checks (app/src/engine/mapModel.ts).
import mapData from '../../data/map.json'
import materialData from '../../data/materials.json'
import { migrateFoeRef } from './migrate.ts'
import { findGameSet, gameSetOf, hasMaterial, propertyOf, refFields, typeOf, type GameSet, type ValueSpec } from './gameset.ts'
import { boundsOn, scaleProblem, type MapScale } from '../../app/src/engine/mapUnits.ts'
import { fail, int, list, obj, oneOf, text } from './sheet.ts'

const L = mapData.limits
const KINDS = mapData.kinds
const SCHEMA_VERSION = mapData.schemaVersion

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

const SIZES = new Map(mapData.sizes.map(s => [s.id, s]))
const STATIC_SIZES = mapData.staticSizes.map(s => s.id)
/** Every variant id of each variant set (VTTER-207). */
const VARIANTS = new Map(Object.entries(mapData.variants as Record<string, { groups: { ids: string[] }[] }>)
  .map(([id, set]) => [id, set.groups.flatMap(g => g.ids)]))
/** The variant set each shipped material gives (stone: rock, wood: tree), from data/materials.json. */
const MATERIAL_VARIANTS = new Map((materialData.materials as { id: string; variants?: string }[])
  .filter(m => m.variants).map(m => [m.id, m.variants!]))

export type PropScalar = boolean | number | string
export type PropValue = PropScalar | { [k: string]: PropScalar }

export interface MapObject {
  id: string
  kind: string
  type: string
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
  /** What an Entity is, under the field its type names. */
  ref?: Record<string, string>
  /** Which one it is, from its type's variant set (an oak, a deer). Looks only (VTTER-207). */
  variant?: string
  /** A Static Object's size, which set its footprint (VTTER-207). */
  size?: string
  /** The shapes it is drawn as, in hex units (VTTER-216, VTTER-269, ADR 0016). `at` is worked out from them by the app. */
  shapes?: Shape[]
}

/** A drawn shape (VTTER-216). The app's copy is `Shape` in app/src/engine/mapModel.ts. */
export type Shape =
  | { t: 'rect'; x: number; y: number; w: number; h: number }
  | { t: 'ellipse'; cx: number; cy: number; rx: number; ry: number }
  | { t: 'poly'; pts: number[] }
  | { t: 'line'; parts: number[][] }

export interface MapDraft {
  schemaVersion: number
  gameSet: string
  name: string
  size: string
  width: number
  height: number
  objects: MapObject[]
  /** The unit its measured values are in, and how much of it one hex covers (VTTER-273). Left out of a save, the stored ones stay. */
  unit?: string
  scale?: number
  /** The author's Mythos it belongs to (VTTER-340), or null. Left out of a save, the stored one stays. For the author alone. */
  mythosId?: string | null
}

export interface MapRecord extends MapDraft {
  id: string
  createdAt: string
  updatedAt: string
}

export type MapSummary = Pick<MapRecord, 'id' | 'name' | 'size' | 'width' | 'height' | 'updatedAt' | 'gameSet' | 'mythosId'>

/** An adventure of the author's with a scene that shows a map (VTTER-340). */
export interface MapUse { id: string; title: string }

export const MAPS_PER_USER = L.mapsPerUser

const OBJECT_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,23}$/

/** What sort each shape is (an area or a wall line), and the kinds that may carry each sort (VTTER-216). */
const SHAPES = mapData.shapes as Record<string, string>
const SHAPE_KINDS = mapData.shapeKinds as Record<string, string[]>
const SHAPE_FIELDS: Record<string, string[]> = { rect: ['t', 'x', 'y', 'w', 'h'], ellipse: ['t', 'cx', 'cy', 'rx', 'ry'], poly: ['t', 'pts'], line: ['t', 'parts'] }

/**
 * A drawn shape, rebuilt field by field (VTTER-216): a known sort, on a kind that may carry it, every number finite and
 * inside the map's frame (`frame`, in hex units), at most `max` points, and no other fields. Rounded to 0.01.
 * The app works out `at` from it; the API checks `at` on its own, and the rules read only `at`.
 */
function shapeOf(v: unknown, where: string, carrier: string, frame: { width: number; height: number }, max: number): Shape {
  const s = obj(v, where)
  const t = oneOf(s.t, `${where}.t`, Object.keys(SHAPES), '') || fail(`${where}.t is required`)
  if (!(SHAPE_KINDS[SHAPES[t]] ?? []).includes(carrier)) fail(`${where}: a ${t} shape doesn't go on this object`)
  for (const k of Object.keys(s)) if (!SHAPE_FIELDS[t].includes(k)) fail(`${where} has an unknown field "${k}"`)
  const num = (x: unknown, field: string, hi: number, positive = false) => {
    if (typeof x !== 'number' || !Number.isFinite(x) || x < 0 || x > hi || (positive && x <= 0)) {
      fail(`${field} must be a number ${positive ? 'above' : 'from'} 0 to ${Math.floor(hi * 100) / 100}`)
    }
    return Math.round(x * 100) / 100
  }
  const { width: W, height: H } = frame
  const points = (raw: unknown, field: string, min: number, budget: number) => {
    const xs = list(raw, field, 2 * budget)
    if (xs.length % 2 || xs.length < 2 * min) fail(`${field} must be at least ${min} points, as x, y pairs`)
    return xs.map((x, k) => num(x, `${field}[${k}]`, k % 2 ? H : W))
  }
  switch (t) {
    case 'rect': {
      const out: Shape = { t, x: num(s.x, `${where}.x`, W), y: num(s.y, `${where}.y`, H), w: num(s.w, `${where}.w`, W, true), h: num(s.h, `${where}.h`, H, true) }
      if (out.x + out.w > W + 0.01 || out.y + out.h > H + 0.01) fail(`${where} reaches outside the map`)
      return out
    }
    case 'ellipse':
      return { t, cx: num(s.cx, `${where}.cx`, W), cy: num(s.cy, `${where}.cy`, H), rx: num(s.rx, `${where}.rx`, W, true), ry: num(s.ry, `${where}.ry`, H, true) }
    case 'poly':
      return { t, pts: points(s.pts, `${where}.pts`, 3, max) }
    default: {
      const parts = list(s.parts, `${where}.parts`, max)
      if (!parts.length) fail(`${where}.parts must have at least one piece`)
      let left = max
      return {
        t: 'line',
        parts: parts.map((part, k) => {
          const pts = points(part, `${where}.parts[${k}]`, 2, left)
          left -= pts.length / 2
          return pts
        }),
      }
    }
  }
}

/** How many points a shape is stored with, counted as the app does: a rectangle or an ellipse is 2. */
function pointsOf(s: Shape): number {
  if (s.t === 'poly') return s.pts.length / 2
  return s.t === 'line' ? s.parts.reduce((n, p) => n + p.length / 2, 0) : 2
}

/** A layer's drawn shapes (VTTER-269), each checked by `shapeOf`, with at most `shapePointsMax` points between them. */
function shapesOf(v: unknown, where: string, carrier: string, frame: { width: number; height: number }): Shape[] {
  let left = L.shapePointsMax
  // Every shape has at least 2 points, so this many is already too many.
  return list(v, where, Math.floor(left / 2)).map((raw, k) => {
    const s = shapeOf(raw, `${where}[${k}]`, carrier, frame, left)
    left -= pointsOf(s)
    if (left < 0) fail(`${where} can have at most ${L.shapePointsMax} points in all`)
    return s
  })
}

/** A map saved by a newer app is refused, never half-read (data-model.md, "Versioning"). */
export function migrateMap<T extends { schemaVersion?: number }>(raw: T): T & { schemaVersion: number } {
  const v = raw.schemaVersion ?? 1
  if (!Number.isInteger(v) || v < 1) fail('schemaVersion must be a whole number from 1')
  if (v > SCHEMA_VERSION) fail('This map was saved by a newer version of the app. Update the app to open it.')
  // v1 → v2: maps made before GameSets are Emberreach's.
  const out = v < 2 ? { ...raw, gameSet: mapData.defaultGameSet, schemaVersion: SCHEMA_VERSION } : { ...raw, schemaVersion: SCHEMA_VERSION }
  const { objects } = out as { objects?: unknown }
  const { gameSet } = out as { gameSet?: unknown }
  return Array.isArray(objects) ? { ...out, objects: objects.map(o => toCurrentKind(v < 3 ? toShapes(o) : o, gameSet)) } : out
}

/** v2 → v3 (VTTER-269): an object's one `shape` is the first of its `shapes`. */
function toShapes(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw
  const { shape, ...rest } = raw as { shape?: unknown }
  return shape === undefined ? rest : { ...rest, shapes: [shape] }
}

/**
 * Start and Exit were Static Objects before VTTER-127. They are Portals now. A material on a kind that doesn't pick
 * one (a Surface, an Entity) is dropped.
 */
function toCurrentKind(raw: unknown, gameSet: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw
  const o = { ...(raw as { type?: unknown; kind?: unknown; material?: unknown }) }
  const set = typeof gameSet === 'string' ? findGameSet(gameSet) : undefined
  const type = set && typeof o.type === 'string' ? typeOf(set, o.type) : undefined
  if (type?.marker && o.kind === 'static') o.kind = type.kind
  if (typeof o.kind === 'string' && !mapData.materialKinds.includes(o.kind)) delete o.material
  // An Entity keeps pointing at a foe its GameSet renamed (VTTER-200).
  return migrateFoeRef(o, gameSet)
}

/** An https link with no sign-in in it (VTTER-290). The app's copy is in app/src/engine/mapModel.ts. */
function isAudioLink(v: string): boolean {
  if (!URL.canParse(v)) return false
  const url = new URL(v)
  return url.protocol === 'https:' && !url.username && !url.password
}

/** What a measured value is checked against: its GameSet's units and the map's own. */
interface Measuring { units: GameSet['units']; map: Partial<MapScale> }

function value(spec: ValueSpec, v: unknown, where: string, on: Measuring): PropValue {
  switch (spec.type) {
    case 'flag':
      if (typeof v !== 'boolean') fail(`${where} must be true or false`)
      return v
    case 'number':
      if (spec.measured) {
        const { min, max } = boundsOn(on.units, spec, on.map)
        if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) fail(`${where} must be a number from ${min} to ${max}`)
        return v
      }
      return int(v, where, spec.min ?? 0, spec.max ?? 1000)
    case 'text':
      if (typeof v !== 'string') fail(`${where} must be a string`)
      return text(v, where, { max: spec.max ?? L.textMax })
    case 'audio': {
      if (typeof v !== 'string') fail(`${where} must be a string`)
      const link = text(v, where, { max: spec.max ?? L.textMax })
      // Blank is a link not filled in yet.
      if (link && !isAudioLink(link)) fail(`${where} must be a link to an audio file, starting with https://`)
      return link
    }
    case 'enum':
      return oneOf(v, where, spec.options ?? [], '') || fail(`${where} must be one of: ${(spec.options ?? []).join(', ')}`)
    case 'object': {
      const o = obj(v, where)
      const out: Record<string, PropScalar> = {}
      for (const [k, x] of Object.entries(o)) {
        const field = spec.fields?.[k]
        if (field) out[k] = value(field, x, `${where}.${k}`, on) as PropScalar
        else if (spec.grants?.includes(k)) out[k] = value({ type: 'flag' }, x, `${where}.${k}`, on) as PropScalar
        else fail(`${where} has an unknown field "${k}"`)
      }
      return out
    }
    default:
      return fail(`${where} has an unsupported value`)
  }
}

/** Runs `[start, length, …]`, every index inside `[0, limit)`. */
function runs(v: unknown, where: string, limit: number): number[] {
  const r = list(v, where, L.runNumbersMax)
  if (r.length % 2) fail(`${where} must be pairs of start and length`)
  for (let k = 0; k < r.length; k += 2) {
    const start = r[k]
    const len = r[k + 1]
    if (!Number.isInteger(start) || !Number.isInteger(len) || (start as number) < 0 || (len as number) < 1 || (start as number) + (len as number) > limit) {
      fail(`${where} reaches outside the map`)
    }
  }
  return r as number[]
}

function objectOf(raw: unknown, i: number, grid: { width: number; height: number }, gameSet: GameSet, scale: Partial<MapScale>): MapObject {
  const hexes = grid.width * grid.height
  const where = `objects[${i}]`
  const o = obj(raw, where)
  if (typeof o.id !== 'string' || !OBJECT_ID.test(o.id)) fail(`${where}.id must be a short id like "o1"`)
  const kind = oneOf(o.kind, `${where}.kind`, KINDS, '')
  if (!kind) fail(`${where}.kind is required`)
  const type = (typeof o.type === 'string' ? typeOf(gameSet, o.type) : undefined) ?? fail(`${where}.type is not a known map type`)
  if (type.kind !== kind) fail(`${where}.type "${type.id}" is a ${type.kind} type, not ${kind}`)

  const out: MapObject = { id: o.id, kind, type: type.id, at: [] }
  if (o.material !== undefined) {
    if (typeof o.material !== 'string' || !hasMaterial(gameSet, o.material)) fail(`${where}.material is not a known material`)
    // The type's own material is never stored, so it follows the type.
    if (o.material !== type.material) out.material = o.material
  }
  if (o.line !== undefined) {
    if (kind !== 'route') fail(`${where}.line is only for a Route`)
    out.line = oneOf(o.line, `${where}.line`, ['fill', 'edge'], 'fill') as 'fill' | 'edge'
  } else if (kind === 'route') out.line = (type.line ?? 'fill') as 'fill' | 'edge'
  const edges = kind === 'route' ? out.line === 'edge' : kind === 'portal' && type.placement !== 'hex'
  out.at = runs(o.at, `${where}.at`, edges ? 3 * hexes : hexes)

  if (o.ends !== undefined) {
    if (kind !== 'route') fail(`${where}.ends is only for a Route`)
    const e = list(o.ends, `${where}.ends`, 2)
    if (e.length !== 2) fail(`${where}.ends must be two hexes`)
    out.ends = [int(e[0], `${where}.ends`, 0, hexes - 1), int(e[1], `${where}.ends`, 0, hexes - 1)]
  }
  if (o.name !== undefined && o.name !== '') out.name = text(o.name, `${where}.name`, { max: L.nameMax })
  if (o.note !== undefined && o.note !== '') out.note = text(o.note, `${where}.note`, { max: L.noteMax })
  if (o.on !== undefined) {
    if (typeof o.on !== 'string' || !OBJECT_ID.test(o.on)) fail(`${where}.on must be an object id`)
    out.on = o.on
  }
  if (o.links !== undefined) {
    out.links = list(o.links, `${where}.links`, L.linksPerObject).map((l, k) => {
      if (typeof l !== 'string' || !OBJECT_ID.test(l)) fail(`${where}.links[${k}] must be an object id`)
      return l
    })
  }
  if (o.covers !== undefined) {
    out.covers = list(o.covers, `${where}.covers`, L.propsPerObject).map((c, k) => {
      if (typeof c !== 'string' || !propertyOf(gameSet, c)) fail(`${where}.covers[${k}] is not a known property`)
      return c
    })
  }
  if (o.z !== undefined) out.z = int(o.z, `${where}.z`, -20, 20)
  if (o.gmOnly !== undefined) {
    if (typeof o.gmOnly !== 'boolean') fail(`${where}.gmOnly must be true or false`)
    if (o.gmOnly) out.gmOnly = true
  }
  if (o.props !== undefined) {
    const props = obj(o.props, `${where}.props`)
    const names = Object.keys(props)
    if (names.length > L.propsPerObject) fail(`${where} can have at most ${L.propsPerObject} properties`)
    out.props = {}
    for (const name of names) {
      const def = propertyOf(gameSet, name)
      if (!def) fail(`${where}.props.${name} is not a known property`)
      // `open` (a starting state) only goes on a type that opens, VTTER-129.
      if (def.requires === 'opens' && !type.opens) fail(`${where}.props.${name} only goes on something that opens`)
      const v = props[name]
      // `false` turns off a flag the type gives by default.
      out.props[name] = v === false && def.value.type === 'flag' ? false : value(def.value, v, `${where}.props.${name}`, { units: gameSet.units, map: scale })
    }
  }
  if (o.variant !== undefined && o.variant !== '') {
    // A variant follows what the object is made of (a stone altar: marble), or its type's own list (VTTER-207).
    const madeOf = out.material ?? type.material ?? 'none'
    const set = type.variants ?? MATERIAL_VARIANTS.get(madeOf)
    const ids = set ? VARIANTS.get(set) : undefined
    if (!ids) fail(`${where}.variant is only for something made of a material with variants`)
    if (typeof o.variant !== 'string' || !ids.includes(o.variant)) fail(`${where}.variant is not a known ${set} variant`)
    out.variant = o.variant
  }
  if (o.size !== undefined && o.size !== '') {
    if (kind !== 'static') fail(`${where}.size is only for a Static Object`)
    out.size = oneOf(o.size, `${where}.size`, STATIC_SIZES, '') || fail(`${where}.size must be one of: ${STATIC_SIZES.join(', ')}`)
  }
  if (o.ref !== undefined) {
    if (kind !== 'entity') fail(`${where}.ref is only for an Entity`)
    if (!type.ref) fail(`${where}.ref is only for an Entity that points at something`)
    const ref = obj(o.ref, `${where}.ref`)
    // Any field this GameSet's Entities use: changing an Entity's type keeps what it named before.
    const named = [...refFields(gameSet)].filter(f => Object.hasOwn(ref, f) && ref[f] !== undefined)
    out.ref = Object.fromEntries(named.map(f => [f, text(ref[f], `${where}.ref.${f}`, { max: L.nameMax })]))
  }
  if (o.shapes !== undefined) {
    // The art frame in hex units, as the app's gridPixels(g, 1): every shape stays inside it.
    const frame = { width: 1.5 * grid.width + 0.5, height: Math.sqrt(3) * (grid.height + 0.5) }
    const shapes = shapesOf(o.shapes, `${where}.shapes`, kind === 'route' ? `route:${out.line}` : kind, frame)
    // Never stored empty: an object with no shapes is drawn from its hexes.
    if (shapes.length) out.shapes = shapes
  }
  return out
}

/** Validate a map from the client. Throws ValidationError with a message the author can act on. */
export function parseMap(body: unknown): MapDraft {
  const b = migrateMap(obj(body, 'map') as { schemaVersion?: number } & Record<string, unknown>)
  const size = oneOf(b.size, 'size', mapData.allowedSizes, '')
  if (!size) fail(`size must be one of: ${mapData.allowedSizes.join(', ')}`)
  const max = SIZES.get(size)!.max
  const width = int(b.width, 'width', mapData.minSide, max)
  const height = int(b.height, 'height', mapData.minSide, max)
  const name = text(b.name, 'name', { min: 1, max: L.nameMax })
  const gameSet = (typeof b.gameSet === 'string' ? findGameSet(b.gameSet) : undefined) ?? fail('gameSet is not a known game')

  const badScale = scaleProblem(gameSet.units, { unit: b.unit, scale: b.scale })
  if (badScale) fail(badScale)
  const scale: Partial<MapScale> = b.unit === undefined ? {} : { unit: b.unit as string, scale: b.scale as number }

  const objects = list(b.objects, 'objects', L.objects).map((o, i) => objectOf(o, i, { width, height }, gameSet, scale))
  const byId = new Map<string, MapObject>()
  for (const o of objects) {
    if (byId.has(o.id)) fail(`Object id "${o.id}" is used twice`)
    byId.set(o.id, o)
  }
  for (const o of objects) {
    if (o.on !== undefined && !byId.has(o.on)) fail(`${o.id} sits on "${o.on}", which isn't on this map`)
    for (const l of o.links ?? []) if (!byId.has(l)) fail(`${o.id} links to "${l}", which isn't on this map`)
    // A paired portal leads to at most one other of its own type (VTTER-207). The editor warns until both sides link.
    if (typeOf(gameSet, o.type)?.pairs) {
      if ((o.links ?? []).length > 1) fail(`${o.id} can lead to only one other portal`)
      for (const l of o.links ?? []) if (byId.get(l)!.type !== o.type || l === o.id) fail(`${o.id} can only lead to another ${o.type}`)
    }
    // Walk the `on` chain: no loops, and no deeper than the limit.
    const seen = new Set<string>()
    let cur: MapObject | undefined = o
    while (cur) {
      if (seen.has(cur.id)) fail(`${o.id} sits on itself through its layers`)
      seen.add(cur.id)
      if (seen.size > L.onDepth) fail(`${o.id} is more than ${L.onDepth} layers deep`)
      cur = cur.on ? byId.get(cur.on) : undefined
    }
  }

  const draft: MapDraft = { schemaVersion: SCHEMA_VERSION, gameSet: gameSet.id, name, size, width, height, ...scale, objects }
  if (b.mythosId === null) draft.mythosId = null
  else if (b.mythosId !== undefined) {
    if (typeof b.mythosId !== 'string' || !UUID.test(b.mythosId.toLowerCase())) fail('mythosId must be a UUID or null')
    draft.mythosId = b.mythosId.toLowerCase()
  }
  const bytes = new TextEncoder().encode(JSON.stringify(draft)).length
  if (bytes > L.itemBytesMax) {
    fail(`This map is too big to save (${Math.ceil(bytes / 1000)} KB of ${L.itemBytesMax / 1000} KB). Merge areas or remove objects.`)
  }
  return draft
}

/** Whether a kind of value is an audio link, or a group with one in it. */
const hasAudio = (spec?: ValueSpec): boolean =>
  spec?.type === 'audio' || Object.values(spec?.fields ?? {}).some(hasAudio)

/** True when an object carries Hidden (a `secret` property), set on it or given by its type. No material may give one. */
function isHiddenProp(o: MapObject, gameSet: GameSet): boolean {
  const props: Record<string, unknown> = { ...typeOf(gameSet, o.type)?.props, ...o.props }
  return Object.entries(props).some(([name, v]) => v !== false && propertyOf(gameSet, name)?.effect === 'secret')
}

/**
 * What a player in a Game receives (ADR 0011 §4, data-model.md "What each reader receives"). Built in the
 * API so a hidden object never reaches the client. Removes:
 * - every GM-only object, and everything layered on one (a secret room's floor would give the room away);
 * - every Hidden object (its own `hidden`, or its type's, such as a trap or a secret door), and everything on one:
 *   Hidden is GM-only until spotted (properties.md), and spotting is table state (VTTER-87), so for now it stays out;
 * - every object whose type its GameSet doesn't have: what it hides or whether it fights can't be read, so it stays
 *   out rather than leak (VTTER-141);
 * - every Entity that can fight (its type says which can't, `combat: false`), because those are shown only where the
 *   party can see them now, and sight is fog of war (VTTER-111). One that can't stays: a deer gives nothing away
 *   (VTTER-207, decision 2026-12-15). With fog of war it is filtered by sight like everything else;
 * - every `note`;
 * - the Mythos the map belongs to (VTTER-340), which is the author's own filing;
 * - every property that is an audio link: a player receives one only once the GM plays it (VTTER-283), which isn't
 *   built, and a file's name can give a scene away (VTTER-290).
 * Links to removed objects are dropped. No remaining object sits on a removed one, because a removed
 * object takes everything layered on it with it.
 * `GET /games/:id/stage/map` serves it to every member but the GM (VTTER-222).
 */
export function playerViewOfMap<T extends MapDraft>(map: T): T {
  const byId = new Map(map.objects.map(o => [o.id, o]))
  const gameSet = gameSetOf(map.gameSet)
  const hidden = new Set<string>()
  const isHidden = (o: MapObject): boolean => {
    const seen = new Set<string>()
    let cur: MapObject | undefined = o
    while (cur && !seen.has(cur.id)) {
      const type = typeOf(gameSet, cur.type)
      if (!type || cur.gmOnly || (cur.kind === 'entity' && type.combat !== false) || isHiddenProp(cur, gameSet)) return true
      seen.add(cur.id)
      cur = cur.on ? byId.get(cur.on) : undefined
    }
    return false
  }
  for (const o of map.objects) if (isHidden(o)) hidden.add(o.id)
  const objects = map.objects
    .filter(o => !hidden.has(o.id))
    .map(o => {
      const { note: _note, gmOnly: _gm, ref: _ref, ...rest } = o
      const links = rest.links?.filter(l => !hidden.has(l))
      const out: MapObject = { ...rest }
      if (links) out.links = links
      if (!links?.length) delete out.links
      if (out.props) {
        out.props = Object.fromEntries(Object.entries(out.props).filter(([name]) => !hasAudio(propertyOf(gameSet, name)?.value))
          // That it is locked shows on the map; what its lock asks for is only for the GM (VTTER-209).
          .map(([name, v]) => [name, propertyOf(gameSet, name)?.effect === 'lock' && v !== false ? true : v]))
        if (!Object.keys(out.props).length) delete out.props
      }
      return out
    })
  const { mythosId: _mythos, ...shown } = map
  return { ...shown, objects } as T
}
