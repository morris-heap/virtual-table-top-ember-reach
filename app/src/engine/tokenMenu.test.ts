// The list a token opens (VTTER-374), for a made-up GameSet none of the code names.
import { describe, expect, it } from 'vitest'
import { readLiveDefinition } from '../../../api/src/live-props.ts'
import { readTokens } from '../../../api/src/tokens.ts'
import type { FightView } from './gameset/fight.ts'
import { allInOptions, tokenOptions, withoutTokens } from './tokenMenu.ts'

const colours = [{ id: 'brass', label: 'Brass', worth: 1 }, { id: 'jade', label: 'Jade', worth: 4 }]
const live = readLiveDefinition('menuset', {
  leftPlay: { causes: [] }, table: { properties: [] },
  live: { properties: [{ id: 'favours', label: 'Favours', type: 'tokens', colours, max: 'cap' }] },
})
const none = { label: 'x', items: [] }
const def = readTokens('menuset', {
  property: 'favours', colours, bag: { brass: 6, jade: 2 }, sessionDraw: 1, cap: { base: 4, perLevel: 0, levels: { min: 1, max: 1 } }, gain: [],
  spend: { label: 'Call in', heading: 'Call it in to', items: [
    { id: 'aid', colour: 'brass', effect: 'Get help', action: 'lend' }, { id: 'oil', colour: 'brass', effect: 'Oil a hinge' }, { id: 'boat', colour: 'jade', effect: 'Get a boat', hint: 'Ask at the dock', action: 'sail' },
  ] },
  menu: none, villainMenu: none, session: { label: 'Muster' },
  bet: { label: 'Wager', none: 'Never this one', spendLabel: 'use', results: { won: 'w', rode: 'r', lost: 'l' }, colours: { brass: { text: 'Double it', action: 'dare', also: [{ action: 'cheer', label: 'For a friend' }] }, jade: { text: 'No', spendOnly: true } } },
  allIn: { label: 'Everything', min: 1, text: 'All of it', action: 'everything', results: { won: 'w', lost: 'l' } },
  crewAllIn: { label: 'Together', min: 1, text: 'All of ours', action: 'together', results: { won: 'w', lost: 'l' } },
}, live)

describe('what one colour does', () => {
  it('lists its own uses, what can be done first, with why for the rest', () => {
    const { spend, gamble } = tokenOptions(def, 'brass', { brass: 1 }, { 'spend:aid': 'Nobody is about', 'bet:brass:0': 'You have no friends here' })
    expect(spend.map(o => [o.label, o.why])).toEqual([['Oil a hinge', undefined], ['Get help', 'Nobody is about']])
    expect(gamble.map(o => [o.label, o.action, o.why])).toEqual([['Wager', 'dare', undefined], ['For a friend', 'cheer', 'You have no friends here']])
  })

  it('has nothing to gamble a spend-only colour on', () => {
    const { spend, gamble } = tokenOptions(def, 'jade', { jade: 1 }, {})
    expect(tokenOptions(def, 'jade', { jade: 1 }, {}).never).toBe('Never this one')
    expect(tokenOptions(def, 'brass', { brass: 1 }, {})).not.toHaveProperty('never')
    expect(gamble).toEqual([])
    expect(spend).toEqual([{ key: 'spend:boat', label: 'Get a boat', about: 'Ask at the dock', action: 'sail', use: { from: 'spend', id: 'boat' } }])
  })

  it('says a dearer colour pays when there is none of this one', () => {
    expect(tokenOptions(def, 'brass', { jade: 1 }, {}).pays).toBe('Jade')
    expect(tokenOptions(def, 'brass', { brass: 1, jade: 1 }, {})).not.toHaveProperty('pays')
    expect(tokenOptions(def, 'jade', { brass: 3 }, {})).not.toHaveProperty('pays')
  })

  it('lets nothing be done when the API says nothing of it', () => {
    const { spend, gamble } = tokenOptions(def, 'brass', { brass: 1 }, undefined)
    expect([...spend, ...gamble].every(o => o.why)).toBe(true)
  })
})

it('offers everyone\'s stake only while it can be made, and says why yours can\'t', () => {
  expect(allInOptions(def, {}).map(o => o.label)).toEqual(['Everything', 'Together'])
  expect(allInOptions(def, { allIn: 'Too few', crewAllIn: 'Used' })).toEqual([expect.objectContaining({ label: 'Everything', why: 'Too few' })])
})

describe('a fight without what the tokens do', () => {
  const act = (entity: string, action: string) => ({ entity, action })
  const view = (waiting: unknown = null) => ({ waiting, can: { actions: ['lend', 'dare', 'cheer', 'everything', 'together', 'jab'].flatMap(a => [act('me', a), act('foe', a)]), blocked: [act('me', 'sail'), act('me', 'net')] } }) as unknown as FightView

  it('leaves them out for your own character alone', () => {
    const { can } = withoutTokens(view(), def, 'me')
    expect(can.actions.filter(a => a.entity === 'me').map(a => a.action)).toEqual(['jab'])
    expect(can.actions.filter(a => a.entity === 'foe')).toHaveLength(6)
    expect(can.blocked!.map(b => b.action)).toEqual(['net'])
  })

  it('changes nothing while something is asked, or in a game with no tokens', () => {
    for (const [v, d, own] of [[view({ kind: 'question' }), def, 'me'], [view(), undefined, 'me'], [view(), def, undefined]] as const) expect(withoutTokens(v, d, own)).toBe(v)
  })
})
