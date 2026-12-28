import { describe, expect, it } from 'vitest'
import { gridPixels, hexAt, hexCenter, hexCorners, indexOf } from './hex.ts'
import { newMap, type MapObject } from './mapModel.ts'
import { closeUp, fillOf, fitView, gridLines, keepIn, markOf, MAX_HEX, MIN_HEX, paintOf, panBy, pinchStep, visibleRange, zoomAt } from './mapView.ts'

const large = { width: 100, height: 100 }

describe('the grid (VTTER-346)', () => {
  it('has all six edges of every hex on the map, blank or not, inner ones only once', () => {
    const g = { width: 7, height: 6 }
    const v = { size: 20, x: 3, y: 5 }
    const key = (a: readonly [number, number], b: readonly [number, number]) => [a, b].map(p => p.map(n => Math.round(n * 10)).join()).sort().join(' ')
    const seen = new Map<string, number>()
    for (const pts of gridLines(g, v, visibleRange(g, v, 2000, 2000))) {
      for (let k = 1; k < pts.length; k++) seen.set(key(pts[k - 1], pts[k]), (seen.get(key(pts[k - 1], pts[k])) ?? 0) + 1)
    }
    const hexes = Array.from({ length: 42 }, (_, i) => {
      const { x, y } = hexCenter(g, i, v.size)
      return hexCorners(x + v.x, y + v.y, v.size).map((p, k, all) => key(p, all[(k + 1) % 6]))
    })
    expect([...seen.keys()].sort()).toEqual([...new Set(hexes.flat())].sort())
    // Two hexes, both away from the rim, share an edge that is drawn once.
    const shared = hexes[2 * 7 + 3].filter(e => hexes[3 * 7 + 3].includes(e))
    expect(shared.map(e => seen.get(e))).toEqual([1])
  })
})

describe('the view', () => {
  it('fits a map inside the box and centres it', () => {
    const v = fitView({ width: 30, height: 30 }, 800, 600)
    const px = gridPixels({ width: 30, height: 30 }, v.size)
    expect(px.width).toBeLessThanOrEqual(800)
    expect(px.height).toBeLessThanOrEqual(600)
    expect(v.x).toBeCloseTo((800 - px.width) / 2)
  })

  it('keeps hexes big enough to tap on a phone, so a Large map pans instead of shrinking away', () => {
    expect(fitView(large, 360, 500).size).toBe(MIN_HEX)
  })

  it('zooms about the pointer, so the hex under it stays under it', () => {
    const v = { size: 10, x: 5, y: 7 }
    const before = hexAt(large, 200 - v.x, 150 - v.y, v.size)
    const z = zoomAt(v, 2, 200, 150)
    expect(z.size).toBe(20)
    expect(hexAt(large, 200 - z.x, 150 - z.y, z.size)).toBe(before)
  })

  it('clamps zoom', () => {
    expect(zoomAt({ size: 10, x: 0, y: 0 }, 100, 0, 0).size).toBe(MAX_HEX)
    expect(zoomAt({ size: 10, x: 0, y: 0 }, 0.01, 0, 0).size).toBe(MIN_HEX)
  })

  it('pans', () => {
    expect(panBy({ size: 10, x: 1, y: 2 }, 3, -4)).toEqual({ size: 10, x: 4, y: -2 })
  })
})

describe('visible hexes', () => {
  it('draws only what is on screen at 100×100, a small fraction of 10,000 hexes', () => {
    const r = visibleRange(large, { size: 20, x: -500, y: -500 }, 360, 640)
    const count = (r.col1 - r.col0 + 1) * (r.row1 - r.row0 + 1)
    expect(count).toBeLessThan(400)
  })

  it('includes every hex whose centre is on screen', () => {
    const v = { size: 12, x: -300, y: -200 }
    const r = visibleRange(large, v, 400, 300)
    for (let i = 0; i < 100 * 100; i += 7) {
      const c = hexCenter(large, i, v.size)
      const sx = c.x + v.x
      const sy = c.y + v.y
      if (sx < 0 || sy < 0 || sx > 400 || sy > 300) continue
      const col = i % 100
      const row = Math.floor(i / 100)
      expect(col >= r.col0 && col <= r.col1 && row >= r.row0 && row <= r.row1).toBe(true)
    }
  })

  it('is clamped to the grid', () => {
    expect(visibleRange({ width: 5, height: 5 }, { size: 10, x: 0, y: 0 }, 2000, 2000)).toEqual({ col0: 0, col1: 4, row0: 0, row1: 4 })
  })
})

describe('what each hex looks like', () => {
  const map = (objects: MapObject[]) => ({ ...newMap('T', 'small', 10, 10), objects })

  it('fills each hex with its highest layer', () => {
    const p = paintOf(map([
      { id: 'o1', kind: 'enclosure', type: 'cavern', at: [0, 100] },
      { id: 'o2', kind: 'space', type: 'rock-floor', on: 'o1', at: [0, 100] },
      { id: 'o3', kind: 'space', type: 'mud', on: 'o1', at: [5, 1] },
      { id: 'o4', kind: 'space', type: 'chasm', at: [6, 1] },
    ]))
    expect(p.fill[0]).toBe(1)
    expect(p.fill[5]).toBe(2)
    // The chasm sits on nothing, so the cavern's floor (a layer up) covers it.
    expect(p.fill[6]).toBe(1)
  })

  it('collects marks, edges and GM-only hexes, including what sits on a GM-only object', () => {
    const p = paintOf(map([
      { id: 's', kind: 'enclosure', type: 'room', at: [10, 2], gmOnly: true },
      { id: 'f', kind: 'space', type: 'stone', on: 's', at: [10, 2] },
      { id: 'w', kind: 'route', type: 'wall', line: 'edge', at: [3, 2] },
      { id: 'x', kind: 'static', type: 'start', at: [50, 1] },
    ]))
    expect([...p.gm.slice(10, 12)]).toEqual([1, 1])
    expect(p.edges.map(e => e.e)).toEqual([3, 4])
    expect(p.marks).toEqual([{ hex: 50, o: expect.objectContaining({ id: 'x' }) }])
  })

  it('colours by what acts first, then by type and kind', () => {
    const o = (type: string, kind: MapObject['kind'] = 'space'): MapObject => ({ id: 'o', kind, type, at: [] })
    expect(fillOf(o('solid-rock'), 'emberreach')).toBe('rock')
    expect(fillOf(o('rubble'), 'emberreach')).toBe('rough')
    expect(fillOf(o('forest'), 'emberreach')).toBe('forest')
    expect(fillOf(o('lake'), 'emberreach')).toBe('water')
    expect(fillOf(o('fire'), 'emberreach')).toBe('fire')
    expect(fillOf(o('road', 'route'), 'emberreach')).toBe('road')
    expect(fillOf(o('room', 'enclosure'), 'emberreach')).toBe('inside')
    expect(fillOf({ ...o('rubble'), props: { difficult: false } }, 'emberreach')).toBe('floor')
    expect(markOf(o('start', 'static'), 'emberreach')).toBe('S')
    expect(markOf(o('foe', 'entity'), 'emberreach')).toBe('F')
  })
})

describe('pinch zoom (VTTER-123)', () => {
  const v = { size: 10, x: 0, y: 0 }
  const other = { x: 100, y: 200 }

  it('zooms in when the fingers spread apart, by how much further apart they are', () => {
    // One finger moves from 50 px away to 100 px away: twice as far, so twice the hex size.
    const z = pinchStep(v, { x: 150, y: 200 }, { x: 200, y: 200 }, other)
    expect(z.size).toBeCloseTo(20)
  })

  it('zooms out when the fingers pinch together', () => {
    const z = pinchStep(v, { x: 200, y: 200 }, { x: 150, y: 200 }, other)
    expect(z.size).toBeCloseTo(5)
  })

  it('keeps the map under the point between the fingers', () => {
    const to = { x: 200, y: 200 }
    const mid = { x: (to.x + other.x) / 2, y: (to.y + other.y) / 2 }
    const before = pinchStep(v, { x: 150, y: 200 }, { x: 150, y: 200 }, other)
    const after = pinchStep(v, { x: 150, y: 200 }, to, other)
    // The world point under the new midpoint is the one that was under it after the plain pan.
    const world = (w: typeof v) => ({ x: (mid.x - w.x) / w.size, y: (mid.y - w.y) / w.size })
    expect(world(after).x).toBeCloseTo(world(panBy(before, 25, 0)).x)
    expect(world(after).y).toBeCloseTo(world(panBy(before, 25, 0)).y)
  })

  it('does nothing when the finger does not move, and survives two fingers on one spot', () => {
    expect(pinchStep(v, { x: 150, y: 200 }, { x: 150, y: 200 }, other)).toEqual(v)
    expect(pinchStep(v, other, { x: 120, y: 200 }, other).size).toBe(10)
  })
})

describe('keeping hexes in sight (VTTER-311)', () => {
  const v = { size: 10, x: 0, y: 0 }
  it('moves no more than it must, and not at all when they show already', () => {
    expect(keepIn(v, [{ x: 100, y: 100 }], 200, 200)).toBe(v)
    expect(keepIn(v, [{ x: 100, y: 190 }], 200, 200)).toEqual({ size: 10, x: 0, y: -22 })
    expect(keepIn(v, [{ x: 10, y: 100 }], 200, 200)).toEqual({ size: 10, x: 22, y: 0 })
    expect(keepIn(v, [], 200, 200)).toBe(v)
  })
  it('puts the last one in the middle when they don\'t all fit', () => {
    expect(keepIn(v, [{ x: 0, y: 100 }, { x: 500, y: 100 }], 200, 200).x).toBe(-400)
  })
})

describe('a still picture of a map (VTTER-340)', () => {
  it('shows all of a Large map in a small card, where the editor would pan', () => {
    const g = { width: 100, height: 100 }
    const still = fitView(g, 170, 128, true)
    expect(still.y).toBeGreaterThanOrEqual(0)
    expect(still.x).toBeGreaterThanOrEqual(0)
    expect(fitView(g, 170, 128).y).toBeLessThan(0)
  })
})

describe('bringing hexes close (VTTER-372)', () => {
  const g = { width: 20, height: 20 }
  const some = [indexOf(g, 9, 15), indexOf(g, 10, 16), indexOf(g, 11, 15)]

  it('zooms in until they fill the space left for them, clear of what lies over the top', () => {
    const v = closeUp(fitView(g, 400, 400), g, some, 400, 100, 380)
    expect(v.size).toBeGreaterThan(fitView(g, 400, 400).size)
    for (const h of some) {
      const { x, y } = hexCenter(g, h, v.size)
      expect(x + v.x).toBeGreaterThan(0)
      expect(x + v.x).toBeLessThan(400)
      expect(y + v.y).toBeGreaterThan(100)
      expect(y + v.y).toBeLessThan(380)
    }
  })

  it('never zooms out, and leaves the map alone with nothing to show or no room', () => {
    const near = { size: MAX_HEX, x: 0, y: 0 }
    expect(closeUp(near, g, some, 400, 0, 400).size).toBe(MAX_HEX)
    expect(closeUp(near, g, [], 400, 0, 400)).toBe(near)
    expect(closeUp(near, g, some, 400, 300, 300)).toBe(near)
  })
})
