// VTTER-371: a Boss is Tough. It takes half damage from every source until someone uses its counter, and only an all in gets
// past that (core rules §6.12). Each source is run twice with the same dice, on a Tough Boss and on one whose counter was used.

import { describe, expect, it } from 'vitest'
import draft from '../../../../tools/importer/drafts/emberreach.json'
import turns from '../../../../data/gamesets/emberreach/turns.json'
import library from '../../../../data/gamesets/emberreach/library.json'
import bestiary from '../../../../data/bestiary.json'
import { workOut } from '../rollCard.ts'
import { act, newBattle, offers, read, resume } from './battle.ts'
import { loadGameSet } from './load.ts'
import { Run } from './run.ts'
import { openSpace } from './space.ts'
import type { Answer, BattleState, Rng, Value } from './types.ts'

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

interface Setup { hero?: Record<string, Value>; heroHas?: string[]; foe?: Record<string, Value>; foeHas?: string[]; game?: Record<string, Value>; active?: string }
function fight({ hero = {}, heroHas = [], foe = {}, foeHas = [], game = {}, active = 'hero' }: Setup = {}): BattleState {
  const state = newBattle(engine, [
    { id: 'hero', table: 'character', row: 'custom', side: sides[0]!, at: 0, facing: 0 },
    { id: 'foe', table: 'foe', row: 'pocketwarden', side: sides[1]!, at: 1, facing: 0 },
  ], sides)
  const [h, f] = state.entities as [BattleState['entities'][0], BattleState['entities'][0]]
  Object.assign(h.values, { grit: GRIT, maxGrit: GRIT, ember: 6, maxEmber: 6, might: 4, grace: 4, melee: 2, ranged: 2, casting: 'lore', lore: 4, spirit: 4, spellcraft: 2, white: 3, ...hero })
  Object.assign(f.values, { grit: GRIT, maxGrit: GRIT, counter: 'Upend him', counterKnown: true, ...foe })
  h.conditions = heroHas.map((name) => ({ name, carried: {} }))
  f.conditions = foeHas.map((name) => ({ name, carried: {} }))
  Object.assign(state.game, game)
  state.turn.active = active
  return state
}
/** A d20 that shows `d20`, then dice in the upper half, so halving never hides in a 1. */
const dice = (d20: number): Rng => {
  let first = true
  let n = 0
  return () => {
    if (first) { first = false; return (d20 - 0.5) / 20 }
    return 0.55 + ((n++ * 7) % 5) * 0.08
  }
}
/** Takes an action, with every question answered by its first option. */
function take(state: BattleState, id: string, action: string, target: string, d20 = 15): BattleState {
  const def = (draft.actions as Record<string, { many?: unknown }>)[action]!
  const answers: Answer[] = []
  let draws: number[] = []
  const rng = dice(d20)
  for (;;) {
    const out = act(engine, state, openSpace, { entity: id, action, ...(def.many ? { targets: [target] } : { target }) }, resume(rng, draws), answers)
    if (!out.pending) return out.state
    if (out.pending.kind !== 'option') throw new Error(`Asked ${JSON.stringify(out.pending)}`)
    draws = out.draws
    answers.push(out.pending.options[0]!)
  }
}
const value = (state: BattleState, name: string) => read(engine, state, openSpace, 'foe', name)
const lost = (state: BattleState) => GRIT - Number(value(state, 'grit'))
const offered = (state: BattleState, id: string) => offers(engine, state, openSpace, id).map((o) => o.action)
const turnStart = (state: BattleState) => {
  const run = new Run(engine, state, openSpace, dice(10))
  run.emit('start-of-turn', run.entity('foe'))
  run.settle()
  return run.state
}

type Source = [name: string, setup: Setup, go: (state: BattleState) => BattleState]
const hits = (action: string, d20 = 15) => (state: BattleState) => take(state, 'hero', action, 'foe', d20)
const sources: Source[] = [
  ['an attack', {}, hits('attack')],
  ['a critical', {}, hits('attack', 20)],
  ['a red chip gambled on an attack', { hero: { bet: 'red', bettor: 'hero' } }, hits('attack')],
  ['Volley', { hero: { talents: ['volley'], weapon: 'bow' } }, hits('volley')],
  ['a spell', { hero: { spells: ['ember-bolt'] } }, hits('ember-bolt')],
  ['a spell on an area', { hero: { spells: ['reach-lance'] } }, hits('reach-lance')],
  ['a Spark Technique', { hero: { spark: 'shrimpfist', sparkStage: 2 } }, hits('pistol-strike')],
  ['Devour', { hero: { spark: 'gnaw', sparkStage: 3 } }, hits('devour')],
  ['Suplex', { hero: { talents: ['suplex'] }, foeHas: ['grabbed'] }, hits('suplex')],
  ['a Riposte', { hero: { talents: ['riposte'] }, active: 'foe' }, (state) => take(state, 'foe', 'foe-attack', 'hero', 20)],
  ['fire', { foeHas: ['aflame'] }, turnStart],
  ['the heart', { game: { heartOut: true } }, hits('heart-strike')],
]

describe('a Tough Boss', () => {
  it.each(sources)('takes half from %s, rounded down, and all of it once its counter is used', (_name, setup, go) => {
    const used = lost(go(fight({ ...setup, foe: { ...setup.foe, counterUsed: true } })))
    const tough = go(fight(setup))
    expect(used).toBeGreaterThan(1)
    expect(lost(tough)).toBe(Math.floor(used / 2))
    // What the table reads is what was lost, and it says why.
    for (const sum of tough.log.flatMap((l) => (l.kind === 'note' && l.sum?.name === 'Damage' ? [l.sum] : []))) {
      expect([sum.total, workOut(sum.parts).total]).toEqual([lost(tough), lost(tough)])
      expect(sum.parts.map((p) => p.label)).toContain('Tough')
    }
  })

  it('has a source here for every rule that takes a foe\'s Grit', () => {
    // A new one must halve too: add it to `sources`. These two only lower a character's Grit, or are handed what is dealt.
    const handed = ['crack', 'volley-hit']
    const takes = (rule: unknown) => /"effect":"harm"|"target":"target","property":"grit","value":"max\(0/.test(JSON.stringify(rule))
    const rules = [...Object.entries(draft.effects as Obj), ...Object.entries(draft.actions as Obj)].filter(([id, rule]) => takes(rule) && !handed.includes(id))
    expect(rules.map(([id]) => id).sort()).toEqual(['attack', 'devour-bite', 'dodge', 'foe-turn-start', 'heart-strike', 'spark-harm', 'spell-damage', 'suplex'].sort())
    for (const [id, rule] of rules) expect(JSON.stringify(rule), id).toMatch(/\btough\b/)
  })

  it('takes everything from an all in, and says nothing of being Tough', () => {
    const allIn = (used: boolean) => take(fight({ hero: { allInWhite: 3 }, foe: { counterUsed: used } }), 'hero', 'attack', 'foe')
    expect(lost(allIn(false))).toBe(lost(allIn(true)))
    expect(JSON.stringify(allIn(false).log.flatMap((l) => (l.kind === 'note' && l.sum ? l.sum.parts.map((p) => p.label) : [])))).not.toContain('Tough')
  })

  it('stays Tough while its counter is only known, or only half done', () => {
    expect(value(fight(), 'tough')).toBe(true)
    expect(value(take(fight(), 'hero', 'upend', 'foe'), 'tough')).toBe(true)
  })

  it('stops for the rest of the fight once he is shaken', () => {
    let state = take(fight({ foeHas: ['prone'] }), 'hero', 'shake', 'foe')
    expect(value(state, 'tough')).toBe(false)
    state = turnStart(state)
    expect(value(state, 'tough')).toBe(false)
  })

  it('lets the GM say the counter was used, once', () => {
    const state = fight({ active: 'foe' })
    expect(offered(state, 'hero')).not.toContain('use-counter')
    const out = act(engine, state, openSpace, { entity: 'foe', action: 'use-counter' }, dice(10))
    if (out.pending) throw new Error('Asked')
    expect([value(out.state, 'tough'), offered(out.state, 'foe').includes('use-counter')]).toEqual([false, false])
  })

  it('is nobody but a Boss with a counter', () => {
    expect(value(fight({ foe: { boss: false } }), 'tough')).toBe(false)
    expect(value(fight({ foe: { counter: '' } }), 'tough')).toBe(false)
  })
})

describe('a Boss\'s Grit', () => {
  const row = draft.tables.foe.rows.pocketwarden
  const size = (state: BattleState, action: string) => {
    const out = act(engine, state, openSpace, { entity: 'foe', action }, dice(10))
    if (out.pending) throw new Error('Asked')
    return out.state
  }

  it('is sized by the GM for one more character or one fewer, until he is hurt', () => {
    const fresh = fight({ active: 'foe', foe: { grit: row.grit, maxGrit: row.maxGrit } })
    const each = row.maxGrit / 4
    expect([value(size(fresh, 'size-up'), 'grit'), value(size(fresh, 'size-up'), 'maxGrit')]).toEqual([5 * each, 5 * each])
    expect(value(size(fresh, 'size-down'), 'maxGrit')).toBe(3 * each)
    expect(value(size(size(fresh, 'size-up'), 'size-down'), 'maxGrit')).toBe(row.maxGrit)
    expect(offered(fresh, 'hero').filter((a) => a.startsWith('size-'))).toEqual([])
    expect(offered(fight({ active: 'foe', foe: { grit: 100 } }), 'foe').filter((a) => a.startsWith('size-'))).toEqual([])
  })

  it('has a counter written for every Boss of the bestiary, so each is Tough', () => {
    const adds = library.enemies.adds as Record<string, { counter: string }>
    for (const boss of bestiary.enemies.filter((e) => e.tier === 'boss')) expect(adds[boss.id]?.counter, boss.id).toContain('Tough')
  })
})
