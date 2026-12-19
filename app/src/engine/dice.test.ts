import { describe, expect, it } from 'vitest'
import core from '../../../data/core.json'
import { changePool, degreeOf, endScene, netModifierDie, roll, rollCheck, type Rng } from './dice.ts'
import { otherRoller } from './fixtures/otherRoller.ts'
import { readRoller, rollerOf } from './roller.ts'

const { check, pool } = rollerOf('emberreach')!
const other = readRoller('testset', otherRoller())

/** RNG that makes roll(sides) return the given faces in order, and throws on one roll too many. */
function faces(...values: Array<[face: number, sides: number]>): Rng {
  const queue = values.map(([face, sides]) => (face - 1) / sides + 1e-9)
  return () => {
    const v = queue.shift()
    if (v === undefined) throw new Error('RNG exhausted')
    return v
  }
}

const input = (attribute: number, skill: number, target: number, ups = 0, downs = 0) => ({ values: { attribute, skill }, target, ups, downs })

describe('roll', () => {
  it('stays within 1..sides', () => {
    expect(roll(20, () => 0)).toBe(1)
    expect(roll(20, () => 0.999999)).toBe(20)
  })
})

describe('netModifierDie (Plunders/Perils, rules §2.2)', () => {
  it.each([
    [0, 0, 0], [1, 0, 4], [2, 0, 6], [3, 0, 8], [5, 0, 8],
    [0, 1, -4], [0, 2, -6], [0, 4, -8],
    [2, 1, 4], [1, 1, 0], [1, 3, -6],
  ])('%i plunders, %i perils → %i', (ups, downs, expected) => {
    expect(netModifierDie(check, ups, downs)).toBe(expected)
  })

  it('is none when the GameSet has no modifier dice', () => {
    expect(netModifierDie(other.check, 3, 0)).toBe(0)
  })
})

describe('degreeOf (rules §2.1)', () => {
  const dc = 12
  const { strongMargin, costMissMax } = core.degrees
  it.each([
    [dc + strongMargin, 'strong'],
    [dc + strongMargin - 1, 'success'],
    [dc, 'success'],
    [dc - 1, 'cost'],
    [dc - costMissMax, 'cost'],
    [dc - costMissMax - 1, 'failure'],
  ])('total %i vs DC 12 → %s', (total, expected) => {
    expect(degreeOf(check, 10, total, dc).id).toBe(expected)
  })

  it('natural 20 is a Triumph even if the total misses', () => {
    expect(degreeOf(check, 20, 5, 24).id).toBe('triumph')
  })

  it('natural 1 is a Fumble even if the total beats the DC', () => {
    expect(degreeOf(check, 1, 30, 8).id).toBe('fumble')
  })

  it('gives 1 Heat only on a Strong success or a Triumph', () => {
    expect(check.degrees.filter(d => d.gives).map(d => [d.id, d.gives])).toEqual([['triumph', 1], ['strong', 1]])
  })
})

describe('rollCheck', () => {
  it('adds attribute + skill with no modifier die', () => {
    const r = rollCheck(check, input(3, 2, 12), faces([10, 20]))
    expect(r).toMatchObject({ natural: 10, added: [3, 2], modDie: null, total: 15, margin: 3, degree: { id: 'success', gives: 0 } })
  })

  it('adds a Plunder die', () => {
    const r = rollCheck(check, input(1, 1, 12, 2), faces([11, 20], [6, 6]))
    expect(r.modDie).toEqual({ sides: 6, roll: 6, sign: 1 })
    expect(r.total).toBe(19)
    expect(r.degree).toMatchObject({ id: 'strong', gives: 1 })
  })

  it('subtracts a Peril die', () => {
    const r = rollCheck(check, input(2, 0, 12, 0, 1), faces([12, 20], [3, 4]))
    expect(r.modDie).toEqual({ sides: 4, roll: 3, sign: -1 })
    expect(r.total).toBe(11)
    expect(r.degree.id).toBe('cost')
  })

  it("rolls another GameSet's die, inputs and degrees with no code change", () => {
    const won = rollCheck(other.check, { values: { hull: 4 }, target: 9, ups: 2, downs: 0 }, faces([5, 12]))
    expect(won).toMatchObject({ natural: 5, added: [4], modDie: null, total: 9, degree: { id: 'hit' } })
    expect(rollCheck(other.check, { values: { hull: 3 }, target: 9, ups: 0, downs: 0 }, faces([5, 12])).degree.id).toBe('miss')
    // A natural 12 is the top face here, and it means nothing special.
    expect(rollCheck(other.check, { values: { hull: 0 }, target: 15, ups: 0, downs: 0 }, faces([12, 12])).degree.id).toBe('miss')
  })
})

describe('the shared pool (rules §6.7, v0.2)', () => {
  it('stays between 0 and its maximum', () => {
    expect(changePool(pool!, core.heat.max, 1)).toBe(core.heat.max)
    expect(changePool(pool!, 0, -1)).toBe(0)
    expect(changePool(pool!, 3, -2)).toBe(1)
  })

  it('empties at the end of a scene only when the GameSet says so', () => {
    expect(endScene(pool!, 6)).toBe(0)
    expect(endScene({ ...pool!, emptiesAtSceneEnd: false }, 6)).toBe(6)
  })
})
