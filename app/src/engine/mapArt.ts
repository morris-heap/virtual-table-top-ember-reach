// Maps drawn as art (VTTER-119). The hexes stay the rules layer; this works out the shapes drawn over them:
// smooth outlines traced from an object's hexes, continuous wall lines, smooth paths through route hexes, and
// seeded decoration. Pure, in world units where a hex's circumradius is 1 (multiply by the view's hex size).
// Nothing here is stored: the same map always gives the same drawing.

import { DIRECTIONS, distance, edgeHexes, edgeSegment, hexCenter, hexCorners, hexCount, neighbour, type Direction, type Grid } from './hex.ts'
import { seededRng } from './mapGen.ts'
import { gameSetOf, materialOf, type SymbolId } from './gameSets.ts'
import { isMark } from './mapView.ts'
import { materialIdOf, onEdges, picksMaterial, typeDef, variantGroupOf, variantSetOf, VARIANTS, type GameSetId, type MapDoc, type MapObject } from './mapModel.ts'
import { fillOf } from './mapView.ts'
import { areaRing, isArea, lineParts, rectOf } from './mapShape.ts'
import { unionRings } from './mapUnion.ts'
import { decodeRuns } from './runs.ts'

export type Pt = [number, number]
export type Ring = Pt[]

/** Side k of a hex runs from corner k to corner k + 1 (corners clockwise from east), and faces this neighbour. */
const SIDE_DIR: Direction[] = ['se', 's', 'sw', 'nw', 'n', 'ne']

const keyOf = (p: Pt) => `${Math.round(p[0] * 1000)},${Math.round(p[1] * 1000)}`

function cornersOf(g: Grid, i: number): Pt[] {
  const { x, y } = hexCenter(g, i, 1)
  return hexCorners(x, y, 1)
}

/**
 * The outline of a set of hexes: one closed ring per boundary (outer edges and holes alike), with hex corners as
 * points. Sides on the map's border are included. Outer rings and holes wind in opposite directions.
 */
export function traceOutline(g: Grid, hexes: Iterable<number>): Ring[] {
  const n = hexCount(g)
  const member = new Uint8Array(n)
  for (const i of hexes) if (Number.isInteger(i) && i >= 0 && i < n) member[i] = 1
  // Directed boundary sides, keyed by their start corner. Three hexes meet at a corner and are all neighbours,
  // so a corner has either no boundary sides or exactly one in and one out: chaining is never ambiguous.
  const next = new Map<string, { from: Pt; to: Pt; toKey: string }>()
  for (let i = 0; i < n; i++) {
    if (!member[i]) continue
    const c = cornersOf(g, i)
    for (let k = 0; k < 6; k++) {
      const nb = neighbour(g, i, SIDE_DIR[k])
      if (nb !== null && member[nb]) continue
      const from = c[k]
      const to = c[(k + 1) % 6]
      next.set(keyOf(from), { from, to, toKey: keyOf(to) })
    }
  }
  const rings: Ring[] = []
  for (const startKey of [...next.keys()]) {
    if (!next.has(startKey)) continue
    const ring: Ring = []
    let key = startKey
    for (let side = next.get(key); side; side = next.get(key)) {
      next.delete(key)
      ring.push(side.from)
      key = side.toKey
    }
    rings.push(ring)
  }
  return rings
}

/** Hex corners on the map's outer border, so a shape filling the map edge isn't roughened past it. */
function borderCorners(g: Grid): Set<string> {
  const out = new Set<string>()
  const n = hexCount(g)
  for (let i = 0; i < n; i++) {
    const c = cornersOf(g, i)
    for (let k = 0; k < 6; k++) {
      if (neighbour(g, i, SIDE_DIR[k]) !== null) continue
      out.add(keyOf(c[k]))
      out.add(keyOf(c[(k + 1) % 6]))
    }
  }
  return out
}

const borderCache = new Map<string, Set<string>>()
function bordersOf(g: Grid) {
  const k = `${g.width}x${g.height}`
  let s = borderCache.get(k)
  if (!s) { s = borderCorners(g); borderCache.set(k, s) }
  return s
}

/** The largest jitter `roughen` applies, as a share of the hex radius. Keeps every outline clear of hex centres. */
export const ROUGHEN_MAX = 0.15

/**
 * Nudges each corner by a little seeded noise, so a long straight run of hex sides doesn't read as hexagonal.
 * The noise is keyed by the corner's position, so two shapes sharing a boundary are nudged the same way and
 * stay matched. Corners on the map's border stay put.
 */
export function roughen(g: Grid, ring: Ring, seed: string, amount = 0.12): Ring {
  const a = Math.min(Math.abs(amount), ROUGHEN_MAX)
  const border = bordersOf(g)
  return ring.map(p => {
    const k = keyOf(p)
    if (border.has(k)) return p
    const rng = seededRng(`${seed}|${k}`)
    return [p[0] + (rng() * 2 - 1) * a, p[1] + (rng() * 2 - 1) * a] as Pt
  })
}

/** Chaikin corner-cutting on a closed ring: each pass replaces every side with points at 1/4 and 3/4 along it. */
export function smoothRing(ring: Ring, passes = 2): Ring {
  let pts = ring
  for (let p = 0; p < passes && pts.length > 2; p++) {
    const out: Ring = []
    for (let k = 0; k < pts.length; k++) {
      const a = pts[k]
      const b = pts[(k + 1) % pts.length]
      out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75])
    }
    pts = out
  }
  return pts
}

/** Taubin's two weights: a shrinking step, then a slightly stronger inflating one, so wiggles fade but size stays. */
const TAUBIN_LAMBDA = 0.5
const TAUBIN_MU = -0.53
/** How many shrink-and-inflate rounds `relax` runs. Enough to turn a 7-hex flower round and a staircase into a band. */
export const RELAX_ROUNDS = 24

/**
 * Taubin smoothing: each point moves toward the middle of its two neighbours, then back out a little further.
 * Hex-sized zigzags (alternating corners) vanish in one round and petal-sized bumps in a few, while the shape's
 * overall size and position are kept, unlike plain averaging, which shrinks it. `pinned` points never move (map
 * border corners, a line's two ends).
 */
export function relax(pts: Pt[], closed: boolean, pinned: (k: number) => boolean = () => false, rounds = RELAX_ROUNDS): Pt[] {
  const n = pts.length
  if (n < 3) return pts
  let cur = pts.map(p => [p[0], p[1]] as Pt)
  const step = (w: number) => {
    const next = cur.map(p => [p[0], p[1]] as Pt)
    for (let k = 0; k < n; k++) {
      if (pinned(k)) continue
      if (!closed && (k === 0 || k === n - 1)) continue
      const a = cur[(k - 1 + n) % n]
      const b = cur[(k + 1) % n]
      next[k] = [cur[k][0] + w * ((a[0] + b[0]) / 2 - cur[k][0]), cur[k][1] + w * ((a[1] + b[1]) / 2 - cur[k][1])]
    }
    cur = next
  }
  for (let r = 0; r < rounds; r++) { step(TAUBIN_LAMBDA); step(TAUBIN_MU) }
  return cur
}

/** An open line made smooth: relaxed with both ends pinned, then rounded. A closed loop (first point = last) is smoothed as a ring. */
export function smoothLine(line: Pt[], passes = 2): Pt[] {
  if (line.length > 3 && keyOf(line[0]) === keyOf(line[line.length - 1])) {
    const ring = smoothRing(relax(line.slice(0, -1), true), passes)
    return [...ring, ring[0]]
  }
  let pts = relax(line, false)
  for (let p = 0; p < passes && pts.length > 2; p++) {
    const out: Pt[] = [pts[0]]
    for (let k = 0; k < pts.length - 1; k++) {
      const a = pts[k]
      const b = pts[k + 1]
      if (k > 0) out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25])
      if (k < pts.length - 2) out.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75])
    }
    out.push(pts[pts.length - 1])
    pts = out
  }
  return pts
}

export interface Rect { x0: number; y0: number; x1: number; y1: number }

/**
 * The straight-sided room a rectangle of hexes is drawn as, or null unless the hexes fill every column and row they
 * span. Each side runs through the middle of that side's zigzag.
 */
export function squareOf(g: Grid, hexes: Iterable<number>): Rect | null {
  const set = [...new Set(hexes)].filter(i => i >= 0 && i < hexCount(g))
  if (set.length < 2) return null
  const cols = set.map(i => i % g.width)
  const rows = set.map(i => Math.floor(i / g.width))
  if (set.length !== (Math.max(...cols) - Math.min(...cols) + 1) * (Math.max(...rows) - Math.min(...rows) + 1)) return null
  const c = set.map(i => hexCenter(g, i, 1))
  const quarter = Math.sqrt(3) / 4
  return {
    x0: Math.min(...c.map(p => p.x)) - 0.75, x1: Math.max(...c.map(p => p.x)) + 0.75,
    y0: Math.min(...c.map(p => p.y)) - quarter, y1: Math.max(...c.map(p => p.y)) + quarter,
  }
}

/** The rectangle as a ring, clockwise from its top-left corner. */
export const rectRing = (r: Rect): Ring => [[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1]]

/**
 * A straight-sided passage as rectangles: one for each unbroken run of its hexes along a row or down a column. A run
 * reaches one hex into `onto` (the floors it meets) at each end, so it opens into a room with no gap.
 */
export function runSquares(g: Grid, hexes: Iterable<number>, onto: ReadonlySet<number> = new Set()): Rect[] {
  const mine = new Set([...hexes].filter(i => i >= 0 && i < hexCount(g)))
  const out: Rect[] = []
  const alone = new Set(mine)
  for (const step of [1, g.width]) {
    /** The hex one along (+1) or one back (−1) in this row or column, or null past the map. */
    const next = (i: number, dir: 1 | -1) => {
      const n = i + dir * step
      return n >= 0 && n < hexCount(g) && (step !== 1 || Math.floor(n / g.width) === Math.floor(i / g.width)) ? n : null
    }
    for (const i of mine) {
      const back = next(i, -1)
      if (back !== null && mine.has(back)) continue
      const run = [i]
      for (let n = next(i, 1); n !== null && mine.has(n); n = next(n, 1)) run.push(n)
      if (run.length < 2) continue
      for (const h of run) alone.delete(h)
      const before = next(run[0], -1)
      const after = next(run[run.length - 1], 1)
      if (before !== null && onto.has(before)) run.unshift(before)
      if (after !== null && onto.has(after)) run.push(after)
      out.push(squareOf(g, run)!)
    }
  }
  for (const i of alone) {
    const { x, y } = hexCenter(g, i, 1)
    const half = Math.sqrt(3) / 2
    out.push({ x0: x - 0.75, x1: x + 0.75, y0: y - half, y1: y + half })
  }
  return out
}

/** How near a straight side a hex corner is laid onto it. The zigzag of a side stays within this. */
const SQUARE_REACH = 1.1

const within = ([x, y]: Pt, r: Rect, by: number) => x > r.x0 + by && x < r.x1 - by && y > r.y0 + by && y < r.y1 - by

/** True when a point is on the outline of the rectangles taken together: on one of them, and inside none. */
const onOutline = (p: Pt, squares: Rect[]) =>
  squares.some(r => within(p, r, -1e-6)) && !squares.some(r => within(p, r, 1e-6))

/** True when a point is on the sides of two different rectangles: where a hallway's side meets a room's. */
function r2(p: Pt, squares: Rect[]): boolean {
  const on = (r: Rect) => within(p, r, -1e-6) && !within(p, r, 1e-6)
  return squares.filter(on).length >= 2
}

/** Where a raw hex corner goes on the outline of the straight-sided floors, or null when none is near. */
function onSquares(p: Pt, squares: Rect[]): Pt | null {
  const near = squares.filter(r => within(p, r, -SQUARE_REACH))
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
  // The nearest point of each side, and each place where two floors' sides cross (an inside corner).
  const found: Pt[] = near.flatMap(r => [
    [r.x0, clamp(p[1], r.y0, r.y1)], [r.x1, clamp(p[1], r.y0, r.y1)],
    [clamp(p[0], r.x0, r.x1), r.y0], [clamp(p[0], r.x0, r.x1), r.y1],
  ] as Pt[])
  const sides = found.length
  for (const r of near) for (const q of near) for (const x of [r.x0, r.x1]) for (const y of [q.y0, q.y1]) found.push([x, y])
  let best: Pt | null = null
  let bestD = SQUARE_REACH
  for (const [k, c] of found.entries()) {
    // A corner where two floors' sides cross (a hallway's mouth) wins over a point just along one side, so a wall
    // turns there rather than poking a hex corner's width past it (VTTER-213).
    const d = Math.hypot(c[0] - p[0], c[1] - p[1]) * (k >= sides && r2(c, squares) ? 0.5 : 1)
    if (d <= bestD && onOutline(c, squares)) { best = c; bestD = d }
  }
  return best
}

/**
 * A ring with straight sides and sharp corners, with the same 4 points per raw corner as a smoothed one (see
 * `guideOf`): the corner twice, then two along the way to the next, turning at the corner between them if there is one.
 */
function squareRing(corners: (Pt | null)[], squares: Rect[], smooth?: Ring): Ring {
  const n = corners.length
  // Where a corner isn't on the straight-sided floors (a grotto's rim, its tunnel), the smooth outline stays.
  const out: Ring = smooth ? smooth.slice() : new Array(4 * n)
  corners.forEach((p, k) => {
    if (!p) return
    out[(4 * k - 2 + 4 * n) % (4 * n)] = p
    out[(4 * k - 1 + 4 * n) % (4 * n)] = p
    const q = corners[(k + 1) % n]
    if (!q) return
    const third = (t: number): Pt => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]
    const turn = Math.abs(p[0] - q[0]) > 1e-6 && Math.abs(p[1] - q[1]) > 1e-6
      ? ([[p[0], q[1]], [q[0], p[1]]] as Pt[]).find(c => onOutline(c, squares)) : undefined
    out[4 * k] = turn ?? third(1 / 3)
    out[4 * k + 1] = turn ?? third(2 / 3)
  })
  return out
}

/**
 * The smooth outline of a set of hexes: traced, roughened by `seed`, relaxed (Taubin) so no hex silhouette is
 * left, then rounded. Corners on the map's border stay pinned, so a shape that fills to the edge still does.
 */
export function shapeOf(g: Grid, hexes: Iterable<number>, seed: string): Ring[] {
  return shapeParts(g, hexes, seed).rings
}

/** How many Chaikin passes outlines get. `guideOf` relies on it: each raw corner becomes 2^passes points. */
const OUTLINE_PASSES = 2

/** The smooth outline and, ring for ring, the raw hex outline it came from, so walls can follow it (`guideOf`). */
export function shapeParts(g: Grid, hexes: Iterable<number>, seed: string, squares: Rect[] = []): { raw: Ring[]; rings: Ring[] } {
  const border = bordersOf(g)
  const raw = traceOutline(g, hexes)
  const rings = raw.map(r => {
    const pinned = r.map(p => border.has(keyOf(p)))
    const laid = squares.length ? r.map(p => onSquares(p, squares)) : []
    if (laid.length && laid.every(p => p !== null)) return squareRing(laid, squares)
    const eased = relax(roughen(g, r, seed), true, k => pinned[k])
    const smooth = smoothRing(eased.map((p, k) => laid[k] ?? p), OUTLINE_PASSES)
    // Straight-sided floors keep their sharp corners even when the outline also runs round something natural, such as
    // a dungeon's grotto (VTTER-213): only the stretches off the straight sides are smoothed.
    return laid.some(p => p !== null) ? squareRing(laid, squares, smooth) : smooth
  })
  return { raw, rings }
}

/**
 * Where walls and doors are drawn when they lie on a shape's edge (VTTER-126): for each raw hex side on the shape's
 * boundary, the stretch of the smoothed outline it became, and for each raw corner, the point on the outline it
 * became. Keys are hex-corner positions, so a wall edge (`edgeSegment`) finds its side directly.
 */
export interface Guide {
  /** `from>to` corner keys, in both directions, to the outline points running from `from` to `to`. */
  sides: Map<string, Pt[]>
  corners: Map<string, Pt>
}

const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]

/**
 * A guide from shapes made by `shapeParts`. Later parts win where two shapes share a side. With two Chaikin passes a
 * ring of n raw corners becomes exactly 4n points: corner k is cut by points 4k − 2 and 4k − 1, and side k (corner k
 * to k + 1) runs through points 4k − 1 … 4k + 2. The corner's point is the middle of its cut, which is on the outline.
 */
export function guideOf(parts: { raw: Ring[]; rings: Ring[] }[]): Guide {
  const sides = new Map<string, Pt[]>()
  const corners = new Map<string, Pt>()
  const per = 2 ** OUTLINE_PASSES
  for (const { raw, rings } of parts) {
    raw.forEach((r, ri) => {
      const s = rings[ri]
      const n = r.length
      if (!s || s.length !== per * n) return
      const at = (i: number) => s[((i % s.length) + s.length) % s.length]
      const cornerPt = (k: number) => mid(at(per * k - 2), at(per * k - 1))
      for (let k = 0; k < n; k++) corners.set(keyOf(r[k]), cornerPt(k))
      for (let k = 0; k < n; k++) {
        const a = keyOf(r[k])
        const b = keyOf(r[(k + 1) % n])
        const pts: Pt[] = [cornerPt(k)]
        for (let i = per * k - 1; i <= per * k + per - 2; i++) pts.push(at(i))
        pts.push(cornerPt(k + 1))
        sides.set(`${a}>${b}`, pts)
        sides.set(`${b}>${a}`, [...pts].reverse())
      }
    })
  }
  return { sides, corners }
}

/**
 * A wall's chain of raw hex corners, laid along the first guide that has each side. Sides on no guide stay straight,
 * between their corners' snapped points, so a wall sticking out of a room still meets its curve with no gap.
 */
export function snapChain(chain: Pt[], guides: Guide[]): Pt[] {
  if (chain.length < 2) return chain
  const keys = chain.map(keyOf)
  const sideGuide = keys.slice(0, -1).map((a, k) => guides.find(gd => gd.sides.has(`${a}>${keys[k + 1]}`)) ?? null)
  // A corner takes its point from the guide of a side it belongs to, so the curve and the straight bits meet exactly.
  const pos = chain.map((p, k) => {
    const gd = sideGuide[k - 1] ?? sideGuide[k] ?? guides.find(x => x.corners.has(keys[k]))
    return gd?.corners.get(keys[k]) ?? p
  })
  const out: Pt[] = [pos[0]]
  const push = (p: Pt) => { const l = out[out.length - 1]; if (l[0] !== p[0] || l[1] !== p[1]) out.push(p) }
  for (let k = 0; k < chain.length - 1; k++) {
    const gd = sideGuide[k]
    if (gd) for (const p of gd.sides.get(`${keys[k]}>${keys[k + 1]}`)!) push(p)
    push(pos[k + 1])
  }
  return out
}

/**
 * A door's raw edge, moved onto the guide's curve: centred on the middle of its stretch of outline, turned to the
 * curve there, and as long as the stretch's chord. An edge on no guide keeps its corners' snapped points.
 */
export function snapSegment([a, b]: [Pt, Pt], guides: Guide[]): [Pt, Pt] {
  const ka = keyOf(a)
  const kb = keyOf(b)
  const gd = guides.find(x => x.sides.has(`${ka}>${kb}`))
  if (!gd) {
    const snap = (p: Pt, k: string) => guides.find(x => x.corners.has(k))?.corners.get(k) ?? p
    return [snap(a, ka), snap(b, kb)]
  }
  const pts = gd.sides.get(`${ka}>${kb}`)!
  const lens = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]))
  let left = lens.reduce((s, l) => s + l, 0) / 2
  let i = 0
  while (i < lens.length - 1 && left > lens[i]) left -= lens[i++]
  const t = lens[i] > 0 ? left / lens[i] : 0
  const [p, q] = [pts[i], pts[i + 1]]
  const m: Pt = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]
  const tl = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1
  const [ux, uy] = [(q[0] - p[0]) / tl, (q[1] - p[1]) / tl]
  const end = pts[pts.length - 1]
  const half = Math.hypot(end[0] - pts[0][0], end[1] - pts[0][1]) / 2
  return [[m[0] - ux * half, m[1] - uy * half], [m[0] + ux * half, m[1] + uy * half]]
}

/** The nearest point to `p` on any of the pieces (a wall line's, or a ring's sides when `closed`). */
export function nearestOn(pieces: readonly Pt[][], p: Pt, closed = false): { at: Pt; d: number } {
  let best: Pt = p
  let bestD = Infinity
  for (const piece of pieces) {
    const n = piece.length
    for (let k = 0; k < (closed ? n : n - 1); k++) {
      const [a, b] = [piece[k], piece[(k + 1) % n]]
      const dx = b[0] - a[0]
      const dy = b[1] - a[1]
      const len = dx * dx + dy * dy
      const t = len ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len)) : 0
      const q: Pt = [a[0] + t * dx, a[1] + t * dy]
      const d = Math.hypot(q[0] - p[0], q[1] - p[1])
      if (d < bestD) { best = q; bestD = d }
    }
  }
  return { at: best, d: bestD }
}

/**
 * A door's or window's raw edges laid onto a drawn wall line (VTTER-216): each end moves to the nearest point of the
 * line, so the portal sits on the wall exactly, turned to it. Edges that joined still join.
 */
export const onWall = (segments: [Pt, Pt][], pieces: readonly Pt[][]): [Pt, Pt][] =>
  segments.map(([a, b]) => [nearestOn(pieces, a).at, nearestOn(pieces, b).at])

/** How far a hand-painted wall's corner may be pulled onto a drawn area's outline beside it. */
export const RING_REACH = 0.9

/**
 * A hand-painted wall's points laid onto drawn outlines (VTTER-216) where they are within RING_REACH of one, so a
 * wall painted along a drawn room's side follows it. Points further away stay where they are.
 */
export function snapToRings(line: Pt[], rings: readonly Ring[]): Pt[] {
  if (!rings.length) return line
  return line.map(p => {
    const { at, d } = nearestOn(rings, p, true)
    return d <= RING_REACH ? at : p
  })
}

/** Even-odd point-in-shape over every ring, so holes count as outside. */
export function pointInRings(rings: Ring[], x: number, y: number): boolean {
  let inside = false
  for (const ring of rings) {
    for (let a = 0, b = ring.length - 1; a < ring.length; b = a++) {
      const [xa, ya] = ring[a]
      const [xb, yb] = ring[b]
      if (ya > y !== yb > y && x < ((xb - xa) * (y - ya)) / (yb - ya) + xa) inside = !inside
    }
  }
  return inside
}

/** Joins segments that share end points into as few polylines as possible. Junctions (3+ segments) split lines. */
export function chainSegments(segments: [Pt, Pt][]): Pt[][] {
  const at = new Map<string, number[]>()
  const ends = segments.map(([a, b]) => [keyOf(a), keyOf(b)] as const)
  ends.forEach(([a, b], s) => {
    for (const k of [a, b]) {
      const list = at.get(k)
      if (list) list.push(s)
      else at.set(k, [s])
    }
  })
  const used = new Uint8Array(segments.length)
  const lines: Pt[][] = []
  const walk = (startKey: string, s: number) => {
    const line: Pt[] = []
    let key = startKey
    let seg: number | undefined = s
    while (seg !== undefined && !used[seg]) {
      used[seg] = 1
      const [ka, kb] = ends[seg]
      const forward = ka === key
      const [pa, pb] = segments[seg]
      if (line.length === 0) line.push(forward ? pa : pb)
      line.push(forward ? pb : pa)
      key = forward ? kb : ka
      const here: number[] = at.get(key) ?? []
      // Carry on only through a plain bend (exactly two segments meet), never through a junction.
      seg = here.length === 2 ? here.find(x => !used[x]) : undefined
    }
    if (line.length > 1) lines.push(line)
  }
  // Open chains start at ends and junctions; whatever is left is a closed loop.
  for (const [k, list] of at) if (list.length !== 2) for (const s of list) if (!used[s]) walk(k, s)
  for (let s = 0; s < segments.length; s++) if (!used[s]) walk(ends[s][0], s)
  return lines
}

/** Edge Routes (walls, fences): one continuous polyline per run of joined edges. */
export function edgeChains(g: Grid, edges: Iterable<number>): Pt[][] {
  const segs: [Pt, Pt][] = []
  const seen = new Set<number>()
  for (const e of edges) {
    if (seen.has(e) || !Number.isInteger(e) || e < 0 || e >= 3 * hexCount(g)) continue
    seen.add(e)
    segs.push(edgeSegment(g, e, 1))
  }
  return chainSegments(segs)
}

/**
 * Fill Routes (roads, rivers, corridors): polylines through the centres of neighbouring route hexes. A hex with no
 * route neighbour is a line of one point, so it is still drawn.
 */
export function routeLines(g: Grid, hexes: Iterable<number>): Pt[][] {
  const n = hexCount(g)
  const set = new Set<number>()
  for (const i of hexes) if (Number.isInteger(i) && i >= 0 && i < n) set.add(i)
  const centre = (i: number): Pt => { const { x, y } = hexCenter(g, i, 1); return [x, y] }
  const segs: [Pt, Pt][] = []
  const lonely: Pt[][] = []
  for (const i of set) {
    let any = false
    for (const d of DIRECTIONS) {
      const nb = neighbour(g, i, d)
      if (nb === null || !set.has(nb)) continue
      any = true
      if (nb > i) segs.push([centre(i), centre(nb)])
    }
    if (!any) lonely.push([centre(i)])
  }
  return [...chainSegments(segs), ...lonely]
}

/** True when some hex in the set has three or more set neighbours, so the route is an area rather than a line. */
export function isWide(g: Grid, hexes: Iterable<number>): boolean {
  const set = new Set(hexes)
  for (const i of set) {
    let k = 0
    for (const d of DIRECTIONS) {
      const nb = neighbour(g, i, d)
      if (nb !== null && set.has(nb)) k++
    }
    if (k >= 3) return true
  }
  return false
}

/** One scattered detail: where it sits, a random pick (0–1) for its look, a size (0–1), a turn, and whether it sits on the shape's rim. */
export interface Decor { x: number; y: number; v: number; r: number; rot: number; rim: boolean }

/**
 * Small details scattered over a set of hexes. Each hex is seeded by the map id and its own index, so a detail stays
 * put when other hexes change. `density` is the expected count per hex; rim hexes (with a neighbour outside the set)
 * get `rimDensity` instead, for rubble along a cave wall. Every point lies inside its own hex.
 */
export function scatterDecor(g: Grid, hexes: Iterable<number>, mapId: string, density: number, rimDensity = density): Decor[] {
  const n = hexCount(g)
  const set = new Set<number>()
  for (const i of hexes) if (Number.isInteger(i) && i >= 0 && i < n) set.add(i)
  const out: Decor[] = []
  for (const i of [...set].sort((a, b) => a - b)) {
    let rim = false
    for (const d of DIRECTIONS) {
      const nb = neighbour(g, i, d)
      if (nb !== null && !set.has(nb)) { rim = true; break }
    }
    const rng = seededRng(`${mapId}:${i}`)
    const want = rim ? rimDensity : density
    const count = Math.floor(want) + (rng() < want - Math.floor(want) ? 1 : 0)
    const { x, y } = hexCenter(g, i, 1)
    for (let k = 0; k < count; k++) {
      // Within 0.7 of the centre: always inside the hex, whose inner radius is about 0.87.
      const a = rng() * Math.PI * 2
      const d = Math.sqrt(rng()) * 0.7
      out.push({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, v: rng(), r: rng(), rot: rng() * Math.PI * 2, rim })
    }
  }
  return out
}

/** The textures the app can draw. Patterns are generated in code (app/src/maps/textures.ts), never image files. */
export const TEXTURES = [
  'land', 'earth', 'grass', 'forest', 'sand', 'mud', 'swamp', 'rubble', 'rock', 'cave', 'flagstone', 'wood',
  'iron', 'glass', 'snow', 'ice', 'shallows', 'water', 'deep', 'fire', 'steam', 'chasm', 'road', 'dirt', 'stairs',
] as const
export type Texture = (typeof TEXTURES)[number]

const asTexture = (id: string | undefined) => TEXTURES.find(t => t === id)

const FILL_TEXTURE: Record<string, Texture> = {
  floor: 'flagstone', inside: 'flagstone', rock: 'rock', rough: 'rubble', water: 'water', fire: 'fire', forest: 'forest', mud: 'mud',
  snow: 'snow', road: 'road', deck: 'wood',
}

/** How a material the author picked looks, or undefined while the object is made of its type's own. */
export function pickedLook(o: MapObject, gameSet: GameSetId): Look | undefined {
  if (!picksMaterial(o.kind) || o.material === undefined || o.material === typeDef(o.type, gameSet)?.material) return undefined
  return lookOfMaterial(o.material, gameSet)
}

interface Look { color: string; texture: Texture }

function lookOfMaterial(id: string, gameSet: GameSetId): Look | undefined {
  const look = materialOf(gameSetOf(gameSet), id)?.look
  return look && { color: look.color, texture: asTexture(look.texture) ?? 'land' }
}

/** What an object's material looks like, picked or its type's own. A bridge's deck is always drawn in it. */
export const materialLook = (o: MapObject, gameSet: GameSetId): Look | undefined => lookOfMaterial(materialIdOf(o, gameSet), gameSet)

/**
 * The look of ground a material decides (VTTER-141): the picked one, or its type's own when the type names no texture,
 * so a GameSet can add a type with no new art. Undefined where the type's own texture decides.
 */
export function groundLook(o: MapObject, gameSet: GameSetId): Look | undefined {
  const picked = pickedLook(o, gameSet)
  if (picked) return picked
  const type = typeDef(o.type, gameSet)
  return type && !type.texture && type.material && type.material !== 'none' ? lookOfMaterial(type.material, gameSet) : undefined
}

/**
 * The texture an object is drawn with: its picked material's, else its type's, else its type's material's, else a fallback
 * from how its properties fill it (`fillOf`).
 */
export function textureOf(o: MapObject, gameSet: GameSetId): Texture {
  return pickedLook(o, gameSet)?.texture ?? asTexture(typeDef(o.type, gameSet)?.texture) ?? groundLook(o, gameSet)?.texture ?? FILL_TEXTURE[fillOf(o, gameSet)] ?? 'land'
}

/** Rocks have their own colours; the rest of a variant set shades its group's colour (VTTER-207). */
const ROCK_COLOR: Record<string, string> = {
  granite: '#a39189', diorite: '#b9b6b0', basalt: '#4a4a4f', pumice: '#cfc7b8', obsidian: '#1f1b24',
  sandstone: '#c99a63', limestone: '#d8d0bb', shale: '#5f6168', conglomerate: '#9b8670', coal: '#2a2828', flint: '#55555c',
  marble: '#e9e5df', slate: '#5a6570', schist: '#7c7a6c', gneiss: '#8d8478', quartzite: '#e3dbd3',
}

/** Each liquid's colour: a lava lake glows, a blood pool is dark red. Looks only (VTTER-207). */
const LIQUID_COLOR: Record<string, string> = {
  mercury: '#b8bcc4', bromine: '#8a2a12', water: '#9cc3dc', ethanol: '#d8e4ea', seawater: '#6f9fc0', bleach: '#e6ecd0',
  acid: '#9fd23a', juice: '#e8962e', milk: '#f4f1ea', vinaigrette: '#c9a64a', blood: '#7a1010', paint: '#5b6fd6',
  'molten-iron': '#ff7a1a', 'molten-gold': '#ffc23a', 'molten-silver': '#e6e8ee', 'molten-copper': '#e0703a',
  'molten-lead': '#9a9aa6', 'molten-tin': '#d0d2d8', galinstan: '#c8ccd4', nak: '#c4c0b0', lava: '#e8451c',
}

/** Hue, saturation and lightness of each group, by its label. */
const GROUP_HSL: Record<string, [number, number, number]> = {
  'Broadleaf & shade': [105, 38, 36], 'Evergreens & conifers': [150, 40, 24], 'Fruit & nut': [85, 45, 42],
  'Flowering, tropical & distinct': [320, 35, 55], Animals: [28, 45, 40],
}

/**
 * The colour an object's variant gives it (a granite boulder, a pine), or undefined with no variant. Looks only: a
 * variant never changes a rule. A material the author picked still wins.
 */
export function variantColor(o: Pick<MapObject, 'kind' | 'type' | 'material' | 'variant'>, gameSet: GameSetId): string | undefined {
  if (!o.variant) return undefined
  if (ROCK_COLOR[o.variant] && variantSetOf(o, gameSet) === VARIANTS.rock) return ROCK_COLOR[o.variant]
  if (LIQUID_COLOR[o.variant] && variantSetOf(o, gameSet) === VARIANTS.liquid) return LIQUID_COLOR[o.variant]
  const group = variantGroupOf(o, gameSet)
  const hsl = group && GROUP_HSL[group.label]
  if (!hsl) return undefined
  const k = group.ids.indexOf(o.variant)
  const light = hsl[2] + ((k % 4) - 1.5) * 4
  return `hsl(${hsl[0] + (k % 3) * 6}, ${hsl[1]}%, ${light}%)`
}

/** What gets drawn for one object, in world units. */
/**
 * A bridge drawn as a deck across a route: its centre, the unit direction it runs in, half its length, and its width
 * (all in hex radii). It runs along its own hexes when it has two or more, and across the route under it when it has one.
 */
export interface Bridge { cx: number; cy: number; ux: number; uy: number; half: number; width: number }

/**
 * How to draw a bridge's deck (VTTER-128): its centre, the angle of its **long** side, and its long and short lengths.
 * Rails run along the long sides and planks across the short way, whichever way the bridge was painted: a bridge
 * painted wider than it is long still has its rails on its long sides.
 */
export function bridgeDeck(b: Bridge): { cx: number; cy: number; angle: number; long: number; short: number } {
  const along = b.half * 2
  const angle = Math.atan2(b.uy, b.ux)
  return along >= b.width
    ? { cx: b.cx, cy: b.cy, angle, long: along, short: b.width }
    : { cx: b.cx, cy: b.cy, angle: angle + Math.PI / 2, long: b.width, short: along }
}

/** A wall's stroke width, in hex radii. Gates, portcullises and secret doors match it, so they fill the wall's line. */
export const WALL_WIDTH = 0.26

/** The radius of a Static Object's or Entity's token disc, in hex radii. */
export const TOKEN_RADIUS = 0.62

/**
 * How wide anything you can walk through is drawn, at least: a token's width with a little room either side, so a
 * door reads as something an Entity could pass. It is wider than one hex side, so it overlaps the wall ends.
 */
export const PASSAGE_WIDTH = 2 * TOKEN_RADIUS + 0.16

/**
 * An open door or gate (VTTER-129), in the Portal's own frame: the doorway runs along x from −len/2 to len/2, and the
 * leaf has swung 90° about its hinge at the left jamb, to the −y side. Returns the hinge, the leaf's free end, and the
 * quarter circle its free end swept, so the doorway itself is left clear.
 */
export function openLeaf(len: number): { hinge: Pt; tip: Pt; arc: { cx: number; cy: number; r: number; from: number; to: number } } {
  const half = len / 2
  return {
    hinge: [-half, 0],
    tip: [-half, -len],
    arc: { cx: -half, cy: 0, r: len, from: -Math.PI / 2, to: 0 },
  }
}

/**
 * How big an edge Portal is drawn (VTTER-128): a share of its gap (`span`), never less than `min` long, and a
 * thickness, all in hex radii. Doors, secret doors, gates, portcullises, openings and holes are passages: they fill
 * their gap and are at least PASSAGE_WIDTH wide. A door is thicker than its wall so it stands out (VTTER-208); the
 * others are at the wall's thickness. Windows and arrow slits are set into the wall, so they are thinner, and an
 * arrow slit is narrow.
 */
export function portalSize(symbol: SymbolId | undefined): { span: number; thick: number; min: number } {
  switch (symbol) {
    case 'panel': return { span: 1, thick: DOOR_THICK, min: PASSAGE_WIDTH }
    case 'secret-panel': case 'bars': case 'raised-bars': return { span: 1, thick: WALL_WIDTH, min: PASSAGE_WIDTH }
    case 'pane': return { span: 0.9, thick: 0.12, min: 0 }
    case 'slit': return { span: 0.35, thick: 0.12, min: 0 }
    default: return { span: 1, thick: 0.32, min: PASSAGE_WIDTH } // jambs at each end
  }
}

/** How long an edge Portal is drawn across a gap `gap` long (see `portalSize`). */
export const portalLength = (symbol: SymbolId | undefined, gap: number) => {
  const { span, min } = portalSize(symbol)
  return Math.max(gap * span, min)
}

/** How thick a door is drawn, in hex radii: more than twice a wall, so it reads at a glance (VTTER-208). */
export const DOOR_THICK = 0.6

/**
 * How a door is drawn (VTTER-208), like a printed dungeon map: a light panel with a dark outline inside its bounds,
 * and a shaded strip on the sides that face screen right and screen bottom. Sizes in hex radii.
 */
export const DOOR_LOOK = {
  fill: '#fbfaf5', ink: '#2b2926', outline: 0.06, shade: 0.1, right: '#b9b6ae', bottom: '#8f8c86', keyhole: 0.27,
} as const

/**
 * The keyhole on a locked door (VTTER-208), in its own 14-unit box around (0, 0): a round top over a flared foot.
 * `top` and `bottom` are its highest and lowest points, so it can be scaled to a height and centred.
 */
export const KEYHOLE = { path: 'M-1.9 0.6 A4 4 0 1 1 1.9 0.6 L3.4 7 L-3.4 7 Z', top: 0.6 - Math.sqrt(16 - 1.9 ** 2) - 4, bottom: 7 }

/** A rectangle in a door's own frame: x along the door from one end to the other, y across it. */
export interface Box { x0: number; x1: number; y0: number; y1: number }

/**
 * A door laid on its wall (VTTER-208), in world units: it runs straight from `a` to `b` and is two panels when
 * `double`. The wall is cleared from `cut`, a box in the door's frame centred on the middle of a to b.
 */
export interface DoorSpan { a: Pt; b: Pt; double: boolean; cut: Box }

/** How far a point lies from the line through a and b. */
function offLine([a, b]: [Pt, Pt], p: Pt): number {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
  return Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / len
}

/**
 * Where a door's edges are drawn (VTTER-208). Edges that join end to end make one door. A lone edge is a single
 * door, laid on its stretch of the wall's curve as `snapSegment` lays it, `portalLength` long. Two or more make a
 * double door that runs straight from one end of its stretch of wall to the other, at least two passages long.
 * The cut is as long as the door and wide enough to cover the wall it replaces, so no wall shows behind it.
 */
export function doorSpans(segments: [Pt, Pt][], guides: Guide[]): DoorSpan[] {
  return chainSegments(segments).map(chain => {
    const curve = snapChain(chain, guides)
    const double = chain.length > 2
    const [a, b] = double ? [curve[0], curve[curve.length - 1]] : snapSegment([chain[0], chain[1]], guides)
    const gap = Math.hypot(b[0] - a[0], b[1] - a[1])
    const half = (double ? Math.max(gap, 2 * PASSAGE_WIDTH) : portalLength('panel', gap)) / 2
    const across = Math.max(DOOR_THICK / 2, ...curve.map(p => offLine([a, b], p) + WALL_WIDTH / 2 + 0.02))
    return { a, b, double, cut: { x0: -half, x1: half, y0: -across, y1: across } }
  })
}

/** One panel of a door (VTTER-208), in the door's frame. */
export interface DoorPanel {
  /** The panel's whole box. Its outline is drawn inside it. */
  box: Box
  /** The light fill, inside the outline. */
  inner: Box
  /** The shaded strips, each four corners inside the outline, on the sides that face screen right and bottom. */
  shades: { side: 'right' | 'bottom'; pts: Pt[] }[]
  /** The middle of the light area left inside the shading, where a keyhole is centred. */
  keyhole: Pt
}

type Side = 'x0' | 'x1' | 'y0' | 'y1'
const NORMAL: Record<Side, Pt> = { x0: [-1, 0], x1: [1, 0], y0: [0, -1], y1: [0, 1] }

/**
 * The panels of a door `len` long, turned `angle` radians on screen (VTTER-208): one, or two equal halves meeting
 * at x = 0. Each panel's outline is DOOR_LOOK.outline wide inside it, and half that where two halves meet, so the line
 * between them is as wide as the outline. The shading goes on the sides that face screen right and screen bottom,
 * whichever way the door is turned, never where the halves meet. Each strip is mitred at 45° at its ends, except an
 * end against the meeting line, which is square.
 */
export function doorPanels(len: number, angle: number, double: boolean): DoorPanel[] {
  const { outline: o, shade: w } = DOOR_LOOK
  const half = len / 2
  const t = DOOR_THICK / 2
  // Screen right and screen down, seen in the door's frame (turned back by the door's angle).
  const [c, s] = [Math.cos(angle), Math.sin(angle)]
  const dot = (k: Side, d: Pt) => NORMAL[k][0] * d[0] + NORMAL[k][1] * d[1]
  const facing = (d: Pt, among: Side[]) => among.reduce((best, k) => (dot(k, d) > dot(best, d) + 1e-9 ? k : best))
  const sides: Side[] = ['x0', 'x1', 'y0', 'y1']
  const bottom = facing([s, c], sides)
  const right = facing([c, -s], sides.filter(k => k !== bottom))
  const boxes: { box: Box; meet: Side | null }[] = double
    ? [{ box: { x0: -half, x1: 0, y0: -t, y1: t }, meet: 'x1' }, { box: { x0: 0, x1: half, y0: -t, y1: t }, meet: 'x0' }]
    : [{ box: { x0: -half, x1: half, y0: -t, y1: t }, meet: null }]
  return boxes.map(({ box, meet }) => {
    const inner: Box = {
      x0: box.x0 + (meet === 'x0' ? o / 2 : o), x1: box.x1 - (meet === 'x1' ? o / 2 : o), y0: box.y0 + o, y1: box.y1 - o,
    }
    const light = { ...inner }
    const cut = (end: Side) => (end === meet ? 0 : w)
    const shades: DoorPanel['shades'] = []
    for (const [name, side] of [['right', right], ['bottom', bottom]] as const) {
      if (side === meet) continue
      if (side === 'x0' || side === 'x1') {
        const x = inner[side]
        const xi = side === 'x1' ? x - w : x + w
        shades.push({ side: name, pts: [[x, inner.y0], [x, inner.y1], [xi, inner.y1 - cut('y1')], [xi, inner.y0 + cut('y0')]] })
        light[side] = xi
      } else {
        const y = inner[side]
        const yi = side === 'y1' ? y - w : y + w
        shades.push({ side: name, pts: [[inner.x0, y], [inner.x1, y], [inner.x1 - cut('x1'), yi], [inner.x0 + cut('x0'), yi]] })
        light[side] = yi
      }
    }
    return { box, inner, shades, keyhole: [(light.x0 + light.x1) / 2, (light.y0 + light.y1) / 2] }
  })
}

/**
 * An open door's leaves (VTTER-129, VTTER-208), in the door's frame as for `openLeaf`. A single door has one leaf,
 * hinged at its left end. A double door has two, each half as long, hinged at either end and swung to the same side.
 */
export function openLeaves(len: number, double: boolean): ReturnType<typeof openLeaf>[] {
  if (!double) return [openLeaf(len)]
  const half = len / 2
  return [
    { hinge: [-half, 0], tip: [-half, -half], arc: { cx: -half, cy: 0, r: half, from: -Math.PI / 2, to: 0 } },
    { hinge: [half, 0], tip: [half, -half], arc: { cx: half, cy: 0, r: half, from: Math.PI, to: (3 * Math.PI) / 2 } },
  ]
}

export const BRIDGE_WIDTH = 0.9
/** How far a bridge reaches past its end hex centres, so it lands on the banks. */
const BRIDGE_OVERHANG = 0.8
/** Hex centres spread less than this across the bridge still make a bridge one hex wide (odd-q lines wobble by 0.43). */
const BRIDGE_WIDE_FROM = 0.6
/** What a wide bridge adds beyond its outermost hex centres, across. */
const BRIDGE_EDGE = 1.3
/** How far from a bridge (in hexes) the route under it is read for its direction. */
const BRIDGE_LOOK = 2

/** The main axis of a set of points (the larger eigenvector of their spread), as a unit vector, or null for fewer than 2. */
function mainAxis(ps: { x: number; y: number }[]): [number, number] | null {
  if (ps.length < 2) return null
  const cx = ps.reduce((a, p) => a + p.x, 0) / ps.length
  const cy = ps.reduce((a, p) => a + p.y, 0) / ps.length
  let sxx = 0, syy = 0, sxy = 0
  for (const p of ps) { sxx += (p.x - cx) ** 2; syy += (p.y - cy) ** 2; sxy += (p.x - cx) * (p.y - cy) }
  const angle = 0.5 * Math.atan2(2 * sxy, sxx - syy)
  return [Math.cos(angle), Math.sin(angle)]
}

/** Where a bridge goes and which way it runs. `under` is the fill Route hexes beneath it, if any. */
export function bridgeOf(g: Grid, hexes: number[], under: ReadonlySet<number>): Bridge | null {
  const pts = hexes.filter(i => i >= 0 && i < hexCount(g)).map(i => hexCenter(g, i, 1))
  if (!pts.length) return null
  const cx = pts.reduce((a, p) => a + p.x, 0) / pts.length
  const cy = pts.reduce((a, p) => a + p.y, 0) / pts.length
  let ux = 1
  let uy = 0
  // Over a route, a bridge lies across it (VTTER-126): the route's way here is the main axis of its hexes within
  // BRIDGE_LOOK of the bridge. With no route under it, a bridge runs along its own hexes.
  const near = [...under].filter(r => hexes.some(h => distance(g, r, h) <= BRIDGE_LOOK)).map(i => hexCenter(g, i, 1))
  const river = near.length >= 2 ? mainAxis(near) : null
  if (river) { ux = -river[1]; uy = river[0] }
  else if (pts.length >= 2) [ux, uy] = mainAxis(pts) ?? [1, 0]
  let half = 0
  let across = 0
  for (const p of pts) {
    half = Math.max(half, Math.abs((p.x - cx) * ux + (p.y - cy) * uy))
    across = Math.max(across, Math.abs((p.x - cx) * -uy + (p.y - cy) * ux))
  }
  // A bridge one hex wide (a single hex, or a line whose centres wobble less than BRIDGE_WIDE_FROM) keeps the plain
  // width. A wider one spans its outermost hex centres plus most of a hex (its inner width is about 1.73).
  const width = across < BRIDGE_WIDE_FROM ? BRIDGE_WIDTH : 2 * across + BRIDGE_EDGE
  return { cx, cy, ux, uy, half: half + BRIDGE_OVERHANG, width }
}

/** What gets drawn for one object, in world units. */
export type Art =
  | { kind: 'shape'; o: MapObject; texture: Texture; rings: Ring[]; raw: Ring[]; exact?: boolean }
  | { kind: 'route'; o: MapObject; texture: Texture; lines: Pt[][]; rings: Ring[] | null; raw: Ring[] | null; exact?: boolean }
  | { kind: 'edges'; o: MapObject; lines: Pt[][]; exact?: boolean }
  | { kind: 'portal'; o: MapObject; segments: [Pt, Pt][] }
  | { kind: 'deck'; o: MapObject; deck: Bridge }
  | { kind: 'hatch'; o: MapObject; centres: Pt[] }
  | { kind: 'dashes'; o: MapObject; lines: Pt[][] }

/** The hexes of the fill Routes under a hex Portal, so a one-hex bridge can lie across them. */
function routeHexesUnder(o: MapObject, hexes: number[], others: readonly MapObject[]): Set<number> {
  const out = new Set<number>()
  const mine = new Set(hexes)
  for (const r of others) {
    if (r === o || r.kind !== 'route' || r.line === 'edge') continue
    const at = decodeRuns(r.at)
    if (at.some(i => mine.has(i))) for (const i of at) out.add(i)
  }
  return out
}

/** True when a wall or fence runs along the boundary of these hexes. */
function isWalled(g: Grid, hexes: number[], others: readonly MapObject[]): boolean {
  const mine = new Set(hexes)
  return others.some(w => w.kind === 'route' && w.line === 'edge' && [...decodeRuns(w.at)].some(e => {
    if (e < 0 || e >= 3 * hexCount(g)) return false
    const { owner, other } = edgeHexes(g, e)
    return mine.has(owner) !== (other !== null && mine.has(other))
  }))
}

/**
 * The straight sides an object is drawn with, if its type is built square: a Route as its straight runs (reaching into
 * the floors in `onto`), anything else as one rectangle when its hexes make one. Empty means it is drawn smooth.
 */
export function squaresFor(g: Grid, o: MapObject, gameSet: GameSetId, onto?: ReadonlySet<number>): Rect[] {
  if (!typeDef(o.type, gameSet)?.square) return []
  if (o.kind === 'route') return runSquares(g, decodeRuns(o.at), onto)
  const one = squareOf(g, decodeRuns(o.at))
  return one ? [one] : []
}

/** The drawing for one object, or null for one drawn as a mark (a Static Object, an Entity, Start, Exit). */
export function artOf(g: Grid, o: MapObject, mapId: string, others: readonly MapObject[], gameSet: GameSetId): Art | null {
  if (isMark(o, gameSet)) return null
  const at = decodeRuns(o.at)
  const seed = `${mapId}|${o.id}`
  // Drawn shapes (VTTER-216) are drawn as they are: no tracing, rounding or snapping, and one outline round those that
  // overlap (VTTER-269). `raw` stays empty, so nothing treats it as a traced outline.
  const areas = (o.shapes ?? []).filter(isArea)
  if (areas.length && !onEdges(o, gameSet) && (o.kind === 'space' || o.kind === 'enclosure' || o.kind === 'route')) {
    const rings = unionRings(areas.map(areaRing))
    const texture = textureOf(o, gameSet)
    return o.kind === 'route'
      ? { kind: 'route', o, texture, lines: [], rings, raw: [], exact: true }
      : { kind: 'shape', o, texture, rings, raw: [], exact: true }
  }
  const drawn = (o.shapes ?? []).flatMap(s => (s.t === 'line' ? lineParts(s) : []))
  if (drawn.length && onEdges(o, gameSet) && o.kind === 'route') return { kind: 'edges', o, lines: drawn, exact: true }
  if (onEdges(o, gameSet)) {
    if (o.kind === 'portal') return { kind: 'portal', o, segments: at.filter(e => e >= 0 && e < 3 * hexCount(g)).map(e => edgeSegment(g, e, 1)) }
    return { kind: 'edges', o, lines: edgeChains(g, at) }
  }
  if (o.kind === 'portal') {
    // A bridge is a deck across the water; any other Portal on a hex (a trap door) is a hatch on each hex.
    if (typeDef(o.type, gameSet)?.symbol === 'deck') {
      const bridge = bridgeOf(g, at, routeHexesUnder(o, at, others))
      return bridge ? { kind: 'deck', o, deck: bridge } : null
    }
    return { kind: 'hatch', o, centres: at.filter(i => i >= 0 && i < hexCount(g)).map(i => { const c = hexCenter(g, i, 1); return [c.x, c.y] as Pt }) }
  }
  // A Patrol is a GM's dashed line through its hexes, not ground anyone walks on (VTTER-207).
  if (o.kind === 'route' && typeDef(o.type, gameSet)?.material === 'none') return { kind: 'dashes', o, lines: routeLines(g, at).map(l => smoothLine(l)) }
  const texture = textureOf(o, gameSet)
  if (o.kind === 'route') {
    // A route painted as an area (two or more hexes wide), or one with walls along it, is one smooth band that the
    // walls can follow; a thin open one is a path through hex centres.
    if (isWide(g, at) || isWalled(g, at, others)) return { kind: 'route', o, texture, lines: [], ...shapeParts(g, at, seed, squaresFor(g, o, gameSet)) }
    return { kind: 'route', o, texture, lines: routeLines(g, at).map(l => smoothLine(l)), rings: null, raw: null }
  }
  const { raw, rings } = shapeParts(g, at, seed, squaresFor(g, o, gameSet))
  return { kind: 'shape', o, texture, rings, raw }
}

/**
 * What an object's drawing depends on, so the canvas rebuilds it only when this changes. A bridge also depends on
 * the routes under it, so its key carries its placement.
 */
export function artKey(g: Grid, o: MapObject, mapId: string, others: readonly MapObject[], gameSet: GameSetId): string {
  const base = `${mapId}|${o.kind}|${o.type}|${o.material ?? ''}|${o.line ?? ''}|${o.at.join(',')}|${o.shapes ? JSON.stringify(o.shapes) : ''}`
  // A fill Route changes shape when walls are added along it.
  if (o.kind === 'route' && o.line !== 'edge') return `${base}|${isWalled(g, [...decodeRuns(o.at)], others)}`
  if (o.kind !== 'portal' || typeDef(o.type, gameSet)?.symbol !== 'deck') return base
  const at = decodeRuns(o.at)
  if (at.length !== 1) return base
  return `${base}|${[...routeHexesUnder(o, at, others)].sort((a, b) => a - b).join(',')}`
}

/** How far inside the map's outermost straight line the art's frame sits, so rounded border notches never show. */
export const FRAME_INSET = 0.3

/**
 * The straight frame the art is clipped to, in world units: inside the zigzag of the map's border hexes on all four
 * sides. Left and right, the border notches sit at x = 0.5 and x = 1.5 × width; top and bottom, at half a hex height
 * and at height × hex height. Smoothing can pull a notch in by up to about a quarter, hence the inset.
 */
export function frameOf(g: Grid): { x0: number; y0: number; x1: number; y1: number } {
  const h = Math.sqrt(3)
  return { x0: 0.5 + FRAME_INSET, y0: h / 2 + FRAME_INSET, x1: 1.5 * g.width - FRAME_INSET, y1: h * g.height - FRAME_INSET }
}

/** Bounding box of rings or lines, in world units. */
export function boundsOf(parts: Pt[][]): { x0: number; y0: number; x1: number; y1: number } {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const part of parts) for (const [x, y] of part) {
    if (x < x0) x0 = x
    if (y < y0) y0 = y
    if (x > x1) x1 = x
    if (y > y1) y1 = y
  }
  return { x0, y0, x1, y1 }
}

/** Floors that are drawn as one: they sit together inside walls, so they share an outline (`floorGroups`). */
export interface FloorGroup { id: string; members: string[]; hexes: number[]; squares: Map<string, Rect[]> }

/**
 * An object that covers no hexes of its own but holds walls and floors, such as a generated cave: its floors are drawn
 * inside one outline, which the walls follow, so a passage meets a chamber without a pinch.
 */
export function floorGroups(map: Pick<MapDoc, 'objects' | 'width' | 'height'> & Partial<Pick<MapDoc, 'gameSet'>>): FloorGroup[] {
  return map.objects.filter(p => !p.at.length).flatMap(p => {
    const children = map.objects.filter(o => o.on === p.id)
    const floors = children.filter(o => !isMark(o, map.gameSet) && !onEdges(o, map.gameSet) && o.kind !== 'portal' && o.at.length)
    // The walls sit on the holder, or each on the floor it encloses (a dungeon's rooms, VTTER-207).
    const walled = (id: string) => map.objects.some(o => o.on === id && o.kind === 'route' && o.line === 'edge')
    if (!floors.length || !(walled(p.id) || floors.some(f => walled(f.id)))) return []
    const hexes = new Set(floors.flatMap(o => [...decodeRuns(o.at)]))
    const squares = new Map(floors.flatMap(o => {
      // A floor drawn as rectangles (VTTER-216) lays the shared outline onto exactly those rectangles.
      const drawn = (o.shapes ?? []).flatMap(s => (s.t === 'rect' ? [rectOf(s)] : []))
      const r = drawn.length && drawn.length === o.shapes?.length ? drawn : squaresFor(map, o, map.gameSet, hexes)
      return r.length ? [[o.id, r] as const] : []
    }))
    return [{ id: p.id, members: floors.map(o => o.id), hexes: [...hexes], squares }]
  })
}

/**
 * The objects with a drawing, in draw order: lower layers first, and on the same layer the earlier object first,
 * so the one that wins a hex in `paintOf` is also the one drawn on top.
 */
export function drawOrder(map: Pick<MapDoc, 'objects'> & Partial<Pick<MapDoc, 'gameSet'>>): MapObject[] {
  const byId = new Map(map.objects.map(o => [o.id, o]))
  const depthOf = (o: MapObject) => {
    let d = 0
    const seen = new Set<string>()
    for (let cur: MapObject | undefined = o; cur && !seen.has(cur.id); cur = cur.on ? byId.get(cur.on) : undefined) { seen.add(cur.id); d++ }
    return d
  }
  return map.objects
    .map((o, k) => ({ o, k, d: depthOf(o) }))
    .filter(({ o }) => !isMark(o, map.gameSet))
    .sort((a, b) => a.d - b.d || a.k - b.k)
    .map(({ o }) => o)
}
