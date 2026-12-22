// VTTER-234: a throw made to a result fixed beforehand ends with every die showing the face it was given.
import * as CANNON from 'cannon-es'
import { describe, expect, it } from 'vitest'
import { readDie, type Quat } from '../engine/diceReading'
import { solidFor, type SolidKind } from '../engine/polyhedra'
import type { StageDie } from '../engine/sharedDice'
import { landDice, type Area, type Landing } from './landing'

const AREA: Area = { hx: 13, hz: 9 }

function seeded(seed: number) {
  let s = seed
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32)
}
function land(dice: StageDie[], seed: number, area = AREA): Landing {
  const work = landDice(dice, area, seeded(seed))
  for (;;) {
    const next = work.next()
    if (next.done) return next.value
  }
}
const die = (solid: SolidKind, face: number, n: number, wave = 0): StageDie => ({ id: String(n), kind: solid, solid, role: 'single', face, wave })

/** What a die shows at the end of its path, drawn turned as the page draws it. */
function shown(d: StageDie, path: Landing['paths'][number]) {
  const body = new CANNON.Quaternion(...path.at.slice(-4) as Quat)
  const q = body.mult(new CANNON.Quaternion(...path.turn))
  return readDie(solidFor(d.solid), [q.x, q.y, q.z, q.w], 0.5)
}

describe('landDice', () => {
  it.each(['d4', 'd6', 'd8', 'd10', 'd12', 'd20'] as const)('a %s settles flat on each face it is given', solid => {
    solidFor(solid).faces.forEach(({ value }, i) => {
      const d = die(solid, value, 0)
      expect(shown(d, land([d], i + 1).paths[0])).toMatchObject({ value, cocked: false })
    })
  })

  it('lands a full tray of dice on its faces, inside the table, whatever its shape', () => {
    const dice = Array.from({ length: 20 }, (_, n) => die((['d20', 'd6', 'd8', 'd10', 'd4'] as const)[n % 5], 1 + (n % 4), n))
    for (const area of [AREA, { hx: 9, hz: 14 }]) {
      const { paths } = land(dice, 5, area)
      expect(paths.map((p, i) => shown(dice[i], p).value)).toEqual(dice.map(d => d.face))
      for (const p of paths) {
        expect(Math.abs(p.at.at(-7)!)).toBeLessThan(area.hx)
        expect(Math.abs(p.at.at(-5)!)).toBeLessThan(area.hz)
      }
    }
  })

  it('throws a die rolled again only once those before it lie still', () => {
    const dice = [die('d6', 6, 0), die('d6', 6, 1, 1), die('d6', 2, 2, 2)]
    const { paths, steps } = land(dice, 9)
    expect(paths.map((p, i) => shown(dice[i], p).value)).toEqual([6, 6, 2])
    expect(paths[0].from).toBe(0)
    expect(paths[1].from).toBe(paths[0].at.length / 7)
    expect(paths[2].from).toBe(paths[1].from + paths[1].at.length / 7)
    expect(steps).toBe(paths[2].from + paths[2].at.length / 7)
  })
})
