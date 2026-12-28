// Tokens on a Game's stage map (VTTER-112): where they start, how far they may move and what range lies between two.
// Pure, shared by the API (which decides) and the app (which shows). Positions are the Game's table state, never
// written to the map (ADR 0017). Every number and word comes from the map's GameSet (`pieceRules.ts`).
import { gameSetOf, findGameSet } from './gameSets.ts'
import { distance, hexCount, neighbours, type Grid } from './hex.ts'
import { isSecret, joinsCombat, onEdges, typeDef, typesOfKind, type MapDoc, type MapObject } from './mapModel.ts'
import { canCross, hexCost, reachable } from './mapRules.ts'
import { disc } from './reach.ts'
import { wallsAround, type Wall } from './walls.ts'
import { readPieceRules, type PieceRules, type RangeBand } from './pieceRules.ts'
import { decodeRuns } from './runs.ts'

export * from './pieceRules.ts'

export type PieceMap = Pick<MapDoc, 'width' | 'height' | 'objects' | 'gameSet'>

/** The GameSet's token rules, or null if it has none (its stage maps then show no tokens). */
export function pieceRulesOf(gameSet: string): PieceRules | null {
  const raw = findGameSet(gameSet)?.pieces
  return raw === undefined ? null : readPieceRules(raw)
}

/** Whether this GameSet's maps have a grid to show (VTTER-346). A map is made of hexes unless its GameSet moves some other way. */
export const hasGrid = (gameSet: string | undefined): boolean => pieceRulesOf(gameSetOf(gameSet).id)?.movement.startsWith('hex') ?? true

/** The Entities that stand on the map as tokens: the ones that can fight. The rest stay part of the map. */
export const tokenEntities = (map: PieceMap): MapObject[] => map.objects.filter(o => joinsCombat(o, map.gameSet) && o.at.length > 0)

export const firstHex = (o: MapObject): number | null => [...decodeRuns(o.at)][0] ?? null

/** Where a character starts: the first hex of a Start that a player's move could enter, or null if there is none. */
export function startHex(map: PieceMap, closed: ReadonlySet<number>): number | null {
  for (const o of map.objects) {
    if (typeDef(o.type, map.gameSet)?.role !== 'start') continue
    for (const hex of decodeRuns(o.at)) if (!closed.has(hex) && hexCost(map, hex) !== null) return hex
  }
  return null
}

/** An object players must never learn of: GM-only or Hidden, or sitting on something that is, or of an unknown type. */
export function concealed(map: PieceMap, object: MapObject, byId = new Map(map.objects.map(o => [o.id, o]))): boolean {
  const seen = new Set<string>()
  for (let cur: MapObject | undefined = object; cur && !seen.has(cur.id); cur = cur.on ? byId.get(cur.on) : undefined) {
    if (cur.gmOnly || !gameSetOf(map.gameSet).types.some(t => t.id === cur!.type) || isSecret(cur, map.gameSet)) return true
    seen.add(cur.id)
  }
  return false
}

/**
 * The hexes with nothing drawn on them, where the GameSet keeps players' moves out of those (VTTER-304); else none. An
 * Entity isn't ground, nor is a wall on an edge. What is concealed doesn't count either, so the API, which has the whole
 * map, and a player's page, which doesn't, agree, and a refusal can't tell of a secret room.
 */
export function closedHexes(rules: PieceRules, map: PieceMap): Set<number> {
  const closed = new Set<number>()
  if (rules.enterBlank) return closed
  for (let i = 0; i < hexCount(map); i++) closed.add(i)
  const byId = new Map(map.objects.map(o => [o.id, o]))
  for (const o of map.objects) {
    if (o.kind === 'entity' || onEdges(o, map.gameSet) || concealed(map, o, byId)) continue
    for (const i of decodeRuns(o.at)) closed.delete(i)
  }
  return closed
}

/** What occupancy needs of a token. Characters and Entities that aren't hostile are on one side. */
export interface Standing {
  id: string; kind: 'character' | 'entity'; at: number | null; tone?: string; flags?: readonly string[]
  /** Its Move passes through anyone for now (VTTER-359), though it can't end where they stand. */
  passes?: boolean
}
/** The mark that says a token is out of play, if the GameSet has one (VTTER-306). */
export const outMark = (rules: PieceRules) => rules.marks.find(m => m.out)
export const isOut = (rules: PieceRules, p: Pick<Standing, 'flags'>): boolean => {
  const mark = outMark(rules)
  return mark !== undefined && (p.flags?.includes(mark.id) ?? false)
}
/** Whether nobody else may end in this token's hex: not one that is out, where the GameSet says that leaves it free. */
export const fillsHex = (rules: PieceRules, p: Pick<Standing, 'flags'>): boolean =>
  !rules.occupancy.shared && !(rules.occupancy.out === 'free' && isOut(rules, p))
const hostile = (p: Standing) => p.kind === 'entity' && p.tone === 'hostile'

/** What is in a token's way: the hexes it may not end in, those it may not even pass through, and those that are slow for it. */
export interface Around { taken: Set<number>; blocked: Set<number>; slow?: Set<number> }

/** For a token that moves: what the others, and the walls raised on the map (VTTER-372), put in its way. */
export function obstacles(rules: PieceRules, pieces: readonly Standing[], mover: Standing, walls: readonly Pick<Wall, 'cells' | 'does' | 'only' | 'hostile'>[] = []): Around {
  const others = pieces.filter(p => p.id !== mover.id && p.at !== null)
  const { pass, out } = rules.occupancy
  const standing = mover.passes ? [] : others.filter(p => out === 'fills' || !isOut(rules, p))
  const raised = wallsAround(walls, hostile(mover))
  return {
    taken: new Set([...others.filter(p => fillsHex(rules, p)).map(p => p.at!), ...raised.blocked]),
    blocked: new Set([...standing.filter(p => pass === 'none' || (pass === 'allies' && hostile(p) !== hostile(mover))).map(p => p.at!), ...raised.blocked]),
    ...(raised.slow.size ? { slow: raised.slow } : {}),
  }
}

/**
 * Every hex a player's one Move can end in, with its cost: along the cheapest legal path, within their Speed, somewhere
 * free. The API's check and the hexes the map marks are both this.
 */
export function moves(
  rules: PieceRules, map: PieceMap, from: number, speed: number, around?: Around,
): Map<number, number> {
  if (rules.movement !== 'hex') return new Map()
  const blocked = closedHexes(rules, map)
  for (const hex of around?.blocked ?? []) blocked.add(hex)
  const out = reachable(map, from, speed, { blocked, slow: around?.slow })
  for (const hex of around?.taken ?? []) out.delete(hex)
  return out
}

/** May a player make this one Move. Staying put is always allowed. */
export function canMove(
  rules: PieceRules, map: PieceMap, from: number, to: number, speed: number, around?: Around,
): boolean {
  return (rules.movement === 'hex' && to === from) || moves(rules, map, from, speed, around).has(to)
}

/** How far a rule moves a token, other than by its own Move (VTTER-359): `hexes` far, straight there or on foot. */
export interface Carry {
  hexes: number
  jumps?: boolean
  /** Someone else moves them, so slow ground doesn't hold them back. */
  thrown?: boolean
  /** They end farther from this hex than they were. */
  away?: number
}

/** Every hex a rule may move a token to: somewhere free that a player's move could end in, never the one it is in. */
export function carriedTo(rules: PieceRules, map: PieceMap, from: number, by: Carry, around: Around): number[] {
  const closed = closedHexes(rules, map)
  const open = (hex: number) => hex !== from && !around.taken.has(hex) && !closed.has(hex) && hexCost(map, hex) !== null
  const walk = (): Iterable<number> => {
    if (!by.thrown) return moves(rules, map, from, by.hexes, around).keys()
    const seen = new Map([[from, 0]])
    for (const [hex, gone] of seen) {
      if (gone >= by.hexes) continue
      for (const n of neighbours(map, hex)) {
        if (!seen.has(n) && !around.blocked.has(n) && !closed.has(n) && hexCost(map, n) !== null && canCross(map, hex, n)) seen.set(n, gone + 1)
      }
    }
    return seen.keys()
  }
  const { away } = by
  return [...(by.jumps ? disc(map, from, by.hexes) : walk())].filter(hex => open(hex) && (away === undefined || distance(map, hex, away) > distance(map, from, away)))
}

/** The nearest hex to `from` that one can walk to, outside `closed`, and nobody is in, or null if there is none. */
export function freeHex(map: PieceMap, from: number, taken: ReadonlySet<number>, closed?: ReadonlySet<number>): number | null {
  const seen = new Set([from])
  for (const queue = [from]; queue.length;) {
    const cur = queue.shift()!
    if (!taken.has(cur)) return cur
    for (const n of neighbours(map, cur)) {
      if (seen.has(n) || closed?.has(n) || !canCross(map, cur, n, { throughDoors: false }) || hexCost(map, n) === null) continue
      seen.add(n)
      queue.push(n)
    }
  }
  return null
}

/**
 * Where a new token goes when `at` is tapped (VTTER-305): that hex if nobody is in it, else the nearest one can walk to from
 * it, over ground open to players first, else the nearest free hex of all. Null when the map is full.
 */
export function placeNear(map: PieceMap, at: number, taken: ReadonlySet<number>, closed?: ReadonlySet<number>): number | null {
  const walked = freeHex(map, at, taken, closed) ?? freeHex(map, at, taken)
  if (walked !== null) return walked
  let best: number | null = null
  for (let i = 0; i < hexCount(map); i++) {
    if (!taken.has(i) && (best === null || distance(map, at, i) < distance(map, at, best))) best = i
  }
  return best
}

/** The entity types a Game Master may add to a staged map (VTTER-305): those that can fight and name a foe of the adventure. */
export const addableTypes = (rules: PieceRules, gameSet: string) =>
  typesOfKind('entity', gameSet).filter(t => t.combat !== false && t.ref !== undefined && rules.names[t.ref.field] === 'enemies')

/** The band a distance in hexes falls in, or null past the last. Walls don't matter to range. */
export const rangeBand = (rules: PieceRules, hexes: number): RangeBand | null => rules.ranges.find(b => hexes <= b.max) ?? null

export const rangeBetween = (rules: PieceRules, g: Grid, a: number, b: number) => rangeBand(rules, distance(g, a, b))

/** Tokens with the same name get 1, 2, 3 after it, in order. */
export function numbered(names: string[]): string[] {
  const total = new Map<string, number>()
  for (const n of names) total.set(n, (total.get(n) ?? 0) + 1)
  const used = new Map<string, number>()
  return names.map(n => {
    if (total.get(n) === 1) return n
    used.set(n, (used.get(n) ?? 0) + 1)
    return `${n} ${used.get(n)}`
  })
}

/** A token's name without the number that tells it from its twins. */
export const plainName = (name: string) => name.replace(/ \d+$/, '')

/** The first number free for a new token of this name (VTTER-305): one past the highest in use, a plain name counting as 1. */
export function nextNumber(names: Iterable<string>, base: string): number {
  let last = 0
  for (const n of names) {
    const tail = n === base ? '1' : n.startsWith(`${base} `) ? n.slice(base.length + 1) : ''
    if (/^\d{1,6}$/.test(tail)) last = Math.max(last, Number(tail))
  }
  return last + 1
}

/** The colour of a token that isn't a character, by the tone its type names. */
export const TONES: Record<string, string> = { hostile: '#a3322a', other: '#4a5560' }

/** A character's colour, by its place at the table. Past the last they repeat; initials and names still tell them apart. */
const COLOURS = ['#1f77b4', '#b8620a', '#7a4fb5', '#1a7f5a', '#b03060', '#5b6b00', '#00707a', '#6d4c33']
export const characterColour = (seat: number) => COLOURS[seat % COLOURS.length]

/** Two letters for a token: the first of its first two words, keeping a number that tells twins apart. */
export function initials(name: string): string {
  const words = name.split(/\s+/).filter(Boolean)
  const num = words.length > 1 && /^\d+$/.test(words[words.length - 1]) ? words.pop()! : ''
  const letters = words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? '?').slice(0, num ? 1 : 2)
  return letters.toUpperCase() + num
}
