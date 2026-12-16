// The Dungeon generator's layout (VTTER-213). A dungeon is grown from its rooms rather than scattered and joined:
// the Boss room and its antechamber at one end, the entrance at the other, a trunk of Halls and rooms between them,
// more Halls off to the sides, and then rooms of the kinds that belong with each, attached on one side, lined up with
// its middle. A room either shares a wall with the one it grows from, with a door in it, or is joined to it by a short,
// straight hallway. Nothing touches anything it doesn't join: there is always a hex of rock between.
// Pure: the same grid and RNG always give the same layout. mapGen.ts turns it into map objects.

import type { Rng } from './dice.ts'
import { colOf, distance, edgeBetween, edgeSegment, indexOf, neighbours, rowOf, type Grid } from './hex.ts'

const pick = (rng: Rng, n: number) => Math.floor(rng() * Math.max(1, n))
const shuffle = <T>(rng: Rng, xs: T[]): T[] => {
  const out = [...xs]
  for (let k = out.length - 1; k > 0; k--) { const j = pick(rng, k + 1); [out[k], out[j]] = [out[j], out[k]] }
  return out
}
/** Off the map's outer ring, so a wall can close on every side of the floor. */
const inside = (g: Grid, c: number, r: number) => c > 0 && r > 0 && c < g.width - 1 && r < g.height - 1

export type RoomType =
  | 'entrance' | 'hall' | 'antechamber' | 'boss' | 'guard' | 'barracks' | 'mess' | 'kitchen' | 'shrine' | 'library'
  | 'cells' | 'cell' | 'crypt' | 'store' | 'study' | 'armory' | 'secret' | 'grotto'

interface RoomSpec {
  label: string
  /** Sizes in hexes, across × along the side it is attached by; any may be turned the other way. */
  sizes: [number, number][]
  /** The rooms that attach to it. Empty: a dead end. */
  attach: RoomType[]
  /** Always shares a wall with the room it serves; never on the way to anywhere. */
  small?: boolean
}

/** The rooms a dungeon is made of, and what belongs with each (VTTER-213). */
export const ROOMS: Record<RoomType, RoomSpec> = {
  entrance: { label: 'Entrance', sizes: [[6, 5]], attach: ['guard'] },
  hall: { label: 'Hall', sizes: [[7, 5], [8, 5], [8, 6], [9, 6], [9, 7], [7, 6]], attach: ['mess', 'barracks', 'shrine', 'library', 'guard', 'cells'] },
  antechamber: { label: 'Antechamber', sizes: [[6, 4]], attach: ['guard', 'armory'] },
  boss: { label: 'Boss room', sizes: [], attach: [] },
  guard: { label: 'Guard room', sizes: [[4, 4]], attach: ['armory', 'barracks', 'store'] },
  barracks: { label: 'Barracks', sizes: [[6, 4]], attach: ['armory', 'store'] },
  mess: { label: 'Mess', sizes: [[7, 5]], attach: ['kitchen', 'store'] },
  kitchen: { label: 'Kitchen', sizes: [[5, 4]], attach: ['store'] },
  shrine: { label: 'Shrine', sizes: [[5, 5]], attach: ['crypt', 'study'] },
  library: { label: 'Library', sizes: [[6, 5]], attach: ['study', 'store'] },
  cells: { label: 'Cell block', sizes: [[2, 8]], attach: [] },
  cell: { label: 'Cell', sizes: [[2, 2]], attach: [], small: true },
  crypt: { label: 'Crypt', sizes: [[5, 4]], attach: [] },
  store: { label: 'Store', sizes: [[2, 3], [3, 3], [4, 3]], attach: [], small: true },
  study: { label: 'Study', sizes: [[2, 3], [3, 3], [4, 3]], attach: [], small: true },
  armory: { label: 'Armory', sizes: [[2, 3], [3, 3], [4, 3]], attach: [], small: true },
  secret: { label: 'Secret room', sizes: [[3, 3], [3, 2], [2, 3]], attach: [], small: true },
  grotto: { label: 'Grotto', sizes: [], attach: [] },
}

/** The entrance, the Halls and the antechamber: hallways between two of them are 2 wide, and they meet a hallway with an open archway. */
const HUBS: ReadonlySet<RoomType> = new Set(['entrance', 'hall', 'antechamber'])
/** Rooms a district may repeat: everywhere needs guards and stores. */
const REPEATABLE: ReadonlySet<RoomType> = new Set(['guard', 'store', 'cell'])
/** Rooms on the trunk between Halls. */
const TRUNK_ROOMS: RoomType[] = ['shrine', 'mess', 'barracks', 'library', 'guard']

/** How a dungeon of a given size is laid out (VTTER-213). Ranges are [fewest, most]. */
export interface DungeonPlan {
  rooms: [number, number]
  halls: [number, number]
  /** The Boss room, across × along the dungeon's main axis. */
  boss: [number, number]
  /** The longest a hallway may be. */
  longest: number
  secrets: number
  grottos: [number, number]
}

/** The plan at each map area: small (30 × 30), medium (50 × 50) and large (100 × 100), with a tiny one below. */
const ANCHORS: [number, DungeonPlan][] = [
  [100, { rooms: [3, 5], halls: [0, 0], boss: [6, 5], longest: 6, secrets: 0, grottos: [0, 0] }],
  [900, { rooms: [10, 14], halls: [1, 1], boss: [11, 8], longest: 6, secrets: 1, grottos: [0, 0] }],
  [2500, { rooms: [26, 34], halls: [3, 3], boss: [15, 11], longest: 10, secrets: 2, grottos: [1, 1] }],
  [10000, { rooms: [70, 90], halls: [8, 13], boss: [21, 16], longest: 10, secrets: 4, grottos: [1, 2] }],
]

/** The plan for a map, scaled by area between the anchors. */
export function planFor(g: Grid): DungeonPlan {
  const area = g.width * g.height
  let k = 0
  while (k < ANCHORS.length - 2 && area > ANCHORS[k + 1][0]) k++
  const [[a0, p], [a1, q]] = [ANCHORS[k], ANCHORS[k + 1]]
  const t = Math.max(0, Math.min(1, (area - a0) / (a1 - a0)))
  const mix = (x: number, y: number) => Math.round(x + (y - x) * t)
  const pair = (x: [number, number], y: [number, number]): [number, number] => [mix(x[0], y[0]), mix(x[1], y[1])]
  return {
    rooms: pair(p.rooms, q.rooms), halls: pair(p.halls, q.halls), boss: pair(p.boss, q.boss),
    longest: mix(p.longest, q.longest), secrets: mix(p.secrets, q.secrets), grottos: pair(p.grottos, q.grottos),
  }
}

/** A room of the layout. */
export interface DungeonRoom {
  type: RoomType
  name: string
  hexes: number[]
  centre: number
  /** What its walls are made of. */
  wall: string
  /** A secret room: Hidden, behind a secret door. */
  secret?: boolean
  /** A grotto's underground lake. */
  lake?: number[]
}

/** A straight hallway, or a natural tunnel to a grotto, and the two rooms it joins. Its hexes run from one end to the other. */
export interface DungeonHall { hexes: number[]; joins: [number, number]; width: number; natural?: boolean }

/** A door, the room it sits on, and what kind it is. Edges in one chain make a double door. */
export interface DungeonDoor { edges: number[]; room: number; type: 'door' | 'secret-door' | 'gate' }

export interface DungeonLayout {
  open: Uint8Array
  rooms: DungeonRoom[]
  halls: DungeonHall[]
  doors: DungeonDoor[]
  /** Every walled edge, and what holds it: `r<room>`, `h<hall>`, or `s<room>-<other room>` for a wall two rooms share. */
  walls: Map<number, string>
  /** The room that is the Boss room. */
  boss: number
  start: number
  exit: number
  plan: DungeonPlan
}

type Side = 'n' | 's' | 'e' | 'w'
const OPPOSITE: Record<Side, Side> = { n: 's', s: 'n', e: 'w', w: 'e' }
const SIDES: Side[] = ['n', 's', 'e', 'w']

interface Rect { c0: number; r0: number; w: number; h: number }
interface Room extends Rect { type: RoomType; hexes: number[]; parent: number; district: number; children: number; secret?: boolean; lake?: number[] }
interface Hall { hexes: number[]; joins: [number, number]; width: number; natural?: boolean }
/** Where a room meets the room it grows from or a hallway: the wall's owner if they share one. */
interface Junction { a: number; b: number; owner: number }

const rectHexes = (g: Grid, r: Rect) => {
  const out: number[] = []
  for (let row = r.r0; row < r.r0 + r.h; row++) for (let c = r.c0; c < r.c0 + r.w; c++) out.push(indexOf(g, c, row))
  return out
}
const rectInside = (g: Grid, r: Rect) => r.w > 0 && r.h > 0 && inside(g, r.c0, r.r0) && inside(g, r.c0 + r.w - 1, r.r0 + r.h - 1)

/** The room `w × h` on `side` of `p`, `gap` hexes away, lined up with the middle of that side, moved `shift` along it. */
function beside(p: Rect, side: Side, w: number, h: number, gap: number, shift: number): Rect {
  switch (side) {
    case 'n': return { c0: p.c0 + Math.floor((p.w - w) / 2) + shift, r0: p.r0 - gap - h, w, h }
    case 's': return { c0: p.c0 + Math.floor((p.w - w) / 2) + shift, r0: p.r0 + p.h + gap, w, h }
    case 'e': return { c0: p.c0 + p.w + gap, r0: p.r0 + Math.floor((p.h - h) / 2) + shift, w, h }
    case 'w': return { c0: p.c0 - gap - w, r0: p.r0 + Math.floor((p.h - h) / 2) + shift, w, h }
  }
}

/** How `b` faces `a`: the side of `a` it is on, the rock between, and the stretch of wall they share across that gap. */
function facing(a: Rect, b: Rect): { side: Side; gap: number; lo: number; hi: number } | null {
  const cols: [number, number] = [Math.max(a.c0, b.c0), Math.min(a.c0 + a.w, b.c0 + b.w) - 1]
  const rows: [number, number] = [Math.max(a.r0, b.r0), Math.min(a.r0 + a.h, b.r0 + b.h) - 1]
  if (cols[0] <= cols[1] && b.r0 >= a.r0 + a.h) return { side: 's', gap: b.r0 - a.r0 - a.h, lo: cols[0], hi: cols[1] }
  if (cols[0] <= cols[1] && a.r0 >= b.r0 + b.h) return { side: 'n', gap: a.r0 - b.r0 - b.h, lo: cols[0], hi: cols[1] }
  if (rows[0] <= rows[1] && b.c0 >= a.c0 + a.w) return { side: 'e', gap: b.c0 - a.c0 - a.w, lo: rows[0], hi: rows[1] }
  if (rows[0] <= rows[1] && a.c0 >= b.c0 + b.w) return { side: 'w', gap: a.c0 - b.c0 - b.w, lo: rows[0], hi: rows[1] }
  return null
}

/**
 * Where a door may go in the wall `a` and `b` share: the stretch of it at least a hex from either room's corners, on a
 * wall long enough for that. Null when there is nowhere.
 */
function doorSpan(a: Rect, b: Rect): [number, number] | null {
  const f = facing(a, b)
  if (!f) return null
  const ends = (r: Rect): [number, number] => (f.side === 'n' || f.side === 's' ? [r.c0, r.c0 + r.w - 1] : [r.r0, r.r0 + r.h - 1])
  let [lo, hi] = [f.lo, f.hi]
  for (const r of [a, b]) {
    const [x, y] = ends(r)
    if (y - x >= 2) { lo = Math.max(lo, x + 1); hi = Math.min(hi, y - 1) }
  }
  return lo <= hi ? [lo, hi] : null
}

/**
 * A straight hallway `width` wide from `a` to `b`, in the middle of the wall they share, from `a`'s end to `b`'s.
 * `doorAt` says which end has the door.
 */
function hallBetween(g: Grid, a: Rect, b: Rect, width: number, doorAt: 'a' | 'b' = 'b'): number[] | null {
  const f = facing(a, b)
  if (!f || f.gap < 1) return null
  const span = f.hi - f.lo + 1
  // A hallway meets a wall at least a hex from its corners, where the wall is long enough for that.
  const wall = f.side === 'n' || f.side === 's' ? Math.min(a.w, b.w) : Math.min(a.h, b.h)
  if (span < width || span < Math.min(width + 2, wall)) return null
  let first = f.lo + Math.floor((span - width) / 2)
  // On flat-topped odd-q hexes a column's end hex touches a room's top or bottom row slantwise too, unless the column
  // sits the right way up: an even column for a room below, an odd one for a room above. A one-hex hallway takes the
  // column that leaves its door end square, so the door is the only edge there and no stub of wall shows beside it.
  if (width === 1 && (f.side === 'n' || f.side === 's')) {
    const doorBelow = (f.side === 's') === (doorAt === 'b')
    const wantOdd = !doorBelow
    if ((first & 1) !== (wantOdd ? 1 : 0)) {
      const margin = span >= 3 ? 1 : 0
      for (const x of [first + 1, first - 1]) if (x >= f.lo + margin && x <= f.hi - margin) { first = x; break }
    }
  }
  const out: number[] = []
  for (let k = 1; k <= f.gap; k++) {
    for (let x = first; x < first + width; x++) {
      if (f.side === 's') out.push(indexOf(g, x, a.r0 + a.h - 1 + k))
      if (f.side === 'n') out.push(indexOf(g, x, a.r0 - k))
      if (f.side === 'e') out.push(indexOf(g, a.c0 + a.w - 1 + k, x))
      if (f.side === 'w') out.push(indexOf(g, a.c0 - k, x))
    }
  }
  return out
}

/** True when two edges meet end to end, so a door across both is one opening (VTTER-207). */
export function edgesTouch(g: Grid, a: number, b: number): boolean {
  const [p, q] = [edgeSegment(g, a, 1), edgeSegment(g, b, 1)]
  return p.some(([x, y]) => q.some(([u, v]) => Math.abs(x - u) < 1e-6 && Math.abs(y - v) < 1e-6))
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
 * the chains along the wall it takes the straightest, never one that turns a room's corner, and only beside a
 * neighbour that `beyond` (the hallway, or the room on the other side) also reaches. Null when there is none.
 */
function doubleDoorEdges(g: Grid, roomOf: Int32Array, room: number, a: number, first: number, beyond: Set<number>,
  taken: (e: number) => boolean): number[] | null {
  let best: { edges: number[]; long: number } | null = null
  for (const b of neighbours(g, a)) {
    if (roomOf[b] !== room || !neighbours(g, b).some(x => beyond.has(x) && roomOf[x] !== room)) continue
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

/** What a dungeon room's walls are made of, by weight: mostly stone, sometimes ice, flesh, bone… (VTTER-207). */
const WALLS: [string, number][] = [['stone', 50], ['rock', 12], ['ice', 8], ['flesh', 8], ['bone', 8], ['iron', 7], ['wood', 7]]
/** A Boss room's walls are always something to remember. */
const BOSS_WALLS = ['flesh', 'bone', 'iron', 'ice']

function pickWall(rng: Rng, type: RoomType): string {
  if (type === 'boss') return BOSS_WALLS[pick(rng, BOSS_WALLS.length)]
  if (type === 'grotto') return 'rock'
  if (type === 'secret') return 'stone'
  let roll = rng() * WALLS.reduce((s, [, w]) => s + w, 0)
  for (const [m, w] of WALLS) { if ((roll -= w) < 0) return m }
  return 'stone'
}

interface Want { rooms: number; halls: number; secrets: number; grottos: number }

/**
 * The dungeon for a map, or null when the map is too small for an entrance, a Boss room and a hallway between. A seed
 * that misses its targets tries again with the next numbers from the same RNG, so the same seed still gives the same
 * map, and the best try is kept.
 */
export function dungeon(g: Grid, rng: Rng): DungeonLayout | null {
  const plan = planFor(g)
  const want: Want = {
    rooms: plan.rooms[0] + pick(rng, plan.rooms[1] - plan.rooms[0] + 1),
    halls: plan.halls[0] + pick(rng, plan.halls[1] - plan.halls[0] + 1),
    secrets: plan.secrets,
    grottos: plan.grottos[0] + pick(rng, plan.grottos[1] - plan.grottos[0] + 1),
  }
  let best: Built | null = null
  let bestScore = Infinity
  for (let attempt = 0; attempt < 8 && bestScore > 0; attempt++) {
    const b = build(g, rng, plan, want)
    if (!b) continue
    const count = (t: RoomType) => b.rooms.filter(r => r.type === t).length
    const score = Math.max(0, plan.rooms[0] - b.rooms.length) + Math.max(0, b.rooms.length - plan.rooms[1])
      + 3 * Math.abs(want.halls - count('hall')) + Math.abs(want.secrets - count('secret')) + Math.abs(want.grottos - count('grotto'))
    if (score < bestScore) { best = b; bestScore = score }
  }
  return best && finish(g, rng, plan, best)
}

interface Built { rooms: Room[]; halls: Hall[]; doors: DungeonDoor[]; openings: Set<number>; junctions: Junction[]; boss: number; entrance: number }

/** One try at growing a dungeon. */
function build(g: Grid, rng: Rng, plan: DungeonPlan, want: Want): Built | null {
  const n = g.width * g.height
  const roomAt = new Int32Array(n).fill(-1)
  const hallAt = new Int32Array(n).fill(-1)
  const rooms: Room[] = []
  const halls: Hall[] = []
  const doors: DungeonDoor[] = []
  const openings = new Set<number>()
  const junctions: Junction[] = []
  const doorEdges = new Set<number>()
  /** Pairs of rooms already joined, by a shared wall or a hallway. */
  const joinedPairs = new Set<string>()
  const pairKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`)

  /**
   * True when the room's hexes and the hallway's are all free rock inside the map, with a hex of rock round them, except
   * where the room shares a wall with `share` and where the hallway meets `ends`.
   */
  const clear = (room: number[], hall: number[], share: number[], ends: number[]) => {
    const mine = new Set([...room, ...hall])
    for (const x of mine) {
      if (!inside(g, colOf(g, x), rowOf(g, x)) || roomAt[x] >= 0 || hallAt[x] >= 0) return false
    }
    for (const [list, ok] of [[room, share], [hall, ends]] as const) {
      for (const x of list) for (const nb of neighbours(g, x)) {
        if (mine.has(nb)) continue
        if (hallAt[nb] >= 0 || (roomAt[nb] >= 0 && !ok.includes(roomAt[nb]))) return false
      }
    }
    return true
  }

  const district = (parent: number) => (parent < 0 ? -1 : rooms[parent].district)
  const addRoom = (type: RoomType, r: Rect, parent: number): number => {
    const k = rooms.length
    const hexes = rectHexes(g, r)
    rooms.push({ ...r, type, hexes, parent, district: type === 'hall' ? k : district(parent), children: 0 })
    for (const i of hexes) roomAt[i] = k
    if (parent >= 0) rooms[parent].children++
    return k
  }

  /** The edges along a hallway's axis where it meets room `r`. */
  const axisEdges = (hall: number[], r: number, side: Side) => {
    const out: { edge: number; roomHex: number }[] = []
    const step = side === 'n' || side === 's' ? g.width : 1
    for (const h of hall) for (const nb of [h - step, h + step]) {
      if (nb < 0 || nb >= n || roomAt[nb] !== r) continue
      if (step === 1 && rowOf(g, nb) !== rowOf(g, h)) continue
      out.push({ edge: edgeBetween(g, h, nb)!, roomHex: nb })
    }
    return out
  }

  /** A door (or an opening) where `beyond` meets room `r` across the axis edges given: one leaf, or a double door. */
  const doorway = (r: number, axis: { edge: number; roomHex: number }[], beyond: Set<number>, double: boolean): number[] => {
    if (!axis.length) return []
    const first = axis[Math.floor((axis.length - 1) / 2)]
    if (!double) return [first.edge]
    return doubleDoorEdges(g, roomAt, r, first.roomHex, first.edge, beyond, e => doorEdges.has(e)) ?? [first.edge]
  }

  const putDoor = (edges: number[], room: number, type: DungeonDoor['type']) => {
    doors.push({ edges, room, type })
    for (const e of edges) doorEdges.add(e)
  }

  /** Which end of a hallway from `a` to `b` has the door: the room it serves. The other end is an open archway. */
  const served = (a: number, b: number) => (HUBS.has(rooms[b].type) && !HUBS.has(rooms[a].type) ? a : b)

  /** Lay a hallway between two placed rooms, with its door and its archway. */
  const commitHall = (a: number, b: number, hexes: number[], width: number) => {
    const k = halls.length
    halls.push({ hexes, joins: [a, b], width })
    for (const i of hexes) hallAt[i] = k
    joinedPairs.add(pairKey(a, b))
    const side = facing(rooms[a], rooms[b])!.side
    const mine = new Set(hexes)
    const door = served(a, b)
    for (const [r, s] of [[a, side], [b, OPPOSITE[side]]] as const) {
      const edges = doorway(r, axisEdges(hexes, r, s), mine, width >= 2)
      if (r === door) putDoor(edges, r, rooms[r].type === 'cell' ? 'gate' : 'door')
      else {
        // An archway is open right across the hallway's mouth: every edge between its end and the room, the slanted
        // ones too, so no stub of wall is left inside the floor.
        for (const h of hexes) for (const nb of neighbours(g, h)) if (roomAt[nb] === r) openings.add(edgeBetween(g, h, nb)!)
      }
    }
  }

  /** Two rooms side by side: one wall between them, with a door in its middle. */
  const commitShared = (a: number, b: number, type: DungeonDoor['type'], on: number, double: boolean) => {
    joinedPairs.add(pairKey(a, b))
    junctions.push({ a, b, owner: on })
    const f = facing(rooms[a], rooms[b])!
    const [lo, hi] = doorSpan(rooms[a], rooms[b]) ?? [f.lo, f.hi]
    const mid = Math.floor((lo + hi) / 2)
    const ra = rooms[a]
    const [x, y] = f.side === 's' ? [indexOf(g, mid, ra.r0 + ra.h - 1), indexOf(g, mid, ra.r0 + ra.h)]
      : f.side === 'n' ? [indexOf(g, mid, ra.r0), indexOf(g, mid, ra.r0 - 1)]
      : f.side === 'e' ? [indexOf(g, ra.c0 + ra.w - 1, mid), indexOf(g, ra.c0 + ra.w, mid)]
      : [indexOf(g, ra.c0, mid), indexOf(g, ra.c0 - 1, mid)]
    const edge = edgeBetween(g, x, y)!
    const [mineHex, otherRoom] = on === a ? [x, b] : [y, a]
    const edges = double ? doubleDoorEdges(g, roomAt, on, mineHex, edge, new Set(rooms[otherRoom].hexes), e => doorEdges.has(e)) ?? [edge] : [edge]
    putDoor(edges, on, type)
  }

  /**
   * Attach a `type` room of `w × h` on `side` of room `p`: sharing its wall (`gap` 0) or down a straight hallway `gap`
   * hexes long. Lined up with the middle of that side, or moved along it by one of `shifts`. The room's index, or -1.
   */
  const attach = (p: number, type: RoomType, w: number, h: number, side: Side, gap: number,
    opts: { shifts?: number[]; secret?: boolean } = {}): number => {
    const parent = rooms[p]
    for (const shift of opts.shifts ?? [0]) {
      const rect = beside(parent, side, w, h, gap, shift)
      if (!rectInside(g, rect)) continue
      const hexes = rectHexes(g, rect)
      const width = HUBS.has(parent.type) && HUBS.has(type) ? 2 : 1
      const doorAt = HUBS.has(type) && !HUBS.has(parent.type) ? 'a' : 'b'
      const hall = gap > 0 ? hallBetween(g, parent, rect, width, doorAt) : []
      if (!hall) continue
      if (gap === 0) {
        // A shared wall needs room for a door at least a hex from its corners, where the wall is long enough.
        const f = facing(parent, rect)!
        if (f.gap !== 0 || f.hi - f.lo + 1 < Math.min(3, side === 'n' || side === 's' ? w : h) || !doorSpan(parent, rect)) continue
      }
      if (!clear(hexes, hall, gap === 0 ? [p] : [], [p])) continue
      const k = addRoom(type, rect, p)
      if (opts.secret) rooms[k].secret = true
      if (gap > 0) commitHall(p, k, hall, width)
      else if (opts.secret) commitShared(p, k, 'secret-door', p, false)
      else {
        const boss = parent.type === 'boss' || type === 'boss'
        commitShared(p, k, type === 'cell' ? 'gate' : 'door', boss ? (parent.type === 'boss' ? p : k) : k, boss)
      }
      return k
    }
    return -1
  }

  /** Join two placed rooms that face each other with a straight hallway, if the way is clear. */
  const join = (a: number, b: number, longest: number): boolean => {
    if (joinedPairs.has(pairKey(a, b))) return false
    const f = facing(rooms[a], rooms[b])
    if (!f || f.gap < 3 || f.gap > longest) return false
    const width = HUBS.has(rooms[a].type) && HUBS.has(rooms[b].type) ? 2 : 1
    const hall = hallBetween(g, rooms[a], rooms[b], width, served(a, b) === a ? 'a' : 'b')
    if (!hall || !clear([], hall, [], [a, b])) return false
    commitHall(a, b, hall, width)
    return true
  }

  // The main axis runs the long way: down a tall map, across a wide one. The Boss room is at its start, the entrance at
  // its end.
  const vertical = g.height >= g.width
  const alongMax = (vertical ? g.height : g.width) - 2
  const acrossMax = (vertical ? g.width : g.height) - 2
  const toBoss: Side = vertical ? 'n' : 'w'
  const fromBoss = OPPOSITE[toBoss]
  /** A rectangle in (along, across) terms. */
  const axisRect = (along0: number, along: number, across0: number, across: number): Rect =>
    (vertical ? { c0: across0, r0: along0, w: across, h: along } : { c0: along0, r0: across0, w: along, h: across })
  /** A room's size as w × h, given across × along. */
  const axisSize = (across: number, along: number): [number, number] => (vertical ? [across, along] : [along, across])

  const fit = (x: number) => Math.max(1, Math.min(x, acrossMax))
  const ante = { across: fit(6), along: 4 }
  const entrance = { across: fit(6), along: 5 }
  // The Boss room has at least twice the floor of any other room.
  const biggest = Math.max(ante.across * ante.along, entrance.across * entrance.along, ...(want.halls > 0 ? [fit(7) * 5] : []))
  const bossAcross = fit(plan.boss[0])
  let bossAlong = Math.max(plan.boss[1], Math.ceil((2 * biggest + 1) / bossAcross))
  const spare = alongMax - ante.along - entrance.along - 3
  if (bossAlong > spare) bossAlong = Math.max(Math.ceil((2 * biggest + 1) / bossAcross), spare)
  if (bossAlong > spare || bossAlong < 2) return null
  const bossArea = bossAcross * bossAlong

  const middle = Math.floor((acrossMax + 2) / 2) + pick(rng, 5) - 2
  const centred = (across: number) => Math.max(1, Math.min(acrossMax + 1 - across, middle - Math.floor(across / 2)))
  const boss = addRoom('boss', axisRect(1, bossAlong, centred(bossAcross), bossAcross), -1)
  const [aw, ah] = axisSize(ante.across, ante.along)
  const anteRoom = attach(boss, 'antechamber', aw, ah, fromBoss, 0, { shifts: [0, 1, -1, 2, -2] })
  if (anteRoom < 0) return null
  const entranceRoom = addRoom('entrance', axisRect(alongMax + 1 - entrance.along, entrance.along, centred(entrance.across), entrance.across), -1)

  // The trunk: Halls, with rooms between, from the entrance to the antechamber, its hallways 3 to 6 hexes where they can be.
  const gapAlong = alongMax + 1 - entrance.along - (1 + bossAlong + ante.along)
  const hubSize = (): [number, number] => {
    const fits = ROOMS.hall.sizes.filter(([w, h]) => fit(w) === w && 2 * w * h < bossArea)
    const [w, h] = fits.length ? fits[pick(rng, fits.length)] : [fit(7), 5]
    return [w, h]
  }
  const trunkRoom = (): { type: RoomType; across: number; along: number } => {
    const type = TRUNK_ROOMS[pick(rng, TRUNK_ROOMS.length)]
    const [w, h] = ROOMS[type].sizes[0]
    return { type, across: fit(Math.max(w, h)), along: Math.min(w, h) }
  }
  // As few pieces as keep the hallways short: add one more while they would run past 6 hexes.
  let chosen: { items: { type: RoomType; across: number; along: number }[]; slack: number } | null = null
  for (let k = 0; k <= 40; k++) {
    let hubs = 0
    const items = Array.from({ length: k }, (_, j) => {
      if (j % 2 === 0 && hubs < want.halls) { hubs++; const [w, h] = hubSize(); return { type: 'hall' as RoomType, across: w, along: h } }
      return trunkRoom()
    })
    const slack = gapAlong - items.reduce((s, x) => s + x.along, 0) - 3 * (k + 1)
    if (slack < 0) break
    chosen = { items, slack }
    if (slack <= (Math.min(6, plan.longest) - 3) * (k + 1)) break
  }
  if (!chosen) return null
  const trunk = chosen.items
  const lengths = Array.from({ length: trunk.length + 1 }, () => 3)
  for (let left = chosen.slack; left > 0; left--) {
    const open = lengths.map((l, j) => (l < plan.longest ? j : -1)).filter(j => j >= 0)
    if (!open.length) return null
    lengths[open[pick(rng, open.length)]]++
  }
  let last = entranceRoom
  for (const [j, item] of trunk.entries()) {
    const [w, h] = axisSize(item.across, item.along)
    const k = attach(last, item.type, w, h, toBoss, lengths[j])
    if (k < 0) return null
    last = k
  }
  // The last stretch, to the antechamber.
  if (!join(last, anteRoom, Math.max(plan.longest, lengths[lengths.length - 1]))) return null

  // More Halls, off to the sides: each its own district, joined straight to another Hall or through a room between.
  const hallCount = () => rooms.filter(r => r.type === 'hall').length
  for (let tries = 0; tries < 400 && hallCount() < want.halls; tries++) {
    const from = rooms.map((_, k) => k).filter(k => rooms[k].type === 'hall' || (TRUNK_ROOMS.includes(rooms[k].type) && rooms[k].parent >= 0 && rooms[k].district >= 0))
    if (!from.length) break
    const p = from[pick(rng, from.length)]
    const side = rng() < 0.7 ? (vertical ? (rng() < 0.5 ? 'e' : 'w') : (rng() < 0.5 ? 'n' : 's')) : SIDES[pick(rng, 4)]
    const [w, h] = hubSize()
    const [hw, hh] = side === 'n' || side === 's' ? [w, h] : [h, w]
    if (rooms[p].type === 'hall' && rng() < 0.5) {
      attach(p, 'hall', hw, hh, side, 4 + pick(rng, Math.min(plan.longest, 8) - 3), { shifts: [0, 1, -1] })
      continue
    }
    // Through a room between.
    const mid = trunkRoom()
    const [mw, mh] = side === 'n' || side === 's' ? [mid.across, mid.along] : [mid.along, mid.across]
    const m = attach(p, mid.type, mw, mh, side, 3 + pick(rng, 3), { shifts: [0, 1, -1] })
    if (m >= 0) attach(m, 'hall', hw, hh, side, 3 + pick(rng, 3), { shifts: [0, 1, -1] })
  }
  // Rooms between Halls belong to the nearest one's district.
  for (const r of rooms) {
    if (r.district >= 0 || r.type === 'boss') continue
    const hubs = rooms.map((_, k) => k).filter(k => rooms[k].type === 'hall')
    if (hubs.length) r.district = hubs.reduce((b, k) => (distance(g, rooms[k].hexes[0], r.hexes[0]) < distance(g, rooms[b].hexes[0], r.hexes[0]) ? k : b))
  }

  // Grow: pick a placed room, a room that belongs with it, and a side; share its wall or take a short hallway.
  const target = want.rooms - want.secrets - want.grottos
  const inDistrict = (d: number, t: RoomType) => rooms.some(r => r.district === d && r.type === t)
  const place = (p: number, type: RoomType, side: Side, gap: number): number => {
    const sizes = ROOMS[type].sizes
    let [w, h] = sizes[pick(rng, sizes.length)]
    if (type === 'cells') [w, h] = side === 'n' || side === 's' ? [2, 8] : [8, 2]
    else if (rng() < 0.5) [w, h] = [h, w]
    if (2 * w * h >= bossArea) return -1
    const k = attach(p, type, w, h, side, gap, { shifts: [0, 1, -1, 2, -2] })
    if (k >= 0 && type === 'cells') {
      // Cells down both sides of the aisle, a hex of rock between each.
      const aisle = rooms[k]
      const long = side === 'n' || side === 's' ? aisle.h : aisle.w
      for (const s of (side === 'n' || side === 's' ? ['e', 'w'] : ['n', 's']) as Side[]) {
        for (let at = 0; at + 2 <= long; at += 3) {
          const shift = at - Math.floor((long - 2) / 2)
          attach(k, 'cell', 2, 2, s, 0, { shifts: [shift] })
        }
      }
    }
    return k
  }
  const longHall = Math.min(6, plan.longest)
  for (let tries = 0; tries < target * 60 && rooms.length < target; tries++) {
    const parents = rooms.map((_, k) => k).filter(k => ROOMS[rooms[k].type].attach.length > 0)
    if (!parents.length) break
    const weights = parents.map(k => (HUBS.has(rooms[k].type) ? 4 : 1) / (1 + 0.7 * rooms[k].children))
    let roll = rng() * weights.reduce((s, x) => s + x, 0)
    let p = parents[parents.length - 1]
    for (const [j, x] of weights.entries()) { if ((roll -= x) < 0) { p = parents[j]; break } }
    const d = rooms[p].district
    const options = ROOMS[rooms[p].type].attach.filter(t => REPEATABLE.has(t) || !inDistrict(d, t))
    if (!options.length) continue
    const type = options[pick(rng, options.length)]
    const gap = ROOMS[type].small || rng() < 0.35 ? 0 : 3 + pick(rng, longHall - 2)
    for (const side of shuffle(rng, SIDES)) {
      const k = place(p, type, side, gap)
      if (k < 0) continue
      // Around a Hall, the entrance or the antechamber, a matching room on the opposite side.
      if (HUBS.has(rooms[p].type) && rooms.length < target) {
        const mirror = REPEATABLE.has(type) ? type : options.find(t => t !== type && !inDistrict(d, t)) ?? type
        place(p, mirror, OPPOSITE[side], gap)
      }
      break
    }
  }

  // A few loops, so the dungeon isn't all dead ends: rooms that face each other across a short stretch of rock.
  const through = (k: number) => ROOMS[rooms[k].type].attach.length > 0
  const pairs: [number, number][] = []
  for (let a = 0; a < rooms.length; a++) for (let b = a + 1; b < rooms.length; b++) if (through(a) && through(b)) pairs.push([a, b])
  let loops = Math.max(1, Math.round(rooms.length / 12))
  for (const [a, b] of shuffle(rng, pairs)) {
    if (loops <= 0) break
    if (join(a, b, longHall)) loops--
  }

  // Secret rooms last, each behind a secret door in the wall of a public room.
  const publicRooms = rooms.map((_, k) => k).filter(k => !['boss', 'antechamber', 'entrance', 'cells', 'cell'].includes(rooms[k].type))
  let secrets = 0
  for (const p of shuffle(rng, publicRooms)) {
    if (secrets >= want.secrets) break
    for (const side of shuffle(rng, SIDES)) {
      const [w, h] = ROOMS.secret.sizes[pick(rng, ROOMS.secret.sizes.length)]
      if (attach(p, 'secret', w, h, side, 0, { shifts: [0, 1, -1], secret: true }) >= 0) { secrets++; break }
    }
  }

  // Grottos: a natural cavern round an underground lake, down a short tunnel from a room. No doors.
  let grottos = 0
  for (const p of shuffle(rng, publicRooms.filter(k => !ROOMS[rooms[k].type].small))) {
    if (grottos >= want.grottos) break
    for (const side of shuffle(rng, SIDES)) {
      if (grotto(p, side)) { grottos++; break }
    }
  }
  function grotto(p: number, side: Side): boolean {
    const r = rooms[p]
    const long = 3 + pick(rng, 3)
    const midC = r.c0 + Math.floor(r.w / 2)
    const midR = r.r0 + Math.floor(r.h / 2)
    const at = (k: number) => side === 's' ? [midC, r.r0 + r.h - 1 + k] : side === 'n' ? [midC, r.r0 - k]
      : side === 'e' ? [r.c0 + r.w - 1 + k, midR] : [r.c0 - k, midR]
    const [cc, cr] = at(long + 4)
    if (!inside(g, cc, cr)) return false
    const centre = indexOf(g, cc, cr)
    const cave: number[] = []
    for (let i = 0; i < n; i++) {
      const d = distance(g, centre, i)
      if (inside(g, colOf(g, i), rowOf(g, i)) && (d < 3 || (d === 3 && rng() < 0.6))) cave.push(i)
    }
    const inCave = new Set(cave)
    const tunnel: number[] = []
    for (let k = 1; k < long + 8; k++) {
      const [c, row] = at(k)
      if (!inside(g, c, row)) return false
      const i = indexOf(g, c, row)
      if (inCave.has(i)) break
      tunnel.push(i)
    }
    if (tunnel.length < 2 || !clear(cave, tunnel, [], [p])) return false
    const k = rooms.length
    rooms.push({ c0: cc, r0: cr, w: 1, h: 1, type: 'grotto', hexes: cave, parent: p, district: r.district, children: 0, lake: cave.filter(i => distance(g, centre, i) <= 1) })
    for (const i of cave) roomAt[i] = k
    const h = halls.length
    halls.push({ hexes: tunnel, joins: [p, k], width: 1, natural: true })
    for (const i of tunnel) hallAt[i] = h
    // The tunnel opens straight into its room.
    for (const t of tunnel) for (const nb of neighbours(g, t)) if (roomAt[nb] === p) openings.add(edgeBetween(g, t, nb)!)
    return true
  }

  return { rooms, halls, doors, openings, junctions, boss, entrance: entranceRoom }
}

/** Name the rooms, seed their walls, and wall every edge between floor and rock, room and room, room and hallway. */
function finish(g: Grid, rng: Rng, plan: DungeonPlan, b: Built): DungeonLayout {
  const n = g.width * g.height
  const roomAt = new Int32Array(n).fill(-1)
  const hallAt = new Int32Array(n).fill(-1)
  b.rooms.forEach((r, k) => { for (const i of r.hexes) roomAt[i] = k })
  b.halls.forEach((h, k) => { for (const i of h.hexes) hallAt[i] = k })
  const open = new Uint8Array(n)
  for (let i = 0; i < n; i++) if (roomAt[i] >= 0 || hallAt[i] >= 0) open[i] = 1

  // Rooms are named for what they are: "Kitchen", or "Armory 2" where there are several.
  const totals = new Map<RoomType, number>()
  for (const r of b.rooms) totals.set(r.type, (totals.get(r.type) ?? 0) + 1)
  const seen = new Map<RoomType, number>()
  const rooms: DungeonRoom[] = b.rooms.map(r => {
    const k = (seen.get(r.type) ?? 0) + 1
    seen.set(r.type, k)
    const label = ROOMS[r.type].label
    return {
      type: r.type, name: totals.get(r.type)! > 1 ? `${label} ${k}` : label, hexes: r.hexes,
      centre: r.hexes[Math.floor(r.hexes.length / 2)], wall: pickWall(rng, r.type),
      ...(r.secret ? { secret: true } : {}), ...(r.lake ? { lake: r.lake } : {}),
    }
  })

  const owner = new Map<string, number>()
  for (const j of b.junctions) owner.set(j.a < j.b ? `${j.a}-${j.b}` : `${j.b}-${j.a}`, j.owner)
  const natural = (h: number) => h >= 0 && b.halls[h].natural === true
  const walls = new Map<number, string>()
  for (let i = 0; i < n; i++) {
    if (!open[i]) continue
    for (const nb of neighbours(g, i)) {
      const e = edgeBetween(g, i, nb)!
      if (walls.has(e)) continue
      const [ra, rb, ha, hb] = [roomAt[i], roomAt[nb], hallAt[i], hallAt[nb]]
      if (!open[nb]) { walls.set(e, ra >= 0 ? `r${ra}` : `h${ha}`); continue }
      if ((ra >= 0 && ra === rb) || (ha >= 0 && ha === hb) || b.openings.has(e)) continue
      // A natural tunnel has no walls into its grotto or its room.
      if (natural(ha) || natural(hb)) continue
      // A wall two rooms share is its own wall, held by the room its door sits on, so it is drawn from corner to corner
      // of that room alone (VTTER-213).
      if (ra >= 0 && rb >= 0) {
        const on = owner.get(ra < rb ? `${ra}-${rb}` : `${rb}-${ra}`) ?? ra
        walls.set(e, `s${on}-${on === ra ? rb : ra}`)
      }
      else walls.set(e, `r${ra >= 0 ? ra : rb}`)
    }
  }
  for (const d of b.doors) for (const e of d.edges) if (!walls.has(e)) walls.set(e, `r${d.room}`)

  const start = rooms[b.entrance].centre
  const bossHexes = rooms[b.boss].hexes
  const exit = bossHexes.reduce((best, i) => (distance(g, start, i) > distance(g, start, best) ? i : best), bossHexes[0])
  return { open, rooms, halls: b.halls.map(h => ({ ...h })), doors: b.doors, walls, boss: b.boss, start, exit, plan }
}
