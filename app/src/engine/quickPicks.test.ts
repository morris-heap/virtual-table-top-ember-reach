import { describe, expect, it } from 'vitest'
import {
  BEATS, COIN_SIDES, drawCards, drawStraws, HANDS, judge, MAX_NAME, MAX_OWN, newDeck, readList, shuffled, spinWheel,
  throwHand, tossCoin, turnTo, wheelOf,
} from './quickPicks.ts'

/** Even steps across [0, 1), so an even rule gives exactly even counts. */
const even = (n: number) => Array.from({ length: n }, (_, i) => (i + 0.5) / n)
const tally = <T>(list: T[]) => [...list.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<T, number>()).values()]
/** A small seeded RNG (mulberry32), so a count over many draws is the same every run. */
function seeded(a: number) {
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

describe('coin and hands', () => {
  it('gives each side and each hand an equal share', () => {
    expect(tally(even(60).map(x => tossCoin(() => x)))).toEqual(COIN_SIDES.map(() => 30))
    expect(tally(even(60).map(x => throwHand(() => x)))).toEqual(HANDS.map(() => 20))
  })

  it('has every hand beat one, lose to one and draw with itself', () => {
    for (const mine of HANDS) {
      expect(HANDS.map(theirs => judge(mine, theirs)).sort()).toEqual(['draw', 'lose', 'win'])
      expect(judge(mine, mine)).toBe('draw')
      expect(judge(mine, BEATS[mine].hand)).toBe('win')
      expect(judge(BEATS[mine].hand, mine)).toBe('lose')
    }
  })
})

describe('straws', () => {
  it('gives out exactly the short straws asked for, never none and never all', () => {
    const short = (people: number, n: number) => drawStraws(people, n, seeded(1)).filter(Boolean).length
    expect(drawStraws(5, 2, seeded(1))).toHaveLength(5)
    expect(short(5, 2)).toBe(2)
    expect(short(5, 0)).toBe(1)
    expect(short(5, 9)).toBe(4)
  })

  it('is as likely to pick anyone', () => {
    const rng = seeded(7)
    const counts = [0, 0, 0, 0]
    for (let n = 0; n < 8000; n++) counts[drawStraws(4, 1, rng).indexOf(true)]!++
    for (const c of counts) expect(Math.abs(c - 2000)).toBeLessThan(160)
  })
})

describe('the deck', () => {
  it('holds 52 different cards, or 54 with jokers, and shuffles without losing any', () => {
    const ids = (kind: '52' | '54', seed = 1) => newDeck(kind, [], seeded(seed)).map(c => c.id)
    expect(new Set(ids('52')).size).toBe(52)
    expect(new Set(ids('54')).size).toBe(54)
    expect(ids('54').filter(id => id.startsWith('joker'))).toHaveLength(2)
    expect(ids('52')).not.toEqual(ids('52', 2))
    const list = [1, 2, 3]
    expect(shuffled(list, seeded(3)).sort()).toEqual([1, 2, 3])
    expect(list).toEqual([1, 2, 3])
  })

  it('names its cards in full', () => {
    const names = newDeck('54', [], seeded(1)).map(c => c.name)
    expect(names).toContain('Queen of Hearts')
    expect(names).toContain('10 of Clubs')
    expect(names).toContain('Joker')
  })

  it('can be your own, where a repeated line is another copy', () => {
    const own = readList('Storm\n\n  Calm \nStorm\n')
    expect(own).toEqual(['Storm', 'Calm', 'Storm'])
    const deck = newDeck('own', own, seeded(1))
    expect(deck.map(c => c.name).sort()).toEqual(['Calm', 'Storm', 'Storm'])
    expect(new Set(deck.map(c => c.id)).size).toBe(3)
    expect(readList('x\n'.repeat(MAX_OWN + 5))).toHaveLength(MAX_OWN)
    expect(readList('y'.repeat(100))[0]).toHaveLength(MAX_NAME)
  })

  it('keeps drawn cards out, and gives what is left when it runs short', () => {
    const first = drawCards(['a', 'b', 'c'], 2)
    expect(first).toEqual({ drawn: ['a', 'b'], deck: ['c'] })
    expect(drawCards(first.deck, 2)).toEqual({ drawn: ['c'], deck: [] })
  })
})

describe('the wheel', () => {
  it.each([['single', 37, 1], ['double', 38, 2]] as const)('has each number once on a %s zero wheel, half red and half black', (kind, size, zeros) => {
    const pockets = wheelOf(kind)
    expect(new Set(pockets.map(p => p.label)).size).toBe(size)
    for (let n = 0; n <= 36; n++) expect(pockets.map(p => p.label)).toContain(String(n))
    expect(tally(pockets.map(p => p.ink!)).sort((a, b) => a - b)).toEqual([zeros, 18, 18])
    // No two neighbours share a colour, all the way round.
    pockets.forEach((p, i) => expect(p.ink).not.toBe(pockets[(i + 1) % size]!.ink))
  })

  it('is as likely to stop on any pocket', () => {
    expect(tally(even(370).map(x => spinWheel(37, () => x)))).toEqual(Array(37).fill(10))
  })

  it('turns on until the pocket is at the top', () => {
    let angle = 0
    for (const pocket of [5, 0, 36, 36]) {
      const next = turnTo(angle, pocket, 37)
      expect(next - angle).toBeGreaterThanOrEqual(4 * 360)
      expect(next - angle).toBeLessThan(5 * 360)
      const off = (((next + (pocket * 360) / 37) % 360) + 360) % 360
      expect(Math.min(off, 360 - off)).toBeCloseTo(0, 6)
      angle = next
    }
  })
})
