// The engine features VTTER-134 added, on a made-up GameSet (VTTER-155): a row added to a table Property, count() by
// column, and a roll whose dice a name holds.

import { describe, expect, it } from 'vitest'
import { act, endLimit, newBattle, offers, setCondition } from './battle.ts'
import { loadGameSet } from './load.ts'
import { openSpace } from './space.ts'

const engine = loadGameSet({
  gameSet: 'marbles', version: '0.1.0', notes: [{ text: 'A made-up game.' }], playedFrom: ['scenario'], gm: 'none',
  sides: { fixed: ['red', 'blue'] }, turnOrder: 'alternate-entities', movement: 'hex', dice: 'device',
  tables: {
    bags: { properties: { dice: { type: 'dice' } }, rows: { big: { dice: '2d10' } } },
    marks: { properties: { colour: { type: 'string' } }, rows: {} },
    player: {
      object: 'entity',
      removedWhen: 'score < 0',
      properties: {
        side: { type: 'string', live: true },
        bag: { type: 'reference', table: 'bags', default: 'big' },
        marks: { type: 'table', table: 'marks', default: [], live: true },
        score: { type: 'int', default: 0, live: true },
        breath: { type: 'int', min: 0, default: 3, live: true },
        resting: { type: 'boolean', default: false, live: true },
        reds: { type: 'formula', value: "count(marks, 'colour', 'red')" },
      },
      rows: { one: {} },
    },
  },
  conditions: {
    jinxed: {},
  },
  handlers: [{ on: 'changed:jinxed', when: 'has(jinxed)', apply: [{ do: 'add', property: 'score', value: 1 }] }],
  actions: {
    hum: {
      grantedBy: 'basic',
      when: 'not has(jinxed)',
      cost: { pay: { breath: 2 } },
      steps: [{ do: 'note', text: 'Hum a tune.' }],
    },
    parade: {
      grantedBy: 'basic',
      when: 'lowest(if(resting, 9, breath)) >= 2',
      steps: [{ do: 'set', property: 'score', value: 'lowest(breath)' }],
    },
    shake: {
      grantedBy: 'basic',
      steps: [
        { do: 'roll', dice: 'bag.dice', as: 'r' },
        { do: 'set', as: 'small', value: "'d4'" },
        { do: 'roll', dice: 'small', as: 's' },
        { do: 'add', property: 'marks', row: { colour: "if(r > 10, 'red', 'blue')" } },
        { do: 'set', property: 'score', value: 'reds * 100 + r + s' },
      ],
    },
  },
})

const start = () => {
  const state = newBattle(engine, ['red', 'blue'].map((side, at) => ({ id: side, table: 'player', row: 'one', side, at, facing: 0 })), ['red', 'blue'])
  state.turn.active = 'red'
  return state
}

describe('the table engine', () => {
  it('rolls dice a name holds, adds rows, and counts them by column', () => {
    // 0.99 rolls the highest face: 10 and 10 from the bag, then 4.
    const once = act(engine, start(), openSpace, { entity: 'red', action: 'shake' }, () => 0.99).state
    expect(once.entities[0]!.values).toMatchObject({ marks: [{ colour: 'red' }], score: 124 })
    const twice = act(engine, once, openSpace, { entity: 'red', action: 'shake' }, () => 0).state
    expect(twice.entities[0]!.values).toMatchObject({ marks: [{ colour: 'red' }, { colour: 'blue' }], score: 103 })
  })
})

describe('the least on a Side: lowest()', () => {
  // Two reds and a blue. The blue never counts for the reds.
  const side = (red: object, blue: object = {}) => {
    const state = newBattle(engine, [['a', 'red'], ['b', 'red'], ['c', 'blue']].map(([id, side], at) => ({ id: id!, table: 'player', row: 'one', side: side!, at, facing: 0 })), ['red', 'blue'])
    Object.assign(state.entities[1]!.values, red)
    Object.assign(state.entities[2]!.values, blue)
    state.turn.active = 'a'
    return state
  }
  const offered = (state: ReturnType<typeof side>) => offers(engine, state, openSpace, 'a').some((o) => o.action === 'parade')

  it('is the smallest of a value on the asker\'s own Side', () => {
    const after = act(engine, side({ breath: 2 }, { breath: 0 }), openSpace, { entity: 'a', action: 'parade' }, () => 0).state
    expect(after.entities[0]!.values.score).toBe(2)
  })

  it('works each one\'s value out as itself, and skips those out of play', () => {
    expect(offered(side({ breath: 1 }))).toBe(false)
    expect(offered(side({ breath: 1, resting: true }))).toBe(true)
    const gone = side({ breath: 1 })
    gone.entities[1]!.inPlay = false
    expect(offered(gone)).toBe(true)
  })
})

// VTTER-176: effects applied by hand, amounts paid from a Property, and conditions set by whoever runs the table.
describe('by hand', () => {
  const hum = (state: ReturnType<typeof start>) => act(engine, state, openSpace, { entity: 'red', action: 'hum' }, () => 0)
  const red = (state: ReturnType<typeof start>) => state.entities[0]!
  const offered = (state: ReturnType<typeof start>) => offers(engine, state, openSpace, 'red').map((o) => o.action)

  it('logs a note without pausing, after taking the cost', () => {
    const out = hum(start())
    expect(out.pending).toBeUndefined()
    expect(out.state.log.at(-1)).toEqual({ kind: 'note', entity: 'red', text: 'Hum a tune.' })
    expect(red(out.state).values).toEqual({ side: 'red', breath: 1 })
  })

  it('offers no action it cannot pay in full', () => {
    const once = hum(start()).state
    expect(offered(once)).toEqual(['shake'])
    expect(() => hum(once)).toThrow("hum isn't possible now")
  })

  it('sets and clears a condition, firing its changed handlers', () => {
    const on = setCondition(engine, start(), openSpace, 'red', 'jinxed', true, () => 0).state
    expect(red(on).conditions.map((c) => c.name)).toEqual(['jinxed'])
    expect(red(on).values.score).toBe(1)
    expect(offered(on)).toEqual(['parade', 'shake'])
    // Setting it again changes nothing.
    expect(setCondition(engine, on, openSpace, 'red', 'jinxed', true, () => 0).state.log).toEqual(on.log)
    const off = setCondition(engine, on, openSpace, 'red', 'jinxed', false, () => 0).state
    expect(red(off).conditions).toEqual([])
    expect(offered(off)).toContain('hum')
  })

  it('refuses a condition the GameSet does not have', () => {
    expect(() => setCondition(engine, start(), openSpace, 'red', 'blessed', true, () => 0)).toThrow('No condition "blessed"')
  })
})

// VTTER-185: actions limited per scene or session, and ones taken on anyone's turn, on a made-up GameSet.
describe('longer limits and any-time actions', () => {
  const rally = (per: string) => ({ grantedBy: 'basic', timing: 'any-time', limit: { count: 1, per }, steps: [{ do: 'note', text: per }] })
  const made = loadGameSet({
    gameSet: 'marbles', version: '0.1.0', notes: [{ text: 'A made-up game.' }], playedFrom: ['scenario'], gm: 'none',
    sides: { fixed: ['red', 'blue'] }, turnOrder: 'alternate-entities', movement: 'hex', dice: 'device',
    tables: { player: { object: 'entity', properties: { side: { type: 'string', live: true } }, rows: { one: {} } } },
    actions: { cheer: rally('scene'), vow: rally('session'), hop: { grantedBy: 'basic', steps: [{ do: 'note', text: 'hop' }] } },
  })
  const fresh = (used?: Parameters<typeof newBattle>[3]) => {
    const state = newBattle(made, ['red', 'blue'].map((side, at) => ({ id: side, table: 'player', row: 'one', side, at, facing: 0 })), ['red', 'blue'], used)
    state.turn.active = 'red'
    return state
  }
  const names = (state: ReturnType<typeof fresh>, id: string) => offers(made, state, openSpace, id).map((o) => o.action)
  const use = (state: ReturnType<typeof fresh>, entity: string, action: string) => act(made, state, openSpace, { entity, action }, () => 0).state

  it('offers an any-time action off your turn, and an ordinary one only on it', () => {
    expect(names(fresh(), 'red')).toEqual(['cheer', 'vow', 'hop'])
    expect(names(fresh(), 'blue')).toEqual(['cheer', 'vow'])
  })

  it('counts each Entity’s use until whoever runs the table ends the scene or session', () => {
    const once = use(use(fresh(), 'blue', 'cheer'), 'blue', 'vow')
    expect(names(once, 'blue')).toEqual([])
    expect(names(once, 'red')).toContain('cheer')
    expect(names(endLimit(once, 'scene'), 'blue')).toEqual(['cheer'])
    expect(names(endLimit(once, 'session'), 'blue')).toEqual(['vow'])
  })

  it('keeps a session’s count into the next battle', () => {
    const once = use(fresh(), 'red', 'vow')
    expect(names(fresh({ session: once.used!.session! }), 'red')).toEqual(['cheer', 'hop'])
  })
})

// VTTER-219: a roll whose dice explode while a formula is true.
describe('exploding dice', () => {
  const bang = loadGameSet({
    gameSet: 'sparklers', version: '0.1.0', notes: [{ text: 'A made-up game.' }], playedFrom: ['scenario'], gm: 'none',
    sides: { fixed: ['red', 'blue'] }, turnOrder: 'alternate-entities', movement: 'hex', dice: 'device',
    tables: {
      player: {
        object: 'entity',
        properties: {
          side: { type: 'string', live: true },
          lit: { type: 'boolean', default: false, live: true },
          score: { type: 'int', default: 0, live: true },
          more: { type: 'int', default: 0, live: true },
          both: { type: 'formula', value: 'score + more' },
        },
        rows: { one: {} },
      },
    },
    actions: {
      light: {
        grantedBy: 'basic',
        steps: [
          { do: 'roll', dice: '1d6', as: 'r', explode: 'lit' },
          { do: 'set', property: 'score', value: 'r' },
          { do: 'set', property: 'more', value: 'r.again' },
        ],
      },
      dip: { grantedBy: 'basic', steps: [{ do: 'roll', dice: '1d{score}', as: 'r' }] },
      glow: { grantedBy: 'basic', steps: [{ do: 'roll', dice: '2d6', as: 'r', look: "if(lit, 'bright', 'dull')" }] },
      coin: { grantedBy: 'basic', steps: [{ do: 'roll', dice: '1d1', as: 'r', explode: 'lit' }] },
    },
  })
  const play = (lit: boolean, action: string, faces: number[]) => {
    const state = newBattle(bang, ['red', 'blue'].map((side, at) => ({ id: side, table: 'player', row: 'one', side, at, facing: 0 })), ['red', 'blue'])
    state.turn.active = 'red'
    state.entities[0]!.values.lit = lit
    const queue = faces.map((f) => (f - 0.5) / 6)
    return act(bang, state, openSpace, { entity: 'red', action }, () => queue.shift() ?? 0.999).state
  }

  it('rolls a highest face again and adds, for as long as it comes up', () => {
    expect(play(true, 'light', [6, 6, 2]).entities[0]!.values).toMatchObject({ score: 14, more: 2 })
  })

  it('logs what a page needs to show the dice: their sides, look and which came from another (VTTER-234)', () => {
    const logged = (lit: boolean, action: string, faces: number[]) => play(lit, action, faces).log.find((l) => l.kind === 'roll')
    expect(logged(true, 'light', [6, 6, 2])).toMatchObject({ sides: 6, dice: [6, 6, 2], waves: [0, 1, 2] })
    expect(logged(true, 'light', [2])).not.toHaveProperty('waves')
    expect(logged(true, 'glow', [1, 2])).toMatchObject({ sides: 6, look: 'bright' })
    expect(logged(false, 'glow', [1, 2])).toMatchObject({ look: 'dull' })
  })

  it('leaves a highest face alone while the formula is false', () => {
    expect(play(false, 'light', [6]).entities[0]!.values).toMatchObject({ score: 6 })
    expect(play(false, 'light', [6]).entities[0]!.values.more ?? 0).toBe(0)
  })

  it('never explodes a one-sided die, and stops any other at the dice limit', () => {
    expect(() => play(true, 'coin', [1])).not.toThrow()
    expect(() => play(true, 'light', [])).toThrow(/More than 100 dice/)
  })
})
