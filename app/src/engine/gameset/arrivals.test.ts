// Who joins a fight under way, and when they first act (VTTER-353): the GameSet says, for either turn order the engine runs. On a
// made-up GameSet, which none of the code names.
import { describe, expect, it } from 'vitest'
import { beginTurn, endTurn, newBattle, startBattle } from './battle.ts'
import { applyFight, buildFight, enterFight, type Fight, type FightAlly, type FightRequest, type FightRules, fightView, loadFightRules, removeFoes } from './fight.ts'
import { loadGameSet } from './load.ts'
import { takePlaces, turnOrder } from './order.ts'
import { openSpace as space } from './space.ts'

const dice = () => 0.5
const entity = (more: object = {}) => ({
  object: 'entity', removedWhen: 'hp <= 0', rows: { blank: {} },
  properties: { side: { type: 'string', live: true }, hp: { type: 'int', min: 0, default: 5, live: true }, leader: { type: 'string', default: '', live: true }, dice: { type: 'pool', default: [], live: true }, ...more },
})
const base = {
  gameSet: 'sparkyard', version: '1.0.0', notes: [{ text: 'Made up.' }], playedFrom: ['scenario'], gm: 'required', sides: { fixed: ['crew', 'drones'] },
  movement: 'hex', dice: 'server', properties: {}, tables: { hand: entity(), drone: entity() }, effects: {}, conditions: { soggy: {} }, actions: {},
}
const version = {
  ...base, turnOrder: 'card-hands',
  actionEconomy: {
    turnOrder: 'card-hands', pool: { property: 'dice', clears: 'end-of-turn' },
    cards: { deck: { ranks: ['1', '2', '3', '4', '5', '6', '7'], suits: ['bolts', 'cogs'], jokers: 0 }, draw: { check: 'ready', base: 1, gain: [], max: 1 }, sleeves: 0, openSides: ['crew'], sharedSides: ['drones'], bonusTrait: 'x', hands: [], follower: 'leader' },
  },
  diceChecks: { ready: { type: 'add-and-beat', dice: 'd20', add: '0', against: 1 } },
}
const combat = {
  sides: ['crew', 'drones'], characters: { table: 'hand', row: 'blank', fields: {} }, foes: { table: 'drone', fields: {} },
  allies: { row: 'blank', leader: 'leader', set: {}, fields: {} },
  mirror: [{ live: 'sparks', value: 'hp' }, { live: 'soggy', condition: 'soggy' }], table: [], setup: [], byHand: [], show: {}, labels: { suits: {}, joker: '', extraTurn: '', draw: '', won: {} },
}
const GM = { id: 'gm', gm: true }
const person = (id: string, live = {}) => ({ id, name: id, owner: `player of ${id}`, sheet: {}, maxima: {}, live })
const drone = (id = 'd', count = 1) => ({ id, name: 'Drone', count, block: {} })
const pet = (leader: string): FightAlly => ({ id: `pet-${leader}`, name: `${leader}'s pet`, leader, owner: `player of ${leader}`, block: {} })

function fightOf(more: object = {}, foes = 2) {
  const rules: FightRules = loadFightRules({ combat: { ...combat, ...more }, version })
  const fight = buildFight(rules, { characters: [person('ada')], foes: [drone('d', foes)], table: { live: {}, bag: {}, pot: {}, apartHeld: 0, apartPot: 0 }, setup: {} }, dice)
  const go = (f: Fight, r: FightRequest) => applyFight(rules, f, r, GM, dice)
  return { rules, fight, go, order: (f: Fight) => fightView(rules, f, GM).order }
}
const drawn = (t: ReturnType<typeof fightOf>) => Object.keys(t.fight.state.cards!.hands).reduce((f, hand) => t.go(f, { do: 'draw', hand }), t.fight)
/** Plays the cards out until the round is over. */
function playOut(t: ReturnType<typeof fightOf>, from: Fight): Fight {
  let f = from
  for (let i = 0; i < 100; i++) {
    const { can, active, round } = fightView(t.rules, f, GM)
    const next: FightRequest | undefined = can.draw.length ? { do: 'draw', hand: can.draw[0]! } : active ? { do: 'endTurn' } : can.begin.length ? { do: 'begin', entity: can.begin[0]! }
      : can.finish ? { do: 'finish' } : can.play.length ? { do: 'play', hand: can.play[0]!.hand, card: can.play[0]!.card } : undefined
    if (!next) return t.go(f, { do: 'endRound' })
    f = t.go(f, next)
    if (fightView(t.rules, f, GM).round !== round) return f
  }
  throw new Error('The round never ended')
}

describe('joining a card game', () => {
  it('waits for the next round where the GameSet says so, or says nothing', () => {
    for (const more of [{}, { arrivals: 'next-round' }]) {
      const t = fightOf(more)
      const before = drawn(t)
      const { fight, ids } = enterFight(t.rules, before, { foes: [{ foe: drone('scout') }], characters: [person('bo')] })
      expect(ids).toEqual(['scout-1', 'bo'])
      expect(fight.state.cards).toEqual(before.state.cards)
      expect(t.order(fight)).toEqual({ ...t.order(before), joining: ids })
      const next = playOut(t, fight)
      expect(t.order(next).joining).toBeUndefined()
      expect(t.order(next).toDraw.flat()).toEqual(expect.arrayContaining(ids))
    }
  })

  it('draws at once where the GameSet says so, and leaves the turn under way alone', () => {
    const t = fightOf({ arrivals: 'this-round' })
    let f = drawn(t)
    const [first] = fightView(t.rules, f, GM).can.play
    f = t.go(f, { do: 'play', hand: first!.hand, card: first!.card })
    const { active } = fightView(t.rules, f = t.go(f, { do: 'begin', entity: fightView(t.rules, f, GM).can.begin[0]! }), GM)
    expect(active).not.toBeNull()
    const { fight } = enterFight(t.rules, f, { foes: [{ foe: drone('scout', 2) }], characters: [person('bo')] })
    expect(fight.state.turn).toEqual(f.state.turn)
    expect(fight.state.cards!.plays).toEqual(f.state.cards!.plays)
    expect(t.order(fight).toDraw).toEqual([['scout-1', 'scout-2'], ['bo']])
    expect(t.go(fight, { do: 'endTurn' }).state.turn.active).toBeNull()
    // Each acts before the round is over.
    const acted = playOut(t, fight).state.log.flatMap((l) => (l.kind === 'turn' ? [l.entity] : []))
    expect(acted).toEqual(expect.arrayContaining(['scout-1', 'scout-2', 'bo']))
  })

  it('shares its kind’s hand this round while that has cards, and waits once it is spent', () => {
    const t = fightOf({ arrivals: 'this-round' })
    const fresh = enterFight(t.rules, t.fight, { foes: [{ foe: drone() }] })
    expect(fresh.fight.state.cards!.hands['drones|drone|d']!.members).toEqual(['d-1', 'd-2', 'd-3'])
    const spent = drawn(t)
    spent.state.cards!.hands['drones|drone|d']!.cards = []
    const late = enterFight(t.rules, spent, { foes: [{ foe: drone() }] })
    expect(t.order(late.fight).joining).toEqual(['d-3'])
  })

  it('brings a character in as they are, with an ally who waits with them', () => {
    const t = fightOf()
    const { fight, ids } = enterFight(t.rules, t.fight, { characters: [person('bo', { sparks: 2, soggy: true })], allies: [pet('bo'), pet('ada')] })
    expect(ids).toEqual(['bo', 'pet-bo', 'pet-ada'])
    const bo = fight.state.entities.find((e) => e.id === 'bo')!
    expect(bo.conditions.map((c) => c.name)).toEqual(['soggy'])
    expect(fight.rows.hand!.bo).toMatchObject({ hp: 2 })
    expect(fight.owners).toMatchObject({ ada: 'player of ada', bo: 'player of bo', 'pet-bo': 'player of bo' })
    // Ada's acts on her card, this round.
    expect(t.order(fight).joining).toEqual(['bo', 'pet-bo'])
  })

  it('refuses anyone twice, a fight that waits for something and one that is over', () => {
    const t = fightOf()
    expect(() => enterFight(t.rules, t.fight, { characters: [person('ada')] })).toThrow('already in the fight')
    const waiting: Fight = { ...t.fight, pending: { kind: 'roll', request: { do: 'act', entity: 'd-1', action: 'x' }, by: 'gm', target: 'ada' } }
    expect(() => enterFight(t.rules, waiting, { foes: [{ foe: drone() }] })).toThrow('Finish what is under way')
    expect(() => enterFight(t.rules, removeFoes(t.fight, ['d-1', 'd-2']), { foes: [{ foe: drone() }] })).toThrow('over')
  })

  it('numbers newcomers after those of their kind, and leaves a lone one plain', () => {
    const t = fightOf()
    const named = (foe: ReturnType<typeof drone>) => {
      const { fight, ids } = enterFight(t.rules, t.fight, { foes: [{ foe }] })
      return ids.map((id) => fight.names[id])
    }
    expect(named(drone('d', 2))).toEqual(['Drone 3', 'Drone 4'])
    expect(named({ ...drone('scout'), name: 'Scout' })).toEqual(['Scout'])
    expect(named({ ...drone('scout', 2), name: 'Scout' })).toEqual(['Scout 1', 'Scout 2'])
  })
})

describe('joining where Sides take turns', () => {
  const plain = loadGameSet({ ...base, turnOrder: 'alternate-entities', actionEconomy: { turnOrder: 'alternate-entities', pool: { property: 'dice', clears: 'end-of-turn' } } })
  const at = (id: string, side: 'crew' | 'drones') => ({ id, table: side === 'crew' ? 'hand' : 'drone', row: 'blank', side, at: 0, facing: 0 })
  const begun = () => {
    const s = startBattle(plain, newBattle(plain, [at('ada', 'crew'), at('d', 'drones')], ['crew', 'drones']), space, dice)
    const out = beginTurn(plain, s, space, s.turn.side === 'crew' ? 'ada' : 'd', dice)
    return { ...out.state, entities: [...out.state.entities, ...newBattle(plain, [at('bo', 'crew')], ['crew', 'drones']).entities] }
  }
  const whole = (state: ReturnType<typeof begun>) => turnOrder(plain, state, space, 'all')

  it('gives a turn in this round or none until the next, and the one acting goes on', () => {
    const s = begun()
    const now = takePlaces(plain, s, space, ['bo'], true)
    expect(whole(now).turns.flatMap((t) => t.who)).toContain('bo')
    expect(whole(now).joining).toBeUndefined()

    let later = takePlaces(plain, s, space, ['bo'], false)
    expect(later.turn.active).toBe(s.turn.active)
    expect(whole(later).turns.flatMap((t) => t.who)).not.toContain('bo')
    expect(whole(later).joining).toEqual(['bo'])
    later = endTurn(plain, later, space, dice)
    later = endTurn(plain, beginTurn(plain, later, space, later.turn.side === 'crew' ? 'ada' : 'd', dice).state, space, dice)
    expect(later.turn.round).toBe(2)
    expect(whole(later).joining).toBeUndefined()
    expect(whole(later).turns.flatMap((t) => t.who)).toContain('bo')
  })
})
