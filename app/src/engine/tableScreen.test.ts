// What the table screen shows and where (VTTER-259).
import { describe, expect, it } from 'vitest'
import type { FightView, LiveView } from '../api/types.ts'
import { bottomOf, firstPanel, handsOf, handToShow, layoutOf, tabsOf, yourMove } from './tableScreen.ts'

const nothing: FightView['can'] = {
  draw: [], play: [], combos: [], begin: [], bonus: [], endTurn: false, finish: false, extra: [], endRound: false,
  actions: [], pass: [], hold: [], joker: [],
}
const fight = (patch: Partial<Pick<FightView, 'over' | 'waiting'>> & { can?: Partial<FightView['can']> }) =>
  yourMove({ over: null, waiting: null, ...patch, can: { ...nothing, ...patch.can } })

describe('the layout', () => {
  it('goes by width first, then height', () => {
    expect([layoutOf(false, false), layoutOf(false, true), layoutOf(true, false), layoutOf(true, true)]).toEqual(['wide', 'side', 'phone', 'phone'])
  })

  it('has a tab for each panel this member has, in one order (VTTER-344)', () => {
    const player = { table: 1, gallery: 1, chat: 1, sheet: 1, dice: 1 }
    expect(tabsOf({ ...player, gm: 1 }).map(t => t.id)).toEqual(['sheet', 'dice', 'chat', 'table', 'gallery', 'gm'])
    expect(tabsOf({ ...player, gm: undefined }).map(t => t.id)).toEqual(['sheet', 'dice', 'chat', 'table', 'gallery'])
    expect(tabsOf({ ...player, dice: undefined }).map(t => t.id)).toEqual(['sheet', 'chat', 'table', 'gallery'])
  })

  it('starts on the sheet, and an upright phone with nothing over the stage', () => {
    expect([firstPanel('wide'), firstPanel('side'), firstPanel('phone')]).toEqual(['sheet', 'sheet', null])
  })
})

describe('yourMove', () => {
  const act = (anyTime: boolean) => ({ actions: [{ entity: 'a', action: 'x', label: 'X', targets: null, many: false, anyTime }] })

  it('is true when there is a card to draw or play, or a turn to take or end', () => {
    expect(fight({ can: { draw: ['a'] } })).toBe(true)
    expect(fight({ can: { play: [{ hand: 'a', card: '1:x', sleeved: false }] } })).toBe(true)
    expect(fight({ can: { endTurn: true } })).toBe(true)
    expect(fight({ can: act(false) })).toBe(true)
  })

  it('is false for what can be done on anyone\'s turn, and once the fight is over', () => {
    expect(fight({})).toBe(false)
    expect(fight({ can: act(true) })).toBe(false)
    expect(fight({ can: { play: [{ hand: 'a', card: '1:x', sleeved: true }] } })).toBe(false)
    expect(fight({ over: { winner: null, text: 'Over' }, can: { draw: ['a'] } })).toBe(false)
  })

  it('follows who the table is waiting for', () => {
    expect(fight({ waiting: { kind: 'roll', label: 'Roll', text: '', cancel: false } })).toBe(true)
    expect(fight({ waiting: { kind: 'other', text: 'Waiting for Ben', cancel: false }, can: { draw: ['a'] } })).toBe(false)
  })
})

describe('the bottom of the screen', () => {
  it('has a pot of tokens for everyone, and only where the GameSet has tokens', () => {
    const live = (gameSet: string, canSetTable: boolean) => ({ gameSet, canSetTable, characters: [] }) as unknown as LiveView
    const pot = (l: LiveView | null) => bottomOf({ members: [] }, l).pot
    expect([pot(live('emberreach', true)), pot(live('emberreach', false)), pot(live('no-tokens', true)), pot(null)]).toEqual([true, true, false, false])
  })
})

describe('which hand shows', () => {
  const hand = (key: string, side: string, mine = true) => ({ key, side, mine, names: key, drawn: true, cards: [], sleeved: [], jokers: 0 })
  const view = (hands: FightView['hands'], can: Partial<FightView['can']> = {}, playing: string[] = []) => ({
    sides: ['us', 'them'] as [string, string], hands, can: { ...nothing, ...can },
    playing: playing.map(h => ({ hand: h, card: null, names: h, waiting: [], bonus: false })),
  })
  const table = [hand('ann', 'us'), hand('ben', 'us'), hand('wolves', 'them'), hand('boss', 'them')]
  const play = (h: string) => ({ play: [{ hand: h, card: '1:x', sleeved: false }] })

  it('gives a player only what they play', () => {
    const v = view([hand('ann', 'us'), hand('ben', 'us', false), hand('wolves', 'them', false)])
    expect(handToShow(v, null, 'ann')?.key).toBe('ann')
    expect(handToShow(view([hand('ben', 'us', false)]), null)).toBeUndefined()
  })

  it('gives the GM the foes\' hands first, and a character\'s only when picked', () => {
    expect(handToShow(view(table, play('ann')), null)?.key).toBe('wolves')
    expect(handToShow(view(table), 'ann')?.key).toBe('ann')
    expect(handsOf(view(table)).others.map(h => h.key)).toEqual(['ann', 'ben'])
  })

  it('counts a character the GM brought, in a solo Game, as their own', () => {
    expect(handToShow(view(table, play('ann')), null, 'ann')?.key).toBe('ann')
  })

  it('brings up the hand with a move, then the one being played, and keeps to a picked one', () => {
    expect(handToShow(view(table, { draw: ['boss'] }), null)?.key).toBe('boss')
    expect(handToShow(view(table, play('boss')), null)?.key).toBe('boss')
    expect(handToShow(view(table, {}, ['boss']), null)?.key).toBe('boss')
    expect(handToShow(view(table, play('boss')), 'wolves')?.key).toBe('wolves')
    expect(handToShow(view(table), 'gone')?.key).toBe('wolves')
  })
})
