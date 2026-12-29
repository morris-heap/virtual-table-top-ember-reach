// VTTER-333: the damage a roll's card adds up is the damage dealt, whatever weapon, chips, talents and conditions are in play.
// Fights are made up from a seed and run on the draft GameSet, and each sum is held to the Grit that was lost.

import { describe, expect, it } from 'vitest'
import draft from '../../../../tools/importer/drafts/emberreach.json'
import turns from '../../../../data/gamesets/emberreach/turns.json'
import { workOut, type Sum } from '../rollCard.ts'
import { act, newBattle, resume } from './battle.ts'
import { loadGameSet } from './load.ts'
import { openSpace } from './space.ts'
import type { Answer, BattleState, Value } from './types.ts'

type Obj = Record<string, unknown>
const definition = structuredClone(draft) as unknown as Obj
definition.notes = draft.notes.map(({ text }) => ({ text }))
for (const [key, value] of Object.entries(turns)) {
  if (key.startsWith('$') || key === 'tables') continue
  const mine = definition[key]
  definition[key] = mine && !Array.isArray(mine) && typeof mine === 'object' ? { ...(value as Obj), ...mine } : value
}
const engine = loadGameSet(definition)
const sides = turns.sides.fixed
const GRIT = 1000

function seeded(seed: number) {
  let s = seed
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
  }
}

/** One action in a made-up fight, with every question answered at random. */
function round(seed: number, action: 'attack' | 'volley' | 'foe-attack'): { state: BattleState; hurt: string } {
  const rng = seeded(seed)
  const some = <T,>(of: readonly T[]): T => of[Math.floor(rng() * of.length)]!
  const upTo = (n: number) => Math.floor(rng() * (n + 1))
  const state = newBattle(engine, [
    { id: 'hero', table: 'character', row: 'custom', side: sides[0]!, at: 0, facing: 0 },
    { id: 'foe', table: 'foe', row: some(['drift-raider', 'mistmimic', 'pocketwarden']), side: sides[1]!, at: 1, facing: 0 },
  ], sides)
  const [hero, foe] = state.entities as [BattleState['entities'][0], BattleState['entities'][0]]
  const bet = some(['', '', 'white', 'red'])
  const allIn = bet === '' && action === 'attack' ? upTo(2) : 0
  Object.assign(hero.values, {
    grit: GRIT, maxGrit: GRIT, ember: 6, maxEmber: 6, might: upTo(4), grace: upTo(4), melee: 2, ranged: 2, white: 3, blue: upTo(1),
    weapon: action === 'volley' ? 'bow' : some(['light', 'versatile', 'heavy', 'bow']), twoHanded: rng() < 0.3, emberkin: rng() < 0.5, searing: rng() < 0.5,
    talents: ['volley', ...['twin-fang', 'rolling-with-it', 'riposte'].filter(() => rng() < 0.5)], extraDice: upTo(1), bonusDice: 2 * upTo(1),
    ...(bet ? { bet, bettor: 'hero' } : {}), allInWhite: allIn,
  } satisfies Record<string, Value>)
  Object.assign(foe.values, { grit: GRIT, maxGrit: GRIT, defense: 8 + upTo(12), attackDc: 8 + upTo(10), actions: 1, redGambled: rng() < 0.2, damageBonus: upTo(2), counter: rng() < 0.7 ? 'Shake him' : '' })
  if (action === 'attack') for (const name of ['sulfur', 'called-shot', 'sparked', 'combo-hearts-q']) if (rng() < 0.25) hero.conditions.push({ name, carried: {} })
  const attacker = action === 'foe-attack' ? 'foe' : 'hero'
  const target = attacker === 'hero' ? 'foe' : 'hero'
  state.turn.active = attacker
  const answers: Answer[] = []
  let draws: number[] = []
  for (;;) {
    const out = act(engine, state, openSpace, { entity: attacker, action, ...(action === 'volley' ? { targets: [target] } : { target }) }, resume(rng, draws), answers)
    if (!out.pending) return { state: out.state, hurt: target }
    if (out.pending.kind !== 'option') throw new Error(`Asked ${JSON.stringify(out.pending)}`)
    draws = out.draws
    answers.push(some(out.pending.options))
  }
}

const sums = (state: BattleState): Sum[] => state.log.flatMap((l) => (l.kind === 'note' && l.sum ? [l.sum] : []))

describe('the damage on a roll\'s card adds up to the damage dealt', () => {
  it.each(['attack', 'volley', 'foe-attack'] as const)('%s', (action) => {
    const labels = new Set<string>()
    let hits = 0
    for (let seed = 1; seed <= 600; seed++) {
      const { state, hurt } = round(seed, action)
      const [sum] = sums(state).filter((s) => action !== 'foe-attack' || state.log.some((l) => l.kind === 'note' && l.sum === s && !l.text.startsWith('Riposte')))
      const lost = state.log.reduce((n, l) => (l.kind === 'change' && l.entity === hurt && l.property === 'grit' ? n + Number(l.from) - Number(l.to) : n), 0)
      if (!sum) { expect(lost, `seed ${seed}`).toBe(0); continue }
      hits++
      expect([workOut(sum.parts).total, sum.total], `seed ${seed}: ${JSON.stringify(sum)}`).toEqual([lost, lost])
      const said = state.log.flatMap((l) => (l.kind === 'note' ? /(\d+) damage (?:to|from)/.exec(l.text)?.[1] ?? [] : []))
      expect(said, `seed ${seed}`).toContain(String(lost))
      for (const p of sum.parts) if (p.label) labels.add(p.label)
    }
    expect(hits).toBeGreaterThan(100)
    // Every kind of part came up, so none goes untested.
    expect([...labels]).toEqual(expect.arrayContaining({
      attack: ['Strong success', 'Hearts', 'extra dice', 'bonus dice', 'Searing Faith', 'sulfur', 'Might', 'Grace', 'critical', 'all in', 'Glancing hit', 'Called Shot', 'Fog-bodied', 'Tough'],
      volley: ['Grace', 'bonus dice', 'critical', 'Glancing hit', 'Fog-bodied', 'Tough'],
      'foe-attack': ['bonus', 'critical', 'Glancing hit', 'Emberkin', 'Rolling with It'],
    }[action]))
  })
})
