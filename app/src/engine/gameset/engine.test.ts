// The table engine (VTTER-133), tested on a made-up GameSet so the tests are about the engine, not about any one game.
// Fissionbreak's own numbers are tested in src/slice/.

import { describe, expect, it } from 'vitest'
import { act, beginTurn, canPass, endTurn, newBattle, offers, ready, resume, startBattle } from './battle.ts'
import { GameSetError, loadGameSet } from './load.ts'
import { MAX_STEPS, RuleError, Run } from './run.ts'
import { mapSpace, openSpace, type HexMap, type MapProperty } from './space.ts'
import type { BattleState, Rng } from './types.ts'

const fixture = {
  gameSet: 'gearfight', version: '1.0.0', notes: [{ text: 'A made-up GameSet for the engine tests.' }],
  playedFrom: ['scenario'], gm: 'none', sides: { from: 'scenario', min: 2 },
  turnOrder: 'alternate-entities', movement: 'hex-facing', dice: 'server',
  map: {
    properties: [
      { name: 'mud', effect: 'enter-cost', cost: 3 }, { name: 'rock', effect: 'blocks-entry' },
      { name: 'wall', effect: 'blocks-edge' }, { name: 'smoke', effect: 'stops-sight' }, { name: 'brush' },
    ],
  },
  properties: { bonus: { type: 'int', default: 2 }, cap: { type: 'int', default: 5 } },
  tables: {
    tool: { properties: { power: { type: 'int' }, reach: { type: 'int' } }, rows: { stick: { power: 2, reach: 1 }, sling: { power: 4, reach: 6 } } },
    unit: {
      object: 'entity', removedWhen: 'down',
      properties: {
        side: { type: 'string', live: true }, hp: { type: 'int', min: 0 }, armor: { type: 'int' }, pace: { type: 'int' },
        heat: { type: 'int', min: 0, default: 0, live: true }, tokens: { type: 'pool', default: [], live: true },
        down: { type: 'boolean', default: false, live: true }, gear: { type: 'table', table: 'tool' },
        strain: { type: 'formula', value: 'max(0, heat - cap)' },
      },
      rows: { grunt: { hp: 5, armor: 3, pace: 2, gear: ['stick', 'sling'] } },
    },
  },
  actionEconomy: { turnOrder: 'alternate-entities', pool: { property: 'tokens', clears: 'end-of-turn' }, firstSide: { lowest: 'heat' } },
  diceChecks: {
    gather: { type: 'dice-pool', dice: 'n d6', keep: 'all', again: 6 },
    strike: { type: 'add-and-beat', dice: '1d10', add: 'tool.power', against: 'target.armor', traits: ['attack'], resolution: 'attack-roll' },
  },
  effects: {
    gather: [
      { do: 'ask', who: 'player', as: 'n', min: 0, max: 3 },
      { do: 'roll', check: 'gather', as: 'got', into: 'tokens' },
      { do: 'add', property: 'heat', value: 'got.again' },
    ],
    hurt: [{ do: 'add', property: 'hp', value: '-max(1, amount)' }, { do: 'apply', effect: 'fall', when: 'hp <= 0' }],
    fall: [{ do: 'set', property: 'down', value: true }],
    vent: [{ do: 'set', property: 'heat', value: 0 }],
  },
  conditions: {
    guarded: { modifiers: [{ on: 'armor', op: 'add', value: 'bonus' }] },
    focused: { modifiers: [{ on: 'roll:strike', op: 'add', value: 'bonus' }] },
  },
  modifiers: [{ on: 'roll:strike', op: 'add', value: -1, when: "terrain(target, 'brush')" }],
  handlers: [
    { on: 'start-of-turn', apply: 'gather' },
    { on: 'changed:heat', when: 'strain > 0 and not down', apply: 'vent' },
    { on: 'end-of-round', apply: [{ do: 'add', property: 'hp', value: 1 }] },
  ],
  actions: {
    strike: {
      each: { in: 'gear', as: 'tool' },
      cost: { pay: { tokens: { atLeast: 'tool.power' } } },
      limit: { count: 1, per: 'turn' },
      when: "target.side != side and distance(self, target) <= tool.reach and arc(self, target) == 'front' and sees(self, target)",
      steps: [
        { do: 'roll', check: 'strike', as: 'hit' },
        { do: 'apply', effect: 'hurt', target: 'target', amount: 'hit.margin', when: 'hit.margin >= 0' },
      ],
      grantedBy: 'basic',
    },
    step: { cost: { pay: { tokens: { atLeast: 1 } } }, limit: { count: 2, per: 'turn' }, steps: [{ do: 'move', distance: 'pace' }], grantedBy: 'basic' },
    guard: {
      cost: { pay: { tokens: { atLeast: 3 } } }, when: 'not has(guarded)',
      steps: [{ do: 'apply', condition: 'guarded', until: 'start-of-turn' }], grantedBy: 'basic',
    },
    focus: {
      cost: { pay: { tokens: { atLeast: 1 } } }, when: 'not has(focused)',
      steps: [{ do: 'apply', condition: 'focused', until: 'end-of-turn' }], grantedBy: 'basic',
    },
  },
}

const engine = loadGameSet(fixture)
const props = fixture.map.properties as MapProperty[]
const grid = (extra: Partial<HexMap> = {}): HexMap => ({ width: 6, height: 6, hexes: {}, edges: {}, ...extra })

/** Draws that land on these faces: face f of an n-sided die is (f − 0.5) / n. */
const faces = (...rolls: [number, number][]): Rng => {
  let at = 0
  return () => {
    const [face, sides] = rolls[at++] ?? [1, 6]
    return (face - 0.5) / sides
  }
}

/** Unit a's turn under way with this pool, b its enemy two hexes south (a faces south). */
function midTurn(tokens: number[], positions: [number, number] = [2, 14]): BattleState {
  const s = newBattle(engine, [
    { id: 'a', table: 'unit', row: 'grunt', side: 'red', at: positions[0], facing: 3 },
    { id: 'b', table: 'unit', row: 'grunt', side: 'blue', at: positions[1], facing: 0 },
  ], ['red', 'blue'])
  s.entities[0]!.values.tokens = tokens
  s.turn = { ...s.turn, round: 1, side: 'red', active: 'a' }
  return s
}

describe('loading a GameSet', () => {
  it('refuses one that fails the GameSet check', () => {
    expect(() => loadGameSet({ ...fixture, gm: 'sometimes' })).toThrow(GameSetError)
  })

  it('refuses one that uses something the engine does not run yet', () => {
    expect(() => loadGameSet({ ...fixture, turnOrder: 'initiative', actionEconomy: { ...fixture.actionEconomy, turnOrder: 'initiative' } }))
      .toThrow(/Not supported yet/)
  })
})

describe('formulas', () => {
  const run = () => new Run(engine, midTurn([]), openSpace, Math.random)
  const ctx = (r: Run) => ({ self: r.entity('a'), target: r.entity('b'), locals: new Map() })

  it('reads Properties, rows, game Properties and formula Properties', () => {
    const r = run()
    expect(r.evaluate('hp + armor', ctx(r))).toBe(8)
    expect(r.evaluate('target.pace', ctx(r))).toBe(2)
    expect(r.evaluate('bonus * cap', ctx(r))).toBe(10)
    r.entity('a').values.heat = 8
    expect(r.evaluate('strain', ctx(r))).toBe(3)
  })

  it('divides by zero as 0, and has min, max, floor, ceil, abs and if', () => {
    const r = run()
    expect(r.evaluate('hp / 0', ctx(r))).toBe(0)
    expect(r.evaluate('max(1, min(4, 9)) + floor(7 / 2) + ceil(7 / 2) + abs(-2)', ctx(r))).toBe(4 + 3 + 4 + 2)
    expect(r.evaluate("if(hp > 4, 'big', 'small')", ctx(r))).toBe('big')
  })

  it('refuses a name nothing defines', () => {
    const r = run()
    expect(() => r.evaluate('mystery + 1', ctx(r))).toThrow(RuleError)
  })

  it('stacks Property modifiers: set, then add, then at-least and at-most', () => {
    const stacked = loadGameSet({
      ...fixture,
      conditions: {
        ...fixture.conditions,
        guarded: { modifiers: [
          { on: 'armor', op: 'add', value: 2 }, { on: 'armor', op: 'set', value: 1 },
          { on: 'armor', op: 'at-least', value: 4 }, { on: 'armor', op: 'at-most', value: 6 },
        ] },
      },
    })
    const s = midTurn([])
    s.entities[0]!.conditions = [{ name: 'guarded', carried: {} }]
    const r = new Run(stacked, s, openSpace, Math.random)
    // set 1, add 2 = 3, at least 4 = 4, at most 6 = 4.
    expect(r.prop(r.entity('a'), 'armor')).toBe(4)
  })
})

describe('a turn', () => {
  it('asks how many dice, then keeps them in the pool, a 6 adding another die and a point of heat', () => {
    const s = startBattle(engine, newBattle(engine, [
      { id: 'a', table: 'unit', row: 'grunt', side: 'red', at: 0, facing: 3 },
      { id: 'b', table: 'unit', row: 'grunt', side: 'blue', at: 1, facing: 0 },
    ], ['red', 'blue']), openSpace, faces([2, 6]))
    const first = ready(s)[0]!.id
    const asked = beginTurn(engine, s, openSpace, first, faces([6, 6], [3, 6], [1, 6]))
    expect(asked.pending).toMatchObject({ kind: 'number', min: 0, max: 3 })
    expect(asked.state).toBe(s)
    const done = beginTurn(engine, s, openSpace, first, resume(faces([6, 6], [3, 6], [1, 6]), asked.pending ? asked.draws : []), [2]).state
    const me = done.entities.find((e) => e.id === first)!
    expect(me.values.tokens).toEqual([6, 3, 1])
    expect(me.values.heat).toBe(1)
  })

  it('refuses an answer out of range', () => {
    const s = startBattle(engine, newBattle(engine, [
      { id: 'a', table: 'unit', row: 'grunt', side: 'red', at: 0, facing: 3 },
      { id: 'b', table: 'unit', row: 'grunt', side: 'blue', at: 1, facing: 0 },
    ], ['red', 'blue']), openSpace, faces([2, 6]))
    expect(() => beginTurn(engine, s, openSpace, ready(s)[0]!.id, faces(), [4])).toThrow(RuleError)
  })

  it('goes first with the Side whose heat is lowest, then alternates, then ends the round', () => {
    let s = newBattle(engine, [
      { id: 'a', table: 'unit', row: 'grunt', side: 'red', at: 0, facing: 3 },
      { id: 'b', table: 'unit', row: 'grunt', side: 'blue', at: 1, facing: 0 },
    ], ['red', 'blue'])
    s.entities[0]!.values.heat = 2
    s = startBattle(engine, s, openSpace, faces())
    expect(s.turn.side).toBe('blue')
    s = beginTurn(engine, s, openSpace, 'b', faces(), [0]).state
    s = endTurn(engine, s, openSpace, faces())
    expect(s.turn.side).toBe('red')
    s = beginTurn(engine, s, openSpace, 'a', faces(), [0]).state
    s.entities[0]!.values.hp = 3
    s = endTurn(engine, s, openSpace, faces())
    // end-of-round: every unit regains 1 hp; then round 2.
    expect(s.turn.round).toBe(2)
    expect(s.entities[0]!.values.hp).toBe(4)
  })

  it('lets a Side pass only while another has more left to act', () => {
    const s = startBattle(engine, newBattle(engine, [
      { id: 'a', table: 'unit', row: 'grunt', side: 'red', at: 0, facing: 3 },
      { id: 'b', table: 'unit', row: 'grunt', side: 'blue', at: 1, facing: 0 },
      { id: 'c', table: 'unit', row: 'grunt', side: 'blue', at: 2, facing: 0 },
    ], ['red', 'blue']), openSpace, faces([6, 6], [1, 6]))
    expect(s.turn.side).toBe('red')
    expect(canPass(s)).toBe(true)
    expect(canPass({ ...s, turn: { ...s.turn, side: 'blue' } })).toBe(false)
  })

  it('empties the pool and ends end-of-turn conditions when the turn ends', () => {
    let s = midTurn([1, 4])
    s = act(engine, s, openSpace, { entity: 'a', action: 'focus', die: 0 }, faces()).state
    expect(s.entities[0]!.conditions.map((c) => c.name)).toEqual(['focused'])
    s = endTurn(engine, s, openSpace, faces())
    expect(s.entities[0]!.values.tokens).toEqual([])
    expect(s.entities[0]!.conditions).toEqual([])
  })
})

describe('actions', () => {
  const space = mapSpace(grid(), props)

  it('are offered once for each row of an each, with the dice that can pay and the targets in reach', () => {
    const list = offers(engine, midTurn([1, 2, 5], [2, 8]), space, 'a')
    expect(list.find((o) => o.row === 'stick')).toMatchObject({ action: 'strike', targets: ['b'], dice: [1, 2] })
    expect(list.find((o) => o.row === 'sling')).toMatchObject({ action: 'strike', targets: ['b'], dice: [2] })
    expect(list.find((o) => o.action === 'guard')).toMatchObject({ dice: [2], targets: null })
  })

  it('leave out a target out of reach, behind, or out of sight', () => {
    // b two hexes south: the stick (reach 1) can't, the sling can.
    expect(offers(engine, midTurn([5, 5]), space, 'a').filter((o) => o.action === 'strike').map((o) => o.row)).toEqual(['sling'])
    const behind = midTurn([5, 5])
    behind.entities[0]!.facing = 0
    expect(offers(engine, behind, space, 'a').some((o) => o.action === 'strike')).toBe(false)
    const smoky = mapSpace(grid({ hexes: { 8: { smoke: true } } }), props)
    expect(offers(engine, midTurn([5, 5]), smoky, 'a').some((o) => o.action === 'strike')).toBe(false)
  })

  it('pay with the chosen die, count their limit per row, and refuse a die that can\'t pay', () => {
    let s = midTurn([5, 5, 5])
    expect(() => act(engine, midTurn([1, 5]), space, { entity: 'a', action: 'strike', row: 'sling', target: 'b', die: 0 }, faces([1, 10])))
      .toThrow(RuleError)
    s = act(engine, s, space, { entity: 'a', action: 'strike', row: 'sling', target: 'b', die: 1 }, faces([1, 10])).state
    expect(s.entities[0]!.values.tokens).toEqual([5, 5])
    expect(offers(engine, s, space, 'a').some((o) => o.row === 'sling')).toBe(false)
  })

  it('roll with modifiers and resolve the hit, then remove a unit that goes down', () => {
    let s = midTurn([5, 5, 5])
    s.entities[1]!.values.hp = 2
    s = act(engine, s, space, { entity: 'a', action: 'focus', die: 0 }, faces()).state
    // d10 rolls 5, + sling power 4 + focused 2 = 11 against armor 3: margin 8.
    s = act(engine, s, space, { entity: 'a', action: 'strike', row: 'sling', target: 'b', die: 0 }, faces([5, 10])).state
    const roll = s.log.find((l) => l.kind === 'roll')!
    expect(roll).toMatchObject({ total: 11, margin: 8 })
    expect(s.entities[1]!.inPlay).toBe(false)
    expect(s.over).toEqual({ winner: 'red' })
  })

  it('fire changed once for each Entity and Property, after the effect, and stop a loop at the step cap', () => {
    // Heat over the cap vents to 0 once, however many times it changed in the effect.
    let s = midTurn([])
    s.turn.active = null
    s = beginTurn(engine, s, openSpace, 'a', faces([6, 6], [6, 6], [6, 6], [6, 6], [6, 6], [6, 6], [6, 6], [2, 6]), [1]).state
    expect(s.entities[0]!.values.heat).toBe(0)
    expect(s.log.filter((l) => l.kind === 'change' && l.property === 'heat')).toHaveLength(2)

    const looping = loadGameSet({ ...fixture, effects: { ...fixture.effects, vent: [{ do: 'add', property: 'heat', value: 1 }] } })
    const hot = midTurn([])
    hot.turn.active = null
    expect(() => beginTurn(looping, hot, openSpace, 'a', faces([6, 6], [6, 6], [6, 6], [6, 6], [6, 6], [6, 6], [2, 6]), [1]))
      .toThrow(new RegExp(`More than ${MAX_STEPS} steps`))
  })

  it('move within reach, paying for mud, around rock, through friends but never enemies, and turn to any facing', () => {
    const map = grid({ hexes: { 8: { mud: true }, 3: { rock: true } } })
    const s = midTurn([1], [2, 20])
    const asked = act(engine, s, mapSpace(map, props), { entity: 'a', action: 'step', die: 0 }, faces())
    expect(asked.pending?.kind).toBe('move')
    const reach = asked.pending?.kind === 'move' ? asked.pending.reach : {}
    expect(reach[2]).toBe(0)
    expect(reach[8]).toBeUndefined()
    expect(reach[3]).toBeUndefined()
    const moved = act(engine, s, mapSpace(map, props), { entity: 'a', action: 'step', die: 0 }, faces(), [{ to: 1, facing: 4 }]).state
    expect(moved.entities[0]).toMatchObject({ at: 1, facing: 4 })
    expect(() => act(engine, s, mapSpace(map, props), { entity: 'a', action: 'step', die: 0 }, faces(), [{ to: 26, facing: 0 }]))
      .toThrow(/out of reach/)
  })
})

describe('the map', () => {
  const space = mapSpace(grid({ edges: {} }), props)
  const at = (hex: number, facing = 0) => ({ id: 'x', table: 'unit', row: 'grunt', values: {}, conditions: [], at: hex, facing, inPlay: true })
  const s = midTurn([])

  it('splits front and rear arcs by facing', () => {
    // Hex 14 is two south of hex 2.
    expect(space.arc(s, at(2, 3), at(14))).toBe('front')
    expect(space.arc(s, at(2, 0), at(14))).toBe('rear')
  })

  it('blocks sight with a wall on an edge', () => {
    const walled = mapSpace(grid({ edges: { 8: { wall: 'sight' } } }), props)
    // Edge 8 is hex 8's north edge, between hexes 2 and 8.
    expect(walled.sees(s, at(2), at(14))).toBe(false)
    expect(space.sees(s, at(2), at(14))).toBe(true)
  })

  it('counts distance in hexes', () => {
    expect(space.distance(s, at(2), at(14))).toBe(2)
    expect(space.within(s, s.entities[0]!, 2).map((e) => e.id)).toEqual(['b'])
  })
})
