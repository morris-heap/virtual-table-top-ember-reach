// Fissionbreak's Systems and Break check outcomes, run by the table engine from its GameSet (VTTER-133;
// rules/fissionbreak.md §4, §5, §7). Expected numbers come from data/fissionbreak.json.

import { describe, expect, it } from 'vitest'
import numbers from '../../../data/fissionbreak.json'
import { act, beginTurn, endTurn, newBattle, offers, read } from '../engine/gameset/battle.ts'
import { mapSpace, openSpace } from '../engine/gameset/space.ts'
import type { BattleState, Rng, Space, Value } from '../engine/gameset/types.ts'
import { fissionbreak, mapProperties } from './fissionbreak.ts'

const cadmium = numbers.frames.cadmium
const faces = (...rolls: [number, number][]): Rng => {
  let at = 0
  return () => {
    const [face, sides] = rolls[at++] ?? [1, 6]
    return (face - 0.5) / sides
  }
}

/** Frame a's activation under way with these values; b an enemy Cadmium beside it. */
function turn(values: Record<string, Value>, more: { at?: number; bAt?: number; c?: number } = {}): BattleState {
  const placed = [
    { id: 'a', table: 'frame', row: 'cadmium', side: 'red', at: more.at ?? 0, facing: 3 },
    { id: 'b', table: 'frame', row: 'cadmium', side: 'blue', at: more.bAt ?? 1, facing: 0 },
  ]
  if (more.c !== undefined) placed.push({ id: 'c', table: 'frame', row: 'monolith', side: 'blue', at: more.c, facing: 0 })
  const s = newBattle(fissionbreak, placed, ['red', 'blue'])
  s.entities[0]!.values = { ...s.entities[0]!.values, ...values }
  s.turn = { ...s.turn, round: 1, side: 'red', active: 'a' }
  return s
}
const value = (s: BattleState, id: string, p: string, space: Space = openSpace) => read(fissionbreak, s, space, id, p)

describe('the Systems', () => {
  it('Vent loses Flux, at most twice an activation', () => {
    let s = turn({ flux: 5, dice: [1, 1, 1] })
    s = act(fissionbreak, s, openSpace, { entity: 'a', action: 'vent', die: 0 }, faces()).state
    expect(value(s, 'a', 'flux')).toBe(5 - numbers.systems.vent.flux)
    s = act(fissionbreak, s, openSpace, { entity: 'a', action: 'vent', die: 0 }, faces()).state
    expect(offers(fissionbreak, s, openSpace, 'a').some((o) => o.action === 'vent')).toBe(numbers.systems.vent.limit > 2)
  })

  it('Brace adds Guard until the Frame\'s next activation, and needs a 3+', () => {
    let s = turn({ dice: [2, 3] })
    expect(offers(fissionbreak, s, openSpace, 'a').find((o) => o.action === 'brace')!.dice).toEqual([1])
    s = act(fissionbreak, s, openSpace, { entity: 'a', action: 'brace', die: 1 }, faces()).state
    expect(value(s, 'a', 'guard')).toBe(cadmium.guard + numbers.systems.brace.guard)
    s = endTurn(fissionbreak, s, openSpace, faces())
    expect(value(s, 'a', 'guard')).toBe(cadmium.guard + numbers.systems.brace.guard)
    s = beginTurn(fissionbreak, s, openSpace, 'b', faces(), [0]).state
    s = endTurn(fissionbreak, s, openSpace, faces())
    // Round 2: a's next activation ends the Brace.
    s = beginTurn(fissionbreak, s, openSpace, 'a', faces(), [0]).state
    expect(value(s, 'a', 'guard')).toBe(cadmium.guard)
  })

  it('Lock can\'t be taken twice before an attack, and the attack uses it up', () => {
    let s = turn({ dice: [2, 2, 2] })
    s = act(fissionbreak, s, openSpace, { entity: 'a', action: 'lock', die: 0 }, faces()).state
    expect(offers(fissionbreak, s, openSpace, 'a').some((o) => o.action === 'lock')).toBe(false)
    s = act(fissionbreak, s, openSpace, { entity: 'a', action: 'fire', row: 'rivet-gun', target: 'b', die: 0 }, faces([1, 10])).state
    expect(offers(fissionbreak, s, openSpace, 'a').some((o) => o.action === 'lock')).toBe(true)
  })

  it('Fire needs the weapon\'s Charge, and each weapon fires at most twice', () => {
    let s = turn({ dice: [2, 2, 2, 6] })
    const cutter = () => offers(fissionbreak, s, openSpace, 'a').find((o) => o.row === 'arc-cutter')
    expect(cutter()!.dice).toEqual([3])
    for (let k = 0; k < numbers.systems.fire.limit; k++) {
      s = act(fissionbreak, s, openSpace, { entity: 'a', action: 'fire', row: 'rivet-gun', target: 'b', die: 0 }, faces([1, 10])).state
    }
    expect(offers(fissionbreak, s, openSpace, 'a').some((o) => o.row === 'rivet-gun')).toBe(false)
    expect(cutter()).toBeDefined()
  })

  it('a hit deals Damage minus Armor, at least 1, and a Jolt adds Flux', () => {
    let s = turn({ dice: [6] })
    // d10 10 + Aim 2 = 12 vs Guard 7: beats it by 5, a Jolt.
    s = act(fissionbreak, s, openSpace, { entity: 'a', action: 'fire', row: 'rivet-gun', target: 'b', die: 0 }, faces([10, 10])).state
    expect(value(s, 'b', 'hull')).toBe(cadmium.hull - Math.max(1, numbers.weapons['rivet-gun'].damage - cadmium.armor))
    expect(value(s, 'b', 'flux')).toBe(numbers.attack.joltFlux)
  })
})

describe('Break checks', () => {
  /** Frame a pulls one Rod over from this Flux, rolling only 1s, then the Break check die shows `face`. */
  function pullOver(flux: number, face: number, more?: { c?: number }) {
    const s = turn({ flux }, { ...more, at: 0, bAt: 2 })
    s.turn.active = null
    const pull = cadmium.rods + 1
    return beginTurn(fissionbreak, s, more?.c !== undefined ? mapSpace({ width: 6, height: 6, hexes: {}, edges: {} }, mapProperties) : openSpace,
      'a', faces(...Array.from({ length: pull }, (): [number, number] => [1, 6]), [face, 6]), [pull]).state
  }

  it('a Scram sets Flux to 0, loses the dice, and skips the next activation', () => {
    let s = pullOver(cadmium.containment, 1)
    expect(s.entities[0]!.values.flux).toBe(0)
    expect(s.entities[0]!.values.dice).toEqual([])
    s = endTurn(fissionbreak, s, openSpace, faces())
    s = beginTurn(fissionbreak, s, openSpace, 'b', faces(), [0]).state
    s = endTurn(fissionbreak, s, openSpace, faces())
    s = beginTurn(fissionbreak, s, openSpace, 'a', faces([6, 6]), []).state
    // Nothing is rolled in the skipped activation.
    const skipped = s.log.slice(s.log.map((l) => l.kind).lastIndexOf('turn'))
    expect(skipped.filter((l) => l.kind === 'roll')).toEqual([])
    expect(s.entities[0]!.conditions).toEqual([])
  })

  it('a Breach takes Hull past Armor and sets Flux to half Containment, rounded down', () => {
    const s = pullOver(cadmium.containment, 4)
    expect(s.entities[0]!.values.hull).toBe(cadmium.hull - numbers.breakCheck.breachHull)
    expect(s.entities[0]!.values.flux).toBe(Math.floor(cadmium.containment / 2))
  })

  it('a Meltdown wrecks the Frame and damages Frames within range, Armor applying', () => {
    // A Monolith two hexes south of a (hex 12 on a 6-wide map), b farther off.
    const s = pullOver(cadmium.containment, 6, { c: 12 })
    expect(s.entities[0]!.inPlay).toBe(false)
    const monolith = numbers.frames.monolith
    expect(s.entities[2]!.values.hull).toBe(monolith.hull - Math.max(1, numbers.breakCheck.meltdownDamage - monolith.armor))
    expect(s.entities[1]!.values.hull).toBe(cadmium.hull - Math.max(1, numbers.breakCheck.meltdownDamage - cadmium.armor))
  })
})

describe('the round', () => {
  it('Cools every Frame by 1 Flux, and the lower-Flux Side goes first next round', () => {
    let s = turn({ flux: 3 })
    s.entities[1]!.values.flux = 1
    s.turn.active = null
    s = beginTurn(fissionbreak, s, openSpace, 'a', faces(), [0]).state
    s = endTurn(fissionbreak, s, openSpace, faces())
    s = beginTurn(fissionbreak, s, openSpace, 'b', faces(), [0]).state
    s = endTurn(fissionbreak, s, openSpace, faces())
    expect(s.turn.round).toBe(2)
    expect(value(s, 'a', 'flux')).toBe(3 - numbers.round.cool)
    expect(value(s, 'b', 'flux')).toBe(1 - numbers.round.cool)
    expect(s.turn.side).toBe('blue')
  })
})
