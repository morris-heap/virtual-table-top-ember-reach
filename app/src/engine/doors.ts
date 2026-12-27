// Doors in play (VTTER-209): what a Game remembers of the things on its map that open, laid over the map as it was saved.
// Pure, shared by the API (which decides) and the app (which shows). A Game never writes to its map (ADR 0017). Doors, gates,
// chests and whatever else a GameSet's types say `opens` are all "doors" here, and what is locked or hidden is read by a
// property's effect, never its name.
import { gameSetOf, type Effect } from './gameSets.ts'
import { edgeHexes, edgeSegment, neighbours } from './hex.ts'
import { chainOf, effectiveProps, isSecret, onEdges, typeDef, withEffect, type GameSetId, type MapObject } from './mapModel.ts'
import { canCross, hexCost, objectsAtHex, portalJumps, reachable } from './mapRules.ts'
import { closedHexes, concealed, freeHex, type PieceMap, type PieceRules } from './pieces.ts'
import { decodeRuns } from './runs.ts'

/** What changed about one map object since the map was saved. Left out means as it was saved. */
export interface DoorState {
  open?: boolean
  barred?: boolean
  /** It was hidden, and the players know of it now. Rooms and traps can be found too. */
  found?: true
}
/** By map object id. */
export type DoorStates = Record<string, DoorState>

export const opens = (o: Pick<MapObject, 'type'>, gameSet: GameSetId) => typeDef(o.type, gameSet)?.opens === true

/** The map as it is in play: the saved one with what happened to its doors on top. */
export function withDoors<M extends PieceMap>(map: M, states: DoorStates | undefined): M {
  if (!states || !Object.keys(states).length) return map
  const named = (effect: Effect, value: boolean) =>
    Object.fromEntries(gameSetOf(map.gameSet).properties.filter(p => p.effect === effect).map(p => [p.name, value]))
  return {
    ...map,
    objects: map.objects.map(o => {
      const s = states[o.id]
      if (!s) return o
      const locked = withEffect(effectiveProps(o, map.gameSet), 'lock', map.gameSet) !== undefined
      return {
        ...o,
        props: {
          ...o.props,
          ...(s.open === undefined ? {} : named('starts-open', s.open)),
          ...(s.barred === undefined || s.barred === locked ? {} : named('lock', s.barred)),
          ...(s.found ? named('secret', false) : {}),
        },
      }
    }),
  }
}

/**
 * The same map for the players' eyes, and for what they may do on it: a door that was found in the wall of a room that wasn't
 * stands on whatever holds that room, so the door shows and the room doesn't.
 */
export function playedMap<M extends PieceMap>(saved: M, states: DoorStates | undefined): M {
  const map = withDoors(saved, states)
  if (!states || !Object.values(states).some(s => s.found)) return map
  const byId = new Map(map.objects.map(o => [o.id, o]))
  return {
    ...map,
    objects: map.objects.map(o => {
      if (!states[o.id]?.found || !o.on) return o
      const { on: _on, ...rest } = o
      const held = chainOf(map, o.id).slice(1).find(up => !concealed(map, up, byId))
      return held?.id === o.on ? o : held ? { ...rest, on: held.id } : rest
    }),
  }
}

/** The hexes a door is reached from: the two sides of an edge, or the hexes it stands on. */
const sidesOf = (map: PieceMap, o: MapObject): number[] => [...decodeRuns(o.at)].flatMap(i => {
  if (!onEdges(o, map.gameSet)) return [i]
  const { owner, other } = edgeHexes(map, i)
  return other === null ? [owner] : [owner, other]
})

/** Whether someone at `from` can put a hand on it: within `reach` steps, and not through a wall. */
export function besideDoor(map: PieceMap, o: MapObject, from: number, reach: number): boolean {
  const sides = new Set(sidesOf(map, o))
  // A door on an edge is already one step away from the hexes on its sides.
  let ring = [from]
  const seen = new Set(ring)
  for (let left = onEdges(o, map.gameSet) ? reach - 1 : reach; ; left--) {
    if (ring.some(hex => sides.has(hex))) return true
    if (left <= 0) return false
    ring = ring.flatMap(hex => neighbours(map, hex).filter(n => !seen.has(n) && canCross(map, hex, n) && seen.add(n)))
  }
}

/** The states with one door opened: it is unlocked and found, and so is a hidden place it leads to. */
export function openDoor(map: PieceMap, states: DoorStates, id: string): DoorStates {
  const now = withDoors(map, states)
  const door = now.objects.find(o => o.id === id)
  if (!door) return states
  const next = { ...states, [id]: { ...states[id], open: true, barred: false } }
  const behind = onEdges(door, map.gameSet) ? sidesOf(now, door).flatMap(hex => objectsAtHex(now, hex).filter(o => o.kind === 'enclosure')) : []
  for (const o of [door, ...behind].flatMap(x => chainOf(now, x.id))) {
    if (isSecret(o, map.gameSet)) next[o.id] = { ...next[o.id], found: true }
  }
  return next
}

/** The Test a lock asks for, or null where the GameSet's locks name none: then the GM opens it by hand. */
export function lockTest(o: MapObject, gameSet: GameSetId): { attribute: string; skill: string; dc: number } | null {
  const lock = withEffect(effectiveProps(o, gameSet), 'lock', gameSet)
  if (!lock || typeof lock !== 'object') return null
  const { attribute, skill, dc } = lock as Record<string, unknown>
  return typeof attribute === 'string' && typeof dc === 'number' ? { attribute, dc, skill: typeof skill === 'string' ? skill : '' } : null
}

/**
 * Where a player's move that ends on a linked portal brings them out: its partner's hex, or the nearest free one. Null when it
 * leads nowhere they may go, or when they came to it through its partner.
 */
export function comesOutAt(rules: PieceRules, map: PieceMap, from: number, to: number, speed: number, around: { taken: Set<number>; blocked: Set<number> }): number | null {
  if (from === to) return null
  const closed = closedHexes(rules, map)
  const partner = portalJumps({ ...map, objects: map.objects.filter(o => !concealed(map, o)) }).get(to)
  if (partner === undefined || closed.has(partner) || hexCost(map, partner) === null) return null
  if (!reachable(map, from, speed, { blocked: new Set([...closed, ...around.blocked]), onFoot: true }).has(to)) return null
  return freeHex(map, partner, around.taken, closed)
}

/** How near an edge, in hex sizes, a tap has to be to mean the door on it, and the furthest it may be on a map drawn small. */
const TAP = 0.3
const TAP_FAR = 1

/** The door a tap at `at` (in hex sizes) in `hex` means, among those with these ids: one on an edge first, then one that fills the hex.
 * `reach` is how far off a finger may be at this zoom: with the map drawn small, a door's edge is too thin to hit. */
export function doorAt(map: PieceMap, ids: ReadonlySet<string>, hex: number, at?: readonly [number, number], reach = 0): MapObject | undefined {
  const doors = map.objects.filter(o => ids.has(o.id))
  const away = (e: number) => {
    const [[x1, y1], [x2, y2]] = edgeSegment(map, e, 1)
    const [dx, dy] = [x2 - x1, y2 - y1]
    const t = Math.max(0, Math.min(1, ((at![0] - x1) * dx + (at![1] - y1) * dy) / (dx * dx + dy * dy)))
    return Math.hypot(at![0] - x1 - t * dx, at![1] - y1 - t * dy)
  }
  const near = at ? doors.filter(o => onEdges(o, map.gameSet)).map(o => ({ o, d: Math.min(...[...decodeRuns(o.at)].map(away)) })).sort((a, b) => a.d - b.d)[0] : undefined
  if (near && near.d <= TAP) return near.o
  return doors.find(o => !onEdges(o, map.gameSet) && [...decodeRuns(o.at)].includes(hex))
    ?? (near && near.d <= Math.min(reach, TAP_FAR) ? near.o : undefined)
}
