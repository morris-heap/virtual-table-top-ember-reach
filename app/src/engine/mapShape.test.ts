import { describe, expect, it } from 'vitest'
import mapData from '../../../data/map.json'
import { edgeBetween, edgeHexes, hexCenter, indexOf, neighbours, type Grid } from './hex.ts'
import { squareOf } from './mapArt.ts'
import { addObject, paint, shapeAllowed, type MapObject, type Shape } from './mapModel.ts'
import {
  areaRing, blockRect, clampShape, edgeProbe, isClosed, lineParts, lineShape, moveHandle, pointInShape, rectOf, rectShape, rectWalls,
  shapeAgrees, shapeEdges, shapeFromDrag, shapeFromPoints, shapeHandles, shapeHexes, shapePoints, SHAPE_POINTS_MAX, toolsFor,
  addShape, changeShape, layerPoints, removeShape, shapesAt, shapesCover,
} from './mapShape.ts'
import { decodeRuns } from './runs.ts'

const g: Grid = { width: 20, height: 16 }
const H = Math.sqrt(3)

/** The edges around a set of hexes: one side in, the other out (or off the map). */
function boundary(grid: Grid, hexes: number[]): number[] {
  const set = new Set(hexes)
  const out = new Set<number>()
  for (let e = 0; e < 3 * grid.width * grid.height; e++) {
    const { owner, other } = edgeHexes(grid, e)
    if (set.has(owner) !== (other !== null && set.has(other))) out.add(e)
  }
  return [...out].sort((a, b) => a - b)
}

const block = (c0: number, r0: number, w: number, h: number) => {
  const out: number[] = []
  for (let r = r0; r < r0 + h; r++) for (let c = c0; c < c0 + w; c++) out.push(indexOf(g, c, r))
  return out.sort((a, b) => a - b)
}

describe('shapes on the map (VTTER-216)', () => {
  it('takes its limit from data/map.json', () => {
    expect(SHAPE_POINTS_MAX).toBe(mapData.limits.shapePointsMax)
  })

  it('lets areas go on Surfaces, Enclosures and fill Routes, and wall lines on edge Routes', () => {
    expect(shapeAllowed({ kind: 'space' }, { t: 'rect' })).toBe(true)
    expect(shapeAllowed({ kind: 'enclosure' }, { t: 'ellipse' })).toBe(true)
    expect(shapeAllowed({ kind: 'route', line: 'fill' }, { t: 'poly' })).toBe(true)
    expect(shapeAllowed({ kind: 'route', line: 'edge' }, { t: 'line' })).toBe(true)
    expect(shapeAllowed({ kind: 'route', line: 'edge' }, { t: 'rect' })).toBe(false)
    expect(shapeAllowed({ kind: 'enclosure' }, { t: 'line' })).toBe(false)
    for (const kind of ['portal', 'static', 'entity'] as const) expect(shapeAllowed({ kind }, { t: 'rect' })).toBe(false)
  })

  it('covers a hex when its centre is inside the area, or exactly on its outline', () => {
    const c = hexCenter(g, indexOf(g, 4, 4), 1)
    expect(shapeHexes(g, { t: 'rect', x: c.x, y: c.y, w: 0.1, h: 0.1 })).toEqual([indexOf(g, 4, 4)])
    expect(shapeHexes(g, { t: 'rect', x: c.x + 0.01, y: c.y, w: 0.1, h: 0.1 })).toEqual([])
    expect(pointInShape({ t: 'poly', pts: [0, 0, 4, 0, 0, 4] }, 2, 2)).toBe(true)
    expect(pointInShape({ t: 'poly', pts: [0, 0, 4, 0, 0, 4] }, 2.1, 2.1)).toBe(false)
  })

  it('draws the rectangle of a filled block of hexes around exactly those hexes', () => {
    for (const [c0, r0, w, h] of [[2, 2, 4, 3], [3, 5, 5, 4], [1, 1, 1, 4], [6, 2, 3, 1], [0, 0, 2, 2]]) {
      const hexes = block(c0, r0, w, h)
      expect(shapeHexes(g, rectShape(blockRect(c0, r0, w, h)))).toEqual(hexes)
      // squareOf's rectangle (the guess for hexes alone) holds the same hexes.
      expect(shapeHexes(g, rectShape(squareOf(g, hexes)!))).toEqual(hexes)
    }
  })

  it('gives blocks that touch the same side, so a wall they share lines up', () => {
    expect(rectShape(blockRect(2, 2, 4, 3)).x + rectShape(blockRect(2, 2, 4, 3)).w).toBeCloseTo(rectShape(blockRect(6, 1, 3, 5)).x, 9)
    const above = rectOf(rectShape(blockRect(2, 1, 4, 3)))
    expect(above.y1).toBe(rectOf(rectShape(blockRect(3, 4, 2, 2))).y0)
  })

  it('covers a circle of radius 2 round a hex as that hex and its ring', () => {
    const i = indexOf(g, 8, 8)
    const c = hexCenter(g, i, 1)
    expect(shapeHexes(g, { t: 'ellipse', cx: c.x, cy: c.y, rx: 2, ry: 2 })).toEqual([i, ...neighbours(g, i)].sort((a, b) => a - b))
  })

  it('blocks exactly the edges round a rectangle of hexes with a closed wall along it', () => {
    for (const [c0, r0, w, h] of [[2, 2, 4, 3], [3, 5, 5, 4], [7, 3, 2, 3], [5, 1, 1, 5], [0, 0, 3, 2]]) {
      const hexes = block(c0, r0, w, h)
      const wall = lineShape(rectWalls(rectOf(rectShape(blockRect(c0, r0, w, h))), []))
      expect(isClosed(lineParts(wall)[0])).toBe(true)
      expect(shapeEdges(g, wall)).toEqual(boundary(g, hexes))
    }
  })

  it('blocks only the edge between two hexes that a short wall crosses', () => {
    const a = indexOf(g, 5, 5)
    const b = indexOf(g, 5, 6)
    const ca = hexCenter(g, a, 1)
    const y = ca.y + H / 2
    expect(shapeEdges(g, { t: 'line', parts: [[ca.x - 0.2, y, ca.x + 0.2, y]] })).toEqual([edgeBetween(g, a, b)])
  })

  it('blocks a staircase of edges under a diagonal wall, the same every time, and nothing can step across it', () => {
    for (const deg of [30, 45, 60]) {
      const a = (deg * Math.PI) / 180
      const [x0, y0] = [4, 4]
      const line: Shape = { t: 'line', parts: [[x0, y0, x0 + 14 * Math.cos(a), y0 + 14 * Math.sin(a)]] }
      const edges = shapeEdges(g, line)
      expect(shapeEdges(g, line)).toEqual(edges)
      // Every step between neighbouring hexes whose centres lie on opposite sides of the line, along its length, is blocked.
      const side = (x: number, y: number) => Math.sign(Math.cos(a) * (y - y0) - Math.sin(a) * (x - x0))
      const blocked = new Set(edges)
      for (let i = 0; i < g.width * g.height; i++) for (const n of neighbours(g, i)) {
        const p = hexCenter(g, i, 1)
        const q = hexCenter(g, n, 1)
        const along = (x: number, y: number) => (x - x0) * Math.cos(a) + (y - y0) * Math.sin(a)
        if (Math.min(along(p.x, p.y), along(q.x, q.y)) < 1 || Math.max(along(p.x, p.y), along(q.x, q.y)) > 13) continue
        if (side(p.x, p.y) * side(q.x, q.y) < 0) expect(blocked.has(edgeBetween(g, i, n)!)).toBe(true)
      }
    }
  })

  it('probes an edge on the map border outwards, as far as a hex across would be', () => {
    const [a, b] = edgeProbe(g, indexOf(g, 2, 0))
    expect(b[1]).toBeLessThan(0)
    expect(Math.hypot(b[0] - a[0], b[1] - a[1])).toBeCloseTo(H)
  })

  it('cuts stretches out of a rectangle wall, turning its corners, and leaves the rest', () => {
    const r = { x0: 0, y0: 0, x1: 6, y1: 4 }
    // A hallway mouth in the top side.
    expect(rectWalls(r, [{ x0: 2, y0: -3, x1: 3, y1: 0 }])).toEqual([[[3, 0], [6, 0], [6, 4], [0, 4], [0, 0], [2, 0]]])
    // A room beside it on the right takes the whole side.
    expect(rectWalls(r, [{ x0: 6, y0: -1, x1: 9, y1: 5 }])).toEqual([[[6, 4], [0, 4], [0, 0], [6, 0]]])
    // Touching only at a corner cuts nothing.
    expect(rectWalls(r, [{ x0: 6, y0: 4, x1: 8, y1: 6 }])).toHaveLength(1)
    // Two cuts make two pieces.
    expect(rectWalls(r, [{ x0: 2, y0: -1, x1: 3, y1: 0 }, { x0: 2, y0: 4, x1: 3, y1: 5 }])).toHaveLength(2)
  })

  it('keeps a shape inside the map, rounded, and gives up on one with nothing left', () => {
    const big = clampShape(g, { t: 'rect', x: -5, y: -5, w: 10.123, h: 10.456 })
    expect(big).toEqual({ t: 'rect', x: 0, y: 0, w: 5.12, h: 5.46 })
    expect(clampShape(g, { t: 'rect', x: -5, y: 2, w: 3, h: 3 })).toBeNull()
    expect(clampShape(g, { t: 'poly', pts: [1, 1, 1, 1, 2, 2] })).toBeNull()
    const many = clampShape(g, { t: 'line', parts: [Array.from({ length: 2 * (SHAPE_POINTS_MAX + 10) }, (_, k) => 1 + (k % 7))] })
    expect(many && shapePoints(many)).toBeLessThanOrEqual(SHAPE_POINTS_MAX)
  })

  it('sets an object\'s at from its shape, and refuses a shape its kind cannot carry', () => {
    const { map, id } = addObject({ objects: [] as MapObject[] }, 'room')
    const room = map.objects.find(o => o.id === id)!
    const hexes = block(2, 2, 4, 3)
    const shaped = addShape(g, room, rectShape(squareOf(g, hexes)!))
    expect(decodeRuns(shaped.at)).toEqual(hexes)
    expect(shapeAgrees(g, shaped)).toBe(true)
    expect(addShape(g, room, { t: 'line', parts: [[0, 0, 3, 3]] })).toBe(room)
    expect(shapesCover(g, shaped.shapes!)).toEqual(shaped.at)
    expect(areaRing(shaped.shapes![0] as Exclude<Shape, { t: 'line' }>)).toHaveLength(4)
  })

  it('draws a rectangle or ellipse from a drag in any direction, and a circle with Shift', () => {
    expect(shapeFromDrag('rect', [5, 6], [2, 1])).toEqual({ t: 'rect', x: 2, y: 1, w: 3, h: 5 })
    expect(shapeFromDrag('ellipse', [2, 2], [6, 4])).toEqual({ t: 'ellipse', cx: 4, cy: 3, rx: 2, ry: 1 })
    // A circle grows from where the drag starts, as wide as the longer side of the drag.
    expect(shapeFromDrag('ellipse', [2, 2], [6, 4], true)).toEqual({ t: 'ellipse', cx: 4, cy: 4, rx: 2, ry: 2 })
    expect(shapeFromDrag('ellipse', [6, 6], [2, 5], true)).toEqual({ t: 'ellipse', cx: 4, cy: 4, rx: 2, ry: 2 })
  })

  it('makes a polygon or a wall line from clicked points, closing a wall line on its first point', () => {
    const pts: [number, number][] = [[1, 1], [4, 1], [4, 3]]
    expect(shapeFromPoints('poly', pts)).toEqual({ t: 'poly', pts: [1, 1, 4, 1, 4, 3] })
    expect(shapeFromPoints('line', pts)).toEqual({ t: 'line', parts: [[1, 1, 4, 1, 4, 3]] })
    const closed = shapeFromPoints('line', pts, true) as Extract<Shape, { t: 'line' }>
    expect(isClosed(lineParts(closed)[0])).toBe(true)
  })

  it('moves a handle: a rectangle keeps its opposite corner, an ellipse its centre, a closed wall stays closed', () => {
    const rect: Shape = { t: 'rect', x: 1, y: 1, w: 4, h: 2 }
    expect(shapeHandles(rect)).toHaveLength(4)
    expect(moveHandle(rect, 2, [7, 5])).toEqual({ t: 'rect', x: 1, y: 1, w: 6, h: 4 })
    // Dragging a corner past the opposite one turns the rectangle round rather than making it negative.
    expect(moveHandle(rect, 0, [8, 4])).toEqual({ t: 'rect', x: 5, y: 3, w: 3, h: 1 })
    const ell: Shape = { t: 'ellipse', cx: 5, cy: 5, rx: 2, ry: 1 }
    expect(moveHandle(ell, 0, [6, 6])).toEqual({ ...ell, cx: 6, cy: 6 })
    expect(moveHandle(ell, 1, [2, 9])).toEqual({ ...ell, rx: 3 })
    expect(moveHandle(ell, 2, [0, 7])).toEqual({ ...ell, ry: 2 })
    const wall = shapeFromPoints('line', [[1, 1], [4, 1], [4, 3]], true)
    expect(shapeHandles(wall)).toHaveLength(3)
    const moved = moveHandle(wall, 0, [0, 0]) as Extract<Shape, { t: 'line' }>
    expect(moved.parts[0].slice(0, 2)).toEqual([0, 0])
    expect(moved.parts[0].slice(-2)).toEqual([0, 0])
    // Handles count on across the pieces of a wall in two pieces.
    const two: Shape = { t: 'line', parts: [[0, 0, 1, 0], [5, 5, 6, 5]] }
    expect((moveHandle(two, 2, [9, 9]) as Extract<Shape, { t: 'line' }>).parts).toEqual([[0, 0, 1, 0], [9, 9, 6, 5]])
  })

  it('offers the area tools on areas and the wall line on walls, and nothing on marks or doors', () => {
    expect(toolsFor({ kind: 'enclosure' })).toEqual(['rect', 'ellipse', 'poly'])
    expect(toolsFor({ kind: 'route', line: 'edge' })).toEqual(['line'])
    expect(toolsFor({ kind: 'portal' })).toEqual([])
    expect(toolsFor({ kind: 'static' })).toEqual([])
  })

  it('drops the shape when hexes are painted or erased by hand', () => {
    const { map, id } = addObject({ objects: [] as MapObject[] }, 'room')
    const shaped = { objects: map.objects.map(o => addShape(g, o, { t: 'rect', x: 2, y: 2, w: 4, h: 3 })) }
    expect(shaped.objects[0].shapes).toBeDefined()
    for (const erase of [false, true]) {
      const after = paint(shaped, id, [indexOf(g, 0, 0)], erase).objects[0]
      expect(after.shapes).toBeUndefined()
    }
  })
})

describe('several shapes on one layer (VTTER-269)', () => {
  const make = (type: string) => addObject({ objects: [] as MapObject[] }, type).map.objects[0]
  const a: Shape = { t: 'rect', x: 2, y: 2, w: 6, h: 5 }
  const b: Shape = { t: 'ellipse', cx: 9, cy: 5, rx: 3, ry: 3 }
  const c: Shape = { t: 'poly', pts: [15, 10, 22, 10, 18, 16] }
  const draw = (o: MapObject, ...shapes: Shape[]) => shapes.reduce((x, s) => addShape(g, x, s), o)

  it('keeps every shape drawn, in order, and covers each hex that any of them covers, once', () => {
    const room = draw(make('room'), a, b, c)
    expect(room.shapes).toEqual([a, b, c])
    const each = [a, b, c].flatMap(s => shapeHexes(g, s as Exclude<Shape, { t: 'line' }>))
    expect(new Set(each).size).toBeLessThan(each.length) // a and b overlap
    expect(decodeRuns(room.at)).toEqual([...new Set(each)].sort((x, y) => x - y))
    expect(shapeAgrees(g, room)).toBe(true)
  })

  it('blocks each edge that any wall line on the layer blocks, even where two lines cross the same one', () => {
    const l1: Shape = { t: 'line', parts: [[2, 6, 14, 6]] }
    const l2: Shape = { t: 'line', parts: [[2, 6.1, 14, 6.1]] }
    const l3: Shape = { t: 'line', parts: [[8, 2, 8, 12]] }
    const wall = draw(make('wall'), l1, l2, l3)
    const each = [l1, l2, l3].flatMap(s => shapeEdges(g, s as Extract<Shape, { t: 'line' }>))
    expect(new Set(each).size).toBeLessThan(each.length)
    expect(decodeRuns(wall.at)).toEqual([...new Set(each)].sort((x, y) => x - y))
  })

  it('changes or removes one shape and leaves the others alone', () => {
    const room = draw(make('room'), a, b, c)
    const moved = changeShape(g, room, 1, moveHandle(b, 0, [20, 20]))
    expect(moved.shapes).toEqual([a, { ...b, cx: 20, cy: 20 }, c])
    expect(shapeAgrees(g, moved)).toBe(true)
    const fewer = removeShape(g, room, 0)
    expect(fewer.shapes).toEqual([b, c])
    expect(shapeAgrees(g, fewer)).toBe(true)
    expect(removeShape(g, room, 7)).toBe(room)
    expect(changeShape(g, room, 7, a)).toBe(room)
  })

  it('leaves an empty layer when its last shape goes', () => {
    const empty = removeShape(g, draw(make('room'), a), 0)
    expect(empty.at).toEqual([])
    expect(empty).not.toHaveProperty('shapes')
  })

  it('refuses a shape past the layer\'s points, and adds one that just fits', () => {
    const full = { ...make('room'), shapes: Array.from({ length: SHAPE_POINTS_MAX / 2 - 1 }, () => a) }
    expect(layerPoints(full)).toBe(SHAPE_POINTS_MAX - 2)
    expect(addShape(g, full, c)).toBe(full)
    expect(layerPoints(addShape(g, full, b))).toBe(SHAPE_POINTS_MAX)
  })

  it('finds the shapes at a point, the last drawn first, and a wall line only when near it', () => {
    const room = draw(make('room'), a, b, c)
    expect(shapesAt(room, [7, 5], 0.2)).toEqual([1, 0])
    expect(shapesAt(room, [3, 3], 0.2)).toEqual([0])
    expect(shapesAt(room, [25, 25], 0.2)).toEqual([])
    const wall = draw(make('wall'), { t: 'line', parts: [[2, 6, 14, 6]] })
    expect(shapesAt(wall, [5, 6.15], 0.2)).toEqual([0])
    expect(shapesAt(wall, [5, 6.5], 0.2)).toEqual([])
  })
})
