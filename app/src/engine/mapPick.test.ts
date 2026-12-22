// What a tap in the map editor picks (VTTER-269).
import { describe, expect, it } from 'vitest'
import { hexAt } from './hex.ts'
import type { Pt } from './mapArt.ts'
import { currentShape, nextPick, type Picked } from './mapPick.ts'
import { addObject, newMap, type MapDoc, type Shape } from './mapModel.ts'
import { addShape } from './mapShape.ts'

const base: MapDoc = { ...newMap('Pick', 'small'), id: 'm', updatedAt: '' }

function build(...layers: [string, ...Shape[]][]) {
  let map = base
  for (const [type, ...shapes] of layers) {
    const r = addObject(map, type)
    map = { ...r.map, objects: r.map.objects.map(o => (o.id === r.id ? shapes.reduce((x, s) => addShape(map, x, s), o) : o)) }
  }
  return map
}
const tap = (map: MapDoc, at: Pt, current: Picked | null) => nextPick(map, hexAt(map, at[0], at[1], 1)!, at, 0.3, current)

const left: Shape = { t: 'rect', x: 3, y: 3, w: 8, h: 8 }
const right: Shape = { t: 'rect', x: 8, y: 3, w: 8, h: 8 }

describe('picking with a tap', () => {
  it('works on a layer\'s only shape without picking it, and on none of several until one is picked', () => {
    const [one, two, none] = build(['room', left], ['room', left, right], ['room']).objects
    expect(currentShape(one, null)).toBe(0)
    expect(currentShape(two, null)).toBeNull()
    expect(currentShape(two, 1)).toBe(1)
    expect(currentShape(two, 5)).toBeNull()
    expect(currentShape(none, 0)).toBeNull()
    expect(currentShape(null, 0)).toBeNull()
  })

  it('steps through the shapes under the tap, last drawn first, then down to the next layer and round again', () => {
    const map = build(['room', { t: 'rect', x: 1, y: 1, w: 25, h: 25 }], ['room', left, right])
    const at: Pt = [9.5, 7]
    const first = tap(map, at, null)
    expect(first).toEqual({ id: 'o2', shape: 1 })
    const second = tap(map, at, first)
    expect(second).toEqual({ id: 'o2', shape: 0 })
    const third = tap(map, at, second)
    expect(third).toEqual({ id: 'o1', shape: 0 })
    expect(tap(map, at, third)).toEqual(first)
  })

  it('prefers another shape of the current layer to a layer lying over it', () => {
    const map = build(['room', left, right], ['room', { t: 'rect', x: 1, y: 1, w: 25, h: 25 }])
    expect(tap(map, [14, 7], { id: 'o1', shape: 0 })).toEqual({ id: 'o1', shape: 1 })
  })

  it('takes a wall line near the tap only on the current layer', () => {
    const map = build(['wall', { t: 'line', parts: [[3, 5, 15, 5]] }, { t: 'line', parts: [[3, 9, 15, 9]] }])
    expect(tap(map, [9, 9.1], null)).toBeNull()
    expect(tap(map, [9, 9.1], { id: 'o1', shape: null })).toEqual({ id: 'o1', shape: 1 })
    expect(tap(map, [9, 7], { id: 'o1', shape: 1 })).toBeNull()
  })
})
