// What a tap with the map editor's Select tool lands on (VTTER-74, VTTER-269): a layer, and one of its drawn shapes. Pure.
import type { Pt } from './mapArt.ts'
import { objectsAtHex } from './mapRules.ts'
import type { MapDoc, MapObject } from './mapModel.ts'
import { shapesAt } from './mapShape.ts'
import { runsContain } from './runs.ts'

/** A layer, and which of its drawn shapes. Null when none of them is picked, or it has none. */
export interface Picked { id: string; shape: number | null }

/** The shape an author is working on: the one they picked, or a layer's only one. */
export function currentShape(o: Pick<MapObject, 'shapes'> | null, picked: number | null): number | null {
  const n = o?.shapes?.length ?? 0
  if (n === 1) return 0
  return picked !== null && picked < n ? picked : null
}

/**
 * The next thing under a tap: the current layer's shapes there first, else the highest layer, then down through the
 * shapes and layers with each tap in the same place. Null when nothing is there. `reach` is how near a wall line, in hex
 * units, a tap must be to take it: only the current layer's lines are taken, since other walls lie under every edge.
 */
export function nextPick(map: Parameters<typeof objectsAtHex>[0] & Pick<MapDoc, 'objects'>, hex: number, at: Pt, reach: number, current: Picked | null): Picked | null {
  const layers = [...objectsAtHex(map, hex), ...map.objects.filter(o => (o.kind === 'static' || o.kind === 'entity') && runsContain(o.at, hex))].reverse()
  const mine = current && map.objects.find(o => o.id === current.id)
  if (mine && !layers.includes(mine) && shapesAt(mine, at, reach).length) layers.unshift(mine)
  const stack = layers.flatMap((o): Picked[] => {
    const under = (o.shapes?.length ?? 0) > 1 ? shapesAt(o, at, reach) : []
    return under.length ? under.map(shape => ({ id: o.id, shape })) : [{ id: o.id, shape: currentShape(o, null) }]
  })
  if (!stack.length) return null
  const k = stack.findIndex(p => p.id === current?.id && p.shape === current.shape)
  if (k >= 0) return stack[(k + 1) % stack.length]
  return stack.find(p => p.id === current?.id && p.shape !== null) ?? stack[0]
}
