import { describe, expect, it } from 'vitest'
import { faceToValue, MAX_PHYSICAL_DICE, percentile } from './dicePool'
import { rotate } from './diceReading'
import type { RollView } from './gameset/fight'
import { dot, solidFor, type SolidKind } from './polyhedra'
import { faceTurn, freshRolls, stageDice } from './sharedDice'

const roll = (n: number, sides = 20, faces = [7]): RollView => ({ n, who: 'Ana', label: '', sides, dice: faces.map(face => ({ face, wave: 0 })), total: 0 })
const ids = (rolls: RollView[]) => rolls.map(r => r.n)

describe('freshRolls', () => {
  it('shows nothing that was there at the first look, then each new roll once', () => {
    const first = freshRolls(null, { rolls: [roll(1), roll(4)], log: 5 })
    expect(first.fresh).toEqual([])
    const second = freshRolls(first.seen, { rolls: [roll(1), roll(4), roll(6), roll(7)], log: 8 })
    expect(ids(second.fresh)).toEqual([6, 7])
    expect(freshRolls(second.seen, { rolls: [roll(6), roll(7)], log: 8 }).fresh).toEqual([])
  })

  it('shows an older roll once the GM shares it', () => {
    const { seen } = freshRolls(null, { rolls: [roll(6)], log: 8 })
    expect(ids(freshRolls(seen, { rolls: [roll(3), roll(6)], log: 8 }).fresh)).toEqual([3])
  })

  it('starts over with a new fight, seen to end or not', () => {
    const { seen } = freshRolls(null, { rolls: [roll(2)], log: 30 })
    expect(ids(freshRolls(seen, { rolls: [roll(2)], log: 3 }).fresh)).toEqual([2])
    expect(ids(freshRolls(freshRolls(seen, null).seen, { rolls: [roll(2)], log: 40 }).fresh)).toEqual([2])
    // With no fight at the first look, everything in one that starts is new.
    expect(ids(freshRolls(freshRolls(null, null).seen, { rolls: [roll(2)], log: 3 }).fresh)).toEqual([2])
  })
})

describe('stageDice', () => {
  it('lands every kind of die on the value rolled, as the tray would read it', () => {
    const dice = stageDice([roll(1, 20, [20]), roll(2, 10, [10, 3]), roll(3, 4, [2])])
    expect(dice.map(d => faceToValue(d.kind, d.role, d.face))).toEqual([20, 10, 3, 2])
    for (const value of [100, 7, 40, 99]) {
      const [tens, units] = stageDice([roll(1, 100, [value])])
      expect(percentile(faceToValue('d100', tens.role, tens.face), faceToValue('d100', units.role, units.face))).toBe(value)
    }
  })

  it('throws no more than the tray holds, and none for dice with no solid', () => {
    expect(stageDice([roll(1, 6, Array.from({ length: 30 }, () => 1))])).toHaveLength(MAX_PHYSICAL_DICE)
    expect(stageDice([roll(1, 100, Array.from({ length: 30 }, () => 1))])).toHaveLength(MAX_PHYSICAL_DICE)
    expect(stageDice([roll(1, 3, [2])])).toEqual([])
  })
})

describe('faceTurn', () => {
  it.each(['d4', 'd6', 'd8', 'd10', 'd12', 'd20'] as SolidKind[])('turns a %s onto itself, with any face in any other\'s place', kind => {
    const solid = solidFor(kind)
    for (const a of solid.faces) for (const b of solid.faces) {
      const q = faceTurn(solid, a.value, b.value)
      expect(dot(rotate(q, b.normal), a.normal)).toBeCloseTo(1, 6)
      for (const v of solid.vertices) {
        const to = rotate(q, v)
        expect(Math.min(...solid.vertices.map(w => Math.hypot(w[0] - to[0], w[1] - to[1], w[2] - to[2])))).toBeLessThan(1e-6)
      }
    }
  })
})
