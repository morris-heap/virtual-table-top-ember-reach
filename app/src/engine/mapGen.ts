// Map generators (VTTER-74): maze, cave, and rooms-and-corridors. Pure: the same seed always gives the
// same map, and there is always a path from the start marker to the exit marker. Output is ordinary map
// objects (docs/map-model/), so a generated map is edited exactly like a hand-made one. A cave or a dungeon is
// chambers (Enclosures) joined by passages (fill Routes that link them), inside walls (edge Routes). A maze is all
// paths. Nothing is painted where there is only rock.

import type { Rng } from './dice.ts'
import { colOf, distance, edgeBetween, indexOf, inGrid, neighbours, rowOf, type Grid } from './hex.ts'
import { addObject, MAP_LIMITS, newMap, updateObject, type MapDoc, type MapObject } from './mapModel.ts'
import { encodeRuns } from './runs.ts'

export const GENERATORS = [
  { id: 'maze', label: 'Maze' },
  { id: 'cave', label: 'Cave' },
  { id: 'rooms', label: 'Rooms and corridors' },
] as const
export type GeneratorId = (typeof GENERATORS)[number]['id']

/** A seeded RNG (mulberry32), so a seed typed by the author always gives the same map. */
export function seededRng(seed: string): Rng {
  // FNV-1a over the seed's characters.
  let h = 2166136261
  for (let k = 0; k < seed.length; k++) {
    h ^= seed.charCodeAt(k)
    h = Math.imul(h, 16777619)
  }
  let a = h >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const pick = (rng: Rng, n: number) => Math.floor(rng() * n)

/** A chamber or room: its hexes, and the hex passages lead to. */
interface Chamber { hexes: number[]; centre: number }

/** A passage dug between two chambers: the hexes it adds, in order, and the chambers (by number) it joins. */
interface Passage { hexes: number[]; joins: [number, number] }

/** A carved layout: which hexes are open floor, the chambers and passages (none in a maze), and the start and exit. */
interface Layout {
  open: Uint8Array
  chambers: Chamber[]
  passages: Passage[]
  /** A maze's passages, as `linkKey` pairs: open neighbours without one have a wall between them. Left out, all connect. */
  links?: Set<string>
  start: number
  exit: number
}

/** Off the map's outer ring. Generators only carve here, so a wall can close on every side of the floor. */
const inside = (g: Grid, i: number) => colOf(g, i) > 0 && rowOf(g, i) > 0 && colOf(g, i) < g.width - 1 && rowOf(g, i) < g.height - 1

const linkKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`)

/** Breadth-first distances over open, connected hexes from `from` (-1 where unreachable). */
function reach(g: Grid, open: Uint8Array, from: number, links?: Set<string>): Int32Array {
  const dist = new Int32Array(open.length).fill(-1)
  dist[from] = 0
  const queue = [from]
  for (let k = 0; k < queue.length; k++) {
    const cur = queue[k]
    for (const nb of neighbours(g, cur)) {
      if (open[nb] && dist[nb] < 0 && (!links || links.has(linkKey(cur, nb)))) { dist[nb] = dist[cur] + 1; queue.push(nb) }
    }
  }
  return dist
}

/** The open hex farthest (by steps) from `from`. */
function farthest(dist: Int32Array): number {
  let best = 0
  for (let i = 1; i < dist.length; i++) if (dist[i] > dist[best]) best = i
  return best
}

/** Step hex by hex from `a` toward `b`, always to the neighbour closest to `b`. Returns every hex walked, both ends included. */
function walk(g: Grid, a: number, b: number): number[] {
  const out = [a]
  let cur = a
  while (cur !== b) {
    let best = cur
    let bestD = Infinity
    for (const nb of neighbours(g, cur)) {
      if (!inside(g, nb)) continue
      const d = distance(g, nb, b)
      if (d < bestD) { bestD = d; best = nb }
    }
    cur = best
    out.push(cur)
  }
  return out
}

function maze(g: Grid, rng: Rng): Layout {
  // Cells sit on odd columns and odd rows. On flat-topped odd-q hexes, a cell reaches the one two columns along
  // through the hex between, and the one two rows down likewise, so the maze is a grid maze drawn in hexes.
  const cw = Math.floor((g.width - 1) / 2)
  const ch = Math.floor((g.height - 1) / 2)
  const open = new Uint8Array(g.width * g.height)
  const seen = new Uint8Array(cw * ch)
  const cellHex = (c: number, r: number) => indexOf(g, 2 * c + 1, 2 * r + 1)
  const links = new Set<string>()
  const stack: [number, number][] = [[0, 0]]
  seen[0] = 1
  open[cellHex(0, 0)] = 1
  while (stack.length) {
    const [c, r] = stack[stack.length - 1]
    const options = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const)
      .map(([dc, dr]) => [c + dc, r + dr] as const)
      .filter(([nc, nr]) => nc >= 0 && nr >= 0 && nc < cw && nr < ch && !seen[nr * cw + nc])
    if (!options.length) { stack.pop(); continue }
    const [nc, nr] = options[pick(rng, options.length)]
    seen[nr * cw + nc] = 1
    // The hex between the two cells.
    const between = nc !== c ? indexOf(g, 2 * Math.min(c, nc) + 2, 2 * r + 1) : indexOf(g, 2 * c + 1, 2 * Math.min(r, nr) + 2)
    open[between] = 1
    open[cellHex(nc, nr)] = 1
    links.add(linkKey(cellHex(c, r), between))
    links.add(linkKey(between, cellHex(nc, nr)))
    stack.push([nc, nr])
  }
  const start = cellHex(0, 0)
  return { open, chambers: [], passages: [], links, start, exit: farthest(reach(g, open, start, links)) }
}

/**
 * Open the chambers and dig a passage for each pair, along `route`. A passage is only what it adds: where it crosses
 * a chamber or an earlier passage, that floor is already there. The start is in the first chamber, and the exit in the
 * one farthest from it.
 */
function connect(g: Grid, chambers: Chamber[], pairs: [number, number][], route: (a: number, b: number) => number[]): Layout {
  const open = new Uint8Array(g.width * g.height)
  for (const c of chambers) for (const i of c.hexes) open[i] = 1
  const passages: Passage[] = []
  for (const [a, b] of pairs) {
    const added: number[] = []
    for (const i of route(chambers[a].centre, chambers[b].centre)) {
      if (!open[i]) { open[i] = 1; added.push(i) }
    }
    if (added.length) passages.push({ hexes: added, joins: [a, b] })
  }
  const start = chambers[0].centre
  const dist = reach(g, open, start)
  const exit = chambers.slice(1).reduce((best, c) => (dist[c.centre] > dist[best] ? c.centre : best), start)
  // One chamber: cross it.
  if (exit === start) {
    const [first] = chambers[0].hexes
    return { open, chambers, passages, start: first, exit: chambers[0].hexes[chambers[0].hexes.length - 1] }
  }
  return { open, chambers, passages, start, exit }
}

/** Too small for several chambers: everything inside the outer ring is one. */
function wholeMap(g: Grid): Chamber {
  const hexes = Array.from({ length: g.width * g.height }, (_, i) => i).filter(i => inside(g, i))
  return { hexes, centre: hexes[Math.floor(hexes.length / 2)] }
}

/** Irregular chambers with ragged rims, apart from each other, joined to their nearest neighbour by winding passages. */
function cave(g: Grid, rng: Rng): Layout {
  const n = g.width * g.height
  const taken = new Uint8Array(n)
  const chambers: Chamber[] = []
  const target = Math.max(2, Math.min(24, Math.round(n / 110)))
  const largest = Math.max(1, Math.min(4, Math.floor((Math.min(g.width, g.height) - 3) / 2)))
  for (let tries = 0; tries < target * 40 && chambers.length < target; tries++) {
    const centre = indexOf(g, 1 + pick(rng, g.width - 2), 1 + pick(rng, g.height - 2))
    const radius = Math.max(1, Math.min(largest, 2 + pick(rng, 3)))
    const hexes: number[] = []
    for (let i = 0; i < n; i++) {
      const d = distance(g, centre, i)
      if (inside(g, i) && (d < radius || (d === radius && rng() < 0.55))) hexes.push(i)
    }
    if (hexes.some(i => taken[i] || neighbours(g, i).some(nb => taken[nb]))) continue
    for (const i of hexes) taken[i] = 1
    chambers.push({ hexes, centre })
  }
  if (chambers.length < 2) return connect(g, [wholeMap(g)], [], () => [])

  // Each chamber in turn joins the nearest one already joined, so every chamber is reached.
  const joined = [0]
  const pairs: [number, number][] = []
  while (joined.length < chambers.length) {
    let best: [number, number] = [0, 0]
    let bestD = Infinity
    for (const a of joined) {
      chambers.forEach((c, b) => {
        if (joined.includes(b)) return
        const d = distance(g, chambers[a].centre, c.centre)
        if (d < bestD) { bestD = d; best = [a, b] }
      })
    }
    pairs.push(best)
    joined.push(best[1])
  }
  const clamp = (v: number, max: number) => Math.max(1, Math.min(max - 2, v))
  // A passage bends through a point off to one side of the middle.
  return connect(g, chambers, pairs, (a, b) => {
    const via = indexOf(g,
      clamp(Math.round((colOf(g, a) + colOf(g, b)) / 2) + pick(rng, 7) - 3, g.width),
      clamp(Math.round((rowOf(g, a) + rowOf(g, b)) / 2) + pick(rng, 7) - 3, g.height))
    return [...walk(g, a, via), ...walk(g, via, b).slice(1)]
  })
}

/** The hexes from `a` to `b` in two straight legs, both ends included. A row of hexes is as straight as a column. */
function elbow(g: Grid, a: number, b: number, rowFirst: boolean): number[] {
  const corner = rowFirst ? indexOf(g, colOf(g, b), rowOf(g, a)) : indexOf(g, colOf(g, a), rowOf(g, b))
  const leg = (from: number, to: number) => {
    const out = [from]
    const step = rowOf(g, from) === rowOf(g, to) ? 1 : g.width
    for (let i = from; i !== to;) { i += to > from ? step : -step; out.push(i) }
    return out
  }
  return [...leg(a, corner), ...leg(corner, b).slice(1)]
}

function rooms(g: Grid, rng: Rng): Layout {
  const n = g.width * g.height
  const taken = new Uint8Array(n)
  const placed: Chamber[] = []
  const target = Math.max(2, Math.min(12, Math.round(n / 120)))
  for (let tries = 0; tries < target * 30 && placed.length < target; tries++) {
    const w = Math.min(g.width - 2, 3 + pick(rng, 5))
    const h = Math.min(g.height - 2, 2 + pick(rng, 4))
    if (w < 1 || h < 1) break
    const c0 = 1 + pick(rng, Math.max(1, g.width - w - 1))
    const r0 = 1 + pick(rng, Math.max(1, g.height - h - 1))
    const hexes: number[] = []
    let clash = false
    for (let c = c0 - 1; c <= c0 + w && !clash; c++) {
      for (let r = r0 - 1; r <= r0 + h; r++) {
        if (inGrid(g, c, r) && taken[indexOf(g, c, r)]) { clash = true; break }
      }
    }
    if (clash) continue
    for (let c = c0; c < c0 + w; c++) for (let r = r0; r < r0 + h; r++) if (inGrid(g, c, r)) hexes.push(indexOf(g, c, r))
    if (!hexes.length) continue
    for (const i of hexes) taken[i] = 1
    placed.push({ hexes, centre: hexes[Math.floor(hexes.length / 2)] })
  }
  if (!placed.length) return connect(g, [wholeMap(g)], [], () => [])
  // Join the rooms left to right, so the corridors read as a route through the dungeon.
  placed.sort((a, b) => colOf(g, a.centre) - colOf(g, b.centre))
  const pairs = placed.slice(1).map((_, k): [number, number] => [k, k + 1])
  // Hallways turn once: along a row, then down a column, or the other way about.
  return connect(g, placed, pairs, (a, b) => elbow(g, a, b, rng() < 0.5))
}

/** Split runs into pieces of at most `max` numbers, so no object breaks the runs-per-object limit. */
export function chunkRuns(runs: number[], max = MAP_LIMITS.runNumbersMax): number[][] {
  const size = Math.max(2, max - (max % 2))
  const out: number[][] = []
  for (let k = 0; k < runs.length; k += size) out.push(runs.slice(k, k + size))
  return out
}

const cutsCorner = (g: Grid, links: Set<string>, a: number, b: number) =>
  neighbours(g, a).some(c => links.has(linkKey(a, c)) && links.has(linkKey(b, c)))

/**
 * The edges to wall off: between an open hex and rock, or between two open hexes of a maze that don't connect. Two
 * hexes of a maze that both open onto a third are left open between them: that only cuts a corner, where a wall would
 * be a stub poking into the passage.
 */
function wallEdges(g: Grid, l: Layout): number[] {
  const out = new Set<number>()
  for (let a = 0; a < l.open.length; a++) {
    if (!l.open[a]) continue
    for (const b of neighbours(g, a)) {
      if (l.open[b] && (!l.links || l.links.has(linkKey(a, b)) || cutsCorner(g, l.links, a, b))) continue
      out.add(edgeBetween(g, a, b)!)
    }
  }
  return [...out]
}

/** What a generator calls the parts of a cave and of a dungeon. */
const PARTS = {
  cave: { whole: 'The cave', chamber: 'cavern', label: 'Chamber', passage: 'tunnel' },
  rooms: { whole: 'The dungeon', chamber: 'room', label: 'Room', passage: 'hallway' },
} as const

/**
 * Generate a map. The same kind, size and seed always give the same map. A maze is its Path Routes with walls on them.
 * A cave or a dungeon is one Enclosure holding the passages (winding Tunnel Routes, or straight Hallway
 * Routes, each linked to the two chambers it joins), the chambers on them, and the walls around it all. Both have Start and Exit markers.
 */
export function generateMap(kind: GeneratorId, name: string, size: string, seed: string, width?: number, height?: number, gameSet?: string): Omit<MapDoc, 'id' | 'updatedAt'> {
  let map = newMap(name, size, width, height, gameSet)
  const g: Grid = { width: map.width, height: map.height }
  const rng = seededRng(`${kind}:${g.width}x${g.height}:${seed}`)
  const layout = kind === 'maze' ? maze(g, rng) : kind === 'cave' ? cave(g, rng) : rooms(g, rng)

  const add = (type: string, init: Partial<MapObject>) => {
    const r = addObject(map, type, init)
    map = r.map
    return r.id
  }
  /** One object, or numbered pieces when its runs are too many for one. Returns the first one's id. */
  const addAll = (type: string, label: string, indexes: Iterable<number>, on?: string) =>
    chunkRuns(encodeRuns(indexes)).map((at, k, parts) =>
      add(type, { at, name: parts.length > 1 ? `${label} ${k + 1}` : label, ...(on ? { on } : {}) }))[0]

  let walled: string
  if (kind === 'maze') {
    const open: number[] = []
    layout.open.forEach((o, i) => { if (o) open.push(i) })
    walled = addAll('path', 'Paths', open)
  } else {
    const part = PARTS[kind]
    // It holds the parts and covers no hexes of its own: they are the floor.
    walled = add('underground', { name: part.whole, at: [] })
    // Passages first, so the chambers are drawn over their ends.
    const passages = layout.passages.map((p, k) => add(part.passage, {
      on: walled, name: `Passage ${k + 1}`, at: encodeRuns(p.hexes), ends: [p.hexes[0], p.hexes[p.hexes.length - 1]],
    }))
    const chambers = layout.chambers.map((c, k) => add(part.chamber, { on: walled, name: `${part.label} ${k + 1}`, at: encodeRuns(c.hexes) }))
    layout.passages.forEach((p, k) => { map = updateObject(map, passages[k], { links: p.joins.map(j => chambers[j]) }) })
  }
  addAll('wall', 'Walls', wallEdges(g, layout), walled)
  add('start', { at: [layout.start, 1], name: 'Start' })
  add('exit', { at: [layout.exit, 1], name: 'Exit' })
  return map
}

/** Where the Start and Exit markers are, if the map has them. */
export function markers(map: Pick<MapDoc, 'objects'>): { start?: number; exit?: number } {
  const at = (type: string) => map.objects.find(o => o.type === type)?.at[0]
  return { start: at('start'), exit: at('exit') }
}
