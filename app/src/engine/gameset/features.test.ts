// The engine features VTTER-134 added, on a made-up GameSet (VTTER-155): a row added to a table Property, count() by
// column, and a roll whose dice a name holds.

import { describe, expect, it } from 'vitest'
import { act, newBattle } from './battle.ts'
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
        reds: { type: 'formula', value: "count(marks, 'colour', 'red')" },
      },
      rows: { one: {} },
    },
  },
  actions: {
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
