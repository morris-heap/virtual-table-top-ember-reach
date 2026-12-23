// Tokens on a Game's stage map (VTTER-112): where they start, how far they may move and what range lies between two.
// Pure, shared by the API (which decides) and the app (which shows). Positions are the Game's table state, never
// written to the map (ADR 0017). Every number and word comes from the map's GameSet (`pieceRules.ts`).
import { gameSetOf, findGameSet } from './gameSets.ts'
import { distance, neighbours, type Grid } from './hex.ts'
import { isSecret, joinsCombat, typeDef, type MapDoc, type MapObject } from './mapModel.ts'
import { canCross, hexCost, shortestPath } from './mapRules.ts'
import { readPieceRules, type PieceRules, type RangeBand } from './pieceRules.ts'
import { decodeRuns } from './runs.ts'

export * from './pieceRules.ts'

export type PieceMap = Pick<MapDoc, 'width' | 'height' | 'objects' | 'gameSet'>

/** The GameSet's token rules, or null if it has none (its stage maps then show no tokens). */
export function pieceRulesOf(gameSet: string): PieceRules | null {
  const raw = findGameSet(gameSet)?.pieces
  return raw === undefined ? null : readPieceRules(raw)
}

/** The Entities that stand on the map as tokens: the ones that can fight. The rest stay part of the map. */
export const tokenEntities = (map: PieceMap): MapObject[] => map.objects.filter(o => joinsCombat(o, map.gameSet) && o.at.length > 0)

export const firstHex = (o: MapObject): number | null => [...decodeRuns(o.at)][0] ?? null

/** Where a character starts: the first object with the Start role, if the map has one. */
export function startHex(map: PieceMap): number | null {
  const start = map.objects.find(o => typeDef(o.type, map.gameSet)?.role === 'start')
  return start ? firstHex(start) : null
}

/** An object players must never learn of: GM-only or Hidden, or sitting on something that is, or of an unknown type. */
export function concealed(map: PieceMap, object: MapObject): boolean {
  const byId = new Map(map.objects.map(o => [o.id, o]))
  const seen = new Set<string>()
  for (let cur: MapObject | undefined = object; cur && !seen.has(cur.id); cur = cur.on ? byId.get(cur.on) : undefined) {
    if (cur.gmOnly || !gameSetOf(map.gameSet).types.some(t => t.id === cur!.type) || isSecret(cur, map.gameSet)) return true
    seen.add(cur.id)
  }
  return false
}

/** What occupancy needs of a token. Characters and Entities that aren't hostile are on one side. */
export interface Standing { id: string; kind: 'character' | 'entity'; at: number | null; tone?: string }
const hostile = (p: Standing) => p.kind === 'entity' && p.tone === 'hostile'

/** For a token that moves: the hexes it may not end in, and the ones it may not even pass through. */
export function obstacles(rules: PieceRules, pieces: readonly Standing[], mover: Standing): { taken: Set<number>; blocked: Set<number> } {
  const others = pieces.filter(p => p.id !== mover.id && p.at !== null)
  const { shared, pass } = rules.occupancy
  return {
    taken: new Set(shared ? [] : others.map(p => p.at!)),
    blocked: new Set(others.filter(p => pass === 'none' || (pass === 'allies' && hostile(p) !== hostile(mover))).map(p => p.at!)),
  }
}

/** May a player make this one Move: along the cheapest legal path, within their Speed, ending somewhere free. */
export function canMove(
  rules: PieceRules, map: PieceMap, from: number, to: number, speed: number, around?: { taken: Set<number>; blocked: Set<number> },
): boolean {
  if (rules.movement !== 'hex' || around?.taken.has(to)) return false
  const found = shortestPath(map, from, to, { blocked: around?.blocked })
  return found !== null && found.cost <= speed
}

/** The nearest hex to `from` that one can walk to and nobody is in, or null if there is none. */
export function freeHex(map: PieceMap, from: number, taken: ReadonlySet<number>): number | null {
  const seen = new Set([from])
  for (const queue = [from]; queue.length;) {
    const cur = queue.shift()!
    if (!taken.has(cur)) return cur
    for (const n of neighbours(map, cur)) {
      if (seen.has(n) || !canCross(map, cur, n, { throughDoors: false }) || hexCost(map, n) === null) continue
      seen.add(n)
      queue.push(n)
    }
  }
  return null
}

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
