// The outline of several drawn areas together (VTTER-269, ADR 0016): what a layer built from overlapping shapes is
// drawn as, with no line where one shape crosses another. Drawing only: the hexes under a layer are worked out shape by
// shape (mapShape.ts). Pure.
import type { Pt, Ring } from './mapArt.ts'

/** Points nearer than this are one point. Shapes are stored to 0.01, so nothing an author draws is this small. */
const SAME = 1e-7
/** How far to each side of a piece of outline to look, to tell whether it is on the edge of the whole. */
const ASIDE = 1e-6

interface Box { x0: number; y0: number; x1: number; y1: number }
const boxOf = (pts: readonly Pt[]): Box => ({
  x0: Math.min(...pts.map(p => p[0])), y0: Math.min(...pts.map(p => p[1])),
  x1: Math.max(...pts.map(p => p[0])), y1: Math.max(...pts.map(p => p[1])),
})
const meet = (a: Box, b: Box) => a.x0 <= b.x1 + SAME && b.x0 <= a.x1 + SAME && a.y0 <= b.y1 + SAME && b.y0 <= a.y1 + SAME

/** Even-odd, as `pointInShape` reads a polygon: one that crosses itself has holes. */
function inRing(ring: Ring, x: number, y: number): boolean {
  let inside = false
  for (let a = 0, b = ring.length - 1; a < ring.length; b = a++) {
    const [xa, ya] = ring[a]
    const [xb, yb] = ring[b]
    if (ya > y !== yb > y && x < ((xb - xa) * (y - ya)) / (yb - ya) + xa) inside = !inside
  }
  return inside
}

/** Gives every point a number, the same one for points that are the same but for rounding. */
function numbering() {
  const pts: Pt[] = []
  const cells = new Map<string, number>()
  const cell = (v: number) => Math.round(v / SAME)
  return {
    pts,
    of([x, y]: Pt): number {
      const [cx, cy] = [cell(x), cell(y)]
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        const had = cells.get(`${cx + dx},${cy + dy}`)
        if (had !== undefined) return had
      }
      cells.set(`${cx},${cy}`, pts.length)
      return pts.push([x, y]) - 1
    },
  }
}

/** One outline round rings that touch or overlap, or null if its pieces don't join up. */
function merge(rings: readonly Ring[]): Ring[] | null {
  const nodes = numbering()
  const boxes = rings.map(boxOf)
  const segs = rings.flatMap(ring => ring.map((a, k) => ({ a, b: ring[(k + 1) % ring.length] })))
    .filter(s => s.a[0] !== s.b[0] || s.a[1] !== s.b[1])
    .map(s => ({ ...s, box: boxOf([s.a, s.b]), len: Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]), cuts: [] as { t: number; n: number }[] }))
  type Seg = (typeof segs)[number]
  /** Cut a side at a point lying on it. */
  const cutAt = (s: Seg, p: Pt) => {
    const [dx, dy] = [(s.b[0] - s.a[0]) / s.len, (s.b[1] - s.a[1]) / s.len]
    const along = (p[0] - s.a[0]) * dx + (p[1] - s.a[1]) * dy
    const off = Math.abs((p[1] - s.a[1]) * dx - (p[0] - s.a[0]) * dy)
    if (off <= SAME && along > SAME && along < s.len - SAME) s.cuts.push({ t: along, n: nodes.of(p) })
  }
  // The corners first, so a crossing that falls on one is that corner.
  for (const s of segs) s.cuts.push({ t: 0, n: nodes.of(s.a) }, { t: s.len, n: nodes.of(s.b) })
  for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
    const [s, o] = [segs[i], segs[j]]
    if (!meet(s.box, o.box)) continue
    cutAt(s, o.a); cutAt(s, o.b); cutAt(o, s.a); cutAt(o, s.b)
    const [rx, ry, qx, qy] = [s.b[0] - s.a[0], s.b[1] - s.a[1], o.b[0] - o.a[0], o.b[1] - o.a[1]]
    const den = rx * qy - ry * qx
    if (!den) continue
    const t = ((o.a[0] - s.a[0]) * qy - (o.a[1] - s.a[1]) * qx) / den
    const u = ((o.a[0] - s.a[0]) * ry - (o.a[1] - s.a[1]) * rx) / den
    if (t <= 0 || t >= 1 || u <= 0 || u >= 1) continue
    const n = nodes.of([s.a[0] + t * rx, s.a[1] + t * ry])
    s.cuts.push({ t: t * s.len, n })
    o.cuts.push({ t: u * o.len, n })
  }

  const inside = (x: number, y: number) =>
    rings.some((r, k) => x >= boxes[k].x0 && x <= boxes[k].x1 && y >= boxes[k].y0 && y <= boxes[k].y1 && inRing(r, x, y))
  // Keep each piece with the whole on one side of it only. Two shapes sharing a side give that piece once.
  const seen = new Set<string>()
  const joins = new Map<number, Set<number>>()
  const join = (a: number, b: number) => { if (!joins.has(a)) joins.set(a, new Set()); joins.get(a)!.add(b) }
  for (const s of segs) {
    s.cuts.sort((a, b) => a.t - b.t)
    for (let k = 1; k < s.cuts.length; k++) {
      const [m, n] = [s.cuts[k - 1].n, s.cuts[k].n]
      const key = m < n ? `${m},${n}` : `${n},${m}`
      if (m === n || seen.has(key)) continue
      seen.add(key)
      const [p, q] = [nodes.pts[m], nodes.pts[n]]
      const len = Math.hypot(q[0] - p[0], q[1] - p[1])
      const [x, y] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]
      const [ox, oy] = [(-(q[1] - p[1]) / len) * ASIDE, ((q[0] - p[0]) / len) * ASIDE]
      if (inside(x + ox, y + oy) !== inside(x - ox, y - oy)) { join(m, n); join(n, m) }
    }
  }

  // Follow the pieces round into closed rings.
  const out: Ring[] = []
  for (const [start, from] of joins) {
    while (from.size) {
      const ring: Ring = []
      let at = start
      do {
        ring.push(nodes.pts[at])
        const next = joins.get(at)!.values().next().value
        if (next === undefined) return null
        joins.get(at)!.delete(next)
        joins.get(next)!.delete(at)
        at = next
      } while (at !== start)
      out.push(ring)
    }
  }
  return out
}

/**
 * The outline of areas taken together, as rings to fill even-odd. One area is its own ring, untouched, and so is each
 * area that no other comes near.
 */
export function unionRings(rings: readonly Ring[]): Ring[] {
  const boxes = rings.map(boxOf)
  const left = new Set(rings.keys())
  const out: Ring[] = []
  for (const first of rings.keys()) {
    if (!left.delete(first)) continue
    // Everything this one touches, directly or through others.
    const group = [first]
    for (const k of group) for (const m of [...left]) if (meet(boxes[k], boxes[m])) { left.delete(m); group.push(m) }
    const own = group.map(k => rings[k])
    out.push(...(own.length > 1 ? merge(own) ?? own : own))
  }
  return out
}
