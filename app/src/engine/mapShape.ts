// Drawn shapes (VTTER-216, VTTER-269, ADR 0016). An object (a layer) may carry the shapes it is drawn as, in hex units (a
// hex's circumradius is 1, as `hexCenter(g, i, 1)`). The hexes or edges under them are worked out here, the same way
// every time, and stored in the object's `at`: the rules only ever read `at`. Pure.

import mapData from '../../../data/map.json'
import { edgeCount, edgeHexes, gridPixels, hexCenter, hexCount, type Grid } from './hex.ts'
import { shapeAllowed, type MapObject, type Shape } from './mapModel.ts'
import type { Pt, Rect, Ring } from './mapArt.ts'
import { encodeRuns } from './runs.ts'

/** The most points a layer's shapes may have, all together. */
export const SHAPE_POINTS_MAX = mapData.limits.shapePointsMax

/** Shapes are stored to 0.01 of a hex, so a saved map stays small and reads back the same. */
export const round2 = (v: number) => Math.round(v * 100) / 100

export const isArea = (s: Shape): s is Exclude<Shape, { t: 'line' }> => s.t !== 'line'

const pairs = (flat: readonly number[]): Pt[] => {
  const out: Pt[] = []
  for (let k = 0; k + 1 < flat.length; k += 2) out.push([flat[k], flat[k + 1]])
  return out
}
const flat = (pts: readonly Pt[]): number[] => pts.flatMap(([x, y]) => [round2(x), round2(y)])

/** How many points a shape is stored with (an ellipse and a rectangle count as their two corners). */
export function shapePoints(s: Shape): number {
  if (s.t === 'poly') return s.pts.length / 2
  if (s.t === 'line') return s.parts.reduce((n, p) => n + p.length / 2, 0)
  return 2
}

/** How many sides an ellipse is drawn and tested with. */
const ELLIPSE_SIDES = 48

/** An area's outline as one ring, clockwise on screen (y down). */
export function areaRing(s: Exclude<Shape, { t: 'line' }>): Ring {
  if (s.t === 'rect') return [[s.x, s.y], [s.x + s.w, s.y], [s.x + s.w, s.y + s.h], [s.x, s.y + s.h]]
  if (s.t === 'ellipse') {
    return Array.from({ length: ELLIPSE_SIDES }, (_, k) => {
      const a = (2 * Math.PI * k) / ELLIPSE_SIDES
      return [s.cx + s.rx * Math.cos(a), s.cy + s.ry * Math.sin(a)] as Pt
    })
  }
  return pairs(s.pts)
}

/** A wall line's pieces, as points. */
export const lineParts = (s: Extract<Shape, { t: 'line' }>): Pt[][] => s.parts.map(pairs)

/** True when a piece of wall ends where it starts. */
export const isClosed = (piece: readonly Pt[]) =>
  piece.length > 2 && Math.hypot(piece[0][0] - piece[piece.length - 1][0], piece[0][1] - piece[piece.length - 1][1]) < 1e-9

function distToSegment([px, py]: Pt, [ax, ay]: Pt, [bx, by]: Pt): number {
  const dx = bx - ax
  const dy = by - ay
  const len = dx * dx + dy * dy
  const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0
  return Math.hypot(px - ax - t * dx, py - ay - t * dy)
}

/**
 * True when segment c–d crosses segment p–q. A point exactly on the other segment's line counts as on its left, the
 * same way every time, so a line through a vertex is counted for one of the two sides that meet there, or neither.
 */
export function crosses(p: Pt, q: Pt, c: Pt, d: Pt): boolean {
  const left = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]) >= 0
  return left(p, q, c) !== left(p, q, d) && left(c, d, p) !== left(c, d, q)
}

/** True when a point is inside an area or on its outline (even-odd, so a polygon that crosses itself has holes). */
export function pointInShape(s: Exclude<Shape, { t: 'line' }>, x: number, y: number): boolean {
  if (s.t === 'rect') return x >= s.x - 1e-9 && x <= s.x + s.w + 1e-9 && y >= s.y - 1e-9 && y <= s.y + s.h + 1e-9
  if (s.t === 'ellipse') return ((x - s.cx) / s.rx) ** 2 + ((y - s.cy) / s.ry) ** 2 <= 1 + 1e-9
  const ring = pairs(s.pts)
  let inside = false
  for (let a = 0, b = ring.length - 1; a < ring.length; b = a++) {
    if (distToSegment([x, y], ring[b], ring[a]) < 1e-9) return true
    const [xa, ya] = ring[a]
    const [xb, yb] = ring[b]
    if (ya > y !== yb > y && x < ((xb - xa) * (y - ya)) / (yb - ya) + xa) inside = !inside
  }
  return inside
}

/** The hexes an area covers: those whose centre is inside it or on its outline. */
export function shapeHexes(g: Grid, s: Exclude<Shape, { t: 'line' }>): number[] {
  const out: number[] = []
  for (let i = 0; i < hexCount(g); i++) {
    const { x, y } = hexCenter(g, i, 1)
    if (pointInShape(s, x, y)) out.push(i)
  }
  return out
}

/**
 * The segment that tells whether a wall blocks a hex edge: from the centre of the hex that owns the edge to the centre
 * of the hex across it. On the map's border, where there is none, to where its centre would be.
 */
export function edgeProbe(g: Grid, e: number): [Pt, Pt] {
  const { owner, d, other } = edgeHexes(g, e)
  const a = hexCenter(g, owner, 1)
  if (other !== null) {
    const b = hexCenter(g, other, 1)
    return [[a.x, a.y], [b.x, b.y]]
  }
  // The owner's sides n, ne, se point at angles −90°, −30° and 30°; the hex across is √3 away.
  const ang = [-Math.PI / 2, -Math.PI / 6, Math.PI / 6][d]
  const far = Math.sqrt(3)
  return [[a.x, a.y], [a.x + far * Math.cos(ang), a.y + far * Math.sin(ang)]]
}

/**
 * The hex edges a wall line blocks: those whose probe (`edgeProbe`) crosses one of its pieces an odd number of times.
 * Crossing once puts the two hexes on opposite sides of the wall. Twice, the probe only clips a corner, and both hexes
 * are on the same side. For a closed piece this is exactly "one hex inside it, the other outside".
 */
export function shapeEdges(g: Grid, s: Extract<Shape, { t: 'line' }>): number[] {
  const pieces = lineParts(s).map(piece => piece.slice(1).map((p, k) => [piece[k], p] as [Pt, Pt])).filter(p => p.length)
  const segs = pieces.flat()
  if (!segs.length) return []
  // Only edges owned by a hex near the line can meet it: a probe is √3 long.
  const xs = segs.flatMap(([c, d]) => [c[0], d[0]])
  const ys = segs.flatMap(([c, d]) => [c[1], d[1]])
  const [x0, x1, y0, y1] = [Math.min(...xs) - 2, Math.max(...xs) + 2, Math.min(...ys) - 2, Math.max(...ys) + 2]
  const c0 = Math.max(0, Math.floor((x0 - 1) / 1.5))
  const c1 = Math.min(g.width - 1, Math.ceil((x1 - 1) / 1.5))
  const r0 = Math.max(0, Math.floor(y0 / Math.sqrt(3)) - 1)
  const r1 = Math.min(g.height - 1, Math.ceil(y1 / Math.sqrt(3)))
  const n = hexCount(g)
  const out: number[] = []
  for (let d = 0; d < 3; d++) for (let row = r0; row <= r1; row++) for (let col = c0; col <= c1; col++) {
    const e = d * n + row * g.width + col
    if (e >= edgeCount(g)) continue
    const [a, b] = edgeProbe(g, e)
    const lo = [Math.min(a[0], b[0]), Math.min(a[1], b[1])]
    const hi = [Math.max(a[0], b[0]), Math.max(a[1], b[1])]
    const near = ([c, d]: [Pt, Pt]) =>
      Math.max(c[0], d[0]) >= lo[0] && Math.min(c[0], d[0]) <= hi[0] && Math.max(c[1], d[1]) >= lo[1] && Math.min(c[1], d[1]) <= hi[1]
    if (pieces.some(piece => piece.filter(sg => near(sg) && crosses(a, b, sg[0], sg[1])).length % 2 === 1)) out.push(e)
  }
  return out
}

/** The art frame, in hex units: shapes stay inside it. */
export function frameOfGrid(g: Grid): { width: number; height: number } {
  return gridPixels(g, 1)
}

/** A shape kept inside the map and rounded to 0.01, or null when nothing of it is left (too small, too few points). */
export function clampShape(g: Grid, s: Shape): Shape | null {
  const { width, height } = frameOfGrid(g)
  const cx = (v: number) => round2(Math.min(width, Math.max(0, v)))
  const cy = (v: number) => round2(Math.min(height, Math.max(0, v)))
  if (s.t === 'rect') {
    const x0 = cx(Math.min(s.x, s.x + s.w))
    const y0 = cy(Math.min(s.y, s.y + s.h))
    const x1 = cx(Math.max(s.x, s.x + s.w))
    const y1 = cy(Math.max(s.y, s.y + s.h))
    return x1 - x0 > 0 && y1 - y0 > 0 ? { t: 'rect', x: x0, y: y0, w: round2(x1 - x0), h: round2(y1 - y0) } : null
  }
  if (s.t === 'ellipse') {
    const ex = cx(s.cx)
    const ey = cy(s.cy)
    const rx = round2(Math.min(Math.abs(s.rx), ex, width - ex))
    const ry = round2(Math.min(Math.abs(s.ry), ey, height - ey))
    return rx > 0 && ry > 0 ? { t: 'ellipse', cx: ex, cy: ey, rx, ry } : null
  }
  const keep = (pts: Pt[]) => {
    const out: Pt[] = []
    for (const [x, y] of pts) {
      const p: Pt = [cx(x), cy(y)]
      const last = out[out.length - 1]
      if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p)
    }
    return out.slice(0, SHAPE_POINTS_MAX)
  }
  if (s.t === 'poly') {
    const pts = keep(pairs(s.pts))
    return pts.length >= 3 ? { t: 'poly', pts: flat(pts) } : null
  }
  let budget = SHAPE_POINTS_MAX
  const parts: number[][] = []
  for (const piece of s.parts) {
    const pts = keep(pairs(piece)).slice(0, budget)
    if (pts.length < 2) continue
    budget -= pts.length
    parts.push(flat(pts))
  }
  return parts.length ? { t: 'line', parts } : null
}

/** The hexes or edges a layer covers: every one that any of its shapes covers, as `at` runs. */
export const shapesCover = (g: Grid, shapes: readonly Shape[]): number[] =>
  encodeRuns([...new Set(shapes.flatMap(s => (isArea(s) ? shapeHexes(g, s) : shapeEdges(g, s))))].sort((a, b) => a - b))

/** How many points a layer's shapes are stored with, all together. At most `SHAPE_POINTS_MAX`. */
export const layerPoints = (o: Pick<MapObject, 'shapes'>): number => (o.shapes ?? []).reduce((n, s) => n + shapePoints(s), 0)

const withShapes = (g: Grid, o: MapObject, shapes: Shape[]): MapObject => ({ ...o, shapes, at: shapesCover(g, shapes) })

/**
 * A layer with one more drawn shape, joining those it has (VTTER-269), and its `at` worked out from them all. A shape it
 * may not carry (`shapeKinds`), one with nothing left inside the map, or one that would take the layer past its points
 * leaves it as it was. Hexes painted by hand go: a layer is either painted or drawn, never both.
 */
export function addShape(g: Grid, o: MapObject, shape: Shape): MapObject {
  const kept = shapeAllowed(o, shape) ? clampShape(g, shape) : null
  if (!kept || !hasRoom(o, kept)) return o
  return withShapes(g, o, [...(o.shapes ?? []), kept])
}

/** True when a layer has points left for one more shape. */
export const hasRoom = (o: Pick<MapObject, 'shapes'>, shape: Shape): boolean => layerPoints(o) + shapePoints(shape) <= SHAPE_POINTS_MAX

/** A layer with its shape `k` changed (a handle moved), the others left alone. */
export function changeShape(g: Grid, o: MapObject, k: number, shape: Shape): MapObject {
  const kept = shapeAllowed(o, shape) ? clampShape(g, shape) : null
  if (!kept || !o.shapes?.[k]) return o
  return withShapes(g, o, o.shapes.map((s, n) => (n === k ? kept : s)))
}

/** A layer without its shape `k`. Without its last one it covers nothing, ready to be drawn on again. */
export function removeShape(g: Grid, o: MapObject, k: number): MapObject {
  if (!o.shapes?.[k]) return o
  const left = o.shapes.filter((_, n) => n !== k)
  if (left.length) return withShapes(g, o, left)
  const { shapes: _gone, ...rest } = o
  return { ...rest, at: [] }
}

/** Which of a layer's shapes are at a point, the last drawn first: areas it is inside, and wall lines within `reach`. */
export function shapesAt(o: Pick<MapObject, 'shapes'>, at: Pt, reach: number): number[] {
  const hit = (s: Shape) => (isArea(s)
    ? pointInShape(s, at[0], at[1])
    : lineParts(s).some(piece => piece.slice(1).some((p, k) => distToSegment(at, piece[k], p) <= reach)))
  return (o.shapes ?? []).flatMap((s, k) => (hit(s) ? [k] : [])).reverse()
}

/** True when an object's `at` is exactly what its shapes cover. */
export function shapeAgrees(g: Grid, o: MapObject): boolean {
  if (!o.shapes) return true
  const want = shapesCover(g, o.shapes)
  return want.length === o.at.length && want.every((v, k) => v === o.at[k])
}

/**
 * How far below a row's top line (`√3 × row`) a block's top side runs, in rows. Any value strictly between 0 and ½
 * holds exactly the block's hexes; ¼ would put each corner exactly on the line between two hexes outside the block,
 * so a wall round it would block that step too. 0.3 keeps corners clear of every such line, even rounded to 0.01.
 */
const BLOCK_ROW_OFFSET = 0.3

/**
 * The rectangle of a block of hexes `w` columns by `h` rows from column `c0`, row `r0`: it holds exactly those hexes
 * (their centres), sides halfway between columns, and blocks that touch share their sides exactly.
 */
export function blockRect(c0: number, r0: number, w: number, h: number): Rect {
  const s = Math.sqrt(3)
  return { x0: 0.25 + 1.5 * c0, y0: s * (r0 + BLOCK_ROW_OFFSET), x1: 0.25 + 1.5 * (c0 + w), y1: s * (r0 + h + BLOCK_ROW_OFFSET) }
}

/** A rectangle as a shape, rounded. */
export function rectShape(r: Rect): Extract<Shape, { t: 'rect' }> {
  // Corners first, then the size between them, so two rectangles that share a side still share it once rounded.
  const [x0, y0, x1, y1] = [round2(r.x0), round2(r.y0), round2(r.x1), round2(r.y1)]
  return { t: 'rect', x: x0, y: y0, w: round2(x1 - x0), h: round2(y1 - y0) }
}

/** A rectangle shape's corners. */
export const rectOf = (s: Extract<Shape, { t: 'rect' }>): Rect => ({ x0: s.x, y0: s.y, x1: round2(s.x + s.w), y1: round2(s.y + s.h) })

/**
 * The perimeter of a rectangle with some stretches cut out, as wall pieces. Each cut is a rectangle: the part of the
 * perimeter lying in it (or on its sides) goes. Stretches only a point long are not cuts. No cut: one closed piece.
 * The pieces run clockwise from the top-left corner, round corners where the wall does.
 */
export function rectWalls(r: Rect, cuts: readonly Rect[]): Pt[][] {
  const w = r.x1 - r.x0
  const h = r.y1 - r.y0
  const per = 2 * (w + h)
  const at = (t: number): Pt => {
    const u = ((t % per) + per) % per
    if (u <= w) return [r.x0 + u, r.y0]
    if (u <= w + h) return [r.x1, r.y0 + u - w]
    if (u <= 2 * w + h) return [r.x1 - (u - w - h), r.y1]
    return [r.x0, r.y1 - (u - 2 * w - h)]
  }
  const near = (a: number, lo: number, hi: number) => a >= lo - 1e-6 && a <= hi + 1e-6
  // Each side as [start t, fixed axis value, along: x or y, direction].
  const sides: { t0: number; len: number; horiz: boolean; fixed: number; from: number; dir: 1 | -1 }[] = [
    { t0: 0, len: w, horiz: true, fixed: r.y0, from: r.x0, dir: 1 },
    { t0: w, len: h, horiz: false, fixed: r.x1, from: r.y0, dir: 1 },
    { t0: w + h, len: w, horiz: true, fixed: r.y1, from: r.x1, dir: -1 },
    { t0: 2 * w + h, len: h, horiz: false, fixed: r.x0, from: r.y1, dir: -1 },
  ]
  const gone: [number, number][] = []
  for (const c of cuts) {
    for (const s of sides) {
      const [lo, hi] = s.horiz ? [c.x0, c.x1] : [c.y0, c.y1]
      if (!near(s.fixed, s.horiz ? c.y0 : c.x0, s.horiz ? c.y1 : c.x1)) continue
      // Where the cut overlaps this side, as distances along it.
      const a = s.dir === 1 ? lo - s.from : s.from - hi
      const b = s.dir === 1 ? hi - s.from : s.from - lo
      const from = Math.max(0, a)
      const to = Math.min(s.len, b)
      if (to - from > 1e-6) gone.push([s.t0 + from, s.t0 + to])
    }
  }
  if (!gone.length) {
    const ring = [at(0), at(w), at(w + h), at(2 * w + h)]
    return [[...ring, ring[0]]]
  }
  // Merge the cuts round the perimeter, then keep what lies between them.
  gone.sort((a, b) => a[0] - b[0])
  const merged: [number, number][] = []
  for (const g of gone) {
    const last = merged[merged.length - 1]
    if (last && g[0] <= last[1] + 1e-6) last[1] = Math.max(last[1], g[1])
    else merged.push([...g])
  }
  if (merged.length === 1 && merged[0][1] - merged[0][0] >= per - 1e-6) return []
  const corners = [0, w, w + h, 2 * w + h]
  const out: Pt[][] = []
  merged.forEach((g, k) => {
    const next = merged[(k + 1) % merged.length]
    const from = g[1]
    const to = k + 1 < merged.length ? next[0] : next[0] + per
    if (to - from <= 1e-6) return
    const piece: Pt[] = [at(from)]
    for (const base of [0, per]) for (const c of corners) if (c + base > from + 1e-6 && c + base < to - 1e-6) piece.push(at(c + base))
    piece.push(at(to))
    out.push(piece)
  })
  return out
}

/** Wall pieces as a line shape, rounded. */
export const lineShape = (pieces: readonly Pt[][]): Extract<Shape, { t: 'line' }> => ({ t: 'line', parts: pieces.map(flat) })

// --- Drawing shapes in the editor (VTTER-216) ---

/** The shape tools, by the sort of shape each draws. */
export type ShapeTool = 'rect' | 'ellipse' | 'poly' | 'line'

/** A rectangle or ellipse from a drag between two points. With `circle`, an ellipse is a circle in the drag's box. */
export function shapeFromDrag(tool: 'rect' | 'ellipse', a: Pt, b: Pt, circle = false): Shape {
  const [x0, x1] = [Math.min(a[0], b[0]), Math.max(a[0], b[0])]
  const [y0, y1] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])]
  if (tool === 'rect') return { t: 'rect', x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
  const r = Math.max(x1 - x0, y1 - y0) / 2
  return circle
    ? { t: 'ellipse', cx: a[0] + Math.sign(b[0] - a[0] || 1) * r, cy: a[1] + Math.sign(b[1] - a[1] || 1) * r, rx: r, ry: r }
    : { t: 'ellipse', cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, rx: (x1 - x0) / 2, ry: (y1 - y0) / 2 }
}

/** A polygon or wall line from clicked points; a wall line `closed` ends where it starts. */
export function shapeFromPoints(tool: 'poly' | 'line', pts: readonly Pt[], closed = false): Shape {
  if (tool === 'poly') return { t: 'poly', pts: pts.flatMap(([x, y]) => [x, y]) }
  const piece = closed && pts.length > 2 ? [...pts, pts[0]] : [...pts]
  return { t: 'line', parts: [piece.flatMap(([x, y]) => [x, y])] }
}

/**
 * The points an author drags to change a shape: a rectangle's four corners; an ellipse's centre, then the ends of its
 * two radii (right, bottom); every point of a polygon or wall line, piece after piece (a closed piece's last point is
 * its first, so it is left out).
 */
export function shapeHandles(s: Shape): Pt[] {
  if (s.t === 'rect') return [[s.x, s.y], [s.x + s.w, s.y], [s.x + s.w, s.y + s.h], [s.x, s.y + s.h]]
  if (s.t === 'ellipse') return [[s.cx, s.cy], [s.cx + s.rx, s.cy], [s.cx, s.cy + s.ry]]
  if (s.t === 'poly') return pairs(s.pts)
  return lineParts(s).flatMap(piece => (isClosed(piece) ? piece.slice(0, -1) : piece))
}

/** The shape with handle `k` (as `shapeHandles` numbers them) moved to `to`. */
export function moveHandle(s: Shape, k: number, to: Pt): Shape {
  if (s.t === 'rect') {
    // The opposite corner stays put.
    const corners = shapeHandles(s)
    return shapeFromDrag('rect', corners[(k + 2) % 4], to)
  }
  if (s.t === 'ellipse') {
    if (k === 0) return { ...s, cx: to[0], cy: to[1] }
    if (k === 1) return { ...s, rx: Math.max(0.05, Math.abs(to[0] - s.cx)) }
    return { ...s, ry: Math.max(0.05, Math.abs(to[1] - s.cy)) }
  }
  if (s.t === 'poly') {
    const pts = [...s.pts]
    pts[2 * k] = to[0]
    pts[2 * k + 1] = to[1]
    return { t: 'poly', pts }
  }
  let n = k
  const parts = lineParts(s).map(piece => {
    const closed = isClosed(piece)
    const own = closed ? piece.length - 1 : piece.length
    if (n < 0 || n >= own) { n -= own; return piece }
    const next = [...piece]
    next[n] = to
    if (closed && n === 0) next[next.length - 1] = to
    n = -1
    return next
  })
  return { t: 'line', parts: parts.map(p => p.flatMap(([x, y]) => [x, y])) }
}

/** Which shape tools an object can use: the area tools on an area, the wall line on an edge Route. */
export function toolsFor(o: Pick<MapObject, 'kind' | 'line'>): ShapeTool[] {
  return (['rect', 'ellipse', 'poly', 'line'] as const).filter(t => shapeAllowed(o, { t }))
}
