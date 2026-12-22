// Map generators (VTTER-74). The app has three layouts: a maze, chambers joined by passages (a cave), and rooms with
// doors and a goal room (a dungeon, VTTER-207; laid out in dungeon.ts, VTTER-213). Which of them a game offers, and the
// types, names and materials each builds with, come from the map's GameSet (`generators`, VTTER-141). Pure: the same seed always gives the same map, and there is always a path from the start marker to the
// exit marker. Output is ordinary map objects (docs/map-model/), so a generated map is edited exactly like a hand-made
// one. A cave or a dungeon is chambers (Enclosures) joined by passages (fill Routes that link them), inside walls (edge
// Routes). A maze is all paths. Nothing is painted where there is only rock.

import type { Rng } from './dice.ts'
import { dungeon, type DungeonLayout } from './dungeon.ts'
import { gameSetOf, generatorsOf, propertyDefOf, type Generator } from './gameSets.ts'
import { colOf, distance, edgeBetween, edgeHexes, indexOf, neighbours, rowOf, type Grid } from './hex.ts'
import type { Pt, Rect } from './mapArt.ts'
import {
  addObject, MAP_LIMITS, newMap, typeDef, updateObject, variantIds, variantLabel, variantSetOf, type MapDoc, type MapObject,
} from './mapModel.ts'
import { blockRect, crosses, edgeProbe, lineShape, rectOf, rectShape, rectWalls, shapeEdges, shapeHexes } from './mapShape.ts'
import { decodeRuns, encodeRuns } from './runs.ts'

export { edgesTouch } from './dungeon.ts'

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

/** A cave's chamber: its hexes, and the hex passages lead to. */
interface Chamber { hexes: number[]; centre: number }

/** A link to dig between two chambers, and how wide. */
interface Link { joins: [number, number]; width?: number }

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
function connect(g: Grid, chambers: Chamber[], links: Link[], route: (a: number, b: number) => number[]): Layout {
  const open = new Uint8Array(g.width * g.height)
  for (const c of chambers) for (const i of c.hexes) open[i] = 1
  const passages: Passage[] = []
  for (const link of links) {
    const [a, b] = link.joins
    const added: number[] = []
    for (const i of route(chambers[a].centre, chambers[b].centre)) if (!open[i]) { open[i] = 1; added.push(i) }
    // A passage that had to cross a chamber is two pieces of floor, one each side: each is a passage of its own (VTTER-212).
    for (const piece of pieces(g, added)) passages.push({ hexes: piece, joins: [a, b] })
  }
  // A stub of one or two hexes, where a passage met another just outside a chamber, is folded into the passage it meets
  // (VTTER-212).
  for (let k = passages.length - 1; k >= 0; k--) {
    const p = passages[k]
    if (p.hexes.length >= 3) continue
    const mine = new Set(p.hexes)
    const into = passages.find(q => q !== p && q.hexes.some(h => neighbours(g, h).some(nb => mine.has(nb))))
    if (!into) continue
    into.hexes.push(...p.hexes)
    passages.splice(k, 1)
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
    links.push({ joins: best })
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

/**
 * Generate a map with one of its GameSet's generators. The same generator, size and seed always give the same map. A
 * maze is its floor Routes with walls on them. Chambers and rooms are one Enclosure holding the passages (winding, or
 * straight, each linked to the two chambers it joins), the chambers on them, and the walls around it all. Rooms are laid
 * out by dungeon.ts (VTTER-213). Each has a start and an exit marker.
 */
export function generateMap(kind: string, name: string, size: string, seed: string, width?: number, height?: number, gameSet?: string): Omit<MapDoc, 'id' | 'updatedAt'> {
  let map = newMap(name, size, width, height, gameSet)
  const set = gameSetOf(map.gameSet)
  const gen: Generator | undefined = generatorsOf(set).find(x => x.id === kind)
  if (!gen) throw new Error(`${set.label} has no "${kind}" generator`)
  const label = (type: string) => typeDef(type, map.gameSet)?.label ?? type
  const g: Grid = { width: map.width, height: map.height }
  const rng = seededRng(`${kind}:${g.width}x${g.height}:${seed}`)

  const add = (type: string, init: Partial<MapObject>) => {
    const r = addObject(map, type, init)
    map = r.map
    return r.id
  }
  /** One object, or numbered pieces when its runs are too many for one. Returns the first one's id. */
  const addAll = (type: string, label: string, indexes: Iterable<number>, on?: string) =>
    chunkRuns(encodeRuns(indexes)).map((at, k, parts) =>
      add(type, { at, name: parts.length > 1 ? `${label} ${k + 1}` : label, ...(on ? { on } : {}) }))[0]
  /** The walls something holds, in its material, named for it. Returns the first piece's id. */
  const wallsOf = (on: string, label: string, edges: Iterable<number>, material?: string) => {
    return chunkRuns(encodeRuns(edges)).map((at, j, parts) => add(gen.types.barrier, {
      at, on, name: parts.length > 1 ? `${label} ${j + 1}` : label, ...(material && material !== typeDef(gen.types.barrier, map.gameSet)?.material ? { material } : {}),
    }))[0]
  }

  const built = gen.layout === 'rooms' ? dungeon(g, rng, gen) : null
  if (built && gen.layout === 'rooms') {
    // It holds the parts and covers no hexes of its own: they are the floor.
    const whole = add(gen.types.whole, { name: gen.names.whole, at: [] })
    // A secret room is hidden until found, just as its secret door is: it takes the door's `secret` properties.
    const hidden = { props: Object.fromEntries(Object.entries(typeDef(gen.doors.secret, map.gameSet)?.props ?? {})
      .filter(([prop]) => propertyDefOf(set, prop)?.effect === 'secret')) }
    // Hallways first, so the rooms are drawn over their ends.
    const tunnels = built.halls.filter(h => h.natural).length
    let t = 0
    let w = 0
    const hallName = built.halls.map(h => (h.natural ? (tunnels > 1 ? `${gen.names.natural} ${++t}` : gen.names.natural) : `${gen.names.passage} ${++w}`))
    const halls = built.halls.map((h, k) => add(h.natural ? gen.types.natural : gen.types.passage, {
      on: whole, name: hallName[k], at: encodeRuns(h.hexes), ends: [h.hexes[0], h.hexes[h.hexes.length - 1]],
    }))
    const rooms = built.rooms.map(r => add(gen.plan.rooms[r.type].type ?? gen.types.chamber,
      { ...(r.secret ? hidden : {}), on: whole, name: r.name, at: encodeRuns(r.hexes) }))
    built.halls.forEach((h, k) => { map = updateObject(map, halls[k], { links: h.joins.map(j => rooms[j]) }) })
    // A pool lies on its cavern's floor. Its liquid is seeded too: the usual one about half the time, otherwise anything
    // its type can hold (VTTER-207).
    const { pool } = gen
    if (pool) {
      const liquidSet = variantSetOf({ kind: typeDef(pool.type, map.gameSet)!.kind, type: pool.type }, map.gameSet)
      const liquids = variantIds(liquidSet)
      built.rooms.forEach((r, k) => {
        if (!r.pool?.length) return
        const variant = !liquids.length || rng() < 0.5 ? pool.usual : liquids[pick(rng, liquids.length)]
        add(pool.type, {
          on: rooms[k], name: variant ? `${pool.name} (${variantLabel(variant, liquidSet)})` : pool.name, at: encodeRuns(r.pool), ...(variant ? { variant } : {}),
        })
      })
    }
    // Each room and hallway holds its own walls (VTTER-207); a wall two rooms share belongs to the one its door sits on.
    const owned = new Map<string, number[]>()
    for (const [e, key] of built.walls) { if (!owned.has(key)) owned.set(key, []); owned.get(key)!.push(e) }
    const wallOf = new Map<string, string>()
    /** How many objects each key's walls took: more than one, and they keep their hexes' look. */
    const pieces = new Map<string, number>()
    // A room's own walls, then the walls it shares with another room (VTTER-213), then the hallways'.
    const order = (key: string) => ({ r: 0, s: 1e6, h: 2e6 })[key[0] as 'r' | 's' | 'h'] + Number(key.slice(1).split('-')[0]) * 1e3 + Number(key.split('-')[1] ?? 0)
    for (const [key, edges] of [...owned].sort(([a], [b]) => order(a) - order(b))) {
      const [k, other] = key.slice(1).split('-').map(Number)
      edges.sort((x, y) => x - y)
      const before = map.objects.length
      wallOf.set(key, key[0] === 'h'
        ? wallsOf(halls[k], `Walls of ${hallName[k]}`, edges, built.halls[k].natural ? gen.naturalMaterial : undefined)
        : wallsOf(rooms[k], key[0] === 's' ? `Wall between ${built.rooms[k].name} and ${built.rooms[other].name}` : `Walls of ${built.rooms[k].name}`,
          edges, built.rooms[k].wallMaterial))
      pieces.set(key, map.objects.length - before)
    }
    map = shapeDungeon(map, g, built, rooms, halls, gen.types.barrier, new Map([...wallOf].filter(([key]) => pieces.get(key) === 1)))
    // A door sits on its room, linked to the wall it is in.
    const wallAt = new Map(built.walls)
    built.doors.forEach((d, k) => {
      const wall = wallOf.get(wallAt.get(d.edges[0]) ?? `r${d.room}`) ?? wallOf.get(`r${d.room}`)
      add(d.type, {
        on: rooms[d.room], at: encodeRuns(d.edges),
        name: `${d.type === gen.doors.plain && d.edges.length > 1 ? `Double ${label(d.type).toLowerCase()}` : label(d.type)} ${k + 1}`,
        ...(wall ? { links: [wall] } : {}),
      })
    })
    add(gen.types.start, { at: [built.start, 1], name: label(gen.types.start) })
    add(gen.types.exit, { at: [built.exit, 1], name: label(gen.types.exit) })
    return map
  }

  // A maze, a cave, or a map too small for a dungeon: then one room, crossed from side to side.
  const layout = gen.layout === 'maze' ? maze(g, rng) : gen.layout === 'chambers' ? cave(g, rng) : connect(g, [wholeMap(g)], [], () => [])
  if (gen.layout === 'maze') {
    const open: number[] = []
    layout.open.forEach((o, i) => { if (o) open.push(i) })
    const paths = addAll(gen.types.floor, gen.names.floor, open)
    addAll(gen.types.barrier, gen.names.walls, wallEdges(g, layout), paths)
  } else {
    const whole = add(gen.types.whole, { name: gen.names.whole, at: [] })
    // Passages first, so the chambers are drawn over their ends.
    const passageName = (k: number) => `${gen.names.passage} ${k + 1}`
    const passages = layout.passages.map((p, k) => add(gen.types.passage, {
      on: whole, name: passageName(k), at: encodeRuns(p.hexes), ends: [p.hexes[0], p.hexes[p.hexes.length - 1]],
    }))
    const chamberName = (k: number) => `${gen.names.chamber} ${k + 1}`
    const chambers = layout.chambers.map((c, k) => add(gen.types.chamber, { on: whole, name: chamberName(k), at: encodeRuns(c.hexes) }))
    layout.passages.forEach((p, k) => { map = updateObject(map, passages[k], { links: p.joins.map(j => chambers[j]) }) })
    // Walls belong to the chamber or passage they enclose (VTTER-207): an edge beside a chamber is the chamber's.
    const chamberOf = new Int32Array(g.width * g.height).fill(-1)
    layout.chambers.forEach((c, k) => { for (const i of c.hexes) chamberOf[i] = k })
    const passageOf = new Int32Array(g.width * g.height).fill(-1)
    layout.passages.forEach((p, k) => { for (const i of p.hexes) passageOf[i] = k })
    const owned = new Map<string, Set<number>>()
    for (const e of wallEdges(g, layout)) {
      const { owner, other } = edgeHexes(g, e)
      const sides = other === null ? [owner] : [owner, other]
      const room = sides.find(i => chamberOf[i] >= 0)
      const key = room !== undefined ? `c${chamberOf[room]}` : `p${passageOf[sides.find(i => passageOf[i] >= 0)!]}`
      if (!owned.has(key)) owned.set(key, new Set())
      owned.get(key)!.add(e)
    }
    for (const [key, edges] of owned) {
      const k = Number(key.slice(1))
      const room = key.startsWith('c')
      wallsOf(room ? chambers[k] : passages[k], `Walls of ${room ? chamberName(k) : passageName(k)}`, edges, gen.wallMaterial)
    }
  }
  add(gen.types.start, { at: [layout.start, 1], name: label(gen.types.start) })
  add(gen.types.exit, { at: [layout.exit, 1], name: label(gen.types.exit) })
  return map
}

/** The block a set of hexes fills exactly (every column and row it spans), or null. */
function blockOf(g: Grid, hexes: readonly number[]): { c0: number; r0: number; w: number; h: number } | null {
  if (!hexes.length) return null
  const cols = hexes.map(i => colOf(g, i))
  const rows = hexes.map(i => rowOf(g, i))
  const c0 = Math.min(...cols)
  const r0 = Math.min(...rows)
  const w = Math.max(...cols) - c0 + 1
  const h = Math.max(...rows) - r0 + 1
  return new Set(hexes).size === w * h ? { c0, r0, w, h } : null
}

/** The stretches of `r`'s outline that lie along `q` (on its sides or inside it): a wall two rooms share. */
function sharedSides(r: Rect, q: Rect): Pt[][] {
  const out: Pt[][] = []
  const span = (a0: number, a1: number, b0: number, b1: number) => [Math.max(a0, b0), Math.min(a1, b1)]
  const within = (v: number, lo: number, hi: number) => v >= lo - 1e-6 && v <= hi + 1e-6
  for (const y of [r.y0, r.y1]) {
    const [a, b] = span(r.x0, r.x1, q.x0, q.x1)
    if (within(y, q.y0, q.y1) && b - a > 1e-6) out.push([[a, y], [b, y]])
  }
  for (const x of [r.x0, r.x1]) {
    const [a, b] = span(r.y0, r.y1, q.y0, q.y1)
    if (within(x, q.x0, q.x1) && b - a > 1e-6) out.push([[x, a], [x, b]])
  }
  return out
}

/**
 * Store the shapes a dungeon is built from (VTTER-216): each room and straight hallway a rectangle round its block of
 * hexes, and each of their walls a line along that rectangle, broken where a hallway opens into it, another room
 * shares the side, or a grotto's tunnel comes in. A grotto, its tunnel and their walls keep their hexes' natural look.
 *
 * A wall's `at` is what its line crosses. Together the lines block every edge the layout walled, plus at most a
 * slantwise step between two parts where a hallway's end hex meets a room's corner hex: the drawn walls meet there, so
 * the rules follow the drawing and that step closes (the hallway's straight opening stays). A line that would block
 * anything else, or leave a walled edge open, keeps its hexes' look instead.
 */
function shapeDungeon(map: Omit<MapDoc, 'id' | 'updatedAt'>, g: Grid, built: DungeonLayout, rooms: string[], halls: string[],
  wallType: string, wallOf: Map<string, string>): Omit<MapDoc, 'id' | 'updatedAt'> {
  const rectFor = (hexes: number[]) => {
    const b = blockOf(g, hexes)
    if (!b) return null
    const shape = rectShape(blockRect(b.c0, b.r0, b.w, b.h))
    const want = [...new Set(hexes)].sort((x, y) => x - y)
    const got = shapeHexes(g, shape)
    return got.length === want.length && got.every((v, k) => v === want[k]) ? shape : null
  }
  // The shaped parts: rooms (`r<k>`) and hallways (`h<k>`), each with its rectangle, and which part each hex is in.
  const parts: { key: string; id: string; rect: Rect; hexes: number[] }[] = []
  const set = new Map<string, Partial<MapObject>>()
  const addPart = (key: string, id: string, hexes: number[], natural: boolean) => {
    const shape = natural ? null : rectFor(hexes)
    if (!shape) return
    parts.push({ key, id, rect: rectOf(shape), hexes })
    set.set(id, { shapes: [shape] })
  }
  built.rooms.forEach((r, k) => addPart(`r${k}`, rooms[k], r.hexes, !!r.natural))
  built.halls.forEach((h, k) => addPart(`h${k}`, halls[k], h.hexes, !!h.natural))
  const partOf = new Int32Array(g.width * g.height).fill(-1)
  parts.forEach((p, n) => { for (const i of p.hexes) partOf[i] = n })
  const partByKey = new Map(parts.map((p, n) => [p.key, n]))

  // For each pair of touching parts, the walls that hold the edges between them ('' for an open edge).
  const between = new Map<string, Set<string>>()
  /** Open edges from a part to floor that has no shape (a grotto's tunnel), by part. */
  const openings = new Map<number, number[]>()
  for (let e = 0; e < 3 * g.width * g.height; e++) {
    const { owner, other } = edgeHexes(g, e)
    if (other === null) continue
    const [pa, pb] = [partOf[owner], partOf[other]]
    if (pa === pb) continue
    const held = built.walls.get(e) ?? ''
    if (pa >= 0 && pb >= 0) {
      for (const k of [`${pa}>${pb}`, `${pb}>${pa}`]) {
        if (!between.has(k)) between.set(k, new Set())
        between.get(k)!.add(held)
      }
    } else if (!held && built.open[pa >= 0 ? other : owner]) {
      const n = pa >= 0 ? pa : pb
      if (!openings.has(n)) openings.set(n, [])
      openings.get(n)!.push(e)
    }
  }
  /** A small cut where an open edge's probe crosses a rectangle's outline. */
  const cutAt = (r: Rect, e: number): Rect | null => {
    const [p, q] = edgeProbe(g, e)
    const sides: [Pt, Pt][] = [[[r.x0, r.y0], [r.x1, r.y0]], [[r.x1, r.y0], [r.x1, r.y1]], [[r.x1, r.y1], [r.x0, r.y1]], [[r.x0, r.y1], [r.x0, r.y0]]]
    for (const [c, d] of sides) {
      if (!crosses(p, q, c, d)) continue
      const den = (q[0] - p[0]) * (d[1] - c[1]) - (q[1] - p[1]) * (d[0] - c[0])
      const t = ((c[0] - p[0]) * (d[1] - c[1]) - (c[1] - p[1]) * (d[0] - c[0])) / den
      const [x, y] = [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]
      return { x0: x - OPENING_HALF, y0: y - OPENING_HALF, x1: x + OPENING_HALF, y1: y + OPENING_HALF }
    }
    return null
  }

  // Each wall's line, from its owner's rectangle: a neighbour's stretch is cut out unless this wall holds an edge
  // between them (a door at a hallway's end runs across its mouth).
  const lines = new Map<string, Pt[][]>()
  for (const [key, id] of wallOf) {
    if (key[0] === 's') {
      const [k, other] = key.slice(1).split('-').map(Number)
      const [a, b] = [partByKey.get(`r${k}`), partByKey.get(`r${other}`)]
      if (a !== undefined && b !== undefined) lines.set(id, sharedSides(parts[a].rect, parts[b].rect))
      continue
    }
    const n = partByKey.get(key)
    if (n === undefined) continue
    const cuts = parts.filter((_, m) => m !== n && !between.get(`${n}>${m}`)?.has(key)).map(p => p.rect)
    for (const e of openings.get(n) ?? []) { const c = cutAt(parts[n].rect, e); if (c) cuts.push(c) }
    lines.set(id, rectWalls(parts[n].rect, cuts))
  }

  // Keep only lines that block walled edges (or a step between two parts), and that together leave none of the
  // walled edges open.
  const walled = new Set(built.walls.keys())
  const allowed = (e: number) => {
    if (walled.has(e)) return true
    const { owner, other } = edgeHexes(g, e)
    return other !== null && partOf[owner] >= 0 && partOf[other] >= 0 && partOf[owner] !== partOf[other]
  }
  const original = new Map(map.objects.filter(o => o.type === wallType).map(o => [o.id, decodeRuns(o.at)]))
  const derived = new Map<string, number[]>()
  for (const [id, pts] of lines) {
    if (!pts.length) continue
    const edges = shapeEdges(g, lineShape(pts))
    if (edges.length && edges.every(allowed)) derived.set(id, edges)
  }
  const ownerOf = new Map([...built.walls].map(([e, key]) => [e, wallOf.get(key)]))
  for (let changed = true; changed;) {
    changed = false
    const covered = new Set<number>()
    for (const [id, edges] of original) for (const e of derived.get(id) ?? edges) covered.add(e)
    for (const e of walled) {
      const id = ownerOf.get(e)
      if (!covered.has(e) && id && derived.delete(id)) changed = true
    }
  }
  for (const [id, edges] of derived) set.set(id, { shapes: [lineShape(lines.get(id)!)], at: encodeRuns(edges) })
  return set.size ? { ...map, objects: map.objects.map(o => (set.has(o.id) ? { ...o, ...set.get(o.id) } : o)) } : map
}

/** Half the width of the gap a wall line leaves where a grotto's tunnel comes in: less than half the 0.6 between crossings. */
const OPENING_HALF = 0.25

/** Where the Start and Exit markers are, if the map has them. */
export function markers(map: Pick<MapDoc, 'objects'> & Partial<Pick<MapDoc, 'gameSet'>>): { start?: number; exit?: number } {
  const at = (role: 'start' | 'exit') => map.objects.find(o => typeDef(o.type, map.gameSet)?.role === role)?.at[0]
  return { start: at('start'), exit: at('exit') }
}
