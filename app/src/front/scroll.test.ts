import { describe, expect, it } from 'vitest'
import { nearestStill, sceneAt, stopsOf, swingAt, swingStyle } from './scroll.ts'

const VIEW = 800
const parts = [
  { top: 0, height: 800, at: 0 },
  { top: 800, height: 1200, at: 1.1 },
  { top: 2000, height: 1200, at: 5 },
  { top: 3200, height: 1400, at: 10 },
]
const stops = stopsOf(parts, 4600, VIEW)

describe('where the scene stands', () => {
  it('starts at the top of the page and ends at its foot', () => {
    expect(sceneAt(stops, 0)).toBe(0)
    expect(sceneAt(stops, 3800)).toBe(10)
    expect(sceneAt(stops, -50)).toBe(0)
    expect(sceneAt(stops, 9999)).toBe(10)
  })

  it('reaches each part when its middle is in the middle of the window', () => {
    expect(sceneAt(stops, 800 + 600 - 400)).toBeCloseTo(1.1)
    expect(sceneAt(stops, 2000 + 600 - 400)).toBeCloseTo(5)
  })

  it('never goes back as the page goes down', () => {
    const path = Array.from({ length: 200 }, (_, i) => sceneAt(stops, i * 20))
    expect(path).toEqual([...path].sort((a, b) => a - b))
  })

  it('holds on a page with only its first and last parts, or shorter than the window', () => {
    const short = stopsOf([parts[0], { top: 100, height: 100, at: 10 }], 200, VIEW)
    for (const y of [0, 1, 50]) expect(sceneAt(short, y)).toSatisfy((t: number) => t >= 0 && t <= 10)
  })
})

describe('how a panel swings', () => {
  it('lies flat while it is read, whole on the way in and gone on the way out', () => {
    expect(swingAt(300, 200, VIEW)).toBe(0)
    expect(swingAt(VIEW * 2, 200, VIEW)).toBe(1)
    expect(swingAt(-900, 200, VIEW)).toBe(-1)
    expect(swingStyle(0, [1, 2, 3, 4, 5, 6], false)).toEqual({ transform: 'none', opacity: '1' })
    expect(swingStyle(-1, [1, 2, 3, 4, 5, 6], false).opacity).toBe('0')
  })

  it('travels less sideways on a narrow screen', () => {
    expect(swingStyle(1, [0, 0, 0, 100, 0, 0], false).transform).toContain('translate3d(100px')
    expect(swingStyle(1, [0, 0, 0, 100, 0, 0], true).transform).toContain('translate3d(45px')
  })
})

it('picks the still nearest where the page is', () => {
  expect(nearestStill([0, 2, 10], 1.2)).toBe(2)
  expect(nearestStill([0, 2, 10], 9)).toBe(10)
})
