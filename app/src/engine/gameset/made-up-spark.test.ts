// VTTER-359: the pieces a Spark's Tricks are built from, in a made-up game with a made-up Spark. Its rules and its fight file
// are all there is of it: nothing in the code knows either.
import { describe, expect, it, vi } from 'vitest'
import { correctValue } from './battle.ts'
import type { FightFoe } from './fight.ts'
import { applyFight, buildFight, type Fight, type FightField, type FightRequest, type FightRules, fightView, loadFightRules, movedBy, passesFoes, strideOf } from './fight.ts'
import { Run, STAY } from './run.ts'
import { openSpace } from './space.ts'

const entity = { side: { type: 'string', live: true }, hp: { type: 'int', min: 0, default: 5 }, leader: { type: 'string', default: '', live: true }, dice: { type: 'pool', default: [], live: true } }
const glim = (rest: object) => ({ grantedBy: { spark: 'Lanternjaw' }, ...rest })
const version = {
  gameSet: 'glimyard', version: '1.0.0', notes: [{ text: 'Made up.' }], playedFrom: ['scenario'], gm: 'required', sides: { fixed: ['crew', 'drones'] },
  turnOrder: 'card-hands', movement: 'hex', dice: 'server', properties: { style: { type: 'string', default: 'told' } },
  tables: {
    hand: {
      object: 'entity', removedWhen: 'hp <= 0', rows: { blank: {} },
      properties: { ...entity, spark: { type: 'string', default: '' }, go: { type: 'int', min: 0, default: 1, live: true }, lope: { type: 'formula', value: 'if(has(loping), 2, 0)' }, thin: { type: 'formula', value: 'has(misty)' }, haul: { type: 'table', table: 'finds', default: [], live: true } },
    },
    finds: { properties: { what: { type: 'string', default: '' } }, rows: {} },
    drone: { object: 'entity', removedWhen: 'hp <= 0', rows: {}, properties: { ...entity, mood: { type: 'formula', value: "if(hp > 3, 'Humming', 'Rattling')" } } },
  },
  actionEconomy: {
    turnOrder: 'card-hands', pool: { property: 'dice', clears: 'end-of-turn' },
    cards: { deck: { ranks: ['1', '2', '3', '4'], suits: ['bolts', 'cogs'], jokers: 0 }, draw: { check: 'ready', base: 1, gain: [], max: 1 }, sleeves: 0, openSides: ['crew'], sharedSides: ['drones'], bonusTrait: 'x', hands: [], follower: 'leader' },
  },
  diceChecks: { ready: { type: 'add-and-beat', dice: 'd20', add: '0', against: 1 } },
  effects: {}, conditions: { loping: {}, listening: {}, misty: {}, dimmed: {}, shelled: { bars: [{ property: 'hp', against: 'less', note: '{self} is shut tight.' }, { property: 'haul', against: 'more' }] } },
  actions: {
    glow: glim({ self: true, when: "self.side == 'crew' and spark == 'lanternjaw' and target.side == side", steps: [{ do: 'add', property: 'hp', target: 'target', value: 2 }] }),
    lope: glim({ when: "self.side == 'crew' and spark == 'lanternjaw'", steps: [{ do: 'apply', condition: 'loping', until: 'end-of-next-turn' }] }),
    listen: glim({ when: "self.side == 'crew' and spark == 'lanternjaw'", steps: [{ do: 'apply', condition: 'listening', until: 'end-of-turn' }] }),
    hop: glim({ when: "self.side == 'crew' and spark == 'lanternjaw'", steps: [{ do: 'move', distance: 2, jumps: true }, { do: 'add', property: 'hp', value: 1 }] }),
    shove: glim({ when: "self.side == 'crew' and spark == 'lanternjaw' and target.side != side", steps: [{ do: 'move', target: 'target', distance: 1, away: 'self' }] }),
    mist: glim({ when: "self.side == 'crew' and spark == 'lanternjaw'", steps: [{ do: 'apply', condition: 'misty', until: 'end-of-turn' }] }),
    dim: glim({ timing: 'any-time', self: true, when: "self.side == 'crew' and spark == 'lanternjaw' and target.side == side and not has(target, dimmed)", steps: [{ do: 'apply', target: 'target', condition: 'dimmed', until: 'end-of-round' }] }),
    shell: glim({ when: "self.side == 'crew' and spark == 'lanternjaw' and count(haul) >= 0", steps: [{ do: 'apply', condition: 'shelled', until: 'end-of-turn' }] }),
    zap: { grantedBy: 'basic', when: "self.side == 'drones' and target.side != side", steps: [{ do: 'add', property: 'hp', target: 'target', value: 'if(has(target, dimmed), -1, -3)' }] },
    poke: { grantedBy: 'basic', cost: { pay: { go: 1 } }, when: 'target.side == side', steps: [{ do: 'add', property: 'hp', target: 'target', value: 1 }] },
  },
}
const combat = {
  sides: ['crew', 'drones'], characters: { table: 'hand', row: 'blank', fields: { spark: { sheet: 'spark', slug: true } } }, foes: { table: 'drone', fields: {} },
  turns: { hand: { spend: [{ value: 'go', label: 'Go' }], stride: 'lope', passes: 'thin' } }, mirror: [], table: [], setup: [], byHand: [],
  answers: { dim: ['zap'] }, targetRolls: { game: 'style', is: 'told', label: 'Duck' },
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

  it('bars a value from changing while a condition says so, one way only, and never from whoever runs the table', () => {
    const shut = act(start(), 'shell')
    const hurt = (fight: Fight, by: number) => {
      const run = new Run(rules.engine, fight.state, openSpace, dice)
      run.write(run.entity('pip'), 'hp', 5 + by)
      run.write(run.entity('pip'), 'haul', [{ what: 'a cog' }])
      return run
    }
    const told = (run: Run) => run.state.log.flatMap(l => (l.kind === 'note' ? [l.text] : []))
    const kept = hurt(shut, -3)
    expect([kept.stored(kept.entity('pip'), 'hp'), kept.stored(kept.entity('pip'), 'haul'), told(kept)]).toEqual([5, [], ['{@pip} is shut tight.']])
    expect(hurt(shut, 3).entity('pip').values.hp).toBe(8)
    const open = hurt(endsTurn(shut, 'pip'), -3)
    expect([open.entity('pip').values.hp, open.entity('pip').values.haul]).toEqual([2, [{ what: 'a cog' }]])
    expect(correctValue(rules.engine, shut.state, openSpace, 'pip', 'hp', 1, dice).state.entities.find(e => e.id === 'pip')!.values.hp).toBe(1)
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

  describe('a rule that moves a token', () => {
    const ALLOWED = [7, 9]
    const field = (at: Record<string, number> = { pip: 3, 'd-1': 4 }): FightField => ({ grid: { width: 5, height: 5 }, ranges: [], at, goes: vi.fn(() => ALLOWED) })
    const send = (fight: Fight, request: FightRequest, on?: FightField, viewer = ANA) => applyFight(rules, fight, request, viewer, dice, on)
    const waits = (fight: Fight, viewer: typeof ANA, on = field()) => fightView(rules, fight, viewer, on).waiting

    it('asks whoever used it where they go, moves them there, and goes on with the rest of it', () => {
      const before = start()
      const asked = send(before, { do: 'act', entity: 'pip', action: 'hop' }, field())
      const on = field()
      expect(waits(asked, ANA, on)).toMatchObject({ kind: 'place', who: 'pip', hexes: ALLOWED })
      expect(on.goes).toHaveBeenCalledWith('pip', { zones: 2, jumps: true }, false)
      expect(hp(asked, 'pip')).toBe(5)
      const there = send(asked, { do: 'answer', value: 9 }, field())
      expect([movedBy(asked, there), hp(there, 'pip')]).toEqual([[{ entity: 'pip', to: 9 }], 6])
      const stayed = send(asked, { do: 'answer', value: STAY }, field())
      expect([movedBy(asked, stayed), hp(stayed, 'pip')]).toEqual([[], 6])
    })

    it('refuses any other hex, and anyone else, and tells nobody else where they could go', () => {
      const asked = send(start(), { do: 'act', entity: 'pip', action: 'hop' }, field())
      for (const value of [8, -1, 7.5, '7', 'away'] as never[]) expect(() => send(asked, { do: 'answer', value }, field())).toThrow('too far, or the way is blocked')
      expect(() => send(asked, { do: 'answer', value: 9 })).toThrow('too far, or the way is blocked')
      expect(() => send(asked, { do: 'answer', value: 9 }, field(), BEN)).toThrow('isn\'t yours to do')
      expect(waits(asked, BEN)).toEqual({ kind: 'other', text: 'Waiting for pip', cancel: false })
    })

    it('asks whoever shoves where the other one goes, farther off, and says they are moved by someone', () => {
      const asked = send(start(), { do: 'act', entity: 'pip', action: 'shove', target: 'd-1' }, field())
      const on = field()
      expect(waits(asked, ANA, on)).toMatchObject({ kind: 'place', who: 'd-1', hexes: ALLOWED })
      expect(on.goes).toHaveBeenCalledWith('d-1', { zones: 1, thrown: true, away: 'pip' }, false)
      expect(movedBy(asked, send(asked, { do: 'answer', value: 7 }, field()))).toEqual([{ entity: 'd-1', to: 7 }])
    })

    it('asks nothing of one with no token, or with no map up', () => {
      for (const on of [undefined, field({ 'd-1': 4 })]) {
        const done = send(start(), { do: 'act', entity: 'pip', action: 'hop' }, on)
        expect([done.pending, hp(done, 'pip')]).toEqual([undefined, 6])
      }
    })

    it('passes through others only while its own rules say so', () => {
      const fight = start()
      const misty = act(fight, 'mist')
      expect([fight, misty, endsTurn(misty, 'pip')].map(f => passesFoes(rules, f, 'pip'))).toEqual([false, true, false])
      expect(passesFoes(rules, misty, 'd-1')).toBe(false)
    })
  })

  describe('an answer to an attack, before its target rolls', () => {
    const shot = (at: string) => {
      const fight = start()
      fight.state.turn.active = 'd-1'
      return applyFight(rules, fight, { do: 'act', entity: 'd-1', action: 'zap', target: at }, GM, dice)
    }
    const dim = (fight: Fight, target: string, viewer = ANA) => applyFight(rules, fight, { do: 'act', entity: 'pip', action: 'dim', target }, viewer, dice)
    const can = (fight: Fight, viewer: typeof ANA) => fightView(rules, fight, viewer).can.actions.map(a => [a.action, a.targets])

    it('is offered to whoever has it, aimed at the one attacked, and the roll still waits after it', () => {
      const waiting = shot('moss')
      expect([can(waiting, ANA), can(waiting, BEN)]).toEqual([[['dim', ['moss']]], []])
      const dimmed = dim(waiting, 'moss')
      expect(fightView(rules, dimmed, BEN).waiting).toMatchObject({ kind: 'roll', label: 'Duck' })
      // Used once, it has nothing more to answer.
      expect(can(dimmed, ANA)).toEqual([])
      expect([waiting, dimmed].map(f => hp(applyFight(rules, f, { do: 'roll' }, BEN, dice), 'moss'))).toEqual([2, 4])
    })

    it('is for the one attacked alone, by its own player, and nothing else can be done meanwhile', () => {
      const waiting = shot('moss')
      expect(() => dim(waiting, 'pip')).toThrow('It can only be for moss now')
      expect(() => dim(waiting, 'moss', BEN)).toThrow('isn\'t yours to do')
      expect(() => applyFight(rules, waiting, { do: 'act', entity: 'pip', action: 'glow', target: 'moss' }, ANA, dice)).toThrow('Waiting for moss')
    })
  })
})
