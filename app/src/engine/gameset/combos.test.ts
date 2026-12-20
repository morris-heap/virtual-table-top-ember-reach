// Pairs played together under `card-hands` (VTTER-218), tested on a made-up GameSet: the tests are about the engine, not
// about any one game.

import { describe, expect, it } from 'vitest'
import { newBattle } from './battle.ts'
import {
  beginMember, cardView, drawHand, endMember, finishCard, holdCard, passCard, pairs, playable, playCard, playCombo,
  startCards,
} from './cards.ts'
import { GameSetError, loadGameSet } from './load.ts'
import { openSpace } from './space.ts'
import type { BattleState, Rng } from './types.ts'

const combos = {
  ranks: ['8', '9'],
  sides: { crew: ['true'], wild: ['trained', 'herd'] },
  suits: {
    bolts: [{ each: 'spark' }, { each: 'spark', finisher: 'crown' }],
    cogs: [{ finisher: 'wind' }, { finisher: 'wind' }],
  },
  rank: { '9': { each: 'hum' } },
  jokers: { each: 'frenzy' },
}

const cards = {
  deck: { ranks: ['2', '3', '4', '5', '6', '7', '8', '9'], suits: ['bolts', 'cogs', 'gears'], jokers: 2 },
  draw: { check: 'ready', base: 1, gain: [{ margin: 0, cards: 1 }, { margin: 5, cards: 1 }], max: 3 },
  sleeves: 1,
  openSides: ['crew'],
  sharedSides: ['wild'],
  bonusTrait: 'attack',
  follower: 'leader',
  combos,
}

const note = (text: string) => ({ do: 'note', text })

const fixture = {
  gameSet: 'sparkyard', version: '1.0.0', notes: [{ text: 'A made-up GameSet for the combo tests.' }],
  playedFrom: ['scenario'], gm: 'required', sides: { fixed: ['crew', 'wild'] },
  turnOrder: 'card-hands', movement: 'hex', dice: 'server',
  tables: {
    unit: {
      object: 'entity', removedWhen: 'hp <= 0',
      properties: {
        side: { type: 'string', live: true }, hp: { type: 'int', min: 0 }, nerve: { type: 'int' },
        trained: { type: 'boolean', default: false, live: true }, herd: { type: 'boolean', default: false, live: true },
        leader: { type: 'string', default: '', live: true },
      },
      rows: {
        hand: { hp: 5, nerve: 2 }, pup: { hp: 3, nerve: 0 },
        drone: { hp: 3, nerve: 0, trained: true }, ox: { hp: 3, nerve: 0, herd: true },
      },
    },
  },
  actionEconomy: { turnOrder: 'card-hands', cards },
  diceChecks: { ready: { type: 'add-and-beat', dice: 'd20', add: 'nerve', against: 12 } },
  effects: {
    spark: [note('spark')],
    crown: [note('crown')],
    wind: [note('wind')],
    hum: [{ do: 'apply', condition: 'humming', until: 'start-of-turn' }],
    frenzy: [{ do: 'apply', condition: 'frenzied', until: 'end-of-round' }],
  },
  conditions: { humming: {}, frenzied: {} },
  actions: {
    bite: { traits: ['attack'], when: 'target.side != side', steps: [note('bite')], grantedBy: 'basic' },
  },
}

const engine = loadGameSet(fixture)
const space = openSpace
const d20 = (face: number): Rng => () => (face - 0.5) / 20
const still: Rng = () => 0.999999

type Unit = [id: string, row: string, side: 'crew' | 'wild', leader?: string]

/** Deals each hand named its cards: a low roll draws one card, a high one three. */
function deal(units: Unit[], draws: [hand: string, cards: string[]][]): BattleState {
  const placed = units.map(([id, row, side], at) => ({ id, table: 'unit', row, side, at, facing: 0 }))
  const fresh = newBattle(engine, placed, ['crew', 'wild'])
  units.forEach(([, , , leader], i) => { if (leader) fresh.entities[i]!.values.leader = leader })
  let s = startCards(engine, fresh, space, still)
  for (const [hand, held] of draws) {
    s = { ...s, cards: { ...s.cards!, deck: [...held] } }
    s = drawHand(engine, s, space, hand, d20(held.length === 1 ? 1 : held.length === 2 ? 12 : 20))
  }
  return s
}

const handOf = (s: BattleState, key: string) => s.cards!.hands[key]!
const entity = (s: BattleState, id: string) => s.entities.find((e) => e.id === id)!
const has = (s: BattleState, id: string) => entity(s, id).conditions.map((c) => c.name)
const notes = (s: BattleState, id: string) => s.log.flatMap((l) => (l.kind === 'note' && l.entity === id ? [l.text] : []))
const card = (hand: string, held: string, member = hand) => ({ hand, card: held, member })
const begin = (s: BattleState, id: string) => beginMember(engine, s, space, id, still).state
const end = (s: BattleState) => endMember(engine, s, space, still)

const TRIO: Unit[] = [['ada', 'hand', 'crew'], ['bo', 'hand', 'crew'], ['pup-1', 'pup', 'wild']]
const PUPS = 'wild|unit|pup'
/** ada holds a 9, bo a 9, the pup a 2. */
const nines = () => deal(TRIO, [['ada', ['9:cogs']], ['bo', ['9:bolts']], [PUPS, ['2:gears']]])

describe('pairs', () => {
  it('are two cards of one pair rank held by two Entities of a Side', () => {
    expect(pairs(engine, nines(), space, 'all')).toEqual([{
      rank: '9',
      cards: [
        { hand: 'ada', card: '9:cogs', sleeved: false, members: ['ada'] },
        { hand: 'bo', card: '9:bolts', sleeved: false, members: ['bo'] },
      ],
      playable: true,
    }])
  })

  it('are not made by a rank that doesn\'t pair, by two ranks, or across Sides', () => {
    for (const [a, b, c] of [['7:cogs', '7:bolts', '2:gears'], ['9:cogs', '8:bolts', '2:gears'], ['9:cogs', '2:bolts', '9:gears']]) {
      const s = deal(TRIO, [['ada', [a!]], ['bo', [b!]], [PUPS, [c!]]])
      expect(pairs(engine, s, space, 'all')).toEqual([])
    }
  })

  it('appear once a card is passed to a second Entity', () => {
    let s = deal(TRIO, [['ada', ['9:cogs', '9:bolts']], ['bo', ['2:bolts']], [PUPS, ['2:gears']]])
    expect(pairs(engine, s, space, 'all')).toEqual([])
    s = passCard(engine, s, space, 'ada', '9:bolts', 'bo')
    expect(pairs(engine, s, space, 'all')).toHaveLength(1)
  })

  it('wait for their turn, behind a higher card', () => {
    const s = deal(TRIO, [['ada', ['8:cogs']], ['bo', ['8:bolts']], [PUPS, ['9:gears']]])
    expect(pairs(engine, s, space, 'all')[0]!.playable).toBe(false)
    expect(() => playCombo(engine, s, space, { cards: [card('ada', '8:cogs'), card('bo', '8:bolts')] })).toThrow('can\'t be played')
  })

  it('show only to those who may see the hands', () => {
    const s = deal([['ada', 'hand', 'crew'], ['d-1', 'drone', 'wild'], ['d-2', 'drone', 'wild']],
      [['ada', ['2:cogs']], ['wild|unit|drone', ['9:cogs', '9:bolts']]])
    expect(pairs(engine, s, space, 'crew')).toEqual([])
    expect(pairs(engine, s, space, 'wild')).toHaveLength(1)
  })
})

describe('who may combo', () => {
  const foes = (a: string, b: string) => deal(
    [['ada', 'hand', 'crew'], ['x', a, 'wild'], ['y', b, 'wild']],
    [['ada', ['2:cogs']], [`wild|unit|${a}`, ['9:cogs']], [`wild|unit|${b}`, ['9:bolts']]])

  it('takes one formula that holds for both', () => {
    expect(pairs(engine, foes('drone', 'ox'), space, 'all')).toEqual([])
    const plain = deal([['ada', 'hand', 'crew'], ['pup-1', 'pup', 'wild'], ['pup-2', 'pup', 'wild']],
      [['ada', ['2:cogs']], [PUPS, ['9:cogs', '9:bolts']]])
    expect(pairs(engine, plain, space, 'all')).toEqual([])
    expect(() => playCombo(engine, plain, space, { cards: [card(PUPS, '9:cogs', 'pup-1'), card(PUPS, '9:bolts', 'pup-2')] }))
      .toThrow('can\'t combo')
  })

  it('ends when the trait is turned off', () => {
    const s = deal([['ada', 'hand', 'crew'], ['d-1', 'drone', 'wild'], ['d-2', 'drone', 'wild']],
      [['ada', ['2:cogs']], ['wild|unit|drone', ['9:cogs', '9:bolts']]])
    expect(pairs(engine, s, space, 'all')).toHaveLength(1)
    entity(s, 'd-1').values.trained = false
    expect(pairs(engine, s, space, 'all')).toEqual([])
  })
})

describe('a combined turn', () => {
  const play = (s: BattleState) => playCombo(engine, s, space, { cards: [card('ada', '9:cogs'), card('bo', '9:bolts')] })

  it('spends both cards and gives each a turn, in either order', () => {
    let s = play(nines())
    expect(handOf(s, 'ada').cards).toEqual([])
    expect(handOf(s, 'bo').cards).toEqual([])
    expect(s.cards!.discard).toEqual(['9:cogs', '9:bolts'])
    expect(s.cards!.plays.at(-1)).toMatchObject({ waiting: ['ada', 'bo'], combo: { members: ['ada', 'bo'] } })
    expect(cardView(engine, s, 'wild').playing[0]!.combo).toEqual({ members: ['ada', 'bo'], cards: ['9:cogs', '9:bolts'] })
    expect(s.log.at(-1)).toEqual({ kind: 'combo', members: ['ada', 'bo'], cards: ['9:cogs', '9:bolts'] })
    s = end(begin(end(begin(s, 'bo')), 'ada'))
    s = finishCard(engine, s, space)
    expect(handOf(s, 'ada').acted).toEqual(['ada'])
    expect(handOf(s, 'bo').acted).toEqual(['bo'])
  })

  it('gives each their part as their turn begins, and the finisher theirs', () => {
    let s = play(nines())
    s = begin(s, 'bo')
    // cogs has only a finisher cell; bolts gives each a spark and the finisher a crown; the rank hums.
    expect(notes(s, 'bo')).toEqual(['spark'])
    expect(has(s, 'bo')).toEqual(['humming'])
    s = begin(end(s), 'ada')
    expect(notes(s, 'ada')).toEqual(['spark', 'wind', 'crown'])
    expect(has(s, 'ada')).toEqual(['humming'])
  })

  it('can\'t be taken by one Entity, or with a card not held', () => {
    const s = deal(TRIO, [['ada', ['9:cogs', '9:bolts']], ['bo', ['2:bolts']], [PUPS, ['2:gears']]])
    expect(() => playCombo(engine, s, space, { cards: [card('ada', '9:cogs'), card('ada', '9:bolts')] })).toThrow('two Entities')
    expect(() => playCombo(engine, s, space, { cards: [card('ada', '9:cogs'), card('bo', '9:gears')] })).toThrow('two cards held')
    expect(() => playCombo(engine, s, space, { cards: [card('ada', '9:cogs'), card('ada', '9:cogs', 'bo')] })).toThrow('two cards held')
  })

  it('takes a sleeved card, and can interrupt with it', () => {
    let s = deal(TRIO, [['ada', ['9:cogs', '3:gears']], ['bo', ['9:bolts', '2:cogs']], [PUPS, ['8:gears']]])
    s = holdCard(engine, s, space, 'ada', '9:cogs')
    s = holdCard(engine, s, space, 'bo', '9:bolts')
    s = begin(playCard(engine, s, space, { hand: PUPS, card: '8:gears' }), 'pup-1')
    expect(pairs(engine, s, space, 'all')[0]!.playable).toBe(true)
    s = play(s)
    // Neither of the pair's own sleeves can cut into their combo.
    expect(playable(engine, s, space)).toEqual([])
    s = finishCard(engine, end(begin(end(begin(s, 'ada')), 'bo')), space)
    expect(s.turn.active).toBe('pup-1')
    expect(handOf(s, 'ada').sleeved).toEqual([])
  })

  it('can\'t pull in an Entity whose turn it interrupts', () => {
    let s = deal(TRIO, [['ada', ['8:gears', '9:cogs']], ['bo', ['9:bolts', '2:cogs']], [PUPS, ['2:gears']]])
    s = holdCard(engine, s, space, 'ada', '9:cogs')
    s = holdCard(engine, s, space, 'bo', '9:bolts')
    s = begin(playCard(engine, s, space, { hand: 'ada', card: '8:gears' }), 'ada')
    expect(pairs(engine, s, space, 'all')).toEqual([])
    expect(() => play(s)).toThrow('already taking a turn')
  })

  it('takes a follower of either along', () => {
    let s = deal([...TRIO, ['dog', 'pup', 'crew', 'bo']], [['ada', ['9:cogs']], ['bo', ['9:bolts']], [PUPS, ['2:gears']]])
    s = playCombo(engine, s, space, { cards: [card('ada', '9:cogs'), card('bo', '9:bolts')], followers: ['dog'] })
    for (const id of ['ada', 'bo', 'dog']) s = end(begin(s, id))
    expect(handOf(s, 'bo').acted).toEqual(['bo', 'dog'])
    expect(notes(s, 'dog')).toEqual([])
  })

  it('leaves a shared hand a card for those still to act', () => {
    const s = deal(
      [['ada', 'hand', 'crew'], ['d-1', 'drone', 'wild'], ['d-2', 'drone', 'wild'], ['d-3', 'drone', 'wild']],
      [['ada', ['2:cogs']], ['wild|unit|drone', ['9:cogs', '9:bolts']]])
    const both = { cards: [card('wild|unit|drone', '9:cogs', 'd-1'), card('wild|unit|drone', '9:bolts', 'd-2')] as const }
    expect(() => playCombo(engine, s, space, { cards: [...both.cards] })).toThrow('last card')
  })

  it('gives a shared hand playing two cards its bonus attack', () => {
    let s = deal([['ada', 'hand', 'crew'], ['d-1', 'drone', 'wild'], ['d-2', 'drone', 'wild']],
      [['ada', ['2:cogs']], ['wild|unit|drone', ['9:cogs', '9:bolts']]])
    s = playCombo(engine, s, space, { cards: [card('wild|unit|drone', '9:cogs', 'd-1'), card('wild|unit|drone', '9:bolts', 'd-2')] })
    expect(s.cards!.plays.at(-1)!.bonus).toBe(true)
  })

  it('plays two jokers, with their effect on each', () => {
    let s = deal(TRIO, [['ada', ['joker:1']], ['bo', ['joker:2']], [PUPS, ['2:gears']]])
    expect(pairs(engine, s, space, 'all')[0]).toMatchObject({ rank: 'joker', playable: true })
    s = playCombo(engine, s, space, { cards: [card('ada', 'joker:1'), card('bo', 'joker:2')] })
    s = begin(s, 'ada')
    expect(has(s, 'ada')).toEqual(['frenzied'])
    expect(has(begin(end(s), 'bo'), 'bo')).toEqual(['frenzied'])
  })
})

describe('the combo check', () => {
  const broken = (change: object) => () => loadGameSet({ ...fixture, actionEconomy: { ...fixture.actionEconomy, cards: { ...cards, combos: { ...combos, ...change } } } })

  it.each<[string, object, RegExp]>([
    ['a rank the deck lacks', { ranks: ['8', 'K'] }, /different ranks of the deck/],
    ['a suit the deck lacks', { suits: { ...combos.suits, nails: combos.suits.bolts } }, /no suit "nails"/],
    ['a suit short a cell', { suits: { bolts: [{ each: 'spark' }] } }, /one cell for each/],
    ['an effect nothing defines', { jokers: { each: 'nope' } }, /no effect "nope"/],
    ['an empty cell', { jokers: {} }, /one or both/],
    ['a Side nothing has', { sides: { ghosts: ['true'] } }, /no Side "ghosts"/],
    ['a formula reading nothing', { sides: { crew: ['winged'] } }, /"winged" is read/],
    ['a rank entry that doesn\'t pair', { rank: { '2': { each: 'hum' } } }, /doesn't pair/],
  ])('refuses %s', (_, change, message) => {
    expect(broken(change)).toThrow(GameSetError)
    expect(broken(change)).toThrow(message)
  })
})
