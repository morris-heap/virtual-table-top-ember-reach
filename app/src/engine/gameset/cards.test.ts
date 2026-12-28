// The `card-hands` turn order (VTTER-184), tested on a made-up GameSet: the tests are about the engine, not about any
// one game. Its deck is small so a test can name every card.

import { describe, expect, it } from 'vitest'
import { act, newBattle, offers, startBattle } from './battle.ts'
import {
  beginBonus, beginMember, cardView, drawHand, endMember, endRound, extraTurn, finishCard, holdCard, passCard,
  playable, playCard, startCards, useJoker,
} from './cards.ts'
import { GameSetError, loadGameSet } from './load.ts'
import { openSpace } from './space.ts'
import type { BattleState, Rng } from './types.ts'

const cards = {
  deck: { ranks: ['2', '3', '4', '5', '6', '7', '8', '9'], suits: ['bolts', 'cogs', 'gears'], jokers: 2 },
  draw: { check: 'ready', base: 1, gain: [{ margin: 0, cards: 1 }, { margin: 5, cards: 1 }], max: 3 },
  sleeves: 1,
  openSides: ['crew'],
  sharedSides: ['wild'],
  bonusTrait: 'attack',
  hands: [
    { when: 'pack', fixed: 1 },
    { when: 'chief', fullTurns: true, perOpposing: 2, extraTurn: { property: 'alarm', cost: 3 } },
    { when: 'slow', last: true },
  ],
  follower: 'leader',
  again: 'encore',
  jokers: { onPlay: { crew: 'bless' }, held: { wild: 'curse' } },
  surprise: { crew: 1 },
}

const fixture = {
  gameSet: 'sparkyard', version: '1.0.0', notes: [{ text: 'A made-up GameSet for the card tests.' }],
  playedFrom: ['scenario'], gm: 'required', sides: { fixed: ['crew', 'wild'] },
  turnOrder: 'card-hands', movement: 'hex', dice: 'server',
  properties: { alarm: { type: 'int', min: 0, default: 4 } },
  tables: {
    unit: {
      object: 'entity', removedWhen: 'hp <= 0',
      properties: {
        side: { type: 'string', live: true }, hp: { type: 'int', min: 0 }, nerve: { type: 'int' },
        pack: { type: 'boolean', default: false }, chief: { type: 'boolean', default: false }, slow: { type: 'boolean', default: false },
        leader: { type: 'string', default: '', live: true }, encore: { type: 'int', min: 0, default: 0, live: true },
      },
      rows: {
        hand: { hp: 5, nerve: 2 }, pup: { hp: 3, nerve: 0 }, rats: { hp: 3, nerve: 0, pack: true },
        alpha: { hp: 9, nerve: 0, chief: true }, hulk: { hp: 9, nerve: 0, slow: true },
      },
    },
  },
  actionEconomy: { turnOrder: 'card-hands', slots: {}, pool: { property: 'hp', clears: 'end-of-round' }, cards },
  diceChecks: { ready: { type: 'add-and-beat', dice: 'd20', add: 'nerve', against: 12 } },
  effects: {
    hurt: [{ do: 'add', property: 'hp', value: -1 }],
    bless: [{ do: 'apply', condition: 'blessed', until: 'end-of-turn' }],
    curse: [{ do: 'apply', target: 'target', condition: 'cursed', until: 'end-of-round' }],
  },
  conditions: { blessed: { modifiers: [{ on: 'nerve', op: 'add', value: 1 }] }, cursed: { modifiers: [{ on: 'nerve', op: 'add', value: -1 }] } },
  actions: {
    bite: { traits: ['attack'], when: 'target.side != side', steps: [{ do: 'apply', effect: 'hurt', target: 'target' }], grantedBy: 'basic' },
    wait: { steps: [{ do: 'add', property: 'hp', value: 0 }], grantedBy: 'basic' },
  },
}

// The pool is only here because an economy needs slots or a pool; these tests spend neither.
const engine = loadGameSet({
  ...fixture,
  tables: { unit: { ...fixture.tables.unit, properties: { ...fixture.tables.unit.properties, dice: { type: 'pool', default: [], live: true } } } },
  actionEconomy: { turnOrder: 'card-hands', pool: { property: 'dice', clears: 'end-of-turn' }, cards },
})

const space = openSpace
const d20 = (face: number): Rng => () => (face - 0.5) / 20
/** A shuffle that leaves the deck as built, for tests that then name the deck themselves. */
const still: Rng = () => 0.999999

type Unit = [id: string, row: string, side: 'crew' | 'wild']

function start(units: Unit[], surprised?: string): BattleState {
  const placed = units.map(([id, row, side], at) => ({ id, table: 'unit', row, side, at, facing: 0 }))
  return startCards(engine, newBattle(engine, placed, ['crew', 'wild']), space, still, surprised ? { surprised } : {})
}

/** Stacks the deck, then draws each hand with a d20 showing `face`, in the order given. */
function deal(state: BattleState, deck: string[], draws: [hand: string, face: number][]): BattleState {
  let s: BattleState = { ...state, cards: { ...state.cards!, deck: [...deck] } }
  for (const [hand, face] of draws) s = drawHand(engine, s, space, hand, d20(face))
  return s
}

const handsOf = (s: BattleState, key: string) => s.cards!.hands[key]!
const entity = (s: BattleState, id: string) => s.entities.find((e) => e.id === id)!

/** Plays a card and passes every turn on it. */
function play(s: BattleState, hand: string, card: string, members?: string[]): BattleState {
  s = playCard(engine, s, space, { hand, card, members })
  for (const id of s.cards!.plays.at(-1)!.waiting) {
    s = endMember(engine, beginMember(engine, s, space, id, still).state, space, still)
  }
  return finishCard(engine, s, space)
}

const PAIR: Unit[] = [['ada', 'hand', 'crew'], ['pup-1', 'pup', 'wild']]

describe('the deck and hands', () => {
  it('shuffles every card and the jokers, once each', () => {
    const s = startCards(engine, newBattle(engine, [
      { id: 'ada', table: 'unit', row: 'hand', side: 'crew', at: 0, facing: 0 },
      { id: 'pup-1', table: 'unit', row: 'pup', side: 'wild', at: 1, facing: 0 },
    ], ['crew', 'wild']), space, () => 0.3)
    expect(new Set(s.cards!.deck).size).toBe(8 * 3 + 2)
    expect(s.turn.round).toBe(1)
  })

  it.each([
    [9, 1], // 11 against 12: a miss adds nothing
    [10, 2], // 12: a success adds one
    [15, 3], // 17: beating it by 5 adds one more
  ])('draws by the check: d20 %i gives %i cards', (face, count) => {
    const s = deal(start(PAIR), ['2:bolts', '3:bolts', '4:bolts'], [['ada', face]])
    expect(handsOf(s, 'ada').cards).toHaveLength(count)
    expect(s.log.at(-1)).toEqual({ kind: 'draw', hand: 'ada', count })
  })

  it('gives identical Entities of a shared Side one hand, and a fixed hand no roll', () => {
    const s = start([['ada', 'hand', 'crew'], ['pup-1', 'pup', 'wild'], ['pup-2', 'pup', 'wild'], ['swarm', 'rats', 'wild']])
    expect(Object.keys(s.cards!.hands)).toEqual(['ada', 'wild|unit|pup', 'wild|unit|rats'])
    const drawn = deal(s, ['2:bolts', '3:bolts'], [['wild|unit|rats', 20]])
    expect(handsOf(drawn, 'wild|unit|rats').cards).toEqual(['2:bolts'])
    expect(drawn.log.some((l) => l.kind === 'roll')).toBe(false)
  })

  it('adds a card for every two opposing Entities, past the limit', () => {
    const s = start([['ada', 'hand', 'crew'], ['bo', 'hand', 'crew'], ['cy', 'hand', 'crew'], ['boss', 'alpha', 'wild']])
    const drawn = deal(s, ['2:bolts', '3:bolts', '4:bolts', '5:bolts', '6:bolts'], [['wild|unit|alpha', 20]])
    expect(handsOf(drawn, 'wild|unit|alpha').cards).toHaveLength(3 + 2)
  })

  it('shuffles the discards into a new deck when it runs out', () => {
    const s = start(PAIR)
    const drawn = drawHand(engine, { ...s, cards: { ...s.cards!, deck: ['2:bolts'], discard: ['3:bolts', '4:bolts'] } }, space, 'ada', d20(20))
    expect(handsOf(drawn, 'ada').cards).toHaveLength(3)
    expect(drawn.cards!.discard).toEqual([])
  })
})

describe('turn order', () => {
  const two: Unit[] = [['ada', 'hand', 'crew'], ['bo', 'hand', 'crew'], ['pup-1', 'pup', 'wild']]

  it('plays nothing until every hand has drawn, then the highest card, suit breaking ties', () => {
    let s = deal(start(two), ['5:bolts', '5:gears'], [['ada', 1]])
    expect(playable(engine, s, space)).toEqual([])
    s = deal(s, ['5:gears', '2:cogs'], [['bo', 1], ['wild|unit|pup', 1]])
    expect(playable(engine, s, space)).toEqual([{ hand: 'bo', card: '5:gears', sleeved: false }])
    expect(() => playCard(engine, s, space, { hand: 'ada', card: '5:bolts' })).toThrow('can\'t be played')
  })

  it('gives a card a whole turn, and ends the round only when the cards are gone', () => {
    let s = deal(start(PAIR), ['9:bolts', '2:bolts'], [['ada', 1], ['wild|unit|pup', 1]])
    expect(() => endRound(engine, s, space, still)).toThrow('isn\'t over')
    s = playCard(engine, s, space, { hand: 'ada', card: '9:bolts' })
    expect(() => finishCard(engine, s, space)).toThrow('turns still')
    s = beginMember(engine, s, space, 'ada', still).state
    s = act(engine, s, space, { entity: 'ada', action: 'bite', target: 'pup-1' }, still).state
    s = finishCard(engine, endMember(engine, s, space, still), space)
    s = play(s, 'wild|unit|pup', '2:bolts')
    s = endRound(engine, s, space, still)
    expect(s.turn.round).toBe(2)
    expect(handsOf(s, 'ada')).toMatchObject({ drawn: false, cards: [], played: 0 })
    expect(entity(s, 'pup-1').values.hp).toBe(2)
  })

  it('plays a slow hand\'s cards after every other card', () => {
    const s = deal(start([['ada', 'hand', 'crew'], ['big', 'hulk', 'wild']]), ['2:bolts', '9:gears'], [['ada', 1], ['wild|unit|hulk', 1]])
    expect(playable(engine, s, space)[0]!.hand).toBe('ada')
  })

  it('leaves the other turn orders\' functions alone', () => {
    const s = start(PAIR)
    expect(() => startBattle(engine, s, space, still)).toThrow('startCards')
  })
})

describe('sleeves and interrupts', () => {
  const two: Unit[] = [['ada', 'hand', 'crew'], ['bo', 'hand', 'crew'], ['pup-1', 'pup', 'wild']]
  /** ada holds 9 and 3, bo 8, the pups 7. */
  const dealt = () => deal(start(two), ['9:bolts', '3:gears', '8:bolts', '7:gears'], [['ada', 10], ['bo', 1], ['wild|unit|pup', 1]])

  it('holds one card, which carries over, and swaps it only by discarding the old one', () => {
    let s = holdCard(engine, dealt(), space, 'ada', '9:bolts')
    expect(() => holdCard(engine, s, space, 'ada', '3:gears')).toThrow('sleeve is full')
    s = holdCard(engine, s, space, 'ada', '3:gears', '9:bolts')
    expect(handsOf(s, 'ada')).toMatchObject({ sleeved: ['3:gears'], cards: [] })
    expect(s.cards!.discard).toContain('9:bolts')
    s = play(play(s, 'bo', '8:bolts'), 'wild|unit|pup', '7:gears')
    s = endRound(engine, s, space, still)
    expect(handsOf(s, 'ada').sleeved).toEqual(['3:gears'])
  })

  it('interrupts a turn between actions when it outranks the card in play, then resumes it', () => {
    let s = holdCard(engine, dealt(), space, 'ada', '9:bolts')
    // With ada's 9 sleeved, bo's 8 is next, and the 9 may get in ahead of it.
    expect(playable(engine, s, space).map((p) => p.card)).toEqual(['8:bolts', '9:bolts'])
    s = playCard(engine, s, space, { hand: 'bo', card: '8:bolts' })
    s = beginMember(engine, s, space, 'bo', still).state
    expect(playable(engine, s, space)).toEqual([{ hand: 'ada', card: '9:bolts', sleeved: true }])
    s = play(s, 'ada', '9:bolts')
    expect(s.turn.active).toBe('bo')
    expect(offers(engine, s, space, 'bo').length).toBeGreaterThan(0)
  })

  it('wins a tie against a card from a hand, and can\'t interrupt a higher one', () => {
    let s = deal(start(two), ['8:bolts', '3:gears', '8:gears', '2:bolts'], [['ada', 10], ['bo', 1], ['wild|unit|pup', 1]])
    s = holdCard(engine, s, space, 'ada', '8:bolts')
    s = playCard(engine, s, space, { hand: 'bo', card: '8:gears' })
    expect(playable(engine, s, space).map((p) => p.card)).toEqual(['8:bolts'])

    let low = holdCard(engine, dealt(), space, 'ada', '3:gears')
    low = playCard(engine, low, space, { hand: 'ada', card: '9:bolts' })
    expect(playable(engine, low, space)).toEqual([])
  })
})

describe('turns in a row (VTTER-359)', () => {
  const two: Unit[] = [['ada', 'hand', 'crew'], ['bo', 'hand', 'crew'], ['pup-1', 'pup', 'wild']]
  const begin = (s: BattleState, id: string) => beginMember(engine, s, space, id, still).state
  const end = (s: BattleState) => endMember(engine, s, space, still)

  it('come on the same card, and nobody breaks in or goes on until they are over', () => {
    let s = deal(start(two), ['9:bolts', '3:gears', '8:bolts', '2:bolts'], [['ada', 10], ['bo', 1], ['wild|unit|pup', 1]])
    s = holdCard(engine, s, space, 'ada', '9:bolts')
    s = begin(playCard(engine, s, space, { hand: 'bo', card: '8:bolts' }), 'bo')
    expect(playable(engine, s, space).map((p) => p.card)).toEqual(['9:bolts'])
    entity(s, 'bo').values.encore = 2
    for (const owed of [1, 0]) {
      expect(playable(engine, s, space)).toEqual([])
      s = end(s)
      expect([s.turn.active, entity(s, 'bo').values.encore, s.cards!.plays.at(-1)!.waiting]).toEqual([null, owed, ['bo']])
      expect(playable(engine, s, space)).toEqual([])
      expect(() => finishCard(engine, s, space)).toThrow('turns still to take')
      s = begin(s, 'bo')
    }
    expect(playable(engine, s, space)).toEqual([])
    s = end(s)
    expect(handsOf(s, 'bo').acted).toEqual(['bo'])
    s = finishCard(engine, s, space)
    expect(playable(engine, s, space).map((p) => p.card)).toContain('9:bolts')
  })

  it('go before anyone else on a shared card, and what the card gives comes once', () => {
    let s = start([['ada', 'hand', 'crew'], ['pup-1', 'pup', 'wild'], ['pup-2', 'pup', 'wild']])
    s = deal(s, ['9:bolts', '2:bolts'], [['wild|unit|pup', 1], ['ada', 1]])
    s = begin(playCard(engine, s, space, { hand: 'wild|unit|pup', card: '9:bolts' }), 'pup-2')
    entity(s, 'pup-2').values.encore = 1
    s = end(s)
    expect(() => begin(s, 'pup-1')).toThrow('can\'t start a turn now')
    s = begin(end(begin(s, 'pup-2')), 'pup-1')
    expect(s.turn.active).toBe('pup-1')

    let j = deal(start(PAIR), ['joker:1', '2:bolts'], [['ada', 1], ['wild|unit|pup', 1]])
    j = begin(playCard(engine, j, space, { hand: 'ada', card: 'joker:1' }), 'ada')
    expect(entity(j, 'ada').conditions.map((c) => c.name)).toEqual(['blessed'])
    entity(j, 'ada').values.encore = 1
    expect(entity(begin(end(j), 'ada'), 'ada').conditions).toEqual([])
  })

  it('are over for whoever leaves play', () => {
    let s = deal(start(two), ['9:bolts', '8:bolts', '2:bolts'], [['ada', 1], ['bo', 1], ['wild|unit|pup', 1]])
    s = begin(playCard(engine, s, space, { hand: 'ada', card: '9:bolts' }), 'ada')
    Object.assign(entity(s, 'ada').values, { encore: 2, hp: 0 })
    entity(s, 'ada').inPlay = false
    expect(finishCard(engine, end(s), space).cards!.plays).toEqual([])
  })

  it('hold nobody up once whoever had them is out of play between two of them', () => {
    let s = start([['ada', 'hand', 'crew'], ['pup-1', 'pup', 'wild'], ['pup-2', 'pup', 'wild']])
    s = deal(s, ['joker:1', '2:bolts'], [['wild|unit|pup', 1], ['ada', 1]])
    s = begin(playCard(engine, s, space, { hand: 'wild|unit|pup', card: 'joker:1' }), 'pup-1')
    entity(s, 'pup-1').values.encore = 1
    s = end(s)
    entity(s, 'pup-1').inPlay = false
    s = end(begin(s, 'pup-2'))
    expect(finishCard(engine, s, space).cards!.plays).toEqual([])
  })
})

describe('passing', () => {
  const two: Unit[] = [['ada', 'hand', 'crew'], ['bo', 'hand', 'crew'], ['pup-1', 'pup', 'wild']]

  it('waits until the teammate has drawn', () => {
    const s = deal(start(two), ['9:bolts'], [['ada', 1]])
    expect(() => passCard(engine, s, space, 'ada', '9:bolts', 'bo')).toThrow('yet')
  })

  it('is a Side\'s own rule, apart from whose cards everyone sees (VTTER-360)', () => {
    const open = loadGameSet({
      ...fixture,
      tables: { unit: { ...fixture.tables.unit, properties: { ...fixture.tables.unit.properties, dice: { type: 'pool', default: [], live: true } } } },
      actionEconomy: { turnOrder: 'card-hands', pool: { property: 'dice', clears: 'end-of-turn' }, cards: { ...cards, openSides: ['crew', 'wild'], passSides: ['wild'] } },
    })
    const units: Unit[] = [['ada', 'hand', 'crew'], ['bo', 'hand', 'crew'], ['alpha-1', 'alpha', 'wild'], ['hulk-1', 'hulk', 'wild']]
    let s = deal(start(units), ['9:bolts', '4:gears', '7:gears', '8:gears', '5:cogs'], [['ada', 1], ['bo', 1], ['wild|unit|alpha', 1], ['wild|unit|hulk', 1]])
    expect(() => passCard(open, s, space, 'ada', '9:bolts', 'bo')).toThrow('can\'t pass')
    s = passCard(open, s, space, 'wild|unit|alpha', '7:gears', 'wild|unit|hulk')
    s = holdCard(open, s, space, 'wild|unit|hulk', '5:cogs')
    const hulk = (viewer: string) => cardView(open, s, viewer).hands.find((h) => h.key === 'wild|unit|hulk')!
    expect(hulk('crew')).toMatchObject({ cards: ['7:gears'], sleeved: [null] })
    expect(hulk('wild').sleeved).toEqual(['5:cogs'])
  })

  it('gives an unplayed card to a teammate, within the limit, and never across Sides', () => {
    let s = deal(start(two), ['9:bolts', '3:gears', '4:gears', '8:bolts', '7:gears'],
      [['ada', 15], ['bo', 1], ['wild|unit|pup', 1]])
    expect(() => passCard(engine, s, space, 'wild|unit|pup', '7:gears', 'bo')).toThrow('can\'t pass')
    expect(() => passCard(engine, s, space, 'bo', '8:bolts', 'ada')).toThrow('full')
    s = passCard(engine, s, space, 'ada', '9:bolts', 'bo')
    expect(handsOf(s, 'bo').cards).toEqual(['8:bolts', '9:bolts'])
    expect(playable(engine, s, space)[0]).toMatchObject({ hand: 'bo', card: '9:bolts' })
  })
})

describe('a shared hand', () => {
  const pack: Unit[] = [['ada', 'hand', 'crew'], ['pup-1', 'pup', 'wild'], ['pup-2', 'pup', 'wild']]
  const KEY = 'wild|unit|pup'
  const dealt = () => deal(start(pack), ['9:bolts', '8:bolts', '2:bolts'], [[KEY, 12], ['ada', 1]])

  it('has each Entity act once, split across the cards, all that are left on the last', () => {
    let s = play(dealt(), KEY, '9:bolts', ['pup-1'])
    expect(() => playCard(engine, s, space, { hand: KEY, card: '8:bolts', members: [] })).toThrow('last card')
    expect(() => playCard(engine, s, space, { hand: KEY, card: '8:bolts', members: ['pup-1', 'pup-2'] })).toThrow('can\'t act')
    s = play(s, KEY, '8:bolts', ['pup-2'])
    expect(handsOf(s, KEY).acted).toEqual(['pup-1', 'pup-2'])
  })

  it('gives one attack, and nothing else, on each card after the first', () => {
    let s = playCard(engine, dealt(), space, { hand: KEY, card: '9:bolts' })
    expect(() => beginBonus(engine, s, space, 'pup-1')).toThrow('no bonus')
    for (const id of ['pup-1', 'pup-2']) s = endMember(engine, beginMember(engine, s, space, id, still).state, space, still)
    s = playCard(engine, finishCard(engine, s, space), space, { hand: KEY, card: '8:bolts' })
    s = beginBonus(engine, s, space, 'pup-1')
    expect(offers(engine, s, space, 'pup-1').map((o) => o.action)).toEqual(['bite'])
    s = act(engine, s, space, { entity: 'pup-1', action: 'bite', target: 'ada' }, still).state
    expect(offers(engine, s, space, 'pup-1')).toEqual([])
    s = endMember(engine, s, space, still)
    expect(() => beginBonus(engine, s, space, 'pup-2')).toThrow('no bonus')
    expect(finishCard(engine, s, space).cards!.plays).toEqual([])
  })

  it('keeps its last card while any Entity has yet to act', () => {
    const s = deal(start(pack), ['2:bolts'], [[KEY, 1]])
    expect(() => holdCard(engine, s, space, KEY, '2:bolts')).toThrow('needed this round')
  })
})

describe('a hand with full turns', () => {
  const lair: Unit[] = [['ada', 'hand', 'crew'], ['boss', 'alpha', 'wild']]
  const KEY = 'wild|unit|alpha'

  it('acts on every card, then buys one more turn a round', () => {
    let s = deal(start(lair), ['9:bolts', '8:bolts', '2:bolts'], [[KEY, 1], ['ada', 1]])
    expect(() => extraTurn(engine, s, space, KEY)).toThrow('cards come first')
    s = play(play(play(s, KEY, '9:bolts'), KEY, '8:bolts'), 'ada', '2:bolts')
    s = extraTurn(engine, s, space, KEY)
    expect(s.game.alarm).toBe(1)
    s = finishCard(engine, endMember(engine, beginMember(engine, s, space, 'boss', still).state, space, still), space)
    expect(() => extraTurn(engine, s, space, KEY)).toThrow('no further turn')
  })
})

describe('what an extra turn costs', () => {
  const KEY = 'wild|unit|alpha'
  const paying = (back: string) => loadGameSet({
    ...fixture,
    properties: { ...fixture.properties, bank: { type: 'int', min: 0, default: 7 } },
    tables: { unit: { ...fixture.tables.unit, properties: { ...fixture.tables.unit.properties, dice: { type: 'pool', default: [], live: true } } } },
    actionEconomy: {
      turnOrder: 'card-hands', pool: { property: 'dice', clears: 'end-of-turn' },
      cards: { ...cards, hands: [{ when: 'chief', fullTurns: true, extraTurn: { property: 'alarm', cost: 3, back } }] },
    },
  })

  it('goes into the Property the GameSet names', () => {
    let s = deal(start([['ada', 'hand', 'crew'], ['boss', 'alpha', 'wild']]), ['9:bolts', '2:bolts'], [[KEY, 1], ['ada', 1]])
    while (s.cards!.hands[KEY]!.cards.length) s = play(s, KEY, s.cards!.hands[KEY]!.cards[0]!)
    if (s.cards!.hands.ada!.cards.length) s = play(s, 'ada', s.cards!.hands.ada!.cards[0]!)
    s = extraTurn(paying('bank'), s, space, KEY)
    expect([s.game.alarm, s.game.bank]).toEqual([1, 10])
  })

  it('is refused when it names no Property', () => {
    expect(() => paying('attic')).toThrow(/extraTurn\.back/)
  })
})

describe('followers', () => {
  const units: Unit[] = [['ada', 'hand', 'crew'], ['dog', 'pup', 'crew'], ['pup-1', 'pup', 'wild']]
  const following = () => {
    const placed = units.map(([id, row, side], at) => ({ id, table: 'unit', row, side, at, facing: 0 }))
    const fresh = newBattle(engine, placed, ['crew', 'wild'])
    fresh.entities[1]!.values.leader = 'ada'
    return startCards(engine, fresh, space, still)
  }

  it('draw nothing and act on one of their leader\'s cards each round', () => {
    let s = following()
    expect(Object.keys(s.cards!.hands)).toEqual(['ada', 'wild|unit|pup'])
    s = deal(s, ['9:bolts', '8:bolts', '2:bolts'], [['ada', 10], ['wild|unit|pup', 1]])
    s = play(s, 'ada', '9:bolts', ['ada', 'dog'])
    expect(() => playCard(engine, s, space, { hand: 'ada', card: '8:bolts', members: ['ada', 'dog'] })).toThrow('can\'t act')
  })
})

describe('jokers', () => {
  it('rank above every card, and bless the turn they are played on', () => {
    let s = deal(start(PAIR), ['joker:1', '9:gears'], [['ada', 1], ['wild|unit|pup', 1]])
    s = playCard(engine, s, space, { hand: 'ada', card: 'joker:1' })
    s = beginMember(engine, s, space, 'ada', still).state
    expect(entity(s, 'ada').conditions.map((c) => c.name)).toEqual(['blessed'])
  })

  it('give a held one a single use on a target', () => {
    let s = deal(start(PAIR), ['joker:2'], [['wild|unit|pup', 1]])
    s = useJoker(engine, s, space, 'wild|unit|pup', 'ada', still)
    expect(entity(s, 'ada').conditions.map((c) => c.name)).toEqual(['cursed'])
    expect(() => useJoker(engine, s, space, 'wild|unit|pup', 'ada', still)).toThrow('no joker')
  })
})

describe('surprise', () => {
  it('draws the surprised Side a card only on a successful check, and the other Side as usual', () => {
    const units: Unit[] = [['ada', 'hand', 'crew'], ['bo', 'hand', 'crew'], ['pup-1', 'pup', 'wild']]
    let s = start(units, 'crew')
    expect(s.turn.round).toBe(0)
    s = deal(s, ['9:bolts', '8:bolts', '2:bolts'], [['ada', 20], ['bo', 2], ['wild|unit|pup', 1]])
    expect(handsOf(s, 'ada').cards).toEqual(['9:bolts'])
    expect(handsOf(s, 'bo').cards).toEqual([])
    s = endRound(engine, play(play(s, 'ada', '9:bolts'), 'wild|unit|pup', '8:bolts'), space, still)
    expect(s.turn.round).toBe(1)
    expect(s.cards!.surprised).toBeNull()
  })

  it('draws a surprised Side with no entry nothing', () => {
    const s = deal(start(PAIR, 'wild'), ['9:bolts'], [['wild|unit|pup', 20]])
    expect(handsOf(s, 'wild|unit|pup').cards).toEqual([])
  })
})

describe('what a Side sees', () => {
  const units: Unit[] = [['ada', 'hand', 'crew'], ['pup-1', 'pup', 'wild']]
  const KEY = 'wild|unit|pup'
  /** The pups hold one card up their sleeve and one in hand. */
  const dealt = () => holdCard(engine, deal(start(units), ['9:bolts', '8:gears', '2:cogs'], [[KEY, 12], ['ada', 1]]), space, KEY, '9:bolts')

  it('hides a closed Side\'s cards, its sleeve face down, and the deck, from the other Side', () => {
    const seen = cardView(engine, dealt(), 'crew')
    expect(seen.hands.find((h) => h.key === KEY)).toMatchObject({ cards: [null], sleeved: [null] })
    expect(seen.hands.find((h) => h.key === 'ada')!.cards).toEqual(['2:cogs'])
    expect(JSON.stringify(seen)).not.toMatch(/9:bolts|8:gears/)
  })

  it('shows open hands to everyone, and every hand to whoever runs the table', () => {
    expect(cardView(engine, dealt(), 'wild').hands.find((h) => h.key === 'ada')!.cards).toEqual(['2:cogs'])
    expect(cardView(engine, dealt(), 'all').hands.find((h) => h.key === KEY)!.sleeved).toEqual(['9:bolts'])
  })

  it('keeps unplayed cards out of the log', () => {
    expect(JSON.stringify(dealt().log)).not.toMatch(/9:bolts|8:gears/)
  })
})

describe('the GameSet check', () => {
  const broken = (change: object) => () => loadGameSet({ ...fixture, actionEconomy: { ...fixture.actionEconomy, cards: { ...cards, ...change } } })

  it.each<[string, object, RegExp]>([
    ['a draw check nothing defines', { draw: { ...cards.draw, check: 'nope' } }, /no DiceCheck "nope"/],
    ['a Side nothing has', { openSides: ['ghosts'] }, /no Side "ghosts"/],
    ['a hand rule reading nothing', { hands: [{ when: 'winged' }] }, /"winged" is read/],
    ['a joker effect nothing defines', { jokers: { held: { wild: 'nope' } } }, /no effect "nope"/],
    ['a follower Property nothing has', { follower: 'owner' }, /no Entity has the Property "owner"/],
    ['a count of turns in a row nothing has', { again: 'owed' }, /no Entity has the Property "owed"/],
  ])('refuses %s', (_, change, message) => {
    expect(broken(change)).toThrow(GameSetError)
    expect(broken(change)).toThrow(message)
  })
})
