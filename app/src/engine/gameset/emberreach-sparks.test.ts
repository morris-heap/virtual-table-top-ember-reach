// VTTER-186: a character's Spark in a fight, and Threadweave's effects as rules/sparks.md writes them. Each runs on the draft
// GameSet with chosen dice; stage and Ember numbers come from the GameSet's sparks.json.
import { describe, expect, it } from 'vitest'
import { parseSheet } from '../../../../api/src/sheet.ts'
import combat from '../../../../data/gamesets/emberreach/combat.json'
import fights from '../../../../data/gamesets/fights.json'
import data from '../../../../data/gamesets/emberreach/sparks.json'
import turns from '../../../../data/gamesets/emberreach/turns.json'
import draft from '../../../../tools/importer/drafts/emberreach.json'
import { act, newBattle, offers, read } from './battle.ts'
import { characterRow, loadFightRules } from './fight.ts'
import { loadGameSet } from './load.ts'
import { Run } from './run.ts'
import { openSpace } from './space.ts'
import type { Answer, BattleState, LogEntry, Rng, Value } from './types.ts'

type Obj = Record<string, unknown>
type Values = Record<string, Value>
type Dice = [number, number][]

function definition(): Obj {
  const out = structuredClone(draft) as unknown as Obj
  out.notes = draft.notes.map(({ text }) => ({ text }))
  for (const [key, value] of Object.entries(turns)) {
    if (key.startsWith('$') || key === 'tables') continue
    const mine = out[key]
    out[key] = mine && !Array.isArray(mine) && typeof mine === 'object' ? { ...(value as Obj), ...mine } : value
  }
  return out
}
const engine = loadGameSet(definition())
const sides = turns.sides.fixed
const DEFENSE = draft.tables.foe.rows['drift-raider'].defense
const GRACE = 3
const weave = data.sparks.find(s => s.name === 'Threadweave')!
const stage = (id: string) => data.stages.find(s => s.id === id)!.test
const [KINDLED, BURNING, IGNITED] = ['kindled', 'burning', 'ignited'].map(stage) as [number, number, number]
const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
const ember = (name: string) => Number(/(\d+) Ember/.exec(weave.techniques.find(t => t.name === name)!.cost)![1])

/** Dice in the order they are rolled, each as [what it shows, its sides]. */
function faces(...rolls: Dice): Rng & { left: () => number } {
  const queue = [...rolls]
  return Object.assign(() => {
    const next = queue.shift()
    if (!next) throw new Error('More dice were rolled than expected')
    return (next[0] - 0.5) / next[1]
  }, { left: () => queue.length })
}

function fight(hero: Values = {}, foes: Values[] = [{}, {}], ally: Values = {}): BattleState {
  const state = newBattle(engine, [
    { id: 'hero', table: 'character', row: 'custom', side: sides[0]!, at: 0, facing: 0 },
    { id: 'ally', table: 'character', row: 'custom', side: sides[0]!, at: 1, facing: 0 },
    ...foes.map((_, i) => ({ id: `foe${i + 1}`, table: 'foe', row: 'drift-raider', side: sides[1]!, at: i + 2, facing: 0 })),
  ], sides)
  Object.assign(of(state, 'hero').values, { grit: 30, maxGrit: 30, ember: 6, maxEmber: 6, grace: GRACE, ranged: 2, spark: 'threadweave', sparkStage: BURNING }, hero)
  Object.assign(of(state, 'ally').values, { grit: 10, maxGrit: 30 }, ally)
  foes.forEach((f, i) => Object.assign(of(state, `foe${i + 1}`).values, { grit: 40 }, f))
  state.turn.active = 'hero'
  return state
}
const of = (state: BattleState, id: string) => state.entities.find(e => e.id === id)!
const value = (state: BattleState, id: string, name: string) => read(engine, state, openSpace, id, name)
const has = (state: BattleState, id: string, name: string) => of(state, id).conditions.some(c => c.name === name)
const put = (state: BattleState, id: string, name: string) => { of(state, id).conditions.push({ name, carried: {} }); return state }
const offered = (state: BattleState) => offers(engine, state, openSpace, 'hero').map(o => o.action)
const notes = (state: BattleState) => state.log.filter((l): l is Extract<LogEntry, { kind: 'note' }> => l.kind === 'note' && l.text !== '').map(l => l.text)
function take(state: BattleState, action: string, more: { target?: string; targets?: string[]; dice?: Dice; answers?: Answer[] } = {}): BattleState {
  const rng = faces(...more.dice ?? [])
  const out = act(engine, state, openSpace, { entity: 'hero', action, target: more.target, targets: more.targets }, rng, more.answers)
  if (out.pending) throw new Error(`Asked ${JSON.stringify(out.pending)}`)
  expect(rng.left(), 'dice left over').toBe(0)
  return out.state
}
function emit(state: BattleState, event: string, id: string): BattleState {
  const run = new Run(engine, state, openSpace, faces())
  run.emit(event, run.entity(id))
  run.settle()
  return run.state
}
/** The d20 that comes to exactly this many over a DC, for a Spark Test at a stage. */
const d20 = (dc: number, over: number, at = BURNING): [number, number] => [dc + over - GRACE - at, 20]

describe('a character’s Spark from their sheet', () => {
  const rules = loadFightRules(fights.gameSets.emberreach)
  const row = (more: object) => characterRow(rules, { sheet: parseSheet({ name: 'Wren', ...more }) as unknown as Obj, maxima: {}, live: {} }).row

  it.each(data.stages)('comes in at $name', ({ id, test }) => {
    expect(row({ spark: weave.name, sparkStage: id })).toMatchObject({ spark: 'threadweave', sparkStage: test })
  })

  it('is none for a sheet without one, which offers no Spark attack', () => {
    expect(row({})).toMatchObject({ spark: '' })
    expect(offered(fight({ spark: '' }))).not.toContain('spark-attack')
    expect(offered(fight({ spark: 'gnaw' }))).toContain('spark-attack')
  })
})

describe('Threadweave', () => {
  const tricks = weave.tricks.map(t => slug(t.name))
  const techniques = weave.techniques.map(t => slug(t.name))
  const feats = weave.feat.options.map(t => slug(t.name))
  const mine = (state: BattleState) => offered(state).filter(a => [...tricks, ...techniques, ...feats].includes(a)).sort()

  it('has every Trick, Technique and Feat, at the stage that unlocks it, for nobody else', () => {
    const chips = { white: 3 }
    expect(mine(fight({ ...chips, sparkStage: KINDLED }))).toEqual([...tricks].sort())
    expect(mine(fight(chips))).toEqual([...tricks, ...techniques].sort())
    expect(mine(fight({ ...chips, sparkStage: IGNITED }))).toEqual([...tricks, ...techniques, ...feats].sort())
    expect(mine(fight({ ...chips, sparkStage: IGNITED, spark: 'gnaw' }))).toEqual([])
  })

  it('spends the turn the catalogue says', () => {
    const slots: Record<string, string> = { Action: 'actions', Fast: 'fast', Reaction: 'reactions' }
    const actions = draft.actions as unknown as Record<string, { cost: { pay: Record<string, number> } }>
    for (const e of [...weave.tricks, ...weave.techniques]) {
      expect(actions[slug(e.name)]!.cost.pay, e.name).toEqual({ [slots[e.cost.split(' · ')[0]!]!]: 1 })
    }
    for (const id of feats) expect(actions[id]!.cost.pay).toEqual({ actions: 1 })
  })

  it.each(['countered', 'aflame'])('loses its Tricks and Techniques while %s, and keeps the Feat', (condition) => {
    expect(mine(put(fight({ white: 3, sparkStage: IGNITED }), 'hero', condition))).toEqual([...feats].sort())
  })

  it('Tripline: Prone on a hit, nothing on a Glancing hit or a miss', () => {
    const trip = (over: number) => take(fight({ sparkStage: KINDLED }), 'tripline', { target: 'foe1', dice: [d20(DEFENSE, over, KINDLED)] })
    expect(has(trip(0), 'foe1', 'prone')).toBe(true)
    expect(has(trip(-1), 'foe1', 'prone')).toBe(false)
    expect(notes(trip(-1))).toEqual(['A Glancing hit: its on-hit effect doesn\'t happen.'])
    expect(has(trip(-4), 'foe1', 'prone')).toBe(false)
  })

  it('adds Proficiency to a Spark Test', () => {
    const trip = (level: number) => has(take(fight({ level }), 'tripline', { target: 'foe1', dice: [d20(DEFENSE, -data.proficiency.bonus)] }), 'foe1', 'prone')
    expect(trip(data.proficiency.level - 1)).toBe(false)
    expect(trip(data.proficiency.level)).toBe(true)
  })

  it('takes a Wound in Grace as a Peril', () => {
    const state = take(fight({ wounds: [{ attribute: 'grace' }] as unknown as Value }), 'tripline', { target: 'foe1', dice: [d20(DEFENSE, 0), [1, 4]] })
    expect(has(state, 'foe1', 'prone')).toBe(false)
  })

  it('Lifeline: an ally who fell is on their feet, for your Reaction', () => {
    const state = take(put(fight(), 'ally', 'prone'), 'lifeline', { target: 'ally' })
    expect([has(state, 'ally', 'prone'), value(state, 'hero', 'reactions')]).toEqual([false, 0])
  })

  it('Bind: against Resolve, or Defense when the foe has none, and says how to escape', () => {
    const bind = (resolve: number, dc: number) => take(fight({}, [{ resolve }]), 'bind', { target: 'foe1', dice: [d20(dc, 0)] })
    for (const state of [bind(DEFENSE + 2, DEFENSE + 2), bind(0, DEFENSE)]) {
      expect(has(state, 'foe1', 'grabbed')).toBe(true)
      expect(value(state, 'hero', 'ember')).toBe(6 - ember('Bind'))
      expect(notes(state)[0]).toContain(`escape DC ${10 + GRACE + BURNING}`)
    }
  })

  it('Gutters: a Technique without the Ember costs a Wound for each point', () => {
    const state = take(fight({ ember: 0 }), 'web-line', { dice: [[1, 6]] })
    expect((value(state, 'hero', 'wounds') as unknown as unknown[]).length).toBe(ember('Web Line'))
  })

  it('Stitch: heals an ally 2d6 + Grace', () => {
    const state = take(fight(), 'stitch', { target: 'ally', dice: [[4, 6], [5, 6]] })
    expect([value(state, 'ally', 'grit'), value(state, 'hero', 'ember'), value(state, 'hero', 'fast')]).toEqual([10 + 9 + GRACE, 6 - ember('Stitch'), 0])
  })

  it('Snare Net: one roll against every foe’s own Defense, Rooted to the end of its next turn', () => {
    const state = take(fight({}, [{}, { defense: DEFENSE + 1 }]), 'snare-net', { targets: ['foe1', 'foe2'], dice: [d20(DEFENSE, 0)] })
    expect([has(state, 'foe1', 'rooted'), has(state, 'foe2', 'rooted')]).toEqual([true, false])
    expect(value(state, 'hero', 'ember')).toBe(6 - ember('Snare Net'))
    expect(has(emit(state, 'end-of-turn', 'foe1'), 'foe1', 'rooted')).toBe(false)
  })

  it('Snare Net: a Strong success Stokes one chip, and a Natural 1 feeds Dread one', () => {
    const net = (dice: Dice) => take(fight({}, [{}, {}]), 'snare-net', { targets: ['foe1', 'foe2'], dice })
    expect(value(net([d20(DEFENSE, 5)]), 'hero', 'white')).toBe(1)
    const flop = net([[1, 20]])
    expect([flop.game.potWhite, has(flop, 'foe1', 'rooted')]).toEqual([1, false])
  })

  it('Puppet Strings: says where it goes on a hit', () => {
    const state = take(fight({}, [{ resolve: DEFENSE }]), 'puppet-strings', { target: 'foe1', dice: [d20(DEFENSE, 0)] })
    expect(notes(state)[0]).toContain('move the foe 1 zone')
    expect(value(state, 'hero', 'ember')).toBe(6 - ember('Puppet Strings'))
  })

  it('a Feat costs 3 chips, and only one works each scene', () => {
    const state = take(fight({ sparkStage: IGNITED, white: 1, red: 1, blue: 1, actions: 2 }), 'mend', { answers: ['blue'] })
    expect([value(state, 'hero', 'white'), value(state, 'hero', 'red'), value(state, 'hero', 'blue')]).toEqual([1, 1, 0])
    expect(mine(state).filter(a => feats.includes(a))).toEqual([])
  })

  it('Bind the Ember: a miss Roots the foe, a hit doesn’t', () => {
    const bind = (over: number) => take(fight({ sparkStage: IGNITED, blue: 1 }), 'bind-the-ember', { target: 'foe1', dice: [d20(DEFENSE, over, IGNITED), [1, 4]], answers: ['blue'] })
    expect(has(bind(1), 'foe1', 'rooted')).toBe(false)
    expect(has(bind(-4), 'foe1', 'rooted')).toBe(true)
  })

  describe('Numbness', () => {
    const numb = (state: BattleState) => value(state, 'hero', 'numbness')

    it('lasts to the end of your next turn, and stacks', () => {
      let state = take(fight({ fast: 2 }), 'web-line')
      expect(numb(state)).toBe(1)
      state = take(state, 'web-line')
      expect(numb(state)).toBe(2)
      state = emit(state, 'end-of-turn', 'hero')
      expect(numb(state)).toBe(2)
      expect(numb(emit(state, 'end-of-turn', 'hero'))).toBe(0)
    })

    it('lasts the scene after a Feat, and no Trick causes it', () => {
      let state = take(fight({ sparkStage: IGNITED, blue: 1 }), 'seam', { answers: ['blue'] })
      for (let i = 0; i < 3; i++) state = emit(state, 'end-of-turn', 'hero')
      expect(numb(state)).toBe(1)
      expect(numb(take(fight(), 'tug'))).toBe(0)
    })

    it('is a Peril on a Ranged attack and Volley, not on a Melee one', () => {
      const shoot = (weapon: string, action: string, dice: Dice) => {
        const state = take(fight({ weapon, talents: ['volley'], actions: 1 }), 'web-line')
        return take(state, action, action === 'volley' ? { targets: ['foe1'], dice } : { target: 'foe1', dice })
      }
      const miss: [number, number] = [2, 20]
      shoot('bow', 'attack', [miss, [1, 4]])
      shoot('bow', 'volley', [miss, [1, 4]])
      shoot('light', 'attack', [miss])
    })
  })

  it('has a range for everything it aims', () => {
    const aims = combat.aims.actions as Record<string, unknown>
    for (const id of [...tricks, ...techniques, ...feats]) {
      if ((draft.actions as unknown as Record<string, { when: string }>)[id]!.when.includes('target.side')) expect(aims[id], id).toBeDefined()
    }
  })
})
