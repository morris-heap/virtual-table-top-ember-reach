// The one outline round a layer's overlapping shapes (VTTER-269).
import { describe, expect, it } from 'vitest'
import type { Ring } from './mapArt.ts'
import { seededRng } from './mapGen.ts'
import { unionRings } from './mapUnion.ts'

const rect = (x: number, y: number, w: number, h: number): Ring => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]

const inRing = (ring: Ring, x: number, y: number) => {
  let inside = false
  ring.forEach(([xa, ya], a) => {
    const [xb, yb] = ring[(a + 1) % ring.length]
    if (ya > y !== yb > y && x < ((xb - xa) * (y - ya)) / (yb - ya) + xa) inside = !inside
  })
  return inside
}
/** Inside the drawing, as the canvas fills it: even-odd over every ring. */
const filled = (rings: Ring[], x: number, y: number) => rings.filter(r => inRing(r, x, y)).length % 2 === 1
const area = (r: Ring) => Math.abs(r.reduce((n, [x, y], k) => { const [u, v] = r[(k + 1) % r.length]; return n + x * v - u * y }, 0)) / 2

describe('one outline round several areas', () => {
  it('leaves one area, and areas apart, exactly as they are', () => {
    const [a, b] = [rect(0, 0, 2, 2), rect(5, 5, 2, 2)]
    expect(unionRings([a])).toEqual([a])
    expect(unionRings([a, b])).toEqual([a, b])
  })

  it('has no line where two areas share a whole side, part of one, or the same place', () => {
    const joined = unionRings([rect(0, 0, 2, 2), rect(2, 0, 2, 2)])
    expect(joined).toHaveLength(1)
    expect(area(joined[0])).toBeCloseTo(8)
    const step = unionRings([rect(0, 0, 2, 2), rect(2, 1, 2, 4)])
    expect(step).toHaveLength(1)
    expect(area(step[0])).toBeCloseTo(12)
    const same = unionRings([rect(0, 0, 2, 2), rect(0, 0, 2, 2), rect(0.5, 0.5, 1, 1)])
    expect(same).toHaveLength(1)
    expect(area(same[0])).toBeCloseTo(4)
  })

  it('keeps a hole that areas leave between them', () => {
    const frame = unionRings([rect(0, 0, 6, 1), rect(0, 5, 6, 1), rect(0, 0, 1, 6), rect(5, 0, 1, 6)])
    expect(frame).toHaveLength(2)
    expect(filled(frame, 3, 3)).toBe(false)
    expect(filled(frame, 0.5, 3)).toBe(true)
  })

  it('fills exactly what the areas fill, for any mix of rectangles, ellipses and polygons', () => {
    const rng = seededRng('union')
    const at = (hi: number) => Math.round(rng() * hi * 100) / 100
    for (let round = 0; round < 300; round++) {
      // Whole-number corners half the time, so sides and corners often fall on each other.
      const p = (hi: number) => (round % 2 ? Math.round(at(hi)) : at(hi))
      const rings = Array.from({ length: 2 + Math.floor(rng() * 7) }, (): Ring => {
        const kind = rng()
        if (kind < 0.4) return rect(p(12), p(12), 1 + p(6), 1 + p(6))
        if (kind < 0.7) {
          const [cx, cy, rx, ry] = [p(14), p(14), 1 + p(4), 1 + p(4)]
          return Array.from({ length: 48 }, (_, k) => [cx + rx * Math.cos((k * Math.PI) / 24), cy + ry * Math.sin((k * Math.PI) / 24)])
        }
        // May cross itself, which leaves holes in it.
        return Array.from({ length: 3 + Math.floor(rng() * 5) }, () => [p(16), p(16)])
      })
      const whole = unionRings(rings)
      for (let k = 0; k < 200; k++) {
        const [x, y] = [rng() * 20, rng() * 20]
        expect(filled(whole, x, y), `round ${round} at ${x}, ${y}`).toBe(rings.some(r => inRing(r, x, y)))
      }
    }
  })
})
