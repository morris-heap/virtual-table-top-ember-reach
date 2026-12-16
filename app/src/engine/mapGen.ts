// Map generators (VTTER-74): maze, cave, and dungeon (rooms, doors and a Boss room, VTTER-207). Pure: the same seed always gives the
// same map, and there is always a path from the start marker to the exit marker. Output is ordinary map
// objects (docs/map-model/), so a generated map is edited exactly like a hand-made one. A cave or a dungeon is
// chambers (Enclosures) joined by passages (fill Routes that link them), inside walls (edge Routes). A maze is all
// paths. Nothing is painted where there is only rock.

import type { Rng } from './dice.ts'
import { colOf, distance, edgeBetween, edgeHexes, edgeSegment, indexOf, inGrid, neighbours, rowOf, type Grid } from './hex.ts'
import {
  addObject, MAP_LIMITS, newMap, typeDef, updateObject, variantIds, variantLabel, variantSetOf, type MapDoc, type MapObject,
} from './mapModel.ts'
import { encodeRuns } from './runs.ts'

export const GENERATORS = [
  { id: 'maze', label: 'Maze' },
  { id: 'cave', label: 'Cave' },
  { id: 'rooms', label: 'Dungeon' },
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

/**
 * A chamber or room: its hexes, and the hex passages lead to. In a dungeon (VTTER-207) a room's walls have a seeded
 * `wall` material, and a grotto is a natural cavern holding an underground `lake`.
 */
interface Chamber { hexes: number[]; centre: number; wall?: string; grotto?: boolean; lake?: number[]; /** A secret room: Hidden, reached only by a secret passage. */ secret?: boolean }

/** How a passage is dug: a straight hall, a winding tunnel, or a natural tunnel that needs no doors (to a grotto). */
type Style = 'hall' | 'tunnel' | 'natural'

/** A link to dig between two chambers, and how. */
interface Link { joins: [number, number]; style: Style; secret?: boolean; width?: number }

/**
 * A passage dug between two chambers: the hexes it adds, in order, and the chambers (by number) it joins. It is
 * secret when it is one of a dungeon's shortcuts (VTTER-207).
 */
interface Passage { hexes: number[]; joins: [number, number]; style: Style; secret?: boolean }

/** A carved layout: which hexes are open floor, the chambers and passages (none in a maze), and the start and exit. */
interface Layout {
  open: Uint8Array
  chambers: Chamber[]
  passages: Passage[]
  /** A maze's passages, as `linkKey` pairs: open neighbours without one have a wall between them. Left out, all connect. */
  links?: Set<string>
  start: number
  exit: number
  /** The chamber that is the Boss room, in a dungeon. */
  boss?: number
  /** Every route walked between chambers, even one that dug nothing new, so a dungeon can put doors on each. */
  routes?: { route: number[]; link: Link; added: number[] }[]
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
function connect(
  g: Grid, chambers: Chamber[], links: Link[],
  route: (a: number, b: number, link: Link, open: Uint8Array, reached: Uint8Array) => number[],
): Layout {
  const open = new Uint8Array(g.width * g.height)
  for (const c of chambers) for (const i of c.hexes) open[i] = 1
  const inChamber = open.slice()
  const passages: Passage[] = []
  const routes: { route: number[]; link: Link; added: number[] }[] = []
  // The floor already joined to the first chamber, which a new passage can meet (VTTER-212): chambers a passage has
  // really joined, and the passages themselves. Floor that is only beside it, behind a wall, doesn't count.
  const chamberAt = new Int32Array(g.width * g.height).fill(-1)
  chambers.forEach((c, k) => { for (const i of c.hexes) chamberAt[i] = k })
  const reached = new Uint8Array(g.width * g.height)
  const join = (k: number) => { for (const i of chambers[k]?.hexes ?? []) reached[i] = 1 }
  join(0)
  for (const link of links) {
    const [a, b] = link.joins
    const added: number[] = []
    const walked = route(chambers[a].centre, chambers[b].centre, link, open, reached)
    // Everything the route walks is joined up now: the chambers it enters, and its own floor.
    for (const i of walked) { if (chamberAt[i] >= 0) join(chamberAt[i]); else reached[i] = 1 }
    const mine = new Set(walked)
    // The route is the middle of the passage; a wide one is dug as a band around it, outside the chambers (VTTER-207),
    // and never against another passage's floor, so it doesn't wrap round it (VTTER-212).
    const besideOther = (i: number) => neighbours(g, i).some(nb => open[nb] && !inChamber[nb] && !mine.has(nb))
    for (const i of [...walked, ...band(g, walked, link.width ?? 1, i => inChamber[i] === 1 || besideOther(i))]) {
      if (!open[i]) { open[i] = 1; reached[i] = 1; added.push(i) }
    }
    routes.push({ route: walked, link, added })
    // A passage that had to cross a room is two pieces of floor, one each side: each is a passage of its own (VTTER-212).
    for (const piece of pieces(g, added)) {
      passages.push({ hexes: piece, joins: [link.joins[0], link.joins[1]], style: link.style, ...(link.secret ? { secret: true } : {}) })
    }
  }
  // A stub of one or two hexes, where a passage met another just outside a room, is folded into the passage it meets:
  // it reads as that passage widening to the door, not as a hallway of its own (VTTER-212).
  for (let k = passages.length - 1; k >= 0; k--) {
    const p = passages[k]
    if (p.hexes.length >= 3 || p.secret) continue
    const mine = new Set(p.hexes)
    const into = passages.find(q => q !== p && !q.secret && q.hexes.some(h => neighbours(g, h).some(nb => mine.has(nb))))
    // A sliver scraped off the rim of a grotto, a natural cavern, is a bulge of the cavern itself.
    const cave = into ? undefined : chambers.find(c => c.grotto && c.hexes.some(h => neighbours(g, h).some(nb => mine.has(nb))))
    if (!into && !cave) continue
    ;(into ?? cave)!.hexes.push(...p.hexes)
    passages.splice(k, 1)
  }
  const start = chambers[0].centre
  const dist = reach(g, open, start)
  const exit = chambers.slice(1).reduce((best, c) => (dist[c.centre] > dist[best] ? c.centre : best), start)
  // One chamber: cross it.
  if (exit === start) {
    const [first] = chambers[0].hexes
    return { open, chambers, passages, routes, start: first, exit: chambers[0].hexes[chambers[0].hexes.length - 1] }
  }
  return { open, chambers, passages, routes, start, exit }
}

/**
 * The hexes that make a passage `width` hexes wide around its middle line (VTTER-207). Along a row the band reaches
 * down (and, at 3, up); along a column it reaches right (and, at 3, left). Never onto the map's outer ring.
 */
function band(g: Grid, path: number[], width: number, skip: (i: number) => boolean = () => false): number[] {
  if (width <= 1) return []
  const out: number[] = []
  const at = (c: number, r: number) => { if (inside(g, indexOf(g, c, r)) && !skip(indexOf(g, c, r))) out.push(indexOf(g, c, r)) }
  path.forEach((i, k) => {
    const next = path[k + 1] ?? path[k - 1]
    if (next === undefined || skip(i)) return
    const [c, r] = [colOf(g, i), rowOf(g, i)]
    if (rowOf(g, next) === r) { at(c, r + 1); if (width >= 3) at(c, r - 1) }
    else { at(c + 1, r); if (width >= 3) at(c - 1, r) }
  })
  return out
}

/** Split hexes into their connected pieces, each in the order the hexes came (VTTER-212). */
function pieces(g: Grid, hexes: number[]): number[][] {
  const left = new Set(hexes)
  const out: number[][] = []
  for (const start of hexes) {
    if (!left.has(start)) continue
    const piece = new Set([start])
    left.delete(start)
    for (const h of piece) for (const nb of neighbours(g, h)) if (left.has(nb)) { left.delete(nb); piece.add(nb) }
    out.push(hexes.filter(h => piece.has(h)))
  }
  return out
}

/**
 * Trim a path to end at its first clean junction (VTTER-212). It is dug from its far end (`path` runs near → far), back
 * toward the floor already joined to the start (`reached`), and stops at the first hex that is that floor, or that is
 * beside a passage of it, stepping onto it. So a new passage meets an old one once, as a junction, instead of running
 * through it or along it. The result still runs near → far.
 */
export function toJunction(g: Grid, path: number[], reached: Uint8Array, inChamber: (i: number) => boolean): number[] {
  const back = [...path].reverse()
  for (let k = 0; k < back.length; k++) {
    const i = back[k]
    if (reached[i]) return back.slice(0, k + 1).reverse()
    if (inChamber(i)) continue
    const joint = neighbours(g, i).find(nb => reached[nb] && !inChamber(nb))
    if (joint !== undefined) return [joint, ...back.slice(0, k + 1).reverse()]
  }
  return path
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
  const links: Link[] = []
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
    links.push({ joins: best, style: 'tunnel' })
    joined.push(best[1])
  }
  return connect(g, chambers, links, (a, b) => winding(g, a, b, rng))
}

/** A passage that bends through a point off to one side of the middle: a cave's tunnel. */
function winding(g: Grid, a: number, b: number, rng: Rng): number[] {
  const clamp = (v: number, max: number) => Math.max(1, Math.min(max - 2, v))
  const via = indexOf(g,
    clamp(Math.round((colOf(g, a) + colOf(g, b)) / 2) + pick(rng, 7) - 3, g.width),
    clamp(Math.round((rowOf(g, a) + rowOf(g, b)) / 2) + pick(rng, 7) - 3, g.height))
  return [...walk(g, a, via), ...walk(g, via, b).slice(1)]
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

/**
 * A dungeon (VTTER-207): rooms joined left to right by hallways that turn once, ending in a larger Boss room on the
 * far side, plus one or two secret passages between rooms that aren't next to each other on the way. The Start is in
 * the first room and the Exit at the far side of the Boss room.
 */
function rooms(g: Grid, rng: Rng): Layout {
  const n = g.width * g.height
  const taken = new Uint8Array(n)
  const placed: Chamber[] = []
  const target = Math.max(2, Math.min(12, Math.round(n / 120)))
  /**
   * Place a w × h room with its left column in [cMin, cMax), if nothing is within GAP hexes of it, so any hallway
   * between two rooms is at least 3 hexes long (VTTER-212).
   */
  const place = (w: number, h: number, cMin: number, cMax: number): Chamber | null => {
    if (w < 1 || h < 1) return null
    const c0 = cMin + pick(rng, Math.max(1, cMax - cMin))
    const r0 = 1 + pick(rng, Math.max(1, g.height - h - 1))
    for (let c = c0 - GAP; c < c0 + w + GAP; c++) {
      for (let r = r0 - GAP; r < r0 + h + GAP; r++) if (inGrid(g, c, r) && taken[indexOf(g, c, r)]) return null
    }
    const hexes: number[] = []
    for (let c = c0; c < c0 + w; c++) for (let r = r0; r < r0 + h; r++) if (inside(g, indexOf(g, c, r))) hexes.push(indexOf(g, c, r))
    if (!hexes.length) return null
    for (const i of hexes) taken[i] = 1
    return { hexes, centre: hexes[Math.floor(hexes.length / 2)] }
  }
  // The Boss room first, so it gets its size: 10 × 8 where that fits, on the right-hand third of the map. Every other
  // room is smaller (at most 7 × 6), so the fight has the most space (VTTER-207).
  let boss: Chamber | null = null
  const bw = Math.min(10, g.width - 2)
  const bh = Math.min(8, g.height - 2)
  for (let tries = 0; tries < 40 && !boss; tries++) {
    boss = place(bw, bh, Math.max(1, Math.floor((2 * g.width) / 3) - 1), Math.max(2, g.width - bw - 1))
  }
  // Grottos keep their place before the rooms fill the map, so even a small map has room for one (VTTER-212).
  const grottos: Chamber[] = []
  for (let k = 0, want = n >= 400 ? 1 + pick(rng, 2) : 0; k < want; k++) {
    const grotto = placeGrotto(g, rng, taken)
    if (grotto) grottos.push(grotto)
  }
  // Rooms are 4–7 hexes wide and 4–6 tall: nothing cramped (VTTER-207).
  for (let tries = 0; tries < target * 30 && placed.length < target - (boss ? 1 : 0); tries++) {
    const w = Math.min(g.width - 2, 4 + pick(rng, 4))
    const room = place(w, Math.min(g.height - 2, 4 + pick(rng, 3)), 1, g.width - 1 - w)
    if (room) placed.push(room)
  }
  if (!placed.length && !boss) return connect(g, [wholeMap(g)], [], () => [])
  // Join the rooms left to right, so the corridors read as a route through the dungeon, and end at the Boss room.
  placed.sort((a, b) => colOf(g, a.centre) - colOf(g, b.centre))
  if (boss) placed.push(boss)
  // Each room's walls are made of something: mostly stone, sometimes stranger (VTTER-207).
  for (const room of placed) room.wall = pickWall(rng, room === boss)
  // One hallway in four winds like a tunnel (1–2 hexes wide); the rest turn once and are mostly 2–3 hexes wide, so a
  // party isn't single file (VTTER-207). A secret passage is a squeeze, one hex wide.
  const hallWidth = () => { const roll = rng(); return roll < 0.2 ? 1 : roll < 0.7 ? 2 : 3 }
  const links: Link[] = placed.slice(1).map((_, k): Link => rng() < 0.25
    ? { joins: [k, k + 1], style: 'tunnel', width: 1 + pick(rng, 2) }
    : { joins: [k, k + 1], style: 'hall', width: hallWidth() })
  const chambers = [...placed]
  const nearest = (c: Chamber) => placed.reduce((best, r, j) => (distance(g, r.centre, c.centre) < distance(g, placed[best].centre, c.centre) ? j : best), 0)
  // Grottos: natural caverns, each round an underground lake, off a side tunnel from the nearest room.
  for (const grotto of grottos) {
    chambers.push(grotto)
    links.push({ joins: [nearest(grotto), chambers.length - 1], style: 'natural' })
  }
  // Secret rooms (VTTER-207): one or two small rooms off the way, each reached by a one-hex secret passage from the
  // nearest room. Only these have secret doors, and the room and its passage are Hidden until someone finds them.
  for (let k = 0, want = placed.length > 2 ? 1 + pick(rng, 2) : 0, tries = 0; k < want && tries < 60; tries++) {
    const room = place(4, 4, 1, g.width - 5)
    if (!room) continue
    k++
    room.secret = true
    room.wall = 'stone'
    chambers.push(room)
    links.push({ joins: [nearest(room), chambers.length - 1], style: 'hall', secret: true, width: 1 })
  }
  // Halls turn once: along a row, then down a column, or the other way about. Tunnels wind.
  // Of a few ways to go, take the one that runs alongside floor already dug the least, so two passages rarely run side
  // by side with only a wall between them (VTTER-207).
  // Above all, a passage keeps out of rooms it doesn't join, so no room fills with doors from hallways passing through.
  const chamberAt = new Int32Array(n).fill(-1)
  chambers.forEach((c, k) => { for (const i of c.hexes) chamberAt[i] = k })
  const cost = (path: number[], open: Uint8Array) => {
    const ends = new Set([chamberAt[path[0]], chamberAt[path[path.length - 1]]])
    const through = new Set(path.filter(i => chamberAt[i] >= 0 && !ends.has(chamberAt[i])).map(i => chamberAt[i])).size
    const mine = new Set(path)
    const beside = path.filter(i => chamberAt[i] < 0 && neighbours(g, i).some(nb => open[nb] && chamberAt[nb] < 0 && !mine.has(nb))).length
    // A passage of one or two hexes is too short to read as a hallway (VTTER-212): only when nothing else will do.
    const dug = path.filter(i => chamberAt[i] < 0 && !open[i]).length
    return through * 1000 + (dug > 0 && dug < 3 ? 500 : 0) + beside
  }
  const layout = connect(g, chambers, links, (a, b, link, open, reached) => {
    // A secret passage, dug last, leaves its room from the edge hex farthest from every hallway already there, so its
    // secret door never sits beside another door (VTTER-207).
    if (link.secret) {
      const halls: number[] = []
      open.forEach((o, i) => { if (o && chamberAt[i] < 0) halls.push(i) })
      const clear = (x: number) => halls.reduce((m, h) => Math.min(m, distance(g, x, h)), Infinity)
      // The nearest public room first; if nowhere on its rim is clear of the hallways, the next nearest.
      const publicRooms = placed.map((_, k) => k).sort((p, q) => distance(g, placed[p].centre, b) - distance(g, placed[q].centre, b))
      // Best of all, it never runs beside public floor, so the secret stays secret (VTTER-212): every room is tried for
      // that before any is allowed to come close.
      const alone = (path: number[]) => path.every(i => chamberAt[i] >= 0 || !neighbours(g, i).some(nb => open[nb] && chamberAt[nb] < 0))
      for (const strict of [true, false]) {
        for (const k of publicRooms) {
          const inRoom = new Set(placed[k].hexes)
          const rim = placed[k].hexes.filter(x => neighbours(g, x).some(nb => !inRoom.has(nb)))
            .sort((x, y) => Math.min(clear(y), 4) - Math.min(clear(x), 4) || distance(g, x, b) - distance(g, y, b))
          // Where a path leaves the room for good: it must step out once, there, well clear of every hallway.
          const leaves = (path: number[]) => {
            const out = path.findIndex(i => !inRoom.has(i))
            return out > 0 && path.slice(out).every(i => !inRoom.has(i)) && clear(path[out]) >= 3
          }
          for (const x of rim) {
            const good = [true, false].map(rowFirst => elbow(g, x, b, rowFirst)).filter(w => leaves(w) && (!strict || alone(w)))
            if (!good.length) continue
            link.joins[0] = k
            return good.reduce((best, w) => (cost(w, open) < cost(best, open) ? w : best))
          }
        }
      }
    }
    // Each way is trimmed to its first clean junction with the floor already joined up (VTTER-212), then weighed.
    const meet = (w: number[]) => toJunction(g, w, reached, i => chamberAt[i] >= 0)
    const ways = (link.style === 'hall'
      ? (rng() < 0.5 ? [true, false] : [false, true]).map(rowFirst => elbow(g, a, b, rowFirst))
      : [0, 1, 2, 3, 4].map(() => winding(g, a, b, rng))).map(meet)
    const best = ways.reduce((p, w) => (cost(w, open) < cost(p, open) ? w : p))
    // A hall that can only turn through another room tries a few winding ways round it instead.
    if (cost(best, open) < 1000) return best
    return [best, ...[0, 1, 2, 3, 4, 5].map(() => meet(winding(g, a, b, rng)))].reduce((p, w) => (cost(w, open) < cost(p, open) ? w : p))
  })
  // A secret room a public passage runs through isn't secret: anyone walking by goes in. It becomes a plain room.
  for (const r of layout.routes ?? []) {
    if (r.link.secret) continue
    for (const i of r.route) { const c = chamberAt[i] >= 0 ? chambers[chamberAt[i]] : undefined; if (c?.secret) c.secret = false }
  }
  if (!boss || placed.length < 2) return layout
  const last = placed.length - 1
  // The Exit is at the Boss room's far side: its hex farthest from the Start.
  const exit = boss.hexes.reduce((best, i) => (distance(g, layout.start, i) > distance(g, layout.start, best) ? i : best), boss.hexes[0])
  return { ...layout, exit, boss: last }
}

/** The clear hexes between two dungeon rooms, so a hallway between them is at least this long (VTTER-212). */
const GAP = 3

/** What a dungeon room's walls are made of, by weight: mostly stone, sometimes ice, flesh, bone… (VTTER-207). */
const WALLS: [string, number][] = [['stone', 50], ['rock', 12], ['ice', 8], ['flesh', 8], ['bone', 8], ['iron', 7], ['wood', 7]]
/** A Boss room's walls are always something to remember. */
const BOSS_WALLS = ['flesh', 'bone', 'iron', 'ice']

function pickWall(rng: Rng, boss: boolean): string {
  if (boss) return BOSS_WALLS[pick(rng, BOSS_WALLS.length)]
  let roll = rng() * WALLS.reduce((s, [, w]) => s + w, 0)
  for (const [m, w] of WALLS) { if ((roll -= w) < 0) return m }
  return 'stone'
}

/**
 * A grotto (VTTER-207): a round natural cavern of radius 3 with a ragged rim, nothing within a hex of it, and an
 * underground lake filling its middle with a shore all round. Null when there is no room for one.
 */
function placeGrotto(g: Grid, rng: Rng, taken: Uint8Array): Chamber | null {
  if (g.width < 12 || g.height < 12) return null
  for (let tries = 0; tries < 120; tries++) {
    const centre = indexOf(g, 4 + pick(rng, g.width - 8), 4 + pick(rng, g.height - 8))
    const hexes: number[] = []
    for (let i = 0; i < taken.length; i++) {
      const d = distance(g, centre, i)
      if (inside(g, i) && (d < 3 || (d === 3 && rng() < 0.6))) hexes.push(i)
    }
    // As clear of the rooms as they are of each other (VTTER-212), so its tunnel is a real one.
    const takenAt: number[] = []
    taken.forEach((t, i) => { if (t) takenAt.push(i) })
    if (hexes.some(i => takenAt.some(t => distance(g, i, t) <= GAP))) continue
    for (const i of hexes) taken[i] = 1
    return { hexes, centre, grotto: true, wall: 'rock', lake: hexes.filter(i => distance(g, centre, i) <= 1) }
  }
  return null
}

/** True when two edges meet end to end, so a door across both is one opening (VTTER-207). */
export function edgesTouch(g: Grid, a: number, b: number): boolean {
  const [p, q] = [edgeSegment(g, a, 1), edgeSegment(g, b, 1)]
  return p.some(([x, y]) => q.some(([u, v]) => Math.abs(x - u) < 1e-6 && Math.abs(y - v) < 1e-6))
}

/** A door the generator puts on an edge, the room it belongs to, and whether it is a secret door. */
interface Door {
  edge: number; room: number; secret: boolean
  /** The hallway hex it opens onto. */
  hall: number
  /** The room's own hexes behind its edges. */
  roomHexes: number[]
  /** The edges it covers: one, or a chain of them along the wall for a double door onto a wide hallway (VTTER-208). */
  edges: number[]
}

/** The end of edge `e` that edge `next` doesn't share, so a chain of edges can be walked to its far ends. */
function farEnd(g: Grid, e: number, next: number): [number, number] {
  const q = edgeSegment(g, next, 1)
  return edgeSegment(g, e, 1).find(([x, y]) => !q.some(([u, v]) => Math.abs(x - u) < 1e-6 && Math.abs(y - v) < 1e-6))!
}

/** How many edges a double door covers: the wall beside two neighbouring hexes, 3 to 3.5 hex radii (VTTER-208). */
const DOUBLE_EDGES = 4

/**
 * A double door's edges (VTTER-208): the wall beside room hex `a` and a neighbour of it in the same room, as one
 * chain of DOUBLE_EDGES edges that includes `first`, so an Entity can pass anywhere the open door shows a gap. Of
 * the chains along the wall it takes the straightest (the longest from end to end, 3 along a row of hexes and about
 * 3.46 down a column), never one that turns a room's corner, and only beside a neighbour the hallway also reaches.
 * Null when there is none, and the door is a single door.
 */
function doubleDoorEdges(g: Grid, roomOf: Int32Array, room: number, a: number, first: number, hall: Set<number>,
  taken: (e: number) => boolean): number[] | null {
  let best: { edges: number[]; long: number } | null = null
  for (const b of neighbours(g, a)) {
    if (roomOf[b] !== room || !neighbours(g, b).some(x => hall.has(x) && roomOf[x] !== room)) continue
    const wall = [...new Set([a, b].flatMap(h => neighbours(g, h).filter(x => roomOf[x] !== room).map(x => edgeBetween(g, h, x)!)))]
    // Walk the wall from one end: two hexes side by side give one unbroken chain.
    const touching = (e: number) => wall.filter(f => f !== e && edgesTouch(g, e, f))
    const start = wall.find(e => touching(e).length === 1)
    if (start === undefined) continue
    const chain = [start]
    for (let next: number | undefined = touching(start)[0]; next !== undefined && !chain.includes(next);) {
      chain.push(next)
      next = touching(next).find(f => !chain.includes(f))
    }
    for (let k = 0; k + DOUBLE_EDGES <= chain.length; k++) {
      const edges = chain.slice(k, k + DOUBLE_EDGES)
      if (!edges.includes(first) || edges.some(e => e !== first && taken(e))) continue
      const [p, q] = [farEnd(g, edges[0], edges[1]), farEnd(g, edges[edges.length - 1], edges[edges.length - 2])]
      const long = Math.hypot(q[0] - p[0], q[1] - p[1])
      if (long >= 2.9 && (!best || long > best.long + 1e-6)) best = { edges, long }
    }
  }
  return best?.edges ?? null
}

/** True when two hallway hexes are joined by open floor outside the rooms, within a few steps. */
function joined(g: Grid, l: Layout, roomOf: Int32Array, from: number, to: number, steps = 6): boolean {
  let edge = [from]
  const seen = new Set(edge)
  for (let k = 0; k <= steps && edge.length; k++) {
    if (seen.has(to)) return true
    const next: number[] = []
    for (const i of edge) for (const nb of neighbours(g, i)) {
      if (!seen.has(nb) && l.open[nb] && roomOf[nb] < 0) { seen.add(nb); next.push(nb) }
    }
    edge = next
  }
  return seen.has(to)
}

/**
 * A dungeon's doors and the walls beside them (VTTER-207). Where a hallway's route steps out of a room it gets a door,
 * and every other edge between that hallway and a room is walled, so the door is the only way in. A hallway of one or
 * two hexes between two rooms has one door, at the far end: the near end is left open. A room never has two doors
 * within two hexes of each other along its wall. Only a secret passage has a secret door, where it leaves the room it
 * hides from. A natural tunnel to a grotto has no doors and no walls into rooms.
 */
function doorsOf(g: Grid, l: Layout): { doors: Door[]; walls: number[]; openings: Set<number> } {
  // Rooms have doors; a grotto is a natural cavern, so it counts as passage, not room.
  const roomOf = new Int32Array(g.width * g.height).fill(-1)
  l.chambers.forEach((c, k) => { if (!c.grotto) for (const i of c.hexes) roomOf[i] = k })
  const doors = new Map<number, Door>()
  const walls = new Set<number>()
  const openings = new Set<number>()
  const doorAt = (e: number) => [...doors.values()].some(d => d.edges.includes(e))
  // Every step of a route between a room and a hallway is a doorway, even onto a hallway dug for another route.
  for (const r of l.routes ?? []) {
    const steps: { k: number; edge: number; room: number }[] = []
    for (let k = 1; k < r.route.length; k++) {
      const [a, b] = [r.route[k - 1], r.route[k]]
      if ((roomOf[a] >= 0) === (roomOf[b] >= 0)) continue
      const e = edgeBetween(g, a, b)
      if (e !== null) steps.push({ k, edge: e, room: roomOf[a] >= 0 ? roomOf[a] : roomOf[b] })
    }
    // Short: one or two hexes of hallway, dug by this route itself, between two rooms.
    const own = new Set(r.added)
    const short = !r.link.secret && steps.length === 2 && steps[1].k - steps[0].k <= 2 && r.route.slice(steps[0].k, steps[1].k).every(i => own.has(i))
    steps.forEach((s, j) => {
      const hall = roomOf[r.route[s.k]] >= 0 ? r.route[s.k - 1] : r.route[s.k]
      const roomHex = roomOf[r.route[s.k]] >= 0 ? r.route[s.k] : r.route[s.k - 1]
      // A natural tunnel opens straight into a room, where it dug the hex itself. Crossing other floor, it uses a door.
      const open = (short && j === 0) || (r.link.style === 'natural' && own.has(hall))
      if (open) { if (!doorAt(s.edge)) openings.add(s.edge); return }
      if (doorAt(s.edge)) return
      // Only a secret passage has a secret door, where it leaves the room it hides from. It enters its secret room by
      // an ordinary door (VTTER-207).
      const secret = r.link.secret === true && s.room === r.link.joins[0]
      // Arriving within two hexes of one of this room's doors, from floor that reaches it, the route uses that door
      // rather than putting another beside it. A secret door is never shared.
      const beside = secret ? undefined : [...doors.values()].find(d => d.room === s.room && !d.secret
        && d.roomHexes.some(x => distance(g, x, roomHex) <= 2) && joined(g, l, roomOf, d.hall, hall))
      if (beside) return
      // A secret door that would land beside another door moves along the secret passage's own side of the wall, to the
      // nearest spot two or more hexes from the room's other doors.
      const crowded = (x: number) => [...doors.values()].some(d => d.room === s.room && d.roomHexes.some(y => distance(g, x, y) <= 2))
      if (secret && crowded(roomHex)) {
        const spot = r.added.flatMap(h => neighbours(g, h).filter(x => roomOf[x] === s.room && !crowded(x)).map(x => ({ h, x })))
          .sort((p, q) => distance(g, p.x, roomHex) - distance(g, q.x, roomHex))[0]
        if (spot) {
          const e = edgeBetween(g, spot.h, spot.x)!
          doors.set(e, { edge: e, edges: [e], room: s.room, hall: spot.h, secret, roomHexes: [spot.x] })
          return
        }
      }
      // A hallway two or more hexes wide meets the room with a double door across the wall beside two of the room's
      // hexes (VTTER-207, VTTER-208). A secret door stays one leaf.
      const wide = !secret && (r.link.width ?? 1) >= 2
      const edges = (wide && doubleDoorEdges(g, roomOf, s.room, roomHex, s.edge, own, doorAt)) || [s.edge]
      const roomHexes = [...new Set(edges.map(e => { const h = edgeHexes(g, e); return roomOf[h.owner] === s.room ? h.owner : h.other! }))]
      doors.set(s.edge, { edge: s.edge, edges, room: s.room, hall, secret, roomHexes })
    })
  }
  for (const p of l.passages) {
    if (p.style === 'natural') continue
    for (const i of p.hexes) {
      for (const nb of neighbours(g, i)) {
        if (roomOf[nb] < 0) continue
        const e = edgeBetween(g, i, nb)
        if (e !== null) walls.add(e)
      }
    }
  }
  for (const d of doors.values()) for (const e of d.edges) { walls.add(e); openings.delete(e) }
  for (const e of openings) walls.delete(e)
  return { doors: [...doors.values()], walls: [...walls], openings }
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

  if (kind === 'maze') {
    const open: number[] = []
    layout.open.forEach((o, i) => { if (o) open.push(i) })
    const paths = addAll('path', 'Paths', open)
    addAll('wall', 'Walls', wallEdges(g, layout), paths)
  } else {
    const part = PARTS[kind]
    // It holds the parts and covers no hexes of its own: they are the floor.
    const whole = add('underground', { name: part.whole, at: [] })
    const passageName = (p: Passage, k: number) =>
      p.style === 'natural' ? `Tunnel to the lake ${k + 1}` : p.secret ? `Secret passage ${k + 1}` : p.style === 'tunnel' && kind === 'rooms' ? `Tunnel ${k + 1}` : `Passage ${k + 1}`
    // Passages first, so the chambers are drawn over their ends.
    // A secret room and its passage are Hidden until found, at the Notice DC of a secret door (data/map.json).
    const hidden = { props: { hidden: typeDef('secret-door')?.props?.hidden ?? 12 } }
    const passages = layout.passages.map((p, k) => add(kind === 'rooms' && p.style === 'hall' ? part.passage : 'tunnel', {
      ...(p.secret ? hidden : {}),
      on: whole, name: passageName(p, k), at: encodeRuns(p.hexes), ends: [p.hexes[0], p.hexes[p.hexes.length - 1]],
    }))
    const chamberName = (c: Chamber, k: number) =>
      (k === layout.boss ? 'Boss room' : c.grotto ? `Grotto ${k + 1}` : c.secret ? `Secret room ${k + 1}` : `${part.label} ${k + 1}`)
    const chambers = layout.chambers.map((c, k) =>
      add(k === layout.boss ? 'boss-room' : c.grotto ? 'cavern' : part.chamber,
        { ...(c.secret ? hidden : {}), on: whole, name: chamberName(c, k), at: encodeRuns(c.hexes) }))
    layout.passages.forEach((p, k) => { map = updateObject(map, passages[k], { links: p.joins.map(j => chambers[j]) }) })
    // An underground lake lies on its grotto's floor.
    // Its liquid is seeded too: water about half the time, otherwise anything a Lake can hold (VTTER-207).
    const liquidSet = variantSetOf({ kind: 'space', type: 'lake' })
    const liquids = variantIds(liquidSet)
    layout.chambers.forEach((c, k) => {
      if (!c.lake?.length) return
      const variant = !liquids.length || rng() < 0.5 ? 'water' : liquids[pick(rng, liquids.length)]
      add('lake', { on: chambers[k], name: `Underground lake (${variantLabel(variant, liquidSet)})`, at: encodeRuns(c.lake), variant })
    })

    // Walls belong to the room or passage they enclose (VTTER-207): an edge between a room and a passage is the room's,
    // any other is the side that is open. Each room's walls are made of its own seeded material.
    const dungeon = kind === 'rooms' ? doorsOf(g, layout) : null
    const chamberOf = new Int32Array(g.width * g.height).fill(-1)
    layout.chambers.forEach((c, k) => { for (const i of c.hexes) chamberOf[i] = k })
    const passageOf = new Int32Array(g.width * g.height).fill(-1)
    layout.passages.forEach((p, k) => { for (const i of p.hexes) passageOf[i] = k })
    const owned = new Map<string, Set<number>>()
    for (const e of new Set([...wallEdges(g, layout), ...(dungeon?.walls ?? [])])) {
      if (dungeon?.openings.has(e)) continue
      const { owner, other } = edgeHexes(g, e)
      const sides = other === null ? [owner] : [owner, other]
      const room = sides.find(i => chamberOf[i] >= 0)
      const key = room !== undefined ? `c${chamberOf[room]}` : `p${passageOf[sides.find(i => passageOf[i] >= 0)!]}`
      if (!owned.has(key)) owned.set(key, new Set())
      owned.get(key)!.add(e)
    }
    const wallOf = new Map<string, string>()
    for (const [key, edges] of owned) {
      const k = Number(key.slice(1))
      const room = key.startsWith('c')
      const on = room ? chambers[k] : passages[k]
      const style = room ? undefined : layout.passages[k].style
      const material = room ? layout.chambers[k].wall ?? (kind === 'cave' ? 'rock' : undefined) : style === 'hall' && kind === 'rooms' ? undefined : 'rock'
      const label = `Walls of ${room ? chamberName(layout.chambers[k], k) : passageName(layout.passages[k], k)}`
      const id = chunkRuns(encodeRuns(edges)).map((at, j, parts) => add('wall', {
        at, on, name: parts.length > 1 ? `${label} ${j + 1}` : label, ...(material && material !== 'stone' ? { material } : {}),
      }))[0]
      wallOf.set(key, id)
    }
    // A door sits on the room it opens into, linked to that room's walls.
    dungeon?.doors.forEach((d, k) => add(d.secret ? 'secret-door' : 'door', {
      on: chambers[d.room], name: `${d.secret ? 'Secret door' : d.edges.length > 1 ? 'Double door' : 'Door'} ${k + 1}`, at: encodeRuns(d.edges),
      ...(wallOf.has(`c${d.room}`) ? { links: [wallOf.get(`c${d.room}`)!] } : {}),
    }))
  }
  add('start', { at: [layout.start, 1], name: 'Start' })
  add('exit', { at: [layout.exit, 1], name: 'Exit' })
  return map
}

/** Where the Start and Exit markers are, if the map has them. */
export function markers(map: Pick<MapDoc, 'objects'>): { start?: number; exit?: number } {
  const at = (type: string) => map.objects.find(o => o.type === type)?.at[0]
  return { start: at('start'), exit: at('exit') }
}
