// The engine features VTTER-155 added, on a made-up GameSet: dice with named sides, a roll repeated `times`, options
// offered only while they hold, a step on the Entity a name holds, removing a row, actions at several targets, a limit
// per round, and a value set by hand.

import { describe, expect, it } from 'vitest'
import { act, newBattle, offers, setValue } from './battle.ts'
import { loadGameSet } from './load.ts'
import { openSpace } from './space.ts'
import type { BattleState, Rng } from './types.ts'

const file = {
  gameSet: 'kites', version: '0.1.0', notes: [{ text: 'A made-up game.' }], playedFrom: ['scenario'], gm: 'none',
  sides: { fixed: ['red', 'blue'] }, turnOrder: 'alternate-entities', movement: 'hex', dice: 'device',
  properties: { jar: { type: 'int', min: 0, default: 7 }, weather: { type: 'string', options: ['calm', 'gale'], default: 'calm' } },
  tables: {
    marks: { properties: { colour: { type: 'string' } }, rows: {} },
    names: { properties: { name: { type: 'string' } }, rows: { loop: { name: 'loop' }, dive: { name: 'dive' } } },
    flyer: {
      object: 'entity', removedWhen: 'score < 0 or count(marks) > 99',
      properties: {
        side: { type: 'string', live: true },
        score: { type: 'int', default: 0, live: true },
        rivalId: { type: 'string', default: '', live: true },
        tricks: { type: 'table', table: 'names', default: [], live: true },
        marks: { type: 'table', table: 'marks', default: [], live: true },
        green: { type: 'int', default: 0, live: true },
        gold: { type: 'int', default: 1, live: true },
      },
      rows: { one: { tricks: ['loop'] } },
    },
  },
  actions: {
    draw: { grantedBy: 'basic', steps: [
      { do: 'roll', dice: 'd{jar}', as: 'r' },
      { do: 'roll', dice: 'd6', as: 'many', times: 3 },
      { do: 'set', property: 'score', value: 'r * 100 + many + jar' },
    ] },
    pick: { grantedBy: 'basic', steps: [
      { do: 'ask', who: 'player', as: 'c', options: ['green', 'gold'], offer: { green: 'green > 0', gold: 'gold > 0' } },
      { do: 'set', property: 'score', value: "if(c == 'gold', 2, 1)" },
    ] },
    loop: { grantedBy: 'basic', when: "count(tricks, 'loop') > 0", limit: { count: 1, per: 'round' }, steps: [{ do: 'note', text: 'Loop.' }] },
    dive: { grantedBy: 'basic', when: "count(tricks, 'dive') > 0", steps: [{ do: 'note', text: 'Dive.' }] },
    mark: { grantedBy: 'basic', steps: [
      { do: 'add', property: 'marks', row: { colour: "'red'" } },
      { do: 'add', property: 'marks', row: { colour: "'blue'" } },
      { do: 'remove', property: 'marks', row: { colour: "'red'" } },
    ] },
    tag: { grantedBy: 'basic', when: 'self.side != target.side', steps: [{ do: 'set', target: 'target', property: 'rivalId', value: 'actor' }] },
    answer: { grantedBy: 'basic', when: "rivalId != ''", steps: [{ do: 'add', target: '@rivalId', property: 'score', value: 5 }] },
    gust: {
      grantedBy: 'basic', when: 'self.side != target.side', many: { before: 'pay', then: 'tally' },
      steps: [{ do: 'add', target: 'target', property: 'score', value: 'game.jar' }],
    },
  },
  effects: {
    pay: [{ do: 'add', property: 'game.jar', value: -1 }],
    tally: [{ do: 'set', property: 'score', value: 'amount' }],
  },
}

const engine = loadGameSet(file)

const start = (): BattleState => {
  const state = newBattle(engine, [['a', 'red'], ['b', 'blue'], ['c', 'blue']]
    .map(([id, side], at) => ({ id: id!, table: 'flyer', row: 'one', side: side!, at, facing: 0 })), ['red', 'blue'])
  state.turn.active = 'a'
  return state
}
const top: Rng = () => 0.99
const of = (state: BattleState, id: string) => state.entities.find((e) => e.id === id)!.values
const take = (state: BattleState, action: string, more: { target?: string; targets?: string[] } = {}, rng: Rng = top) =>
  act(engine, state, openSpace, { entity: 'a', action, ...more }, rng)
const offered = (state: BattleState) => offers(engine, state, openSpace, 'a').map((o) => o.action)

describe('the table engine', () => {
  it('rolls a die with as many sides as a value holds, and repeats a roll', () => {
    // 7 from d7, then three sixes, then the 7 again.
    expect(of(take(start(), 'draw').state, 'a').score).toBe(700 + 18 + 7)
  })

  it('asks only among the options that hold, and not at all when one is left', () => {
    expect(of(take(start(), 'pick').state, 'a').score).toBe(2)
    const both = setValue(engine, start(), openSpace, 'a', 'green', 1, top).state
    expect(take(both, 'pick').pending).toMatchObject({ kind: 'option', options: ['green', 'gold'] })
    const none = setValue(engine, start(), openSpace, 'a', 'gold', 0, top).state
    expect(() => take(none, 'pick')).toThrow('nothing to choose')
  })

  it('counts a value in a list of row ids, and limits an action per round', () => {
    expect(offered(start())).toContain('loop')
    expect(offered(start())).not.toContain('dive')
    const after = take(start(), 'loop').state
    expect(offered(after)).not.toContain('loop')
  })

  it('removes the first row that matches', () => {
    expect(of(take(start(), 'mark').state, 'a').marks).toEqual([{ colour: 'blue' }])
  })

  it('reaches the Entity a name holds', () => {
    const tagged = take(start(), 'tag', { target: 'b' }).state
    expect(of(tagged, 'b').rivalId).toBe('a')
    tagged.turn.active = 'b'
    const answered = act(engine, tagged, openSpace, { entity: 'b', action: 'answer' }, top).state
    expect(of(answered, 'a').score).toBe(5)
  })

  it('runs an action once for each target, paying once, then tallies them', () => {
    const state = take(start(), 'gust', { targets: ['b', 'c'] }).state
    expect([of(state, 'b').score, of(state, 'c').score, of(state, 'a').score, state.game.jar]).toEqual([6, 6, 2, 6])
    expect(() => take(start(), 'gust', { targets: [] })).toThrow('out of reach')
    expect(() => take(start(), 'gust', { targets: ['b', 'b'] })).toThrow('out of reach')
    expect(() => take(start(), 'gust', { targets: ['a'] })).toThrow('out of reach')
  })

  it('sets a game value by hand, within its options', () => {
    expect(setValue(engine, start(), openSpace, null, 'weather', 'gale', top).state.game.weather).toBe('gale')
    expect(() => setValue(engine, start(), openSpace, null, 'weather', 'hail', top)).toThrow('one of')
    expect(() => setValue(engine, start(), openSpace, null, 'wind', 1, top)).toThrow('No game Property')
  })

  it('refuses an offer that names no option, and a many that starts no effect', () => {
    const bad = structuredClone(file) as unknown as { actions: Record<string, { steps?: Record<string, unknown>[]; many?: unknown }> }
    bad.actions.pick!.steps![0]!.offer = { silver: 'true' }
    bad.actions.gust!.many = { before: 'nothing' }
    expect(() => loadGameSet(bad)).toThrow(/silver[\s\S]*nothing|nothing[\s\S]*silver/)
  })
})
