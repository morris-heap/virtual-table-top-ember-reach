import { describe, expect, it } from 'vitest'
import { gameSets, materialsOf } from './gameSets.ts'
import { DIRECTIONS, edgeHexes, edgesAround, edgeSegment, hexAt, hexCenter, hexCount, indexOf, neighbour, ownedEdge, type Grid } from './hex.ts'
import {
  DOOR_LOOK, DOOR_THICK, doorPanels, doorSpans, KEYHOLE, openLeaves, type DoorPanel,
  artKey, artOf, BRIDGE_WIDTH, bridgeDeck, openLeaf, bridgeOf, PASSAGE_WIDTH, portalLength, portalSize, TOKEN_RADIUS, WALL_WIDTH, chainSegments, frameOf, guideOf, relax, shapeParts, snapChain, snapSegment, type Guide, drawOrder, edgeChains, TEXTURES, isWide, pointInRings, routeLines, scatterDecor, shapeOf,
  smoothLine, runSquares, squaresFor, squareOf, textureOf, traceOutline, type Pt,
} from './mapArt.ts'
import { generateMap } from './mapGen.ts'
import type { MapObject } from './mapModel.ts'
import { decodeRuns, encodeRuns } from './runs.ts'

const g: Grid = { width: 12, height: 10 }
const at = (col: number, row: number) => indexOf(g, col, row)
const ring = (c: number, r: number) => DIRECTIONS.map(d => neighbour(g, at(c, r), d)!) // the six around a hex

const centre = (i: number) => hexCenter(g, i, 1)

/** Every member's centre is inside the shape, and every hex beside it that isn't a member is outside. */
function enclosesExactly(hexes: number[], seed = 'map-1|obj') {
  const rings = shapeOf(g, hexes, seed)
  const set = new Set(hexes)
  for (const i of hexes) expect(pointInRings(rings, centre(i).x, centre(i).y), `member ${i}`).toBe(true)
  for (const i of hexes) for (const d of DIRECTIONS) {
    const nb = neighbour(g, i, d)
    if (nb === null || set.has(nb)) continue
    expect(pointInRings(rings, centre(nb).x, centre(nb).y), `outsider ${nb}`).toBe(false)
  }
}

const SETS: Record<string, number[]> = {
  'a single hex': [at(5, 5)],
  'a line': [at(2, 2), at(3, 2), at(4, 2), at(5, 2), at(6, 2)],
  'a blob': [at(5, 5), ...ring(5, 5)],
  'a ring with a hole': ring(5, 5),
  'two separate blobs': [at(1, 1), at(2, 1), at(9, 8), at(10, 8)],
  'hexes on the map border': [at(0, 0), at(1, 0), at(0, 1), at(11, 9), at(11, 8)],
  'a zigzag': [at(1, 5), at(2, 5), at(3, 4), at(4, 4), at(5, 5), at(6, 5), at(7, 4)],
  'a two-hex-wide diagonal band': [3, 4, 5, 6, 7, 8].flatMap(k => [at(k, k - 2), at(k, k - 1)]),
  'a hex and its six neighbours (a hut)': [at(6, 5), ...ring(6, 5)],
}

describe('outlines', () => {
  for (const [name, hexes] of Object.entries(SETS)) {
    it(`enclose exactly ${name}`, () => enclosesExactly(hexes))
  }

  it('enclose exactly a whole map and a random cave', () => {
    const all = Array.from({ length: hexCount(g) }, (_, i) => i)
    enclosesExactly(all)
    const cave = generateMap('cave', 'Cave', 'small', 'seed-7', 20, 20)
    const big: Grid = { width: 20, height: 20 }
    for (const o of cave.objects.filter(o => o.type === 'cavern')) {
      const hexes = decodeRuns(o.at)
      const rings = shapeOf(big, hexes, 'x')
      for (const i of hexes) { const c = hexCenter(big, i, 1); expect(pointInRings(rings, c.x, c.y)).toBe(true) }
    }
  })

  it('trace one ring for a hex and a ring plus a hole for a ring of hexes', () => {
    expect(traceOutline(g, [at(5, 5)])).toHaveLength(1)
    expect(traceOutline(g, [at(5, 5)])[0]).toHaveLength(6)
    expect(traceOutline(g, ring(5, 5))).toHaveLength(2)
    expect(traceOutline(g, [at(1, 1), at(9, 8)])).toHaveLength(2)
  })

  it('ignore indexes outside the map', () => {
    expect(traceOutline(g, [-1, hexCount(g), 2.5])).toEqual([])
  })

  it('are the same every time for the same map, and differ between maps', () => {
    const hexes = SETS['a blob']
    expect(shapeOf(g, hexes, 'map-1|a')).toEqual(shapeOf(g, hexes, 'map-1|a'))
    expect(shapeOf(g, hexes, 'map-1|a')).not.toEqual(shapeOf(g, hexes, 'map-2|a'))
  })

  it('are rounded, not hexagonal: many more points than hex corners', () => {
    expect(shapeOf(g, [at(5, 5)], 's')[0].length).toBeGreaterThan(6)
  })
})

describe('walls and fences', () => {
  it('join neighbouring edges into one continuous line', () => {
    // Three north edges of a row of hexes don't touch (odd columns sit lower), but a hex's own n, ne and se do.
    const i = at(4, 4)
    const lines = edgeChains(g, [ownedEdge(g, i, 0), ownedEdge(g, i, 1), ownedEdge(g, i, 2)])
    expect(lines).toHaveLength(1)
    expect(lines[0]).toHaveLength(4)
  })

  it('cover every edge exactly once, and keep separate runs separate', () => {
    const edges = [ownedEdge(g, at(1, 1), 0), ownedEdge(g, at(1, 1), 1), ownedEdge(g, at(8, 7), 2)]
    const lines = edgeChains(g, edges)
    expect(lines).toHaveLength(2)
    expect(lines.reduce((n, l) => n + l.length - 1, 0)).toBe(edges.length)
    // Each segment of the chains is one of the edges.
    const key = ([a, b]: [Pt, Pt]) => [a, b].map(p => p.map(v => Math.round(v * 1000)).join(',')).sort().join('|')
    const want = new Set(edges.map(e => key(edgeSegment(g, e, 1))))
    for (const l of lines) for (let k = 0; k < l.length - 1; k++) expect(want.has(key([l[k], l[k + 1]]))).toBe(true)
  })

  it('close a loop of edges around one hex', () => {
    const i = at(5, 5)
    const around = [0, 1, 2].map(d => ownedEdge(g, i, d as 0 | 1 | 2))
    for (const [dir, d] of [['s', 0], ['sw', 1], ['nw', 2]] as const) around.push(ownedEdge(g, neighbour(g, i, dir)!, d))
    const lines = edgeChains(g, around)
    expect(lines).toHaveLength(1)
    expect(lines[0]).toHaveLength(7)
    expect(lines[0][0]).toEqual(lines[0][6])
  })

  it('split at a junction of three', () => {
    const o: Pt = [0, 0]
    expect(chainSegments([[o, [1, 0]], [o, [0, 1]], [o, [-1, 0]]])).toHaveLength(3)
  })
})

describe('roads and rivers', () => {
  it('pass through every route hex', () => {
    const hexes = SETS['a zigzag']
    const lines = routeLines(g, hexes)
    const points = new Set(lines.flat().map(p => p.map(v => Math.round(v * 1000)).join(',')))
    for (const i of hexes) expect(points.has([centre(i).x, centre(i).y].map(v => Math.round(v * 1000)).join(','))).toBe(true)
  })

  it('draw a lone hex as a one-point line', () => {
    expect(routeLines(g, [at(3, 3)])).toEqual([[[centre(at(3, 3)).x, centre(at(3, 3)).y]]])
  })

  it('tell a line from an area', () => {
    expect(isWide(g, SETS['a line'])).toBe(false)
    expect(isWide(g, SETS['a blob'])).toBe(true)
  })

  it('smooth a line but keep its ends', () => {
    const line: Pt[] = [[0, 0], [1, 0], [1, 1], [2, 1]]
    const s = smoothLine(line)
    expect(s[0]).toEqual([0, 0])
    expect(s[s.length - 1]).toEqual([2, 1])
    expect(s.length).toBeGreaterThan(line.length)
  })
})

describe('decoration', () => {
  const hexes = SETS['a blob']

  it('is the same every time, from the map id and hex index', () => {
    expect(scatterDecor(g, hexes, 'map-1', 2)).toEqual(scatterDecor(g, hexes, 'map-1', 2))
    expect(scatterDecor(g, hexes, 'map-1', 2)).not.toEqual(scatterDecor(g, hexes, 'map-2', 2))
  })

  it("stays put in a hex when other hexes change", () => {
    const one = scatterDecor(g, [at(5, 5)], 'm', 3).map(d => [d.x, d.y])
    const inBlob = scatterDecor(g, hexes, 'm', 3).filter(d => Math.hypot(d.x - centre(at(5, 5)).x, d.y - centre(at(5, 5)).y) < 0.8)
    expect(inBlob.map(d => [d.x, d.y])).toEqual(one)
  })

  it('lies inside its own hex', () => {
    for (const d of scatterDecor(g, hexes, 'm', 4)) {
      const near = hexes.map(i => Math.hypot(d.x - centre(i).x, d.y - centre(i).y))
      expect(Math.min(...near)).toBeLessThan(0.75)
    }
  })

  it('marks the rim, and can be denser there', () => {
    const d = scatterDecor(g, hexes, 'm', 0, 3)
    expect(d.length).toBe(18)
    expect(d.every(x => x.rim)).toBe(true)
  })
})

describe('textures', () => {
  it('cover every Surface, Enclosure, fill Route and hex Portal of every GameSet', () => {
    // A Patrol (material none) is a GM's dashed line, not ground, so it has no texture (VTTER-207).
    const drawn = gameSets().flatMap(set => set.types.map(t => ({ ...t, set }))).filter(t =>
      t.kind === 'space' || t.kind === 'enclosure' || (t.kind === 'route' && t.line === 'fill' && t.material !== 'none') || (t.kind === 'portal' && t.placement === 'hex' && !t.marker))
    expect(drawn.length).toBeGreaterThan(40)
    for (const t of drawn) {
      const made = materialsOf(t.set).find(m => m.id === t.material)?.look.texture
      expect(TEXTURES, `${t.set.id} ${t.id}`).toContain(t.texture ?? (t.material === 'none' ? undefined : made))
    }
  })

  it('fall back on the properties for an unknown type', () => {
    expect(textureOf({ id: 'a', kind: 'space', type: 'lava-lake', at: [], props: { burning: true } }, 'emberreach')).toBe('fire')
    expect(textureOf({ id: 'a', kind: 'space', type: 'mystery', at: [] }, 'emberreach')).toBe('flagstone')
  })
})

describe('what each object draws', () => {
  const obj = (o: Partial<MapObject>): MapObject => ({ id: 'o', kind: 'space', type: 'lake', at: encodeRuns(SETS['a blob']), ...o })

  it('draws spaces and enclosures as shapes, walls as lines, doors on their edges, and marks as nothing', () => {
    expect(artOf(g, obj({}), 'm', [], 'emberreach')?.kind).toBe('shape')
    expect(artOf(g, obj({ kind: 'enclosure', type: 'room' }), 'm', [], 'emberreach')?.kind).toBe('shape')
    expect(artOf(g, obj({ kind: 'route', type: 'wall', line: 'edge', at: [ownedEdge(g, at(2, 2), 0), 1] }), 'm', [], 'emberreach')?.kind).toBe('edges')
    expect(artOf(g, obj({ kind: 'portal', type: 'door', at: [ownedEdge(g, at(2, 2), 0), 1] }), 'm', [], 'emberreach')?.kind).toBe('portal')
    expect(artOf(g, obj({ kind: 'portal', type: 'bridge' }), 'm', [], 'emberreach')?.kind).toBe('deck')
    expect(artOf(g, obj({ kind: 'portal', type: 'trap-door' }), 'm', [], 'emberreach')?.kind).toBe('hatch')
    expect(artOf(g, obj({ kind: 'static', type: 'tree' }), 'm', [], 'emberreach')).toBeNull()
  })

  it('gives a narrow road lines only, and a wide one a shape as well', () => {
    const narrow = artOf(g, obj({ kind: 'route', type: 'road', line: 'fill', at: encodeRuns(SETS['a line']) }), 'm', [], 'emberreach')
    const wide = artOf(g, obj({ kind: 'route', type: 'road', line: 'fill' }), 'm', [], 'emberreach')
    expect(narrow?.kind === 'route' && narrow.rings).toBeNull()
    expect(wide?.kind === 'route' && wide.rings?.length).toBe(1)
  })

  it('keys a drawing on what it depends on, not on names or properties', () => {
    const a = obj({})
    expect(artKey(g, { ...a, name: 'Lake', props: { hidden: 12 } }, 'm', [], 'emberreach')).toBe(artKey(g, a, 'm', [], 'emberreach'))
    expect(artKey(g, { ...a, at: encodeRuns([at(1, 1)]) }, 'm', [], 'emberreach')).not.toBe(artKey(g, a, 'm', [], 'emberreach'))
    expect(artKey(g, { ...a, type: 'mud' }, 'm', [], 'emberreach')).not.toBe(artKey(g, a, 'm', [], 'emberreach'))
  })

  it('orders drawings lower layers first, like the fill', () => {
    const objects: MapObject[] = [
      { id: 'room', kind: 'enclosure', type: 'room', at: [], on: 'cave' },
      { id: 'cave', kind: 'enclosure', type: 'cavern', at: [] },
      { id: 'pool', kind: 'space', type: 'pond', at: [], on: 'room' },
      { id: 'tree', kind: 'static', type: 'tree', at: [] },
      { id: 'floor', kind: 'space', type: 'stone', at: [], on: 'cave' },
    ]
    expect(drawOrder({ objects }).map(o => o.id)).toEqual(['cave', 'room', 'floor', 'pool'])
  })
})

describe('performance', () => {
  it('builds every drawing for a 100×100 map quickly', () => {
    const big = generateMap('cave', 'Big', 'large', 'perf', 100, 100)
    const grid: Grid = { width: 100, height: 100 }
    const t0 = performance.now()
    for (const o of big.objects) artOf(grid, o, 'perf', [], 'emberreach')
    // A generous budget for CI; locally this takes a few tens of milliseconds.
    expect(performance.now() - t0).toBeLessThan(2000)
  })
})

describe('smoothing (VTTER-123)', () => {
  /** How far each point of the outline is from the shape's middle, as max ÷ min. A circle is 1. */
  function roundness(hexes: number[]) {
    const [r] = shapeOf(g, hexes, 'm|hut')
    const cx = r.reduce((a, p) => a + p[0], 0) / r.length
    const cy = r.reduce((a, p) => a + p[1], 0) / r.length
    const d = r.map(p => Math.hypot(p[0] - cx, p[1] - cy))
    return Math.max(...d) / Math.min(...d)
  }

  const hut = () => [at(6, 5), ...ring(6, 5)]

  it('turns a 7-hex hut round rather than a flower of hexes', () => {
    // The raw outline swings between the outer corners (radius ≈ 2.65) and the notches (≈ 1.73): a ratio near 1.5.
    expect(roundness(hut())).toBeLessThan(1.15)
  })

  it('keeps the shape its size, unlike plain averaging', () => {
    const [r] = shapeOf(g, hut(), 'm|hut')
    let area = 0
    for (let k = 0; k < r.length; k++) { const a = r[k], b = r[(k + 1) % r.length]; area += a[0] * b[1] - b[0] * a[1] }
    // Seven hexes of radius 1 cover 7 × 2.598 ≈ 18.2.
    expect(Math.abs(area / 2)).toBeGreaterThan(18.2 * 0.85)
    expect(Math.abs(area / 2)).toBeLessThan(18.2 * 1.15)
  })

  it('removes a hex zigzag and leaves pinned points where they are', () => {
    const zigzag: Pt[] = Array.from({ length: 12 }, (_, k) => [k, k % 2 ? 0.5 : 0] as Pt)
    const out = relax(zigzag, false)
    expect(out[0]).toEqual(zigzag[0])
    expect(out[11]).toEqual(zigzag[11])
    const inner = out.slice(3, 9).map(p => p[1])
    expect(Math.max(...inner) - Math.min(...inner)).toBeLessThan(0.1)
    const pinned = relax([[0, 0], [1, 1], [2, 0], [1, -1]], true, k => k === 1)
    expect(pinned[1]).toEqual([1, 1])
  })

  it('draws a wide route as one band with no centre lines, and a thin one as lines', () => {
    const wide = artOf(g, { id: 'r', kind: 'route', type: 'river', line: 'fill', at: encodeRuns(SETS['a two-hex-wide diagonal band']) }, 'm', [], 'emberreach')
    expect(wide?.kind === 'route' && wide.rings?.length).toBe(1)
    expect(wide?.kind === 'route' && wide.lines).toEqual([])
    const thin = artOf(g, { id: 'r', kind: 'route', type: 'river', line: 'fill', at: encodeRuns(SETS['a line']) }, 'm', [], 'emberreach')
    expect(thin?.kind === 'route' && thin.lines.length).toBeGreaterThan(0)
  })
})

describe('bridges (VTTER-123)', () => {
  it('run along their own hexes when they have two or more', () => {
    const a = at(4, 4)
    const b = neighbour(g, a, 'se')!
    const br = bridgeOf(g, [a, b], new Set())!
    const len = Math.hypot(centre(b).x - centre(a).x, centre(b).y - centre(a).y)
    const along = (br.ux * (centre(b).x - centre(a).x) + br.uy * (centre(b).y - centre(a).y)) / len
    expect(Math.abs(along)).toBeCloseTo(1)
    // It reaches past both hex centres onto the banks.
    expect(br.half).toBeGreaterThan(len / 2)
  })

  it('lie across the river under a one-hex bridge', () => {
    // A river running straight down one column: the bridge must run left to right.
    const river = new Set([1, 2, 3, 4, 5, 6, 7].map(r => at(5, r)))
    const br = bridgeOf(g, [at(5, 4)], river)!
    expect(Math.abs(br.uy)).toBeLessThan(0.01)
    expect(Math.abs(br.ux)).toBeCloseTo(1)
    expect([br.cx, br.cy]).toEqual([centre(at(5, 4)).x, centre(at(5, 4)).y])
  })

  it('find the route under a one-hex bridge on the map, and rebuild when that route changes', () => {
    const riverAt = [1, 2, 3, 4, 5].map(r => at(5, r))
    const river: MapObject = { id: 'riv', kind: 'route', type: 'river', line: 'fill', at: encodeRuns(riverAt) }
    const bridge: MapObject = { id: 'b', kind: 'portal', type: 'bridge', at: encodeRuns([at(5, 3)]) }
    const art = artOf(g, bridge, 'm', [river, bridge], 'emberreach')
    expect(art?.kind === 'deck' && Math.abs(art.deck.uy)).toBeLessThan(0.01)
    const moved = { ...river, at: encodeRuns([...riverAt, at(6, 3)]) }
    expect(artKey(g, bridge, 'm', [river, bridge], 'emberreach')).not.toBe(artKey(g, bridge, 'm', [moved, bridge], 'emberreach'))
  })
})

describe('square rooms', () => {
  const block = (c0: number, r0: number, w: number, h: number) =>
    Array.from({ length: w * h }, (_, k) => at(c0 + (k % w), r0 + Math.floor(k / w)))
  const hexes = block(2, 2, 5, 4)
  const room: MapObject = { id: 'r', kind: 'enclosure', type: 'room', at: encodeRuns(hexes) }

  it('draws a rectangle of room hexes with four straight sides that hold every hex', () => {
    const r = squareOf(g, hexes)!
    const art = artOf(g, room, 'm', [], 'emberreach')
    expect(art?.kind).toBe('shape')
    if (art?.kind !== 'shape') return
    for (const [x, y] of art.rings[0]) {
      expect(x >= r.x0 - 0.01 && x <= r.x1 + 0.01 && y >= r.y0 - 0.01 && y <= r.y1 + 0.01).toBe(true)
      expect(Math.min(x - r.x0, r.x1 - x, y - r.y0, r.y1 - y)).toBeLessThan(0.35) // on a side, corners barely eased
    }
    for (const i of hexes) { const c = hexCenter(g, i, 1); expect(pointInRings(art.rings, c.x, c.y)).toBe(true) }
  })

  it('leaves an irregular room, and anything not built square, as it was', () => {
    expect(squareOf(g, [...hexes, at(8, 2)])).toBeNull()
    expect(squaresFor(g, { ...room, type: 'cavern' }, 'emberreach')).toEqual([])
    expect(squaresFor(g, room, 'emberreach')).toHaveLength(1)
  })

  it('draws a hallway that turns once as two straight legs, with every side level or upright', () => {
    const legs = [...[2, 3, 4, 5, 6].map(c => at(c, 3)), ...[4, 5, 6, 7].map(r => at(6, r))]
    expect(runSquares(g, legs)).toHaveLength(2)
    const art = artOf(g, { id: 'h', kind: 'route', type: 'hallway', line: 'fill', at: encodeRuns(legs) }, 'm',
      [{ id: 'w', kind: 'route', type: 'wall', line: 'edge', at: [ownedEdge(g, legs[0], 0), 1] }], 'emberreach')
    expect(art?.kind === 'route' && art.rings?.length).toBe(1)
    if (art?.kind !== 'route' || !art.rings) return
    const ring = art.rings[0]
    ring.forEach(([x, y], k) => {
      const [nx, ny] = ring[(k + 1) % ring.length]
      expect(Math.min(Math.abs(nx - x), Math.abs(ny - y))).toBeLessThan(1e-6)
    })
    for (const i of legs) { const c = hexCenter(g, i, 1); expect(pointInRings(art.rings, c.x, c.y)).toBe(true) }
  })

  it('reaches a hallway into the room it meets', () => {
    const run = [5, 6, 7].map(r => at(3, r))
    const [alone] = runSquares(g, run)
    const [met] = runSquares(g, run, new Set([at(3, 4)]))
    expect(met.y0).toBeLessThan(alone.y0)
    expect(met.y1).toBeCloseTo(alone.y1)
  })
})

describe('the art frame (VTTER-123)', () => {
  /** Points every 1/200 of the way round the frame. */
  function around(f: { x0: number; y0: number; x1: number; y1: number }): Pt[] {
    const out: Pt[] = []
    for (let k = 0; k <= 200; k++) {
      const t = k / 200
      const x = f.x0 + (f.x1 - f.x0) * t
      const y = f.y0 + (f.y1 - f.y0) * t
      out.push([x, f.y0], [x, f.y1], [f.x0, y], [f.x1, y])
    }
    return out
  }

  it('sits inside the map hexes on all four sides, so no border notch shows', () => {
    for (const grid of [g, { width: 30, height: 20 }, { width: 5, height: 5 }]) {
      for (const [x, y] of around(frameOf(grid))) {
        expect(hexAt(grid, x, y, 1), `${grid.width}×${grid.height} at ${x.toFixed(2)},${y.toFixed(2)}`).not.toBeNull()
      }
    }
  })

  it('is filled by a shape that covers the whole map, all the way round', () => {
    const rings = shapeOf(g, Array.from({ length: hexCount(g) }, (_, i) => i), 'm|base')
    for (const [x, y] of around(frameOf(g))) expect(pointInRings(rings, x, y), `${x.toFixed(2)},${y.toFixed(2)}`).toBe(true)
  })
})

describe('walls and doors snap to the outline (VTTER-126)', () => {
  const hut = () => [at(6, 5), ...ring(6, 5)]

  /** The edges on the boundary of a set of hexes: one side inside, the other outside or off the map. */
  function boundary(hexes: number[]): number[] {
    const set = new Set(hexes)
    const out = new Set<number>()
    for (const h of hexes) for (const e of edgesAround(g, h)) {
      const { owner, other } = edgeHexes(g, e)
      if (set.has(owner) !== (other !== null && set.has(other))) out.add(e)
    }
    return [...out]
  }

  /** How far a point is from a closed polyline. */
  function offRing(r: Pt[], [x, y]: Pt): number {
    let best = Infinity
    for (let k = 0; k < r.length; k++) {
      const [ax, ay] = r[k]
      const [bx, by] = r[(k + 1) % r.length]
      const l2 = (bx - ax) ** 2 + (by - ay) ** 2
      const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l2)) : 0
      best = Math.min(best, Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)))
    }
    return best
  }

  const hutParts = () => shapeParts(g, hut(), 'm|hut')

  it('maps every raw corner and side of a shape onto its smoothed outline', () => {
    const parts = hutParts()
    const gd = guideOf([parts])
    const [raw] = parts.raw
    const [smooth] = parts.rings
    expect(gd.corners.size).toBe(raw.length)
    expect(gd.sides.size).toBe(raw.length * 2) // both directions
    for (const p of gd.corners.values()) expect(offRing(smooth, p)).toBeLessThan(1e-9)
    for (const pts of gd.sides.values()) for (const p of pts) expect(offRing(smooth, p)).toBeLessThan(1e-9)
  })

  it('lays a wall all the way round a round hut on its outline, as one continuous line', () => {
    const parts = hutParts()
    const gd = guideOf([parts])
    const chains = edgeChains(g, boundary(hut()))
    expect(chains).toHaveLength(1)
    const snapped = snapChain(chains[0], [gd])
    for (const p of snapped) expect(offRing(parts.rings[0], p)).toBeLessThan(1e-9)
    // Far more points than the 18 raw corners: it follows the curve, not the hex edges.
    expect(snapped.length).toBeGreaterThan(chains[0].length * 3)
    // A closed wall stays closed.
    expect(snapped[0]).toEqual(snapped[snapped.length - 1])
  })

  it('keeps a wall sticking out of a room straight, joined exactly to the curve', () => {
    const parts = hutParts()
    const gd = guideOf([parts])
    const [raw] = parts.raw
    // One side of the hut's boundary, then out along an edge that is not on it: the north-east edge of the hex just
    // below the hut, which lies between two outside hexes and touches the hut at its top corner.
    const outside = neighbour(g, neighbour(g, at(6, 5), 's')!, 's')!
    const stubEdge = ownedEdge(g, outside, 1)
    const { owner, other } = edgeHexes(g, stubEdge)
    expect(hut().includes(owner) || (other !== null && hut().includes(other))).toBe(false)
    const [s0, s1] = edgeSegment(g, stubEdge, 1)
    const key = (p: Pt) => `${Math.round(p[0] * 1000)},${Math.round(p[1] * 1000)}`
    const onHut = raw.findIndex(p => key(p) === key(s0) || key(p) === key(s1))
    expect(onHut).toBeGreaterThanOrEqual(0) // the stub touches the hut
    const joint = raw[onHut]
    const far = key(s0) === key(joint) ? s1 : s0
    const chain: Pt[] = [raw[(onHut + raw.length - 1) % raw.length], joint, far]
    const snapped = snapChain(chain, [gd])
    // The curve part ends at the joint's point on the outline, the stub starts there, and its far end is untouched.
    expect(snapped).toContainEqual(gd.corners.get(key(joint))!)
    expect(snapped[snapped.length - 1]).toEqual(far)
    expect(snapped[snapped.length - 2]).toEqual(gd.corners.get(key(joint))!)
  })

  it('leaves a wall on no shape exactly where it was', () => {
    const chain = edgeChains(g, [ownedEdge(g, at(1, 1), 0), ownedEdge(g, at(1, 1), 1)])[0]
    expect(snapChain(chain, [guideOf([hutParts()])])).toEqual(chain)
  })

  it('centres a door on its stretch of the curve, turned to it, as long as the stretch', () => {
    const parts = hutParts()
    const gd = guideOf([parts])
    const e = boundary(hut())[0]
    const [a, b] = snapSegment(edgeSegment(g, e, 1), [gd])
    const m: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    // The middle sits on the outline (to within the bend of one short stretch).
    expect(offRing(parts.rings[0], m)).toBeLessThan(0.02)
    const [r0, r1] = edgeSegment(g, e, 1)
    const key = (p: Pt) => `${Math.round(p[0] * 1000)},${Math.round(p[1] * 1000)}`
    const pts = gd.sides.get(`${key(r0)}>${key(r1)}`)!
    const chord = Math.hypot(pts[pts.length - 1][0] - pts[0][0], pts[pts.length - 1][1] - pts[0][1])
    expect(Math.hypot(b[0] - a[0], b[1] - a[1])).toBeCloseTo(chord)
  })

  it('prefers the first guide (the Enclosure the wall sits on) where two shapes share a side', () => {
    const mine = guideOf([hutParts()])
    const other: Guide = { sides: new Map([...mine.sides].map(([k, v]) => [k, v.map(([x, y]) => [x + 1, y] as Pt)])), corners: new Map() }
    const chain = edgeChains(g, boundary(hut()))[0]
    expect(snapChain(chain, [mine, other])).toEqual(snapChain(chain, [mine]))
    expect(snapChain(chain, [other, mine])).not.toEqual(snapChain(chain, [mine]))
  })

  it('is the same every time', () => {
    const chain = edgeChains(g, boundary(hut()))[0]
    expect(snapChain(chain, [guideOf([hutParts()])])).toEqual(snapChain(chain, [guideOf([hutParts()])]))
  })
})

describe('bridge size (VTTER-126)', () => {
  /** True when a point is on the deck: within half its length along it and half its width across. */
  const onDeck = (b: NonNullable<ReturnType<typeof bridgeOf>>, x: number, y: number) =>
    Math.abs((x - b.cx) * b.ux + (y - b.cy) * b.uy) <= b.half + 1e-9 && Math.abs((x - b.cx) * -b.uy + (y - b.cy) * b.ux) <= b.width / 2 + 1e-9

  it('keeps one hex, and a one-hex-wide line, at the plain width', () => {
    expect(bridgeOf(g, [at(5, 4)], new Set())!.width).toBe(BRIDGE_WIDTH)
    expect(bridgeOf(g, [at(3, 4), at(4, 4), at(5, 4), at(6, 4)], new Set())!.width).toBe(BRIDGE_WIDTH)
  })

  it('widens to cover a bridge painted three hexes wide', () => {
    const river = new Set([...Array(10).keys()].flatMap(r => [at(5, r), at(6, r)]))
    const hexes = [3, 4, 5].flatMap(r => [at(4, r), at(5, r), at(6, r), at(7, r)])
    const br = bridgeOf(g, hexes, river)!
    expect(br.width).toBeGreaterThan(BRIDGE_WIDTH * 3)
    for (const h of hexes) expect(onDeck(br, centre(h).x, centre(h).y), `hex ${h}`).toBe(true)
  })

  it('lies across the river it stands over, even when painted longer along it', () => {
    // A river straight down two columns, and a bridge block taller (along the river) than it is wide.
    const river = new Set([...Array(10).keys()].flatMap(r => [at(5, r), at(6, r)]))
    const hexes = [2, 3, 4, 5, 6].flatMap(r => [at(5, r), at(6, r)])
    const br = bridgeOf(g, hexes, river)!
    expect(Math.abs(br.uy)).toBeLessThan(0.1) // runs left to right, across the river
  })
})

describe('door and bridge proportions (VTTER-128)', () => {
  it('fills the whole gap with a door, secret door, gate or portcullis, a door thicker than the wall (VTTER-208)', () => {
    for (const type of ['panel', 'secret-panel', 'bars', 'raised-bars'] as const) {
      expect(portalSize(type), type).toMatchObject({ span: 1, thick: type === 'panel' ? DOOR_THICK : WALL_WIDTH })
      // A long gap is filled end to end.
      expect(portalLength(type, 3)).toBe(3)
    }
  })

  it('makes every passage wide enough for a token to pass through, even in a short gap', () => {
    // A token is 2 × 0.62 = 1.24 across; one hex side is only 1, and a snapped side is shorter still.
    expect(PASSAGE_WIDTH).toBeGreaterThan(2 * TOKEN_RADIUS)
    for (const type of ['panel', 'secret-panel', 'bars', 'raised-bars', 'jambs'] as const) {
      expect(portalLength(type, 0.8), type).toBe(PASSAGE_WIDTH)
      expect(portalLength(type, 1), type).toBeGreaterThan(2 * TOKEN_RADIUS)
    }
  })

  it('sets windows and arrow slits into the wall, thinner, with a narrow slit, and never widens them', () => {
    expect(portalSize('pane').thick).toBeLessThan(WALL_WIDTH)
    expect(portalSize('slit').span).toBeLessThan(portalSize('pane').span)
    expect(portalLength('pane', 0.8)).toBeCloseTo(0.72)
    expect(portalLength('slit', 1)).toBeCloseTo(0.35)
  })

  it('puts the rails on the long sides of a bridge longer than it is wide', () => {
    const d = bridgeDeck({ cx: 0, cy: 0, ux: 1, uy: 0, half: 2, width: 1 })
    expect(d.long).toBe(4)
    expect(d.short).toBe(1)
    expect(d.angle).toBeCloseTo(0)
  })

  it('turns a bridge painted wider than it is long, so its rails are still on its long sides', () => {
    // Crossing direction left to right, but the deck is 4 wide and only 2 long.
    const d = bridgeDeck({ cx: 3, cy: 5, ux: 1, uy: 0, half: 1, width: 4 })
    expect(d.long).toBe(4)
    expect(d.short).toBe(2)
    expect(Math.abs(Math.cos(d.angle))).toBeLessThan(1e-9) // the long side now runs up and down
    expect([d.cx, d.cy]).toEqual([3, 5])
  })

  it('keeps the deck the same size either way round', () => {
    const b = { cx: 0, cy: 0, ux: 0.6, uy: 0.8, half: 0.7, width: 3 }
    const d = bridgeDeck(b)
    expect(d.long * d.short).toBeCloseTo(b.half * 2 * b.width)
  })
})

describe('an open door (VTTER-129)', () => {
  it('swings its leaf 90° on the hinge at one jamb, leaving the doorway clear', () => {
    const { hinge, tip, arc } = openLeaf(1.4)
    expect(hinge).toEqual([-0.7, 0])
    // The leaf is as long as the doorway and stands straight out from the wall.
    expect(Math.hypot(tip[0] - hinge[0], tip[1] - hinge[1])).toBeCloseTo(1.4)
    expect(tip[0]).toBeCloseTo(hinge[0])
    // Its swing is a quarter circle about the hinge, from the open leaf to the far jamb.
    expect(arc).toEqual({ cx: -0.7, cy: 0, r: 1.4, from: -Math.PI / 2, to: 0 })
    expect(arc.cx + arc.r * Math.cos(arc.to)).toBeCloseTo(0.7)
  })
})

describe('doors (VTTER-208)', () => {
  const seg = (e: number) => edgeSegment(g, e, 1) as [Pt, Pt]
  const length = (d: { a: Pt; b: Pt }) => Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1])
  // Room hex A at (4, 4) is in an even column, so it sits half a hex higher than B at (5, 4) beside it.
  const A = at(4, 4)
  /** The wall along the top of A and B: A's north-west, north and north-east sides, then B's north side. */
  const topWall = () => [ownedEdge(g, neighbour(g, A, 'nw')!, 2), ownedEdge(g, A, 0), ownedEdge(g, A, 1), ownedEdge(g, at(5, 4), 0)]
  /** The wall down the east side of A and the hex below it. */
  const sideWall = () => [A, at(4, 5)].flatMap(h => [ownedEdge(g, h, 1), ownedEdge(g, h, 2)])
  const hut = () => [at(6, 5), ...ring(6, 5)]
  const hutGuide = () => guideOf([shapeParts(g, hut(), 'm|hut')])
  /** The hut's boundary edges, in order round it. */
  const hutWall = () => {
    const set = new Set(hut())
    const edges = hut().flatMap(h => edgesAround(g, h)).filter(e => {
      const { owner, other } = edgeHexes(g, e)
      return set.has(owner) !== (other !== null && set.has(other))
    })
    return [...new Set(edges)]
  }

  it('draws a door more than twice as thick as a wall, at the size the ticket gives', () => {
    expect(DOOR_THICK).toBe(0.6)
    expect(DOOR_THICK).toBeGreaterThan(2 * WALL_WIDTH)
    expect(DOOR_LOOK).toMatchObject({ outline: 0.06, shade: 0.1, keyhole: 0.27, fill: '#fbfaf5', ink: '#2b2926' })
  })

  it('lays a single door as snapSegment does, passage-long', () => {
    const e = hutWall()[0]
    const [d] = doorSpans([seg(e)], [hutGuide()])
    expect(d.double).toBe(false)
    expect([d.a, d.b]).toEqual(snapSegment(seg(e), [hutGuide()]))
    expect(d.cut.x1 - d.cut.x0).toBeCloseTo(portalLength('panel', length(d)))
    expect(d.cut.y1).toBeGreaterThanOrEqual(DOOR_THICK / 2)
  })

  it('makes a double door two hexes wide along a row (3) or down a column (about 3.46), straight across its edges', () => {
    const [top] = doorSpans(topWall().map(seg), [])
    expect(top.double).toBe(true)
    expect(length(top)).toBeCloseTo(3)
    expect(top.a[1]).toBeCloseTo(top.b[1]) // level
    const [side] = doorSpans(sideWall().map(seg), [])
    expect(side.double).toBe(true)
    expect(length(side)).toBeCloseTo(2 * Math.sqrt(3))
    expect(side.a[0]).toBeCloseTo(side.b[0]) // upright
    for (const d of [top, side]) expect(d.cut.x1 - d.cut.x0).toBeCloseTo(length(d))
  })

  it('draws joined edges once, whatever order they are stored in, and separate edges as separate doors', () => {
    expect(doorSpans([...topWall()].reverse().map(seg), [])).toHaveLength(1)
    const far = ownedEdge(g, at(9, 8), 0)
    const spans = doorSpans([seg(ownedEdge(g, A, 0)), seg(far)], [])
    expect(spans.map(d => d.double)).toEqual([false, false])
  })

  it('runs a double door on a curved wall straight from one end of its gap to the other, and cuts the wall behind it', () => {
    const gd = hutGuide()
    // Three joined sides of the round hut.
    const chain = chainSegments(hutWall().map(seg))[0]
    const three = chain.slice(0, 4)
    const segs = three.slice(1).map((p, k) => [three[k], p] as [Pt, Pt])
    const [d] = doorSpans(segs, [gd])
    const curve = snapChain(three, [gd])
    expect(d.double).toBe(true)
    expect(d.a).toEqual(curve[0])
    expect(d.b).toEqual(curve[curve.length - 1])
    // Every point of the wall it replaces lies inside the cut, with half a wall to spare.
    const ux = (d.b[0] - d.a[0]) / length(d)
    const uy = (d.b[1] - d.a[1]) / length(d)
    const m: Pt = [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2]
    for (const p of curve) {
      const along = (p[0] - m[0]) * ux + (p[1] - m[1]) * uy
      const across = Math.abs(-(p[0] - m[0]) * uy + (p[1] - m[1]) * ux)
      expect(Math.abs(along)).toBeLessThanOrEqual(d.cut.x1 + 1e-9)
      expect(across + WALL_WIDTH / 2).toBeLessThanOrEqual(d.cut.y1 + 1e-9)
    }
  })

  /** The way a shade strip faces, on screen, for a door turned `angle`: from its inner edge to its outer edge. */
  function facing(sh: DoorPanel['shades'][number], angle: number): Pt {
    const [p, q, r, s] = sh.pts
    const nx = (p[0] + q[0] - r[0] - s[0]) / 2
    const ny = (p[1] + q[1] - r[1] - s[1]) / 2
    const l = Math.hypot(nx, ny)
    return [(nx * Math.cos(angle) - ny * Math.sin(angle)) / l, (nx * Math.sin(angle) + ny * Math.cos(angle)) / l]
  }

  it('matches door-single.svg: one panel, an outline inside its bounds, a keyhole in the middle of the light area', () => {
    const [p, ...rest] = doorPanels(1.4, 0, false)
    expect(rest).toHaveLength(0)
    expect(p.box).toEqual({ x0: -0.7, x1: 0.7, y0: -0.3, y1: 0.3 })
    for (const [k, v] of Object.entries({ x0: -0.64, x1: 0.64, y0: -0.24, y1: 0.24 })) expect(p.inner[k as keyof typeof p.inner]).toBeCloseTo(v)
    // The SVG (100 px a hex radius) puts the keyhole at (65, 25) in a 140 × 60 door: (−0.05, −0.05) from the middle.
    expect(p.keyhole[0]).toBeCloseTo(-0.05)
    expect(p.keyhole[1]).toBeCloseTo(-0.05)
    // Right strip: (134,6) (134,54) (124,44) (124,16); bottom strip: (134,54) (6,54) (16,44) (124,44), mitred both ends.
    const right = p.shades.find(s => s.side === 'right')!.pts.map(([x, y]) => [x * 100 + 70, y * 100 + 30].map(n => Math.round(n)))
    const bottom = p.shades.find(s => s.side === 'bottom')!.pts.map(([x, y]) => [x * 100 + 70, y * 100 + 30].map(n => Math.round(n)))
    expect(right).toEqual([[134, 6], [134, 54], [124, 44], [124, 16]])
    expect(bottom).toEqual([[6, 54], [134, 54], [124, 44], [16, 44]])
  })

  it('matches door-double.svg: two equal panels, a line between as wide as the outline, no shading where they meet', () => {
    const [l, r] = doorPanels(3, 0, true)
    expect(l.box.x1 - l.box.x0).toBeCloseTo(r.box.x1 - r.box.x0)
    expect(r.inner.x0 - l.inner.x1).toBeCloseTo(DOOR_LOOK.outline)
    expect(l.shades.map(s => s.side)).toEqual(['bottom'])
    expect(r.shades.map(s => s.side).sort()).toEqual(['bottom', 'right'])
    // The left panel's bottom strip ends square against the meeting line: (147,54) (147,44) in the SVG.
    const px = l.shades[0].pts.map(([x, y]) => [x * 100 + 150, y * 100 + 30].map(n => Math.round(n)))
    expect(px).toEqual([[6, 54], [147, 54], [147, 44], [16, 44]])
  })

  it('keeps the shading on the sides facing screen right and bottom, and the keyhole on the light, whichever way it turns', () => {
    for (const angle of [0, Math.PI / 3, Math.PI / 2, (2 * Math.PI) / 3, Math.PI, (3 * Math.PI) / 2, -Math.PI / 3, -Math.PI / 6]) {
      for (const double of [false, true]) {
        const panels = doorPanels(3, angle, double)
        const all = panels.flatMap(p => p.shades)
        const right = all.filter(s => s.side === 'right').map(s => facing(s, angle))
        const bottom = all.filter(s => s.side === 'bottom').map(s => facing(s, angle))
        expect(bottom.length, `${angle}`).toBeGreaterThan(0)
        for (const [, y] of bottom) expect(y, `bottom at ${angle}`).toBeGreaterThan(0.4)
        for (const [x] of right) expect(x, `right at ${angle}`).toBeGreaterThan(0.4)
        for (const p of panels) {
          expect(p.keyhole[0]).toBeGreaterThan(p.inner.x0)
          expect(p.keyhole[0]).toBeLessThan(p.inner.x1)
          expect(p.keyhole[1]).toBeGreaterThan(p.inner.y0)
          expect(p.keyhole[1]).toBeLessThan(p.inner.y1)
        }
        if (double) {
          // Nothing shaded along the meeting line.
          for (const sh of panels[0].shades) expect(sh.pts.every(([x]) => Math.abs(x - panels[0].inner.x1) < 1e-9)).toBe(false)
          for (const sh of panels[1].shades) expect(sh.pts.every(([x]) => Math.abs(x - panels[1].inner.x0) < 1e-9)).toBe(false)
        }
      }
    }
  })

  it('opens a double door as two leaves, hinged at either end, that meet in the middle when shut', () => {
    const [l, r] = openLeaves(3, true)
    expect(l.hinge).toEqual([-1.5, 0])
    expect(r.hinge).toEqual([1.5, 0])
    for (const leaf of [l, r]) {
      expect(Math.hypot(leaf.tip[0] - leaf.hinge[0], leaf.tip[1] - leaf.hinge[1])).toBeCloseTo(1.5)
      expect(leaf.tip[1]).toBeLessThan(0) // both swing to the same side
      // Each swing is a quarter circle ending at the middle of the doorway.
      expect(leaf.arc.to - leaf.arc.from).toBeCloseTo(Math.PI / 2)
    }
    expect(l.arc.cx + l.arc.r * Math.cos(l.arc.to)).toBeCloseTo(0)
    expect(r.arc.cx + r.arc.r * Math.cos(r.arc.from)).toBeCloseTo(0)
    expect(openLeaves(1.4, false)).toEqual([openLeaf(1.4)])
  })

  it('scales the keyhole by its real top and bottom', () => {
    expect(KEYHOLE.top).toBeCloseTo(-6.92, 2)
    expect(KEYHOLE.bottom).toBe(7)
  })
})
