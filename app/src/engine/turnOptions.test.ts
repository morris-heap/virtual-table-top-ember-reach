// What a turn offers, sorted for the screen (VTTER-311). The words are a made-up game's: nothing here knows Emberreach's.
import { describe, expect, it } from 'vitest'
import type { ActionView, FightView } from './gameset/fight.ts'
import { canStrike, endsTurn, ownOptions, stripOf, targetOptions, unseen } from './turnOptions.ts'

const act = (action: string, more: Partial<ActionView> = {}): ActionView => ({ entity: 'pod', action, label: action, targets: null, many: false, anyTime: false, ...more })
const SPENDS = [{ id: 'power', label: 'Power', left: 1, usable: true }, { id: 'thrust', label: 'Thrust', left: 1, usable: true }]
const view = (actions: ActionView[], more: Partial<FightView> = {}) => ({
  active: 'pod', over: null, waiting: null, attacks: [{ entity: 'pod', row: 'lance', name: 'Lance', hit: '2d6', deals: 'd4', warnings: [], action: 'arm', inHand: true, can: true, strike: 'zap' }],
  entities: [{ id: 'pod' }, { id: 'drone' }, { id: 'hulk' }], tokens: { pod: 'p', drone: 'd' }, turn: { entity: 'pod', spends: SPENDS, move: 'drift' },
  can: { draw: [], play: [], combos: [], begin: [], bonus: [], endTurn: false, finish: false, extra: [], endRound: false, actions, pass: [], hold: [], joker: [] }, ...more,
}) as unknown as FightView

describe('what can be done to someone', () => {
  it('puts the attack in hand first, then what else reaches, then what doesn\'t and why', () => {
    const options = targetOptions(view([
      act('ram', { targets: [], far: [{ id: 'drone', why: 'Too far' }] }), act('hail', { targets: ['drone'], about: 'hail: it must answer', cost: 'Power' }),
      act('zap', { targets: ['drone'], cost: 'Power' }), act('drift'), act('cheer', { targets: ['hulk'] }),
    ]), 'drone')
    expect(options.map(({ label, about, cost, why }) => ({ label, about, cost, why }))).toEqual([
      { label: 'zap: Lance', about: 'Roll 2d6, deal d4', cost: 'Power', why: undefined },
      { label: 'hail', about: 'It must answer', cost: 'Power', why: undefined },
      { label: 'ram', about: undefined, cost: undefined, why: 'Too far' },
    ])
    expect(canStrike(view([]), options)).toBe(true)
  })

  it('has no attack to strike with when the one in hand is out of range', () => {
    const v = view([act('zap', { targets: [], far: [{ id: 'drone', why: 'Too far' }] })])
    expect(canStrike(v, targetOptions(v, 'drone'))).toBe(false)
  })

  it('leaves out what can be done at any time, but for what only counts during this turn', () => {
    const v = view([act('taunt', { targets: ['drone'], anyTime: true }), act('again', { targets: ['drone'], anyTime: true, now: true })])
    expect(targetOptions(v, 'drone').map(o => o.label)).toEqual(['again'])
  })
})

describe('what else whoever is acting can do', () => {
  const v = view([
    act('scan', { spends: ['power'], cost: 'Power, 2 Fuel' }), act('patch', { spends: ['thrust'], cost: 'Thrust', targets: ['pod', 'drone'] }), act('drift', { spends: ['thrust'] }),
    act('hail', { spends: ['power'], targets: ['drone'] }), act('wait'), act('flare', { anyTime: true }), act('spin', { entity: 'drone' }),
  ])

  it('groups it by what it spends, says only what it costs besides, and leaves out what needs someone else', () => {
    const { groups, anyTime } = ownOptions(v, true)
    expect(groups.map(g => [g.title, g.options.map(o => [o.label, o.cost])])).toEqual([
      ['With your Power', [['scan', '2 Fuel']]], ['With your Thrust', [['patch', undefined]]], ['Costs nothing', [['wait', undefined]]],
    ])
    expect(anyTime.map(o => o.label)).toEqual(['flare'])
  })

  it('lists the Move only when there is no map to tap', () => {
    expect(ownOptions(v, false).groups[1]!.options.map(o => o.label)).toEqual(['patch', 'drift'])
  })

  it('names whoever has no token to tap', () => {
    const all = [act('hail', { targets: ['drone', 'hulk'] })]
    expect(unseen(view(all))).toEqual(['hulk'])
    expect(unseen(view(all, { tokens: undefined }))).toEqual(['drone', 'hulk'])
  })
})

describe('what is left', () => {
  it('ends the turn only with the last thing that can still be used', () => {
    expect(endsTurn(view([]), 'power')).toBe(false)
    const stuck = [SPENDS[0]!, { ...SPENDS[1]!, usable: false }]
    expect(endsTurn(view([], { turn: { entity: 'pod', spends: stuck } }), 'power')).toBe(true)
  })

  it('shows a turn, something asked or something to set going, and nothing otherwise', () => {
    const idle = view([], { turn: null })
    expect(stripOf(view([]))).toBe('turn')
    expect(stripOf(idle)).toBe(null)
    expect(stripOf({ ...idle, can: { ...idle.can, begin: ['pod'] } })).toBe('prompt')
    expect(stripOf({ ...idle, waiting: { kind: 'roll', label: 'Dodge', text: '', cancel: false } })).toBe('prompt')
    expect(stripOf({ ...idle, waiting: { kind: 'other', text: 'Waiting for Ben', cancel: false } })).toBe(null)
    expect(stripOf({ ...view([]), over: { winner: null, text: 'Over' } })).toBe(null)
    expect([stripOf(null), stripOf(undefined)]).toEqual([null, null])
  })
})
