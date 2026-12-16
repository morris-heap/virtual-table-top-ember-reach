// The map editor's Simple mode (VTTER-120): brushes that create, extend and merge objects behind the scenes, an
// eraser that peels one layer at a time, plain words for what an object does now, and templates to start from.
// Pure. Both modes edit the same MapDoc, so nothing here stores anything Advanced mode can't show.

import mapData from '../../../data/map.json'
import templateData from '../../../data/map-templates.json'
import { DEFAULT_GAME_SET, difficultCost, gameSetOf, propertyDefOf, type PropertyDef } from './gameSets.ts'
import { DIRECTIONS, edgeBetween, edgeHexes, indexOf, neighbour, neighbours, ownedEdge, type Grid } from './hex.ts'
import {
  addObject, chainOf, effectiveProps, MAP_SCHEMA_VERSION, onEdges, paint, removeObject, typeDef,
  type MapDoc, type MapObject,
} from './mapModel.ts'
import { blockRect, rectShape, withShape } from './mapShape.ts'
import { decodeRuns, encodeRuns } from './runs.ts'

export interface Brush {
  id: string
  label: string
  /** The type it paints (data/map.json `types`). */
  type: string
  icon: string
  /** Put down with a tap, as well as painted with a drag (Start, Exit). */
  place?: boolean
}

export const BRUSHES = mapData.brushes as Brush[]
const PLAIN_WORDS = mapData.plainWords as Record<string, string>

export const brushOf = (id: string | null | undefined) => BRUSHES.find(b => b.id === id)

/** The Eraser's id in the palette: not a type, so not in data/map.json. */
export const ERASER = 'erase'

/** What the brush in hand does, in a line under the palette (none in hand: a drag pans). */
export function brushHint(id: string | null): string {
  if (id === null) return 'Pick a brush to paint. Drag to move the map; tap something to see what it does.'
  if (id === ERASER) return 'Drag to erase the top layer; start on a wall or door to erase it. Tap to select.'
  return brushOf(id)?.place
    ? 'Tap open ground to put one down, or drag to paint. Tap something else to select it. Two fingers pan and zoom.'
    : 'Drag to paint. Strokes that touch join up. Tap to select. Two fingers pan and zoom.'
}

/** True when a brush paints the edges between hexes (a wall, a door), so its strokes snap to edges. */
export function isEdgeBrush(b: Brush): boolean {
  const t = typeDef(b.type)
  return !!t && onEdges({ kind: t.kind, type: t.id, line: t.line })
}

type Doc = Pick<MapDoc, 'width' | 'height' | 'objects'>

/** The edge on side `d` (0 n … 5 nw) of hex `h`, or null where the map ends. */
function edgeOn(g: Grid, h: number, d: number): number | null {
  if (d < 3) return ownedEdge(g, h, d as 0 | 1 | 2)
  const n = neighbour(g, h, DIRECTIONS[d])
  return n === null ? null : ownedEdge(g, n, (d - 3) as 0 | 1 | 2)
}

/** The edges that share a corner with edge `e`: the ones beside it round each of its two hexes. */
export function touchingEdges(g: Grid, e: number): number[] {
  const { owner, d, other } = edgeHexes(g, e)
  const out = new Set<number>()
  const around = (h: number, side: number) => {
    for (const s of [(side + 5) % 6, (side + 1) % 6]) { const x = edgeOn(g, h, s); if (x !== null) out.add(x) }
  }
  around(owner, d)
  if (other !== null) around(other, d + 3)
  out.delete(e)
  return [...out]
}

/** The Enclosure a new object painted at hex `i` sits on: the highest one there, not of the brush's own type. */
function enclosureAt(doc: Doc, i: number, type: string): string | undefined {
  let best: MapObject | undefined
  let bestDepth = -1
  for (const o of doc.objects) {
    if (o.kind !== 'enclosure' || o.type === type || !decodeRuns(o.at).includes(i)) continue
    const d = chainOf(doc, o.id).length
    if (d >= bestDepth) { best = o; bestDepth = d }
  }
  return best?.id
}

/** What one stroke remembers between the indexes it touches: what it paints on, and the objects it made or grew. */
export interface StrokeState { on?: string; ids: string[] }

/**
 * Paint one hex (or edge, for an edge brush) with a brush. A stroke calls it once per index it touches, passing the
 * state it got back, so the map shows the stroke as it goes.
 *
 * It extends an object of the brush's type that the index touches (inside or beside it), on the same layer, and merges
 * every such object into the oldest. With none, it makes a new one with its type's defaults. An object with a drawn
 * shape is closed: it is never extended or merged, so its hexes and its shape never disagree (VTTER-216).
 */
export function brushStroke<M extends Doc>(doc: M, brush: Brush, index: number, state?: StrokeState): { map: M; id: string; state: StrokeState } {
  const t = typeDef(brush.type)
  if (!t) throw new Error(`Unknown map type "${brush.type}"`)
  const g: Grid = { width: doc.width, height: doc.height }
  const edge = isEdgeBrush(brush)
  const hexLike = !edge && t.kind !== 'portal'
  const st: StrokeState = state ?? { on: hexLike ? enclosureAt(doc, index, brush.type) : undefined, ids: [] }
  const near = new Set(edge ? [index, ...touchingEdges(g, index)] : [index, ...neighbours(g, index)])
  const candidates = doc.objects.filter(o =>
    o.type === brush.type && !o.shape && (st.ids.includes(o.id) || (o.on ?? undefined) === st.on) &&
    decodeRuns(o.at).some(i => near.has(i)))

  if (!candidates.length) {
    const r = addObject(doc, brush.type, { at: encodeRuns([index]), ...(st.on ? { on: st.on } : {}) })
    return { map: r.map, id: r.id, state: { ...st, ids: [...st.ids, r.id] } }
  }
  const [keep, ...rest] = candidates
  let map = paint(doc, keep.id, [index, ...rest.flatMap(o => decodeRuns(o.at))])
  if (rest.length) map = mergeInto(map, keep.id, rest.map(o => o.id))
  return { map, id: keep.id, state: { ...st, ids: [...new Set([...st.ids, keep.id])].filter(id => !rest.some(o => o.id === id)) } }
}

/** Fold objects into `keep`: what sat on them sits on it, links to them point at it, and they go. */
function mergeInto<M extends Doc>(map: M, keep: string, gone: string[]): M {
  const isGone = new Set(gone)
  const objects = map.objects
    .filter(o => !isGone.has(o.id))
    .map(o => {
      const on = o.on && isGone.has(o.on) ? keep : o.on
      const links = o.links ? [...new Set(o.links.map(l => (isGone.has(l) ? keep : l)))].filter(l => l !== o.id) : undefined
      if (on === o.on && links === undefined) return o
      const out = { ...o, ...(on ? { on } : {}), ...(links ? { links } : {}) }
      if (links && !links.length) delete out.links
      return out
    })
  return { ...map, objects }
}

/**
 * The object an eraser stroke takes from at a hex or edge: a token (a Start, a tree, a foe) first, then the highest
 * layer, then the later object.
 */
export function topObjectAt(doc: Doc, index: number, edge: boolean): MapObject | undefined {
  const here = doc.objects.filter(o => onEdges(o) === edge && decodeRuns(o.at).includes(index))
  if (edge) return here[here.length - 1]
  const token = (o: MapObject) => o.kind === 'static' || o.kind === 'entity' || typeDef(o.type)?.marker === true
  const rank = (o: MapObject) => (token(o) ? 1000 : 0) + chainOf(doc, o.id).length
  return here.reduce<MapObject | undefined>((best, o) => (!best || rank(o) >= rank(best) ? o : best), undefined)
}

/**
 * Erase one hex or edge. A stroke locks on to the object it started on (`lock`), so one drag peels one layer, never
 * every layer under it. An object left with nothing is removed. Erasing from a drawn shape drops the shape.
 */
export function eraseStroke<M extends Doc>(doc: M, index: number, edge: boolean, lock?: string): { map: M; id?: string } {
  const target = lock
    ? doc.objects.find(o => o.id === lock && onEdges(o) === edge && decodeRuns(o.at).includes(index))
    : topObjectAt(doc, index, edge)
  if (!target) return { map: doc, id: lock }
  const map = paint(doc, target.id, [index], true)
  const left = map.objects.find(o => o.id === target.id)!
  return { map: left.at.length ? map : removeObject(map, target.id), id: target.id }
}

/**
 * What a property does, in plain words: its `plainWords` sentence (the Difficult cost from data/core.json), else
 * "counts as …" for one that grants others, else its own help.
 */
export function plainWords(def: PropertyDef, gameSet?: string): string {
  const set = gameSetOf(gameSet)
  const words = def.effect && PLAIN_WORDS[def.effect]
  if (words) return words.replace('{difficultCost}', String(difficultCost(set)))
  const granted = def.grants?.map(n => propertyDefOf(set, n)?.label ?? n)
  return granted?.length ? `counts as ${granted.join(' and ')}` : def.help
}

/** A property's plain words as a sentence, for the property list in Simple mode. */
export function plainHelp(def: PropertyDef, gameSet?: string): string {
  const w = plainWords(def, gameSet)
  return w === def.help ? w : `${w.charAt(0).toUpperCase()}${w.slice(1)}.`
}

/** What an object does now ("Difficult: costs 2 to enter"), for the properties that act now. */
export function actsNow(o: MapObject, gameSet?: string): string[] {
  const set = gameSetOf(gameSet)
  return Object.keys(effectiveProps(o, gameSet))
    .map(name => propertyDefOf(set, name))
    .filter((def): def is PropertyDef => def?.acts === 'now')
    .map(def => `${def.label}: ${plainWords(def, gameSet)}`)
}

// --- Templates (data/map-templates.json) ---

type Cell = [number, number]
/** The edge between two neighbouring hexes, [column, row, column, row]. */
type Side = [number, number, number, number]

/** One object of a template, written in columns and rows so the file stays readable. */
export interface TemplateObject {
  /** A name other objects use for `on`. */
  key?: string
  type: string
  name?: string
  on?: string
  /** An area: a block of hexes [column, row, columns, rows], stored as a drawn rectangle. */
  block?: [number, number, number, number]
  /** Single hexes [column, row]. */
  hexes?: Cell[]
  /** Walls round a block [column, row, columns, rows], leaving open the edges in `open`. */
  around?: [number, number, number, number]
  open?: Side[]
  /** Single edges, each between two neighbouring hexes. */
  edges?: Side[]
  props?: MapObject['props']
  gmOnly?: boolean
  note?: string
}

export interface Template {
  id: string
  label: string
  size: string
  width: number
  height: number
  objects: TemplateObject[]
}

export const TEMPLATES = templateData.templates as Template[]

const sideEdge = (g: Grid, [c1, r1, c2, r2]: Side) => edgeBetween(g, indexOf(g, c1, r1), indexOf(g, c2, r2))

/** The edges between a block of hexes and the hexes outside it. */
function blockEdges(g: Grid, [c0, r0, w, h]: [number, number, number, number]): number[] {
  const inside = new Set<number>()
  for (let c = c0; c < c0 + w; c++) for (let r = r0; r < r0 + h; r++) inside.add(indexOf(g, c, r))
  const out: number[] = []
  for (const i of inside) {
    for (let d = 0; d < 6; d++) {
      const n = neighbour(g, i, DIRECTIONS[d])
      if (n !== null && inside.has(n)) continue
      const e = edgeOn(g, i, d)
      if (e !== null) out.push(e)
    }
  }
  return out
}

/** A new map from a template: its own size, its objects built from blocks, hexes and edges. */
export function templateMap(id: string, name: string, gameSet = DEFAULT_GAME_SET): Omit<MapDoc, 'id' | 'updatedAt'> {
  const tpl = TEMPLATES.find(t => t.id === id)
  if (!tpl) throw new Error(`Unknown map template "${id}"`)
  const g: Grid = { width: tpl.width, height: tpl.height }
  let map: Omit<MapDoc, 'id' | 'updatedAt'> = { schemaVersion: MAP_SCHEMA_VERSION, gameSet, name, size: tpl.size, width: g.width, height: g.height, objects: [] }
  const keys = new Map<string, string>()
  for (const t of tpl.objects) {
    const on = t.on ? keys.get(t.on) : undefined
    const r = addObject(map, t.type, {
      ...(t.name ? { name: t.name } : {}), ...(on ? { on } : {}), ...(t.props ? { props: t.props } : {}),
      ...(t.gmOnly ? { gmOnly: true } : {}), ...(t.note ? { note: t.note } : {}),
    })
    let o = r.map.objects.find(x => x.id === r.id)!
    if (t.block) {
      o = withShape(g, o, rectShape(blockRect(...t.block)))
    } else {
      const open = new Set((t.open ?? []).map(s => sideEdge(g, s)))
      const at = [
        ...(t.hexes ?? []).map(([c, r]) => indexOf(g, c, r)),
        ...(t.around ? blockEdges(g, t.around).filter(e => !open.has(e)) : []),
        ...(t.edges ?? []).map(s => sideEdge(g, s)).filter((e): e is number => e !== null),
      ]
      o = { ...o, at: encodeRuns(at) }
    }
    map = { ...r.map, objects: r.map.objects.map(x => (x.id === r.id ? o : x)) }
    if (t.key) keys.set(t.key, r.id)
  }
  return map
}
