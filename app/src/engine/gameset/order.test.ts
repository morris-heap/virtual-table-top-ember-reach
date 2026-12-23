// Who goes when for the rest of the round (VTTER-262), for both turn orders the engine runs, on made-up GameSets.
import { describe, expect, it } from 'vitest'
import { beginTurn, endTurn, newBattle, startBattle } from './battle.ts'
import { beginMember, drawHand, endMember, finishCard, holdCard, playCard, playCombo, startCards } from './cards.ts'
import { loadGameSet } from './load.ts'
import { turnOrder } from './order.ts'
import { openSpace as space } from './space.ts'
import type { BattleState, Rng } from './types.ts'

const base = {
  gameSet: 'sparkyard', version: '1.0.0', notes: [{ text: 'A made-up GameSet for the turn order tests.' }],
  playedFrom: ['scenario'], gm: 'none', sides: { fixed: ['crew', 'wild'] }, movement: 'hex', dice: 'server',
  tables: {
    unit: {
      object: 'entity', removedWhen: 'hp <= 0',
      properties: {
        side: { type: 'string', live: true }, hp: { type: 'int', min: 0 }, chief: { type: 'boolean', default: false },
        leader: { type: 'string', default: '', live: true }, dice: { type: 'pool', default: [], live: true },
      },
      rows: { hand: { hp: 5 }, rat: { hp: 3 }, alpha: { hp: 9, chief: true }, pet: { hp: 2, leader: 'ada' } },
    },
  },
  actions: { bite: { traits: ['attack'], when: 'target.side != side', steps: [{ do: 'note', text: 'bite' }], grantedBy: 'basic' } },
}
const cards = {
  deck: { ranks: ['2', '3', '4', '5', '6', '7', '8', '9'], suits: ['bolts', 'cogs'], jokers: 0 },
  draw: { check: 'ready', base: 1, gain: [], max: 3 },
  sleeves: 1, openSides: ['crew'], sharedSides: ['wild'], bonusTrait: 'attack', follower: 'leader',
  hands: [{ when: 'chief', fullTurns: true }],
  combos: { ranks: ['9'], sides: { crew: ['true'] }, suits: {} },
}
const carded = loadGameSet({
  ...base, turnOrder: 'card-hands', actionEconomy: { turnOrder: 'card-hands', pool: { property: 'dice', clears: 'end-of-turn' }, cards },
  diceChecks: { ready: { type: 'add-and-beat', dice: 'd20', add: '0', against: 12 } },
})
const plain = loadGameSet({
  ...base, turnOrder: 'alternate-entities', actionEconomy: { turnOrder: 'alternate-entities', pool: { property: 'dice', clears: 'end-of-turn' } },
})
const still: Rng = () => 0.999999

type Unit = [id: string, row: string, side: 'crew' | 'wild']
const placed = (units: Unit[]) => units.map(([id, row, side], at) => ({ id, table: 'unit', row, side, at, facing: 0 }))
const start = (units: Unit[]) => startCards(carded, newBattle(carded, placed(units), ['crew', 'wild']), space, still)
/** The battle with every hand drawn, holding just these cards. */
function holding(units: Unit[], hands: Record<string, string[]>): BattleState {
  const s = structuredClone(start(units))
  for (const [key, held] of Object.entries(hands)) Object.assign(s.cards!.hands[key]!, { drawn: true, cards: held })
  return s
}
const RATS = 'wild|unit|rat'
const CREW: Unit[] = [['ada', 'hand', 'crew'], ['bo', 'hand', 'crew']]
const PACK: Unit[] = [['rat-1', 'rat', 'wild'], ['rat-2', 'rat', 'wild']]
const seen = (s: BattleState, viewer = 'crew') => turnOrder(carded, s, space, viewer)

describe('the order of the cards', () => {
  it('names who has still to draw, a list for each hand, and orders nothing until they have', () => {
    let s = start([...CREW, ...PACK])
    expect(seen(s)).toEqual({ turns: [], toDraw: [['ada'], ['bo'], ['rat-1', 'rat-2']] })
    s = drawHand(carded, s, space, 'ada', still)
    expect(seen(s)).toEqual({ turns: [], toDraw: [['bo'], ['rat-1', 'rat-2']] })
  })

  it('puts the highest card first, with another Side\'s face down in its place and no sleeved card at all', () => {
    let s = holding([...CREW, ...PACK], { ada: ['9:cogs', '3:cogs'], bo: ['4:cogs'], [RATS]: ['6:bolts'] })
    s = holdCard(carded, s, space, 'ada', '9:cogs')
    expect(seen(s).turns).toEqual([
      { who: ['rat-1', 'rat-2'], due: ['rat-1', 'rat-2'], cards: [null] },
      { who: ['bo'], due: ['bo'], cards: ['4:cogs'] },
      { who: ['ada'], due: ['ada'], cards: ['3:cogs'] },
    ])
    expect(seen(s, 'all').turns[0]!.cards).toEqual(['6:bolts'])
    // Not even its own player is shown it here.
    for (const viewer of ['crew', 'wild', 'all']) expect(JSON.stringify(seen(s, viewer))).not.toContain('9:cogs')
  })

  it('gives a group its turns on its first card and a bonus action on the rest, and those yet to act shrink', () => {
    let s = holding([...CREW, ...PACK], { ada: ['2:cogs'], bo: ['2:bolts'], [RATS]: ['8:cogs', '6:bolts'] })
    const later = { who: ['rat-1', 'rat-2'], due: [], cards: [null], bonus: true }
    expect(seen(s).turns.slice(0, 2)).toEqual([{ who: ['rat-1', 'rat-2'], due: ['rat-1', 'rat-2'], cards: [null] }, later])
    s = playCard(carded, s, space, { hand: RATS, card: '8:cogs' })
    // A card in play is face up for everyone.
    expect(seen(s).turns.slice(0, 2)).toEqual([{ who: ['rat-1', 'rat-2'], due: ['rat-1', 'rat-2'], playing: true, cards: ['8:cogs'] }, later])
    s = endMember(carded, beginMember(carded, s, space, 'rat-1', still).state, space, still)
    expect(seen(s).turns[0]!.due).toEqual(['rat-2'])
  })

  it('gives a hand with full turns a whole turn on each card, and leaves out who is out of play', () => {
    const s = holding([...CREW, ['alpha', 'alpha', 'wild']], { ada: ['2:cogs'], bo: ['9:bolts'], 'wild|unit|alpha': ['8:cogs', '6:bolts'] })
    expect(seen(s).turns.map((t) => t.due)).toEqual([['bo'], ['alpha'], ['alpha'], ['ada']])
    s.entities.find((e) => e.id === 'bo')!.inPlay = false
    expect(seen(s).turns.map((t) => t.due)).toEqual([['alpha'], ['alpha'], ['ada']])
  })

  it('has a follower act on its leader\'s first card only', () => {
    const s = holding([...CREW, ['pet', 'pet', 'crew'], ...PACK], { ada: ['9:cogs', '5:cogs'], bo: ['2:cogs'], [RATS]: ['3:cogs'] })
    expect(seen(s).turns.map((t) => t.due)).toEqual([['ada', 'pet'], ['ada'], ['rat-1', 'rat-2'], ['bo']])
  })

  it('shows both cards of a combo, and a turn broken into goes on after the card that broke in', () => {
    let s = holding([...CREW, ...PACK], { ada: ['9:cogs'], bo: ['9:bolts'], [RATS]: ['3:cogs'] })
    s = playCombo(carded, s, space, { cards: [{ hand: 'ada', card: '9:cogs', member: 'ada' }, { hand: 'bo', card: '9:bolts', member: 'bo' }] })
    expect(seen(s).turns[0]).toEqual({ who: ['ada', 'bo'], due: ['ada', 'bo'], playing: true, cards: ['9:cogs', '9:bolts'] })

    let t = holding([...CREW, ...PACK], { ada: ['5:cogs'], bo: ['2:cogs'], [RATS]: ['3:cogs'] })
    t.cards!.hands.bo!.sleeved = ['7:cogs']
    t = beginMember(carded, playCard(carded, t, space, { hand: 'ada', card: '5:cogs' }), space, 'ada', still).state
    t = playCard(carded, t, space, { hand: 'bo', card: '7:cogs' })
    expect(seen(t).turns.map((x) => [x.due, x.playing ?? false])).toEqual([[['bo'], true], [['ada'], true], [['rat-1', 'rat-2'], false], [['bo'], false]])
    t = finishCard(carded, endMember(carded, beginMember(carded, t, space, 'bo', still).state, space, still), space)
    expect(seen(t).turns[0]!.who).toEqual(['ada'])
  })
})

describe('Sides that take turns', () => {
  it('alternates, any one of those left acting on each, until everyone has', () => {
    let s = startBattle(plain, newBattle(plain, placed([...CREW, ['rat-1', 'rat', 'wild']]), ['crew', 'wild']), space, () => 0)
    s = { ...s, turn: { ...s.turn, side: 'crew' } }
    const order = () => turnOrder(plain, s, space, 'crew')
    const either = { who: ['ada', 'bo'], due: ['ada', 'bo'], oneOf: true }
    const rat = { who: ['rat-1'], due: ['rat-1'] }
    expect(order()).toEqual({ turns: [either, rat, either], toDraw: [] })
    s = beginTurn(plain, s, space, 'ada', still).state
    expect(order().turns).toEqual([{ who: ['ada'], due: ['ada'], playing: true }, rat, { who: ['bo'], due: ['bo'] }])
    s = endTurn(plain, s, space, still)
    expect(order().turns).toEqual([rat, { who: ['bo'], due: ['bo'] }])
  })
})
