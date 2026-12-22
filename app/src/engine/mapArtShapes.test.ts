// Drawing stored shapes (VTTER-216): a shaped object is drawn exactly as stored, a door on a drawn wall is laid on
// its line, and a painted wall beside a drawn room follows its side. Objects without a shape draw as before.
import { describe, expect, it } from 'vitest'
import { edgeBetween, edgeSegment, indexOf, type Grid } from './hex.ts'
import { artKey, artOf, floorGroups, nearestOn, onWall, RING_REACH, snapToRings, type Pt } from './mapArt.ts'
import { generateMap } from './mapGen.ts'
import { addObject, type MapObject, type Shape } from './mapModel.ts'
import { addShape, areaRing, lineParts, rectOf } from './mapShape.ts'

const g: Grid = { width: 20, height: 16 }

function make(type: string, init: Partial<MapObject> = {}): MapObject {
  const { map, id } = addObject({ objects: [] as MapObject[] }, type, init)
  return map.objects.find(o => o.id === id)!
}

describe('drawing stored shapes (VTTER-216)', () => {
  it('draws a shaped room exactly as its shape, not traced from its hexes', () => {
    const room = addShape(g, make('room'), { t: 'ellipse', cx: 8, cy: 8, rx: 3, ry: 2 })
    const a = artOf(g, room, 'm1', [], 'emberreach')!
    expect(a.kind).toBe('shape')
    if (a.kind !== 'shape') return
    expect(a.exact).toBe(true)
    expect(a.rings).toEqual([areaRing(room.shapes![0] as Exclude<Shape, { t: 'line' }>)])
    // No traced outline, so nothing treats it as one.
    expect(a.raw).toEqual([])
    // The same room without its shape is traced from its hexes, as before.
    const plain = artOf(g, { ...room, shapes: undefined }, 'm1', [], 'emberreach')!
    expect(plain.kind === 'shape' && plain.exact).toBeFalsy()
    expect(plain.kind === 'shape' && plain.raw.length).toBeGreaterThan(0)
  })

  it('draws a shaped fill Route as one band of its shape', () => {
    const hall = addShape(g, make('hallway'), { t: 'rect', x: 3, y: 3, w: 6, h: 1.8 })
    const a = artOf(g, hall, 'm1', [], 'emberreach')!
    expect(a.kind === 'route' && a.exact && a.rings?.[0]).toEqual([[3, 3], [9, 3], [9, 4.8], [3, 4.8]])
  })

  it('draws a shaped wall along its own line, piece by piece', () => {
    const wall = addShape(g, make('wall'), { t: 'line', parts: [[2, 2, 8, 5], [10, 2, 10, 9]] })
    const a = artOf(g, wall, 'm1', [], 'emberreach')!
    expect(a.kind === 'edges' && a.exact).toBe(true)
    expect(a.kind === 'edges' && a.lines).toEqual(lineParts(wall.shapes![0] as Extract<Shape, { t: 'line' }>))
  })

  it('redraws when only the shape changes', () => {
    const room = addShape(g, make('room'), { t: 'rect', x: 3, y: 3, w: 4.5, h: 3.46 })
    const moved = { ...room, shapes: [{ ...(room.shapes![0] as Extract<Shape, { t: 'rect' }>), w: 4.6 }] }
    expect(artKey(g, moved, 'm1', [], 'emberreach')).not.toBe(artKey(g, room, 'm1', [], 'emberreach'))
  })

  it('lays a door\'s edge onto the drawn wall it sits in', () => {
    const line: Pt[][] = [[[0, 5], [12, 5]]]
    const e = edgeBetween(g, indexOf(g, 4, 2), indexOf(g, 4, 3))!
    const [a, b] = onWall([edgeSegment(g, e, 1)], line)[0]
    expect(a[1]).toBe(5)
    expect(b[1]).toBe(5)
    expect(Math.abs(b[0] - a[0])).toBeCloseTo(1)
  })

  it('pulls a painted wall onto a drawn room\'s side when it runs close, and leaves it alone further away', () => {
    const ring: Pt[] = [[0, 0], [10, 0], [10, 6], [0, 6]]
    expect(snapToRings([[3, 0.4], [5, -0.5]], [ring])).toEqual([[3, 0], [5, 0]])
    expect(snapToRings([[3, 3]], [ring])).toEqual([[3, 3]])
    expect(nearestOn([ring], [3, 3], true).d).toBeGreaterThan(RING_REACH)
    expect(snapToRings([[3, 0.4]], [])).toEqual([[3, 0.4]])
  })

  it('draws overlapping areas of one layer as one outline, and apart ones as their own (VTTER-269)', () => {
    let hall = addShape(g, make('hallway'), { t: 'rect', x: 3, y: 3, w: 6, h: 2 })
    hall = addShape(g, hall, { t: 'rect', x: 5, y: 1, w: 2, h: 8 })
    hall = addShape(g, hall, { t: 'rect', x: 14, y: 3, w: 2, h: 2 })
    const a = artOf(g, hall, 'm1', [], 'emberreach')!
    expect(a.kind === 'route' && a.exact).toBe(true)
    const rings = a.kind === 'route' ? a.rings! : []
    expect(rings).toHaveLength(2)
    // A plus has 12 corners; no side of one rectangle is left inside the other.
    expect(rings.map(r => r.length).sort((x, y) => x - y)).toEqual([4, 12])
  })

  it('draws every line of a wall layer', () => {
    let wall = addShape(g, make('wall'), { t: 'line', parts: [[2, 2, 8, 5]] })
    wall = addShape(g, wall, { t: 'line', parts: [[10, 2, 10, 9]] })
    const a = artOf(g, wall, 'm1', [], 'emberreach')!
    expect(a.kind === 'edges' && a.lines).toEqual([[[2, 2], [8, 5]], [[10, 2], [10, 9]]])
  })

  it('lays a generated dungeon\'s shared outline onto each room\'s stored rectangle', () => {
    const m = generateMap('rooms', 'Shapes', 'small', 'ember', 30, 30)
    const [group] = floorGroups(m)
    for (const id of group.members) {
      const o = m.objects.find(x => x.id === id)!
      if (o.shapes?.[0].t === 'rect') expect(group.squares.get(id)).toEqual([rectOf(o.shapes[0])])
    }
  })
})
