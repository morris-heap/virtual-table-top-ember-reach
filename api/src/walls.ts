// The walls raised on a Game's maps (VTTER-372, docs/decisions/2026-12-28-walls-that-stay.md), kept on the live item until their
// rounds are up, the scene ends or the GM takes them down. What one does is app/src/engine/walls.ts. Every member may see
// every wall: where one stands is worked out from what whoever raised it could see.
import { MAX_WALLS, stillUp, type Wall } from '../../app/src/engine/walls.ts'
import type { LiveState } from './live.ts'
import { fail, obj } from './sheet.ts'

export type WallRequest = { do: 'remove'; id: string }

const WALL_ID = /^[a-z0-9-]{1,40}$/

export function parseWall(body: unknown): WallRequest {
  const w = obj(body, 'raised')
  if (w.do !== 'remove') fail('raised.do must be remove')
  if (typeof w.id !== 'string' || !WALL_ID.test(w.id)) fail('raised.id must be a wall\'s id')
  return { do: 'remove', id: w.id as string }
}

/** The state with these walls standing on a map. */
export const raise = (state: LiveState, mapId: string, walls: Omit<Wall, 'id'>[], newId: () => string): LiveState =>
  (walls.length ? { ...state, walls: { ...state.walls, [mapId]: [...state.walls?.[mapId] ?? [], ...walls.map(w => ({ id: newId(), ...w }))].slice(-MAX_WALLS) } } : state)

const named = (w: Wall) => `${w.label} (${w.by})`

/** One taken off a map by the GM, or null for one that isn't there. */
export function takeDown(state: LiveState, mapId: string | null, id: string): { state: LiveState; line: string } | null {
  const here = (mapId !== null && state.walls?.[mapId]) || []
  const wall = here.find(w => w.id === id)
  return wall ? { state: { ...state, walls: { ...state.walls, [mapId!]: here.filter(w => w !== wall) } }, line: `${named(wall)} was taken down` } : null
}

/** The state without the walls whose rounds are up, or whose fight is over, and a line for each. Null when all still stand. */
export function wallsPass(state: LiveState): { state: LiveState; lines: string[] } | null {
  const { fight } = state
  const round = fight && !fight.state.over ? fight.state.turn.round : null
  const maps = Object.entries(state.walls ?? {}).map(([id, walls]) => ({ id, ...stillUp(walls, round) }))
  const gone = maps.flatMap(m => m.gone)
  if (!gone.length) return null
  return { state: { ...state, walls: Object.fromEntries(maps.map(m => [m.id, m.up])) }, lines: gone.map(w => `${named(w)} is gone`) }
}

/** The walls on the map that is up, built field by field. `left` is how many rounds one has, this one among them. */
export const wallsView = (state: LiveState, mapId: string) => (state.walls?.[mapId] ?? []).map(w => ({
  id: w.id, label: w.label, by: w.by, cells: [...w.cells], does: w.does, hostile: w.hostile,
  ...(w.only ? { only: w.only } : {}),
  ...(w.until !== undefined && state.fight ? { left: w.until - state.fight.state.turn.round } : {}),
}))
export type WallView = ReturnType<typeof wallsView>[number]
