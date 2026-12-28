// Places on a hex map, for the table engine's spatial functions (VTTER-133; ADR 0014, point 11: sight, distance and paths
// stay in code). What a map Property does comes from its `effect` in the GameSet's map rules, never from its name.

import { type Grid, distance as hexDistance, edgeBetween, hexAt, hexCenter, neighbours } from '../hex.ts'
import type { BattleState, Entity, Scalar, Space } from './types.ts'

export interface HexMap extends Grid {
  /** Map Properties by hex index. */
  hexes: Record<string, Record<string, Scalar>>
  /** Map Properties by edge index (engine/hex.ts numbering). */
  edges: Record<string, Record<string, Scalar>>
}

/**
 * A GameSet's map Property, and what the app does with it: `enter-cost` (entering costs `cost`), `blocks-entry`,
 * `blocks-edge` (its value says whether it stops `move`, `sight` or `move+sight`) and `stops-sight` (on a hex). Any other is
 * only read by `terrain()`.
 */
export interface MapProperty { name: string; effect?: string; cost?: number }

/** Flat-topped hexes: facing k looks toward −90° + 60°·k, clockwise from north, with y pointing down. */
const facingAngle = (facing: number) => -90 + 60 * facing

export function mapSpace(map: HexMap, properties: MapProperty[]): Space {
  const withEffect = (effect: string) => properties.filter((p) => p.effect === effect)
  const hexHas = (i: number, effect: string) => withEffect(effect).some((p) => Boolean(map.hexes[i]?.[p.name]))
  const edgeBlocks = (e: number, what: 'move' | 'sight') =>
    withEffect('blocks-edge').some((p) => String(map.edges[e]?.[p.name] ?? '').split('+').includes(what))
  const enterCost = (i: number) => Math.max(1, ...withEffect('enter-cost').filter((p) => map.hexes[i]?.[p.name]).map((p) => p.cost ?? 1))
  const others = (state: BattleState, a: Entity) => state.entities.filter((e) => e.inPlay && e.id !== a.id)

  const space: Space = {
    distance: (_state, a, b) => hexDistance(map, a.at, b.at),

    arc(_state, a, b) {
      const pa = hexCenter(map, a.at, 1)
      const pb = hexCenter(map, b.at, 1)
      const angle = (Math.atan2(pb.y - pa.y, pb.x - pa.x) * 180) / Math.PI
      const diff = ((angle - facingAngle(a.facing) + 540) % 360) - 180
      // The three front hexsides span 180°; a line exactly along the boundary counts as front.
      return Math.abs(diff) <= 90 + 1e-9 ? 'front' : 'rear'
    },

    sees(_state, a, b) {
      const pa = hexCenter(map, a.at, 1)
      const pb = hexCenter(map, b.at, 1)
      // A tiny offset keeps the line off hex corners, where it would touch two hexes at once.
      const ox = 1e-4
      const oy = 2e-4
      const length = Math.hypot(pb.x - pa.x, pb.y - pa.y)
      const samples = Math.max(1, Math.ceil(length / 0.05))
      const path: number[] = []
      for (let k = 0; k <= samples; k++) {
        const t = k / samples
        const h = hexAt(map, pa.x + (pb.x - pa.x) * t + ox, pa.y + (pb.y - pa.y) * t + oy, 1)
        if (h !== null && path[path.length - 1] !== h) path.push(h)
      }
      for (let k = 0; k < path.length; k++) {
        const h = path[k]!
        if (h !== a.at && h !== b.at && hexHas(h, 'stops-sight')) return false
        if (k > 0) {
          const e = edgeBetween(map, path[k - 1]!, h)
          if (e !== null && edgeBlocks(e, 'sight')) return false
        }
      }
      return true
    },

    terrain: (_state, a, property) => Boolean(map.hexes[a.at]?.[property]),

    within: (state, a, n) => others(state, a).filter((e) => hexDistance(map, a.at, e.at) <= n),

    reach(state, mover, distance) {
      const side = mover.values.side
      const occupant = new Map(others(state, mover).map((e) => [e.at, e]))
      const best = new Map<number, number>([[mover.at, 0]])
      const queue: [number, number][] = [[mover.at, 0]]
      while (queue.length) {
        queue.sort((x, y) => x[1] - y[1])
        const [hex, cost] = queue.shift()!
        if (cost > (best.get(hex) ?? Infinity)) continue
        for (const next of neighbours(map, hex)) {
          const e = edgeBetween(map, hex, next)
          if (e !== null && edgeBlocks(e, 'move')) continue
          if (hexHas(next, 'blocks-entry')) continue
          // You may move through a friend, never through an enemy.
          const there = occupant.get(next)
          if (there && there.values.side !== side) continue
          const total = cost + enterCost(next)
          if (total > distance || total >= (best.get(next) ?? Infinity)) continue
          best.set(next, total)
          queue.push([next, total])
        }
      }
      // You never end in an occupied hex.
      for (const hex of [...best.keys()]) if (occupant.has(hex)) best.delete(hex)
      return best
    },
  }
  return space
}

/** Everyone within reach and in front, nothing in the way, and nowhere to go: for simulations that leave the map out. */
export const openSpace: Space = {
  distance: () => 1,
  arc: () => 'front',
  sees: () => true,
  terrain: () => false,
  within: () => [],
  reach: (_state, mover) => new Map([[mover.at, 0]]),
}

/** The same for a live table's fight, whose map is kept outside the battle (VTTER-359): the hexes its tokens are in, if any. */
export const tableSpace = (hexes: Record<string, number> = {}): Space => ({ ...openSpace, hexOf: (id) => hexes[id] })
