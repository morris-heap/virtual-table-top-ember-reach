// Range and areas on the map (VTTER-240), on bands of a made-up game: nothing here is any one GameSet's.
import { describe, expect, it } from 'vitest'
import { cone, covered, disc, type Field, ray, standing, whyNot, within } from './reach.ts'
import { distance, neighbours } from './hex.ts'

const grid = { width: 15, height: 15 }
const at = (col: number, row: number) => row * grid.width + col
const ranges = [{ id: 'arm', label: 'Arm', max: 1 }, { id: 'pole', label: 'Pole', max: 3 }, { id: 'shot', label: 'Shot', max: 6 }]
const [arm, pole, shot] = ranges as [typeof ranges[0], typeof ranges[0], typeof ranges[0]]
const me = at(7, 7)
const field = (others: Record<string, number>): Field => ({ grid, ranges, at: { me, ...others } })

describe('range', () => {
  it('takes a target as far as the band goes and no farther', () => {
    const near = at(7, 7 - pole.max)
    expect(distance(grid, me, near)).toBe(pole.max)
    expect(standing(field({ foe: near }), pole, 'me', 'foe')).toBe('in')
    expect(standing(field({ foe: near }), shot, 'me', 'foe')).toBe('in')
    expect(standing(field({ foe: at(7, 7 - pole.max - 1) }), pole, 'me', 'foe')).toEqual({ why: 'Shot. This attack reaches Pole' })
  })

  it('has a word for past the last band', () => {
    expect(whyNot(ranges, shot.max + 1, shot)).toBe('Out of range. This attack reaches Shot')
  })

  it('can\'t tell without a reach or either token, so it never refuses', () => {
    expect(standing(field({ foe: at(0, 0) }), undefined, 'me', 'foe')).toBe('unknown')
    expect(standing(field({}), arm, 'me', 'foe')).toBe('unknown')
    expect(standing(field({ foe: at(0, 0) }), arm, 'stranger', 'foe')).toBe('unknown')
  })
})

describe('areas', () => {
  it('covers a hex and the six around it, less at the map\'s edge', () => {
    for (const centre of [me, at(6, 7), at(0, 0), at(14, 14)]) {
      expect(disc(grid, centre, 1).sort((a, b) => a - b)).toEqual([centre, ...neighbours(grid, centre)].sort((a, b) => a - b))
    }
    expect(disc(grid, me, 2)).toHaveLength(19)
    expect(disc(grid, me, 0)).toEqual([me])
  })

  it('runs a line straight through the hex picked, on to its reach, without the one it starts from', () => {
    for (const through of [at(7, 4), at(9, 6), at(4, 9), at(8, 3), at(12, 8)]) {
      const line = ray(grid, me, through, shot.max)
      expect(line).toContain(through)
      expect(line).not.toContain(me)
      expect(line.map(h => distance(grid, me, h))).toEqual(line.map((_, k) => k + 1))
      // Each hex touches the next.
      line.slice(1).forEach((h, k) => expect(distance(grid, line[k]!, h)).toBe(1))
    }
    expect(ray(grid, me, me, 5)).toEqual([])
    expect(ray(grid, at(7, 1), at(7, 0), 6)).toEqual([at(7, 0)])
  })

  it('widens a cone by one hex a row, as many whichever way it points, and never covers where it starts', () => {
    const sizes = new Set<string>()
    for (let hex = 0; hex < grid.width * grid.height; hex++) {
      if (hex === me) continue
      const cells = cone(grid, me, hex, 3, 60)
      expect([1, 2, 3].map(n => cells.filter(c => distance(grid, me, c) === n).length)).toEqual([2, 3, 4])
      expect(cells).not.toContain(me)
      // It points at the hex picked, near enough to hold it.
      if (distance(grid, me, hex) <= 3) expect(cells).toContain(hex)
      sizes.add([...cells].sort().join())
    }
    expect(sizes.size).toBe(6)
    expect(cone(grid, me, me, 3, 60)).toEqual([])
  })

  it('makes a cone wider by its angle and cuts it at the map\'s edge', () => {
    expect(cone(grid, me, at(7, 4), 2, 180).length).toBeGreaterThan(cone(grid, me, at(7, 4), 2, 60).length)
    expect(cone(grid, at(0, 0), at(0, 3), 3, 60).length).toBeLessThanOrEqual(9)
    const aim = { reach: pole, shape: { kind: 'cone' as const, angle: 60 } }
    // However far off the hex it is turned towards is, it goes as far as its reach.
    expect(covered({ grid, ranges }, aim, me, at(14, 7))).toEqual({ cells: cone(grid, me, at(14, 7), pole.max, 60) })
    expect(covered({ grid, ranges }, aim, me, me)).toHaveProperty('why')
  })

  it('refuses a burst centred out of range, a hex off the map and a line at yourself', () => {
    const burst = { reach: pole, shape: { kind: 'burst' as const, hexes: 1 } }
    expect(covered({ grid, ranges }, burst, me, at(7, 3))).toEqual({ why: 'Shot. This attack reaches Pole' })
    expect(covered({ grid, ranges }, burst, me, at(7, 4))).toEqual({ cells: disc(grid, at(7, 4), 1) })
    expect(covered({ grid, ranges }, burst, me, 100_000)).toHaveProperty('why')
    expect(covered({ grid, ranges }, burst, me)).toHaveProperty('why')
    expect(covered({ grid, ranges }, { ...burst, reach: undefined }, me, at(0, 0))).toHaveProperty('cells')
    expect(covered({ grid, ranges }, { reach: pole, shape: { kind: 'line' } }, me, me)).toHaveProperty('why')
  })

  it('runs a strip from the hex picked towards another, as long as it is, and starts it within reach', () => {
    const strip = { reach: arm, shape: { kind: 'strip', hexes: 3 } } as const
    const start = at(7, 6)
    const got = covered({ grid, ranges }, strip, me, start, at(7, 5))
    expect(got).toEqual({ cells: [at(7, 6), at(7, 5), at(7, 4)] })
    for (const towards of neighbours(grid, start)) {
      const { cells } = covered({ grid, ranges }, strip, me, start, towards) as { cells: number[] }
      expect([cells[0], cells[1], cells.length]).toEqual([start, towards, 3])
      expect(distance(grid, cells[0]!, cells[2]!)).toBe(2)
    }
    // It may be cut at the map's edge, but never starts on whoever raises it or out of reach.
    expect(covered({ grid, ranges }, { ...strip, reach: undefined }, me, at(3, 1), at(3, 0))).toEqual({ cells: [at(3, 1), at(3, 0)] })
    expect(covered({ grid, ranges }, strip, me, me, at(7, 5))).toHaveProperty('why')
    expect(covered({ grid, ranges }, strip, me, at(7, 5), at(7, 4))).toHaveProperty('why')
  })

  it('covers everyone around whoever acts, out to its reach', () => {
    expect(covered({ grid, ranges }, { reach: pole, shape: { kind: 'around' } }, me)).toEqual({ cells: disc(grid, me, pole.max) })
  })

  it('lists who stands there and nobody else', () => {
    expect(within({ a: 1, b: 2, c: 3 }, [1, 3], ['c', 'b', 'a', 'gone'])).toEqual(['c', 'a'])
  })
})
