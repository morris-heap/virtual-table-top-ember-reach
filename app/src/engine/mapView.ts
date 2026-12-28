// The map editor's view: pan and zoom, which hexes are on screen, and what each hex looks like. Pure, so the
// canvas component only draws. A 100×100 map is 10,000 hexes; only the visible ones are ever drawn.

import { distance, gridPixels, hexCenter, hexCorners, hexCount, indexOf, type Grid } from './hex.ts'
import { effectiveProps, onEdges, propertyDef, staticSizeDef, typeDef, type GameSetId, type MapDoc, type MapObject } from './mapModel.ts'
import { decodeRuns } from './runs.ts'

/** Hex circumradius in screen pixels, and where the map's top-left corner sits on screen. */
export interface View { size: number; x: number; y: number }

export const MIN_HEX = 4
export const MAX_HEX = 64

const clampSize = (s: number) => Math.min(MAX_HEX, Math.max(MIN_HEX, s))

/**
 * The whole map in a `width × height` box, centred. Never smaller than MIN_HEX, so a Large map on a phone pans, unless
 * `whole`: a still picture can't be panned, so it shows all of it however small (VTTER-340).
 */
export function fitView(g: Grid, width: number, height: number, whole = false): View {
  const unit = gridPixels(g, 1)
  const fit = Math.min(width / unit.width, height / unit.height) * 0.96
  const size = whole ? Math.min(MAX_HEX, fit) : clampSize(fit)
  const px = gridPixels(g, size)
  return { size, x: (width - px.width) / 2, y: (height - px.height) / 2 }
}

/**
 * The grid's lines on screen, each edge once. They come from the map's size and nothing drawn on it, so a grid can never tell a
 * player that something is hidden (VTTER-346).
 */
export function gridLines(g: Grid, v: View, r: ReturnType<typeof visibleRange>): (readonly [number, number])[][] {
  const lines: (readonly [number, number])[][] = []
  for (let row = r.row0; row <= r.row1; row++) {
    for (let col = r.col0; col <= r.col1; col++) {
      const { x, y } = hexCenter(g, indexOf(g, col, row), v.size)
      const pts = hexCorners(x + v.x, y + v.y, v.size)
      // Half of each hex is enough inside: the hexes around it draw the other half.
      const rim = row === r.row0 || row === r.row1 || col === r.col0 || col === r.col1
      lines.push(rim ? [...pts, pts[0]] : pts.slice(0, 4))
    }
  }
  return lines
}

/** Zoom by `factor`, keeping the point (px, py) on screen fixed. */
export function zoomAt(v: View, factor: number, px: number, py: number): View {
  const size = clampSize(v.size * factor)
  const k = size / v.size
  return { size, x: px - (px - v.x) * k, y: py - (py - v.y) * k }
}

export const panBy = (v: View, dx: number, dy: number): View => ({ ...v, x: v.x + dx, y: v.y + dy })

type Point = { x: number; y: number }

/** Moves the view as little as it takes for these points, in the map's own pixels at its size, to be on screen with some room to spare. */
export function keepIn(v: View, points: Point[], width: number, height: number): View {
  const shift = (at: number[], room: number) => {
    const spare = Math.max(v.size * 1.2, 32)
    const lo = Math.min(...at) - spare
    const hi = Math.max(...at) + spare
    // The last point, whoever is picked, wins where they don't all fit.
    if (hi - lo > room) return room / 2 - at.at(-1)!
    return lo < 0 ? -lo : hi > room ? room - hi : 0
  }
  if (!points.length) return v
  const dx = shift(points.map(p => p.x + v.x), width)
  const dy = shift(points.map(p => p.y + v.y), height)
  return dx || dy ? panBy(v, dx, dy) : v
}

/** The biggest a hex is made to bring some of them close. A person may still zoom in further. */
const CLOSE_HEX = 36

/** Zooms in until these hexes fill the screen between `top` and `bottom`, so what is being placed on them is easy to see (VTTER-372). Never zooms out. */
export function closeUp(v: View, g: Grid, hexes: number[], width: number, top: number, bottom: number): View {
  if (!hexes.length || bottom <= top) return v
  const at = hexes.map(h => hexCenter(g, h, 1))
  const [x0, x1] = [Math.min(...at.map(p => p.x)) - 1, Math.max(...at.map(p => p.x)) + 1]
  const [y0, y1] = [Math.min(...at.map(p => p.y)) - 1, Math.max(...at.map(p => p.y)) + 1]
  const size = clampSize(Math.min(CLOSE_HEX, width / (x1 - x0), (bottom - top) / (y1 - y0)))
  if (size <= v.size) return keepIn(v, hexes.map(h => hexCenter(g, h, v.size)), width, bottom)
  return { size, x: width / 2 - ((x0 + x1) / 2) * size, y: (top + bottom) / 2 - ((y0 + y1) / 2) * size }
}

/**
 * One step of a two-finger pinch: one finger moved from `from` to `to` while the other stayed at `other`.
 * Fingers apart zooms in, fingers together zooms out, about the point between them, and the map follows the
 * midpoint (which moves half as far as the finger). Takes plain numbers so the factor is fixed when the finger
 * moves, never read later from mutable gesture state (VTTER-123: that read made the pinch run backwards).
 */
export function pinchStep(v: View, from: Point, to: Point, other: Point): View {
  const before = Math.hypot(from.x - other.x, from.y - other.y)
  const after = Math.hypot(to.x - other.x, to.y - other.y)
  const factor = before > 0 ? after / before : 1
  return zoomAt(panBy(v, (to.x - from.x) / 2, (to.y - from.y) / 2), factor, (to.x + other.x) / 2, (to.y + other.y) / 2)
}

/** The columns and rows with any part on screen (inclusive), clamped to the grid. Empty when the map is off screen. */
export function visibleRange(g: Grid, v: View, width: number, height: number) {
  const h = Math.sqrt(3) * v.size
  const col0 = Math.max(0, Math.floor((-v.x - 2 * v.size) / (1.5 * v.size)))
  const col1 = Math.min(g.width - 1, Math.ceil((width - v.x) / (1.5 * v.size)))
  const row0 = Math.max(0, Math.floor((-v.y - h) / h))
  const row1 = Math.min(g.height - 1, Math.ceil((height - v.y) / h))
  return { col0, col1, row0, row1 }
}

/** How a hex is filled. The textures are FILL_TEXTURE in mapArt.ts. */
export type Fill = 'floor' | 'rock' | 'rough' | 'water' | 'fire' | 'forest' | 'mud' | 'snow' | 'road' | 'inside' | 'deck'

const FILLS: readonly Fill[] = ['floor', 'rock', 'rough', 'water', 'fire', 'forest', 'mud', 'snow', 'road', 'inside', 'deck']
const asFill = (id: string | undefined) => FILLS.find(f => f === id)

/** What an object's GameSet says it is filled with: what can't be entered, then its type, its properties and its kind. */
export function fillOf(o: MapObject, gameSet: GameSetId): Fill {
  const defs = Object.entries(effectiveProps(o, gameSet)).map(([name, value]) => ({ value, def: propertyDef(name, gameSet) }))
  if (defs.some(p => p.def?.effect === 'blocks-entry' && p.value === true)) return 'rock'
  const own = asFill(typeDef(o.type, gameSet)?.fill) ?? asFill(defs.find(p => p.def?.fill)?.def?.fill)
  if (own) return own
  if (defs.some(p => p.def?.effect === 'enter-cost' && p.value === true)) return 'rough'
  if (o.kind === 'route') return 'road'
  if (o.kind === 'portal') return 'deck'
  if (o.kind === 'enclosure') return 'inside'
  return 'floor'
}

/** What to draw at each hex, worked out once per edit rather than once per frame. */
export interface Paint {
  /** The object whose colour fills each hex (the highest layer), or -1 for an empty hex. Indexes into `objects`. */
  fill: Int32Array
  /**
   * Static Objects, Entities and marker Portals (Start, Exit, a Magic portal), drawn as a mark on top of the fill. A
   * Static Object with a size is one mark at the middle of its hexes, `scale` times a one-hex mark (VTTER-207).
   */
  marks: { hex: number; o: MapObject; scale?: number }[]
  /** Hexes inside a GM-only object (or something layered on one), outlined in the GM colour. */
  gm: Uint8Array
  /** Edge Routes and edge Portals, drawn as lines. */
  edges: { e: number; o: MapObject }[]
}

export function paintOf(map: Pick<MapDoc, 'width' | 'height' | 'objects'> & Partial<Pick<MapDoc, 'gameSet'>>): Paint {
  const n = hexCount(map)
  const fill = new Int32Array(n).fill(-1)
  const rank = new Int32Array(n).fill(-1)
  const gm = new Uint8Array(n)
  const marks: Paint['marks'] = []
  const edges: Paint['edges'] = []
  const byId = new Map(map.objects.map(o => [o.id, o]))
  const depthOf = (o: MapObject) => {
    let d = 0
    const seen = new Set<string>()
    for (let cur: MapObject | undefined = o; cur && !seen.has(cur.id); cur = cur.on ? byId.get(cur.on) : undefined) { seen.add(cur.id); d++ }
    return d
  }
  const gmOf = (o: MapObject) => {
    const seen = new Set<string>()
    for (let cur: MapObject | undefined = o; cur && !seen.has(cur.id); cur = cur.on ? byId.get(cur.on) : undefined) {
      if (cur.gmOnly) return true
      seen.add(cur.id)
    }
    return false
  }
  map.objects.forEach((o, k) => {
    const at = decodeRuns(o.at)
    if (onEdges(o, map.gameSet)) { for (const e of at) edges.push({ e, o }); return }
    const isGm = gmOf(o)
    if (isMark(o, map.gameSet)) {
      const size = o.kind === 'static' ? staticSizeDef(o.size) : undefined
      if (size) {
        const inside = at.filter(hex => hex < n)
        if (isGm) for (const hex of inside) gm[hex] = 1
        const centre = middleHex(map, inside)
        if (centre !== undefined) marks.push({ hex: centre, o, scale: size.radius ? 2 * size.radius + 0.6 : size.scale ?? 1 })
        return
      }
      for (const hex of at) if (hex < n) { marks.push({ hex, o }); if (isGm) gm[hex] = 1 }
      return
    }
    // Higher layers win; on the same layer, the later object.
    const r = depthOf(o) * 100000 + k
    for (const hex of at) {
      if (hex >= n) continue
      if (r > rank[hex]) { rank[hex] = r; fill[hex] = k }
      if (isGm) gm[hex] = 1
    }
  })
  return { fill, marks, gm, edges }
}

/** The hex nearest the middle of a set of hexes (the one with the smallest furthest distance to the rest). */
export function middleHex(g: Grid, hexes: number[]): number | undefined {
  let best: number | undefined
  let bestFar = Infinity
  for (const a of hexes) {
    let far = 0
    for (const b of hexes) far = Math.max(far, distance(g, a, b))
    if (far < bestFar) { best = a; bestFar = far }
  }
  return best
}

/** Whether an object is drawn as a token on its hexes rather than filling them. */
export const isMark = (o: Pick<MapObject, 'kind' | 'type'>, gameSet: GameSetId) =>
  o.kind === 'static' || o.kind === 'entity' || typeDef(o.type, gameSet)?.marker === true

/** The letter or sign on a token: its type's, else the first letter of its variant (an Entity's: a deer) or its type. */
export function markOf(o: MapObject, gameSet: GameSetId): string {
  const type = typeDef(o.type, gameSet)
  if (type?.mark) return type.mark
  if (type?.pairs) return '◎'
  return ((o.kind === 'entity' ? o.variant : undefined) ?? type?.label ?? o.type).slice(0, 1).toUpperCase()
}
