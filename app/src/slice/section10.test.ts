// rules/fissionbreak.md §10, reproduced by the table engine from Fissionbreak's GameSet (VTTER-133). The odds that can
// be counted exactly are counted with an RNG that walks every face; the rest are sampled with a seeded RNG. `npm run sim`
// runs the full sizes.

import { describe, expect, it } from 'vitest'
import { act, beginTurn, newBattle } from '../engine/gameset/battle.ts'
import { mapSpace, openSpace } from '../engine/gameset/space.ts'
import type { BattleState, Rng, Space, Value } from '../engine/gameset/types.ts'
import { fissionbreak, mapProperties } from './fissionbreak.ts'
import { BREAK_ODDS, HIT_VS_CADMIUM, ISOTOPE_LOWER, LOCK_OR_REAR, OVERPULLING, battleTable, rollingTable } from './section10.ts'
import { activation, battles, seeded } from './sim.ts'

type Rows = Record<string, Record<string, unknown>>
const frames = fissionbreak.tables.frame!.rows as Rows

/** Draws that land on these faces, in order: face f of an n-sided die is (f − 0.5) / n. */
const faces = (...rolls: [number, number][]): Rng => {
  let at = 0
  return () => {
    const [face, sides] = rolls[at++] ?? [1, 6]
    return (face - 0.5) / sides
  }
}

/** Frame a's turn, already under way: its values set, and b as its enemy. */
function turnOf(a: { row: string; values: Record<string, Value>; at?: number; facing?: number },
  b: { row: string; at?: number; facing?: number }): BattleState {
  const s = newBattle(fissionbreak, [
    { id: 'a', table: 'frame', row: a.row, side: 'first', at: a.at ?? 0, facing: a.facing ?? 0 },
    { id: 'b', table: 'frame', row: b.row, side: 'second', at: b.at ?? 1, facing: b.facing ?? 0 },
  ], ['first', 'second'])
  s.entities[0]!.values = { ...s.entities[0]!.values, ...a.values }
  s.turn = { ...s.turn, round: 1, side: 'first', active: 'a' }
  return s
}

describe('§10 Break checks', () => {
  for (const [over, odds] of Object.entries(BREAK_ODDS)) {
    it(`${over} over: Scram, Breach and Meltdown as §10 says`, () => {
      const outcomes = { scram: 0, breach: 0, meltdown: 0 }
      const cadmium = frames.cadmium!
      const containment = Number(cadmium.containment)
      for (let face = 1; face <= 6; face++) {
        // Start one under the target and overpull one Rod: the pull adds 1 Flux, with no 6 rolled, then the Break check.
        const s = turnOf({ row: 'cadmium', values: { flux: containment + Number(over) - 1 } }, { row: 'cadmium' })
        s.turn.active = null
        const pull = Number(cadmium.rods) + 1
        const rng = faces(...Array.from({ length: pull }, (): [number, number] => [1, 6]), [face, 6])
        const out = beginTurn(fissionbreak, s, openSpace, 'a', rng, [pull]).state
        const pick = out.log.find((l) => l.kind === 'pick')
        if (pick?.kind === 'pick') outcomes[pick.outcome as keyof typeof outcomes]++
      }
      expect([outcomes.scram / 6, outcomes.breach / 6, outcomes.meltdown / 6]).toEqual(odds)
    })
  }
})

describe('§10 Hitting', () => {
  /** The share of the ten d10 faces that hit, firing a weapon at a target. */
  function hitChance(weapon: string, target: string, options: { lock?: boolean; space?: Space; at?: [number, number]; facing?: [number, number] } = {}) {
    let hits = 0
    for (let face = 1; face <= 10; face++) {
      let s = turnOf({ row: 'cadmium', values: { weapons: [weapon], dice: [6, 6] }, at: options.at?.[0], facing: options.facing?.[0] },
        { row: target, at: options.at?.[1], facing: options.facing?.[1] })
      const space = options.space ?? openSpace
      if (options.lock) s = act(fissionbreak, s, space, { entity: 'a', action: 'lock', die: 1 }, faces()).state
      s = act(fissionbreak, s, space, { entity: 'a', action: 'fire', row: weapon, target: 'b', die: 0 }, faces([face, 10])).state
      const roll = s.log.find((l) => l.kind === 'roll' && l.check === 'attack')
      if (roll?.kind === 'roll' && roll.margin! >= 0) hits++
    }
    return hits / 10
  }

  for (const [weapon, chance] of Object.entries(HIT_VS_CADMIUM)) {
    it(`${weapon}: as §10 says against a Cadmium and an Isotope, and with Lock`, () => {
      expect(hitChance(weapon, 'cadmium')).toBeCloseTo(chance)
      expect(hitChance(weapon, 'isotope')).toBeCloseTo(chance - ISOTOPE_LOWER)
      expect(hitChance(weapon, 'cadmium', { lock: true })).toBeCloseTo(Math.min(1, chance + LOCK_OR_REAR))
    })
  }

  it('a rear arc adds 20 points, and only from behind', () => {
    // A 5 × 5 map: the target in the middle facing north, the attacker below it facing north at it.
    const space = mapSpace({ width: 5, height: 5, hexes: {}, edges: {} }, mapProperties)
    const behind = { at: [17, 12] as [number, number], facing: [0, 0] as [number, number] }
    expect(hitChance('rivet-gun', 'cadmium', { space, ...behind })).toBeCloseTo(HIT_VS_CADMIUM['rivet-gun']! + LOCK_OR_REAR)
    const inFront = { at: [7, 12] as [number, number], facing: [3, 0] as [number, number] }
    expect(hitChance('rivet-gun', 'cadmium', { space, ...inFront })).toBeCloseTo(HIT_VS_CADMIUM['rivet-gun']!)
  })
})

describe('§10 Rolling', () => {
  const rng = seeded(10)
  for (const cell of rollingTable()) {
    it(`${cell.frame} at Flux ${cell.flux}, ${cell.overpull} over: Break check ${cell.breakCheck * 100}%`, () => {
      const n = 4000
      let checks = 0
      let dice = 0
      for (let i = 0; i < n; i++) {
        const r = activation(cell.frame, cell.flux, cell.overpull, rng)
        if (r.breakCheck) checks++
        dice += r.dice
      }
      // §10 rounds to whole percents; 4,000 activations are within 2 points of the truth almost always.
      expect(Math.abs(checks / n - cell.breakCheck)).toBeLessThanOrEqual(0.03)
      if (cell.dice !== undefined) expect(Math.abs(dice / n - cell.dice)).toBeLessThanOrEqual(0.1)
    })
  }
})

/**
 * The battles §10 states that the rules as written don't reproduce (VTTER-133, a recorded gap: see ADR 0014 and the
 * Fissionbreak open questions). These are held to the engine's own result from `npm run sim`, so a change shows.
 */
const KNOWN_GAPS: Record<string, number> = {
  '8 isotope vs 3 monolith': 0.98,
  'overpull 2': 0.56,
  'overpull 3': 0.53,
}

describe('§10 Points and Overpulling (sampled; npm run sim runs 10,000 each)', () => {
  const rng = seeded(20)
  const n = 200
  for (const row of battleTable()) {
    const name = `${row.first.length} ${row.first[0]} vs ${row.second.length} ${row.second[0]}`
    const gap = KNOWN_GAPS[name]
    it(`${name}: first Side wins ${gap === undefined ? `${row.wins * 100}%, as §10 says` : `${gap * 100}% (§10 says ${row.wins * 100}%)`}`, () => {
      const result = battles(n, [row.first, row.second], [1, 1], rng)
      // §10's policy isn't written down, so the engine is held to 10 points (sim.ts says what it chose).
      expect(Math.abs(result.wins - (gap ?? row.wins))).toBeLessThanOrEqual(0.1)
      if (gap === undefined) expect(Math.abs(result.rounds - row.rounds)).toBeLessThanOrEqual(1)
    }, 60_000)
  }
  for (const { overpull, wins } of OVERPULLING) {
    const gap = KNOWN_GAPS[`overpull ${overpull}`]
    it(`three Cadmium overpulling ${overpull} against three overpulling 1 win ${(gap ?? wins) * 100}%${gap === undefined ? '' : ` (§10 says ${wins * 100}%)`}`, () => {
      const cadmium = Array<string>(3).fill('cadmium')
      const result = battles(n, [cadmium, cadmium], [overpull, 1], rng)
      expect(Math.abs(result.wins - (gap ?? wins))).toBeLessThanOrEqual(0.1)
    }, 60_000)
  }
})
