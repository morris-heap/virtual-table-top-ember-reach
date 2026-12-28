// VTTER-359: the pieces a Spark's Tricks are built from, in a made-up game with a made-up Spark. Its rules and its fight file
// are all there is of it: nothing in the code knows either.
import { describe, expect, it } from 'vitest'
import type { FightFoe } from './fight.ts'
import { applyFight, buildFight, type Fight, type FightRules, fightView, loadFightRules, strideOf } from './fight.ts'
import { Run } from './run.ts'
import { openSpace } from './space.ts'

const entity = { side: { type: 'string', live: true }, hp: { type: 'int', min: 0, default: 5 }, leader: { type: 'string', default: '', live: true }, dice: { type: 'pool', default: [], live: true } }
const glim = (rest: object) => ({ grantedBy: { spark: 'Lanternjaw' }, ...rest })
const version = {
  gameSet: 'glimyard', version: '1.0.0', notes: [{ text: 'Made up.' }], playedFrom: ['scenario'], gm: 'required', sides: { fixed: ['crew', 'drones'] },
  turnOrder: 'card-hands', movement: 'hex', dice: 'server', properties: {},
  tables: {
    hand: {
      object: 'entity', removedWhen: 'hp <= 0', rows: { blank: {} },
      properties: { ...entity, spark: { type: 'string', default: '' }, go: { type: 'int', min: 0, default: 1, live: true }, lope: { type: 'formula', value: 'if(has(loping), 2, 0)' } },
    },
    drone: { object: 'entity', removedWhen: 'hp <= 0', rows: {}, properties: { ...entity, mood: { type: 'formula', value: "if(hp > 3, 'Humming', 'Rattling')" } } },
  },
  actionEconomy: {
    turnOrder: 'card-hands', pool: { property: 'dice', clears: 'end-of-turn' },
    cards: { deck: { ranks: ['1', '2', '3', '4'], suits: ['bolts', 'cogs'], jokers: 0 }, draw: { check: 'ready', base: 1, gain: [], max: 1 }, sleeves: 0, openSides: ['crew'], sharedSides: ['drones'], bonusTrait: 'x', hands: [], follower: 'leader' },
  },
  diceChecks: { ready: { type: 'add-and-beat', dice: 'd20', add: '0', against: 1 } },
  effects: {}, conditions: { loping: {}, listening: {} },
  actions: {
    glow: glim({ self: true, when: "spark == 'lanternjaw' and target.side == side", steps: [{ do: 'add', property: 'hp', target: 'target', value: 2 }] }),
    lope: glim({ when: "spark == 'lanternjaw'", steps: [{ do: 'apply', condition: 'loping', until: 'end-of-next-turn' }] }),
    listen: glim({ when: "spark == 'lanternjaw'", steps: [{ do: 'apply', condition: 'listening', until: 'end-of-turn' }] }),
    poke: { grantedBy: 'basic', cost: { pay: { go: 1 } }, when: 'target.side == side', steps: [{ do: 'add', property: 'hp', target: 'target', value: 1 }] },
  },
}
const combat = {
  sides: ['crew', 'drones'], characters: { table: 'hand', row: 'blank', fields: { spark: { sheet: 'spark', slug: true } } }, foes: { table: 'drone', fields: {} },
  turns: { hand: { spend: [{ value: 'go', label: 'Go' }], stride: 'lope' } }, mirror: [], table: [], setup: [], byHand: [],
  show: { drone: [{ value: 'hp', label: 'Hull', gmOnly: true }, { value: 'mood', label: 'Mood', knows: 'listening' }] },
  labels: { suits: {}, joker: '', extraTurn: '', draw: '', won: {} },
}
const rules: FightRules = loadFightRules({ combat, version })
const GM = { id: 'boss', gm: true }
const ANA = { id: 'ana', gm: false }
const BEN = { id: 'ben', gm: false }
const dice = () => 0.5

function start(): Fight {
  const who = (id: string, owner: string, spark: string) => ({ id, name: id, owner, sheet: { spark }, maxima: {}, live: {} })
  const drone: FightFoe = { id: 'd', name: 'Drone', count: 2, block: {} }
  const fight = buildFight(rules, {
    characters: [who('pip', 'ana', 'Lanternjaw'), who('moss', 'ben', '')], foes: [drone], table: { live: {}, bag: {}, pot: {}, apartHeld: 0, apartPot: 0 }, setup: {},
  }, dice)
  fight.state.turn.active = 'pip'
  return fight
}
const act = (fight: Fight, action: string, target?: string) => applyFight(rules, fight, { do: 'act', entity: 'pip', action, ...(target ? { target } : {}) }, ANA, dice)
const hp = (fight: Fight, id: string) => fight.state.entities.find(e => e.id === id)!.values.hp ?? 5
function endsTurn(fight: Fight, id: string): Fight {
  const run = new Run(rules.engine, fight.state, openSpace, dice)
  run.emit('end-of-turn', run.entity(id))
  return { ...fight, state: run.state }
}
const targets = (fight: Fight, action: string) => fightView(rules, fight, ANA).can.actions.find(a => a.action === action)?.targets

describe('a made-up Spark in a made-up game', () => {
  it('is offered only to a character who has it', () => {
    const fight = start()
    expect(fightView(rules, fight, ANA).can.actions.map(a => a.action)).toEqual(expect.arrayContaining(['glow', 'lope', 'listen']))
    fight.state.turn.active = 'moss'
    expect(fightView(rules, fight, BEN).can.actions.map(a => a.action)).toEqual(['poke'])
  })

  it('aims at whoever uses it only where the action says so', () => {
    const fight = start()
    expect([targets(fight, 'glow'), targets(fight, 'poke')]).toEqual([['pip', 'moss'], ['moss']])
    expect(hp(act(fight, 'glow', 'pip'), 'pip')).toBe(7)
    expect(() => act(fight, 'poke', 'pip')).toThrow('out of reach')
  })

  it('lasts through the holder’s next turn when it is given on their own, and ends with the one under way when it isn’t', () => {
    const mine = act(start(), 'lope')
    const once = endsTurn(mine, 'pip')
    expect([strideOf(rules, mine, 'pip'), strideOf(rules, once, 'pip'), strideOf(rules, endsTurn(once, 'pip'), 'pip'), strideOf(rules, mine, 'moss')]).toEqual([2, 2, 0, 0])
    // Given while nobody of theirs is acting, their next turn is the first to end.
    const run = new Run(rules.engine, start().state, openSpace, dice)
    run.addCondition(run.entity('moss'), 'loping', {}, 'end-of-next-turn')
    run.emit('end-of-turn', run.entity('moss'))
    expect(run.entity('moss').conditions).toEqual([])
  })

  it('outlasts a turn that waits beneath a card that interrupted it', () => {
    const fight = start()
    fight.state.turn.active = 'moss'
    fight.state.cards!.plays = [
      { hand: 'moss', card: null, sleeved: false, waiting: [], bonus: false, paused: { active: null, uses: {} } },
      { hand: 'pip', card: null, sleeved: false, waiting: [], bonus: false, paused: { active: 'pip', uses: {} } },
    ] as never
    const run = new Run(rules.engine, fight.state, openSpace, dice)
    run.addCondition(run.entity('pip'), 'loping', {}, 'end-of-next-turn')
    run.emit('end-of-turn', run.entity('pip'))
    expect(run.entity('pip').conditions.map(c => c.name)).toEqual(['loping'])
  })

  describe('what one finds out', () => {
    // Told by the tokens they see, so a game with a map and no ranges is held to it too.
    const seen = (fight: Fight, viewer: typeof ANA, tokens?: Record<string, string>) => {
      return Object.fromEntries(fightView(rules, fight, viewer, undefined, tokens).entities.filter(e => e.side === 'drones').map(e => [e.id, e.values.map(v => `${v.label} ${v.text}`)]))
    }

    it('reaches only the player whose character found it, while it lasts, and no number with it', () => {
      const before = start()
      const after = act(before, 'listen')
      const mood = { 'd-1': ['Mood Humming'], 'd-2': ['Mood Humming'] }
      const nothing = { 'd-1': [], 'd-2': [] }
      expect([seen(before, ANA), seen(after, ANA), seen(after, BEN), seen(endsTurn(after, 'pip'), ANA)]).toEqual([nothing, mood, nothing, nothing])
      expect(seen(after, GM)).toEqual({ 'd-1': ['Hull 5'], 'd-2': ['Hull 5'] })
    })

    it('says nothing of a fighter whose token isn’t seen, the same as of one that has none', () => {
      const after = act(start(), 'listen')
      expect(seen(after, ANA, { pip: 'c:pip', 'd-1': 'e:one' })).toEqual({ 'd-1': ['Mood Humming'], 'd-2': [] })
    })
  })
})
