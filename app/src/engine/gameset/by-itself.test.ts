// What a fight does with nobody asking (VTTER-360): hands drawn as a round starts, a spent round ended, and the fight over once one
// Side is left. The GameSet says which; on a made-up one, which none of the code names.
import { describe, expect, it } from 'vitest'
import { applyFight, buildFight, drawsByChoice, type Fight, type FightRequest, type FightRules, fightView, loadFightRules, removeFoes, runOn, type Viewer } from './fight.ts'
import type { Rng } from './types.ts'

const dice: Rng = () => 0.5
const entity = (more: object = {}) => ({
  object: 'entity', removedWhen: 'hp <= 0', rows: { blank: {} },
  properties: {
    side: { type: 'string', live: true }, hp: { type: 'int', min: 0, default: 5, live: true }, leader: { type: 'string', default: '', live: true },
    foreman: { type: 'boolean', default: false }, dice: { type: 'pool', default: [], live: true }, ...more,
  },
})
const version = {
  gameSet: 'sparkyard', version: '1.0.0', notes: [{ text: 'Made up.' }], playedFrom: ['scenario'], gm: 'required', sides: { fixed: ['crew', 'drones'] },
  movement: 'hex', dice: 'server', properties: { steam: { type: 'int', min: 0, default: 0 } }, effects: {}, conditions: {},
  tables: { hand: entity(), drone: entity({ foreman: { type: 'boolean', default: true } }) },
  actions: {
    zap: { grantedBy: 'basic', traits: ['strike'], when: 'target.side != side', steps: [{ do: 'add', property: 'hp', target: 'target', value: -5 }] },
    ask: { grantedBy: 'basic', steps: [{ do: 'ask', who: 'player', as: 'much', min: 0, max: 2 }] },
  },
  turnOrder: 'card-hands',
  actionEconomy: {
    turnOrder: 'card-hands', pool: { property: 'dice', clears: 'end-of-turn' },
    cards: {
      deck: { ranks: ['1', '2', '3', '4', '5', '6', '7', '8', '9'], suits: ['bolts', 'cogs'], jokers: 0 },
      draw: { check: 'ready', base: 1, gain: [{ margin: 5, cards: 1 }], max: 2 }, sleeves: 1, openSides: ['crew'], sharedSides: ['drones'], bonusTrait: 'strike',
      hands: [{ when: 'foreman', extraTurn: { property: 'steam', cost: 2 } }], follower: 'leader',
    },
  },
  diceChecks: { ready: { type: 'add-and-beat', dice: 'd20', add: '0', against: 10 } },
}
const combat = {
  sides: ['crew', 'drones'], characters: { table: 'hand', row: 'blank', fields: {} }, foes: { table: 'drone', fields: {} }, mirror: [], table: [], setup: [],
  byHand: [], show: {}, labels: { suits: {}, joker: '', extraTurn: 'Overtime', draw: '', won: {} },
}
const ALL = { byItself: { rounds: true, end: true, draws: { drones: 'always', crew: 'choice' } } }
const GM: Viewer = { id: 'gm', gm: true }
const person = (id: string) => ({ id, name: id, owner: `player of ${id}`, sheet: {}, maxima: {}, live: {} })
const drone = (id: string, count = 1) => ({ id, name: id, count, block: {} })

function table(more: object = {}, foes = [drone('d')]) {
  const rules: FightRules = loadFightRules({ combat: { ...combat, ...more }, version })
  const fight = buildFight(rules, { characters: [person('ada'), person('bo')], foes, table: { live: {}, bag: {}, pot: {}, apartHeld: 0, apartPot: 0 }, setup: {} }, dice)
  return {
    rules, fight,
    go: (f: Fight, ...asked: FightRequest[]) => asked.reduce((g, r) => applyFight(rules, g, r, GM, dice), f),
    on: (f: Fight, auto: string[] = [], rng = dice) => runOn(rules, f, auto, rng),
  }
}
type Table = ReturnType<typeof table>
/** The hands as the test wants them, all drawn. */
const deal = (fight: Fight, cards: Record<string, string[]>): Fight => {
  const next = structuredClone(fight)
  for (const h of Object.values(next.state.cards!.hands)) Object.assign(h, { drawn: true, cards: cards[h.members[0]!] ?? [], sleeved: [] })
  return next
}
const keyOf = (f: Fight, member: string) => Object.values(f.state.cards!.hands).find((h) => h.members.includes(member))!.key
const roundOf = (f: Fight) => f.state.turn.round
const play = (f: Fight, member: string, card: string): FightRequest => ({ do: 'play', hand: keyOf(f, member), card })
const drawnBy = (f: Fight) => Object.values(f.state.cards!.hands).filter((h) => h.drawn).flatMap((h) => h.members)

describe('a GameSet that says nothing of it', () => {
  it('draws, ends its rounds and closes its fights by hand, and keeps its foes\' cards to itself', () => {
    const t = table()
    expect(t.on(t.fight, ['player of ada'])).toBe(t.fight)
    expect(drawsByChoice(t.rules)).toBe(false)
    const dealt = deal(t.fight, { ada: ['3:cogs'], d: ['7:bolts'] })
    const seen = fightView(t.rules, dealt, { id: 'player of ada', gm: false })
    expect(seen.hands.find((h) => h.members?.includes('d'))!.cards).toEqual([null])
    const spent = deal(t.fight, {})
    expect(t.on(spent)).toBe(spent)
    expect(fightView(t.rules, spent, GM).can.endRound).toBe(true)
    expect(roundOf(t.go(spent, { do: 'endRound' }))).toBe(roundOf(spent) + 1)
  })
})

describe('a round that ends by itself', () => {
  const last = (t: Table, cards: Record<string, string[]> = { ada: ['3:cogs'] }) => deal(t.fight, cards)

  it('goes once the last card is played and its turn is over', () => {
    const t = table(ALL)
    const start = last(t)
    const played = t.go(start, play(start, 'ada', '3:cogs'))
    expect(t.on(played)).toBe(played)
    const turn = t.go(played, { do: 'begin', entity: 'ada' })
    expect(t.on(turn)).toBe(turn)
    const next = t.on(t.go(turn, { do: 'endTurn' }, { do: 'finish' }))
    expect(roundOf(next)).toBe(roundOf(start) + 1)
    // The foes' new hand is there with it, and nobody else's.
    expect(drawnBy(next)).toEqual(['d'])
  })

  it('goes once the last card is held back, which stays where it is', () => {
    const t = table(ALL)
    const start = last(t)
    const next = t.on(t.go(start, { do: 'hold', hand: keyOf(start, 'ada'), card: '3:cogs' }))
    expect(roundOf(next)).toBe(roundOf(start) + 1)
    expect(next.state.cards!.hands[keyOf(next, 'ada')]!.sleeved).toEqual(['3:cogs'])
  })

  it('waits for a bonus action, and goes once it is taken or passed', () => {
    const t = table(ALL)
    const start = last(t, { d: ['7:bolts', '4:bolts'] })
    let f = t.go(start, play(start, 'd', '7:bolts'), { do: 'begin', entity: 'd' }, { do: 'endTurn' }, { do: 'finish' })
    f = t.go(f, play(f, 'd', '4:bolts'))
    expect(f.state.cards!.plays[0]!.bonus).toBe(true)
    expect(t.on(f)).toBe(f)
    expect(roundOf(t.on(t.go(f, { do: 'finish' })))).toBe(roundOf(start) + 1)
    const taken = t.go(f, { do: 'bonus', entity: 'd' })
    expect(t.on(taken)).toBe(taken)
    expect(roundOf(t.on(t.go(taken, { do: 'endTurn' }, { do: 'finish' })))).toBe(roundOf(start) + 1)
  })

  it('goes when whoever held the last cards is defeated or taken off the map, and when they fall on their own turn', () => {
    const t = table(ALL, [drone('d'), drone('e')])
    const start = last(t, { e: ['7:bolts', '4:bolts'] })
    expect(t.on(start)).toBe(start)
    expect(roundOf(t.on(removeFoes(start, ['e'])))).toBe(roundOf(start) + 1)
    const turn = t.go(start, play(start, 'e', '7:bolts'), { do: 'begin', entity: 'e' })
    const felled = structuredClone(turn)
    felled.state.entities.find((x) => x.id === 'e')!.inPlay = false
    const gone = t.on(felled)
    expect(gone.state.turn.active).toBeNull()
    expect(roundOf(gone)).toBe(roundOf(start) + 1)
    // Struck down by the last card of all.
    const mine = last(t, { ada: ['3:cogs'] })
    const struck = t.go(mine, play(mine, 'ada', '3:cogs'), { do: 'begin', entity: 'ada' }, { do: 'act', entity: 'ada', action: 'zap', target: 'e' })
    expect(struck.state.entities.find((x) => x.id === 'e')!.inPlay).toBe(false)
    expect(roundOf(t.on(struck))).toBe(roundOf(mine))
    expect(roundOf(t.on(t.go(struck, { do: 'endTurn' }, { do: 'finish' })))).toBe(roundOf(mine) + 1)
  })

  it('never goes while a question waits', () => {
    const t = table(ALL)
    const start = last(t)
    const asked = t.go(start, play(start, 'ada', '3:cogs'), { do: 'begin', entity: 'ada' }, { do: 'act', entity: 'ada', action: 'ask' })
    expect(asked.pending).toBeDefined()
    expect(t.on(asked)).toBe(asked)
  })

  it('waits where a foe can pay for a further turn, to be taken or passed, and only there', () => {
    const t = table(ALL)
    const rich = (steam: number) => { const f = last(t, {}); f.state.game.steam = steam; return f }
    const f = rich(2)
    expect(t.on(f)).toBe(f)
    const { can } = fightView(t.rules, f, GM)
    expect(can.extra).toHaveLength(1)
    expect(can.endRound).toBe(true)
    expect(roundOf(t.on(t.go(f, { do: 'endRound' })))).toBe(roundOf(f) + 1)
    expect(roundOf(t.on(rich(1)))).toBe(roundOf(f) + 1)
    // Taken, the round goes on by itself after it: it was paid for once.
    const taken = t.go(f, { do: 'extra', hand: keyOf(f, 'd') }, { do: 'begin', entity: 'd' })
    expect(t.on(taken)).toBe(taken)
    expect(roundOf(t.on(t.go(taken, { do: 'endTurn' }, { do: 'finish' })))).toBe(roundOf(f) + 1)
    // Someone out of play buys nothing.
    const two = table(ALL, [drone('d'), drone('e')])
    const dead = structuredClone(deal(two.fight, {}))
    dead.state.game.steam = 2
    expect(two.on(removeFoes(dead, ['d', 'e'])).state.over).not.toBeNull()
  })
})

describe('hands drawn as a round starts', () => {
  const cardsOf = (f: Fight, member: string) => f.state.cards!.hands[keyOf(f, member)]!.cards

  it('draws the foes\' and those of whoever asked for it, and waits for the rest', () => {
    const t = table(ALL)
    expect(drawsByChoice(t.rules)).toBe(true)
    const f = t.on(t.fight, ['player of ada'])
    expect(drawnBy(f).sort()).toEqual(['ada', 'd'])
    // Nothing is drawn twice, by the fight or by anyone in it.
    expect(t.on(f, ['player of ada'])).toBe(f)
    expect(() => t.go(f, { do: 'draw', hand: keyOf(f, 'ada') })).toThrow('That hand is drawn')
    const all = t.go(f, { do: 'draw', hand: keyOf(f, 'bo') })
    expect(drawnBy(all).sort()).toEqual(['ada', 'bo', 'd'])
    // And again in the next round.
    const next = t.on(deal(all, {}), ['player of ada'])
    expect(roundOf(next)).toBe(2)
    expect(drawnBy(next).sort()).toEqual(['ada', 'd'])
  })

  it('uses the same roll either way, and gives the same cards for it', () => {
    const t = table({ byItself: { draws: { crew: 'choice' } } })
    for (const roll of [0.1, 0.5, 0.95]) {
      const alone = t.on(t.fight, ['player of ada'], () => roll)
      const asked = applyFight(t.rules, t.fight, { do: 'draw', hand: keyOf(t.fight, 'ada') }, { id: 'player of ada', gm: false }, () => roll)
      expect(cardsOf(alone, 'ada')).toEqual(cardsOf(asked, 'ada'))
      expect(cardsOf(alone, 'ada')).toHaveLength(roll > 0.7 ? 2 : 1)
      expect(alone.state.log).toEqual(asked.state.log)
    }
  })

  it('waits for the dice of someone who throws their own, then gives them their cards', () => {
    const t = table(ALL)
    const ada: Viewer = { id: 'player of ada', gm: false }
    const f = t.on(t.fight)
    const held = applyFight(t.rules, f, { do: 'draw', hand: keyOf(f, 'ada'), byHand: true }, ada, dice)
    expect(fightView(t.rules, held, ada).waiting).toMatchObject({ kind: 'throw', dice: [{ sides: 20, count: 1 }] })
    expect(drawnBy(held)).not.toContain('ada')
    // Nothing goes on around it.
    expect(t.on(held, ['player of bo'])).toBe(held)
    const thrown = applyFight(t.rules, held, { do: 'throw' }, ada, dice)
    expect(drawnBy(thrown)).toContain('ada')
    expect(cardsOf(thrown, 'ada')).toEqual(cardsOf(t.go(f, { do: 'draw', hand: keyOf(f, 'ada') }), 'ada'))
  })
})

describe('a fight that ends by itself', () => {
  it('is over with the last of a Side, never before, and only where the GameSet says so', () => {
    const t = table(ALL, [drone('d'), drone('e')])
    const start = deal(t.fight, { ada: ['3:cogs'], bo: ['2:cogs'] })
    expect(t.on(removeFoes(start, ['d'])).state.over).toBeNull()
    expect(t.on(removeFoes(start, ['d', 'e'])).state.over).toEqual({ winner: 'crew' })
  })
})
