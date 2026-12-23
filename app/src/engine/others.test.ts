// Who is on the Table panel's rows (VTTER-312), on a made-up GameSet with no cards and no tokens.
import { describe, expect, it } from 'vitest'
import { readLiveDefinition, registerLiveDefinition } from '../../../api/src/live-props.ts'
import type { FightView, Game, LiveView } from '../api/types.ts'
import { rowFor, tableRows } from './others.ts'

registerLiveDefinition(readLiveDefinition('rowset', {
  leftPlay: { causes: [] }, table: { properties: [{ id: 'tide', label: 'Tide', type: 'count' }] },
  live: { properties: [{ id: 'hull', label: 'Hull', type: 'count', max: 'hull' }, { id: 'adrift', label: 'Adrift', type: 'flag' }] },
}))
const game = { members: [
  { playerId: 'A', mine: true, character: { id: 'c1', name: 'Ash' } }, { playerId: 'B', displayName: 'Ben', mine: false, character: { id: 'c2', name: 'Bryn' } },
] } as unknown as Game
const entity = (id: string, name: string, side: string, patch = {}) => ({ id, name, side, inPlay: true, mine: false, active: false, conditions: [], values: [], ...patch })
const fight = (entities: object[], hands: object[] = []) => ({ over: null, sides: ['crew', 'drones'], entities, hands, order: { turns: [], toDraw: [] } }) as unknown as FightView
const live = (patch: object = {}) => ({
  gameSet: 'rowset', table: { tide: 1 }, canSetTable: false, fight: null,
  characters: [{ characterId: 'c1', max: { hull: 9 }, state: { hull: 4, adrift: true } }, { characterId: 'c2', max: { hull: 9 }, state: { hull: 9, adrift: false } }], ...patch,
}) as unknown as LiveView

describe('the rows of the table', () => {
  it('are the characters, with their values and what applies, and no pot where there is none', () => {
    expect(tableRows(game, null)).toEqual([])
    const rows = tableRows(game, live())
    expect(rows.map(r => [r.name, r.by])).toEqual([['Ash', 'you'], ['Bryn', 'Ben']])
    expect(rows[0].lines).toEqual([{ id: 'c1', name: 'Ash', values: [{ label: 'Hull', text: '4 / 9' }], marks: ['Adrift'], out: false }])
  })

  it('name a character once in a fight, with only what the fight adds', () => {
    const rows = tableRows(game, live({ fight: fight([
      entity('c1', 'Ash', 'crew', { active: true, inPlay: false, conditions: ['adrift', 'Braced'], values: [{ label: 'HULL', text: '4' }, { label: 'Shield', text: '2' }] }),
      entity('d1', 'Drone 1', 'drones', { conditions: ['Stuck'] }), entity('t', 'Tock', 'crew'),
    ]) }))
    expect(rows.map(r => [r.key, r.hostile])).toEqual([['c1', false], ['c2', false], ['d1', true], ['t', false]])
    expect(rows[0]).toMatchObject({ active: true, lines: [{ out: true, marks: ['Adrift', 'Braced'], values: [{ label: 'Hull' }, { label: 'Shield' }] }] })
    expect(rows[2].lines[0].marks).toEqual(['Stuck'])
  })

  it('put fighters whose turns come together on one row, which any of them leads to', () => {
    const rows = tableRows(game, live({ fight: fight(
      [entity('d1', 'Drone 1', 'drones', { inPlay: false }), entity('x', 'Crane', 'drones'), entity('d2', 'Drone 2', 'drones', { active: true })],
      [{ key: 'pack', side: 'drones', names: 'Drones × 2', members: ['d1', 'd2'], mine: false, drawn: true, cards: [], sleeved: [], jokers: 0 }],
    ) }))
    expect(rows.slice(2).map(r => r.name)).toEqual(['Drones × 2', 'Crane'])
    expect(rows[2]).toMatchObject({ active: true, lines: [{ id: 'd1', out: true }, { id: 'd2', out: false }] })
    expect(rowFor(rows, ['d2'])).toBe(rows[2].key)
    expect(rowFor(rows, ['c2'])).toBe('c2')
    expect(rowFor(rows, ['gone'])).toBeUndefined()
  })
})
