// VTTER-308: the talents of the pre-made characters, and every talent that costs something, change the fight as core rules
// §4 says. Each runs on the draft GameSet with chosen dice, and its Ember comes from the GameSet's Callings.

import { beforeEach, describe, expect, it } from 'vitest'
import draft from '../../../../tools/importer/drafts/emberreach.json'
import callings from '../../../../data/gamesets/emberreach/callings.json'
import turns from '../../../../data/gamesets/emberreach/turns.json'
import { act, newBattle, offers, read } from './battle.ts'
import { loadGameSet } from './load.ts'
import { Run } from './run.ts'
import { openSpace } from './space.ts'
import type { Answer, BattleState, LogEntry, Rng, Value } from './types.ts'
import { drawFirst } from './draws.fixture.ts'

beforeEach(() => { drawFirst() })

type Obj = Record<string, unknown>
type Values = Record<string, Value>

function definition(): Obj {
  const out = structuredClone(draft) as unknown as Obj
  out.notes = draft.notes.map(({ text }) => ({ text }))
  for (const [key, value] of Object.entries(turns)) {
    if (key.startsWith('$') || key === 'tables') continue
    const mine = out[key]
    out[key] = mine && !Array.isArray(mine) && typeof mine === 'object' ? { ...(value as Obj), ...mine } : value
  }
  return out
}

const engine = loadGameSet(definition())
const sides = turns.sides.fixed
const foes = draft.tables.foe.rows
const DEFENSE = foes['drift-raider'].defense

/** Dice in the order they are rolled, each as [what it shows, its sides]. */
function faces(...rolls: [number, number][]): Rng & { left: () => number } {
  const queue = [...rolls]
  const rng = () => {
    const next = queue.shift()
    if (!next) throw new Error('More dice were rolled than expected')
    return (next[0] - 0.5) / next[1]
  }
  return Object.assign(rng, { left: () => queue.length })
}

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
/** What a talent costs in the GameSet's Callings. */
const ember = (id: string) => {
  const talent = Object.values(callings.callings).flatMap((c) => c.talents as { name: string; cost?: string }[]).find((t) => slug(t.name) === id)!
  return Number(/(\d+) Ember/.exec(talent.cost ?? '')?.[1] ?? 0)
}

/** A character, an ally of theirs and some foes, with the turn handed to one. */
function fight(hero: Values, more: { row?: string; ally?: Values; foes?: { row?: keyof typeof foes; values?: Values }[]; active?: string } = {}): BattleState {
  const others = more.foes ?? [{}, {}]
  const state = newBattle(engine, [
    { id: 'hero', table: 'character', row: more.row ?? 'custom', side: sides[0]!, at: 0, facing: 0 },
    { id: 'ally', table: 'character', row: 'custom', side: sides[0]!, at: 1, facing: 0 },
    ...others.map((f, i) => ({ id: `foe${i + 1}`, table: 'foe', row: f.row ?? 'drift-raider', side: sides[1]!, at: i + 2, facing: 0 })),
  ], sides)
  Object.assign(of(state, 'hero').values, more.row ? {} : { grit: 30, maxGrit: 30, ember: 6, maxEmber: 6, might: 3, grace: 3, melee: 2, ranged: 2 }, hero)
  Object.assign(of(state, 'ally').values, { grit: 10, maxGrit: 30, might: 1 }, more.ally)
  others.forEach((f, i) => Object.assign(of(state, `foe${i + 1}`).values, { grit: 40 }, f.values))
  state.turn.active = more.active ?? 'hero'
  return state
}

const of = (state: BattleState, id: string) => state.entities.find((e) => e.id === id)!
const value = (state: BattleState, id: string, name: string) => read(engine, state, openSpace, id, name)
const has = (state: BattleState, id: string, name: string) => of(state, id).conditions.some((c) => c.name === name)
const offer = (state: BattleState, id: string, action: string) => offers(engine, state, openSpace, id).find((o) => o.action === action)
const notes = (state: BattleState) => state.log.filter((l): l is Extract<LogEntry, { kind: 'note' }> => l.kind === 'note').map((l) => l.text).filter(Boolean)
const lost = (state: BattleState, id: string) => 40 - Number(value(state, id, 'grit'))

interface More { target?: string; targets?: string[]; dice?: [number, number][]; answers?: Answer[] }
function take(state: BattleState, id: string, action: string, more: More = {}): BattleState {
  const rng = faces(...more.dice ?? [])
  const out = act(engine, state, openSpace, { entity: id, action, target: more.target, targets: more.targets }, rng, more.answers)
  if (out.pending) throw new Error(`Asked ${JSON.stringify(out.pending)}`)
  expect(rng.left(), 'dice left over').toBe(0)
  return out.state
}
function emit(state: BattleState, event: string, id: string): BattleState {
  const run = new Run(engine, state, openSpace, faces())
  run.emit(event, run.entity(id))
  run.settle()
  return run.state
}
/** A foe's plain attack on someone. Its dodge comes to `d20` + 3, with a Plunder die when the foe has a Peril. */
const strike = (state: BattleState, target: string, dice: [number, number][]) => {
  const next = structuredClone(state)
  next.turn.active = 'foe1'
  of(next, 'foe1').values.actions = 1
  return take(next, 'foe1', 'foe-attack', { target, dice })
}

describe('a talent that costs something', () => {
  const costly = ['taunt', 'sanctuary', 'volley', 'mockery', 'haymaker', 'suplex', 'shared-dose', 'twinned', 'ricochet', 'overwatch']

  it.each(costly)('%s takes its Ember, and isn\'t offered without it', (id) => {
    // Everything any of them needs: a Grabbed foe, a ranged weapon, a hit and a spell this turn, a mineral known.
    const ready = (left: number) => {
      const state = fight({ talents: [id], ember: left, weapon: 'bow', struckFoe: 'foe1', lastSpell: 'ember-bolt', lastSpellOn: 'foe1', casting: 'lore', minerals: ['slate'] })
      of(state, 'foe2').conditions.push({ name: 'grabbed', carried: {} })
      return state
    }
    const cost = ember(id)
    expect(cost).toBeGreaterThan(0)
    expect(offer(ready(cost), 'hero', id)).toBeDefined()
    expect(offer(ready(cost - 1), 'hero', id)).toBeUndefined()
    expect(offer(fight({ ember: 6 }), 'hero', id)).toBeUndefined()
  })

  it.each([
    ['suplex', {}, 'nobody is Grabbed'],
    ['twinned', { casting: 'lore' }, 'no spell was cast'],
    ['ricochet', { weapon: 'bow' }, 'nothing was hit'],
    ['ricochet', { weapon: 'light', struckFoe: 'foe1' }, 'the weapon isn\'t ranged'],
    ['overwatch', { weapon: 'heavy' }, 'the weapon isn\'t ranged'],
    ['shared-dose', {}, 'no mineral is known'],
    ['flashpoint', { minerals: ['slate'] }, 'no mineral is held'],
  ] as [string, Values, string][])('%s isn\'t offered while %s', (id, values) => {
    expect(offer(fight({ talents: [id], ...values }), 'hero', id)).toBeUndefined()
  })
})

describe('talents that hold a foe back', () => {
  it('Taunt gives a Peril on attacks against anyone else, until the end of the foe\'s next turn', () => {
    const state = take(fight({ talents: ['taunt'] }), 'hero', 'taunt', { targets: ['foe1', 'foe2'] })
    expect([value(state, 'hero', 'actions'), value(state, 'hero', 'ember')]).toEqual([0, 6 - ember('taunt')])
    strike(state, 'hero', [[15, 20]])
    strike(state, 'ally', [[15, 20], [2, 4]])
    expect(has(emit(state, 'end-of-turn', 'foe1'), 'foe1', 'taunted')).toBe(false)
    // Every foe named is taunted for the one cost, each until the end of its own next turn (VTTER-374).
    expect([has(state, 'foe1', 'taunted'), has(state, 'foe2', 'taunted')]).toEqual([true, true])
    expect(has(emit(state, 'end-of-turn', 'foe1'), 'foe2', 'taunted')).toBe(true)
  })

  it('Mockery gives a Peril on the next attack only', () => {
    let state = take(fight({ talents: ['mockery'] }), 'hero', 'mockery', { target: 'foe1' })
    state = strike(state, 'hero', [[15, 20], [2, 4]])
    expect(has(state, 'foe1', 'mocked')).toBe(false)
    strike(state, 'hero', [[15, 20]])
  })

  it('Mockery counts against an attack on Will too', () => {
    const state = fight({ talents: ['mockery'] }, { foes: [{ row: 'mistmimic' }, {}] })
    const mocked = take(state, 'hero', 'mockery', { target: 'foe1' })
    mocked.turn.active = 'foe1'
    const after = take(mocked, 'foe1', 'foe-will', { target: 'hero', dice: [[15, 20], [2, 4]] })
    expect([has(after, 'foe1', 'mocked'), value(after, 'hero', 'plunders')]).toEqual([false, 0])
  })

  it('Sanctuary gives every foe in the zone a Peril until the character\'s next turn', () => {
    let state = take(fight({ talents: ['sanctuary'] }), 'hero', 'sanctuary', { targets: ['foe1'] })
    expect([has(state, 'foe1', 'holy-ground'), has(state, 'foe2', 'holy-ground')]).toEqual([true, false])
    state = strike(state, 'ally', [[15, 20], [2, 4]])
    state = strike(state, 'hero', [[15, 20], [2, 4]])
    state = emit(state, 'start-of-turn', 'hero')
    expect([has(state, 'foe1', 'holy-ground'), has(state, 'hero', 'sanctuary')]).toEqual([false, false])
  })
})

describe('talents that attack', () => {
  it('Haymaker is an unarmed attack for its own Action, and knocks the foe Prone', () => {
    // 10 + 3 + 2 against 12: a hit for d8 + 3, then the axe is back in hand.
    const state = take(fight({ talents: ['haymaker'], signature: 'undertow', weapon: 'heavy' }), 'hero', 'haymaker', { target: 'foe1', dice: [[10, 20], [5, 8]] })
    expect([lost(state, 'foe1'), has(state, 'foe1', 'prone'), has(state, 'foe1', 'stunned')]).toEqual([8, true, false])
    expect([value(state, 'hero', 'weapon'), value(state, 'hero', 'actions')]).toEqual(['heavy', 0])
  })

  it('Haymaker Stuns on a Strong success, until the end of the foe\'s next turn', () => {
    let state = take(fight({ talents: ['haymaker'], signature: 'undertow', level: 5 }), 'hero', 'haymaker', { target: 'foe1', dice: [[15, 20], [5, 10], [4, 10]] })
    expect([lost(state, 'foe1'), has(state, 'foe1', 'stunned')]).toEqual([12, true])
    state = emit(state, 'start-of-turn', 'foe1')
    expect(value(state, 'foe1', 'actions')).toBe(0)
    expect(value(emit(state, 'start-of-bonus', 'foe1'), 'foe1', 'actions')).toBe(0)
    expect(has(emit(state, 'end-of-turn', 'foe1'), 'foe1', 'stunned')).toBe(false)
  })

  it.each([['glances', 5, [[5, 8]]], ['misses', 2, []]] as [string, number, [number, number][]][])('Haymaker does no more when it %s', (_, d20, dice) => {
    const state = take(fight({ talents: ['haymaker'], signature: 'undertow' }), 'hero', 'haymaker', { target: 'foe1', dice: [[d20, 20], ...dice] })
    expect([has(state, 'foe1', 'prone'), has(state, 'foe1', 'stunned')]).toEqual([false, false])
  })

  it('Suplex slams a Grabbed foe for 2d6 + Might and lets go', () => {
    const state = fight({ talents: ['suplex'] })
    of(state, 'foe2').conditions.push({ name: 'grabbed', carried: {} })
    expect(offer(state, 'hero', 'suplex')!.targets).toEqual(['foe2'])
    const after = take(state, 'hero', 'suplex', { target: 'foe2', dice: [[4, 6], [5, 6]] })
    expect([lost(after, 'foe2'), has(after, 'foe2', 'prone'), has(after, 'foe2', 'grabbed')]).toEqual([12, true, false])
  })

  it('Overwatch attacks on a foe\'s turn for a Reaction', () => {
    const state = fight({ talents: ['overwatch'], weapon: 'bow', actions: 0 }, { active: 'foe1' })
    const after = take(state, 'hero', 'overwatch', { target: 'foe1', dice: [[10, 20], [6, 8]] })
    expect([lost(after, 'foe1'), value(after, 'hero', 'reactions')]).toEqual([9, 0])
  })

  it('Ricochet attacks a second foe with a Peril, once for each hit', () => {
    let state = take(fight({ talents: ['ricochet'], weapon: 'bow' }), 'hero', 'attack', { target: 'foe1', dice: [[10, 20], [6, 8]] })
    expect(offer(state, 'hero', 'ricochet')!.targets).toEqual(['foe2'])
    // 12 + 5 - 3 is 2 over the Defense.
    state = take(state, 'hero', 'ricochet', { target: 'foe2', dice: [[12, 20], [3, 4], [2, 8]] })
    expect([lost(state, 'foe2'), value(state, 'hero', 'actions')]).toEqual([5, 0])
    expect(offer(state, 'hero', 'ricochet')).toBeUndefined()
  })

  it('Ricochet needs a clean hit, this turn', () => {
    const glance = take(fight({ talents: ['ricochet'], weapon: 'bow' }), 'hero', 'attack', { target: 'foe1', dice: [[5, 20], [6, 8]] })
    expect(offer(glance, 'hero', 'ricochet')).toBeUndefined()
    const hit = take(fight({ talents: ['ricochet'], weapon: 'bow' }), 'hero', 'attack', { target: 'foe1', dice: [[10, 20], [6, 8]] })
    expect(offer(emit(hit, 'end-of-turn', 'hero'), 'hero', 'ricochet')).toBeUndefined()
  })

  it('Twinned sends the spell just cast at a second foe', () => {
    const caster = { talents: ['twinned'], spells: ['ember-bolt', 'binding-glyph'], casting: 'lore', lore: 3, spellcraft: 2 }
    let state = take(fight(caster), 'hero', 'binding-glyph', { target: 'foe1', dice: [[12, 20]] })
    expect(offer(state, 'hero', 'twinned')!.targets).toEqual(['foe2'])
    state = take(state, 'hero', 'twinned', { target: 'foe2', dice: [[12, 20]] })
    expect([has(state, 'foe1', 'rooted'), has(state, 'foe2', 'rooted')]).toEqual([true, true])
    // The Glyph's own Ember once, and 1 more.
    expect([value(state, 'hero', 'ember'), value(state, 'hero', 'actions')]).toEqual([6 - 1 - ember('twinned'), 0])
    expect(offer(state, 'hero', 'twinned')).toBeUndefined()
  })
})

describe('Volley', () => {
  const archer = (values: Values = {}, targets: { row?: keyof typeof foes; values?: Values }[] = [{}, { values: { defense: DEFENSE + 5 } }, { values: { defense: DEFENSE + 9 } }]) =>
    fight({ talents: ['volley'], weapon: 'bow', ...values }, { foes: targets })
  const all = (n: number) => Array.from({ length: n }, (_, i) => `foe${i + 1}`)

  it('holds one roll against each foe\'s Defense', () => {
    // 12 + 5: a Strong success against 12, a hit against 17, a miss against 21.
    const state = take(archer(), 'hero', 'volley', { targets: all(3), dice: [[12, 20], [4, 8], [5, 8], [6, 8]] })
    expect(all(3).map((id) => lost(state, id))).toEqual([12, 9, 0])
    expect([value(state, 'hero', 'actions'), value(state, 'hero', 'ember'), value(state, 'hero', 'white')]).toEqual([0, 6 - ember('volley'), 1])
  })

  it('counts Plunders for all, and a foe\'s own Peril for it alone', () => {
    const state = archer({ plunders: 1 }, [{}, {}])
    of(state, 'foe2').conditions.push({ name: 'prone', carried: {} })
    // 6 + 5 + 3 hits the first. The second is Prone, which cancels the Plunder: 11 glances.
    const after = take(state, 'hero', 'volley', { targets: all(2), dice: [[6, 20], [3, 4], [4, 8], [5, 8]] })
    expect([lost(after, 'foe1'), lost(after, 'foe2'), value(after, 'hero', 'plunders')]).toEqual([7, 4, 0])
  })

  it('doubles against every foe on a natural 20, and misses them all on a 1', () => {
    const crit = take(archer({}, [{}, {}]), 'hero', 'volley', { targets: all(2), dice: [[20, 20], [1, 8], [2, 8], [3, 8], [4, 8]] })
    expect(all(2).map((id) => lost(crit, id))).toEqual([12, 20])
    const fumble = take(archer({}, [{}, {}]), 'hero', 'volley', { targets: all(2), dice: [[1, 20]] })
    expect([...all(2).map((id) => lost(fumble, id)), fumble.game.potWhite]).toEqual([0, 0, 1])
  })

  it('settles a bet once', () => {
    const state = take(archer({ bet: 'white', bettor: 'hero' }, [{}, {}]), 'hero', 'volley', { targets: all(2), dice: [[8, 20], [1, 8], [1, 8], [2, 8], [1, 8]] })
    expect([value(state, 'hero', 'bet'), state.game.bagWhite]).toEqual(['', draft.properties.bagWhite.default + 1])
  })

  it('takes a full zone of seven foes', () => {
    const dice: [number, number][] = [[15, 20], ...Array.from({ length: 14 }, (): [number, number] => [3, 8])]
    const state = take(archer({ talents: ['volley', 'pinning-shot'], bet: 'red', bettor: 'hero' }, Array.from({ length: 7 }, () => ({}))), 'hero', 'volley', { targets: all(7), dice })
    expect(all(7).map((id) => [lost(state, id), has(state, id, 'pinned')])).toEqual(Array.from({ length: 7 }, () => [18, true]))
  })
})

describe('Volley and Heat', () => {
  it('makes one Glancing hit clean, for one chip a roll', () => {
    // 5 + 5 is 2 short of each Defense. The first is left as it is, and the red chip cleans the second.
    const state = take(fight({ talents: ['volley'], weapon: 'bow', white: 2, red: 1, blue: 1 }, { foes: Array.from({ length: 5 }, () => ({})) }), 'hero', 'volley', {
      targets: ['foe1', 'foe2', 'foe3', 'foe4', 'foe5'], dice: [[5, 20], ...Array.from({ length: 5 }, (): [number, number] => [5, 8])],
      answers: ['keep', 'clean'],
    })
    expect(['foe1', 'foe2', 'foe3', 'foe4', 'foe5'].map((id) => lost(state, id))).toEqual([4, 8, 4, 4, 4])
    expect([value(state, 'hero', 'heat'), state.game.bagRed]).toEqual([3, draft.properties.bagRed.default + 1])
  })
})

describe('talents that work by themselves', () => {
  it('Twin Fang rolls both dice of a light weapon and keeps the higher', () => {
    const hit = (weapon: string, dice: [number, number][]) =>
      lost(take(fight({ talents: ['twin-fang'], weapon }), 'hero', 'attack', { target: 'foe1', dice: [[10, 20], ...dice] }), 'foe1')
    expect([hit('light', [[2, 6], [5, 6]]), hit('light', [[5, 6], [2, 6]]), hit('versatile', [[2, 8]])]).toEqual([8, 8, 5])
  })

  it('Pinning Shot stops the target moving until the end of its next turn', () => {
    const state = take(fight({ talents: ['pinning-shot'], weapon: 'bow' }), 'hero', 'attack', { target: 'foe1', dice: [[10, 20], [2, 8]] })
    state.turn.active = 'foe1'
    const turn = emit(state, 'start-of-turn', 'foe1')
    expect(offer(turn, 'foe1', 'move')).toBeUndefined()
    const after = emit(turn, 'end-of-turn', 'foe1')
    after.turn.active = 'foe1'
    expect(has(after, 'foe1', 'pinned')).toBe(false)
    expect(offer(emit(after, 'start-of-turn', 'foe1'), 'foe1', 'move')).toBeDefined()
    const glance = take(fight({ talents: ['pinning-shot'], weapon: 'bow' }), 'hero', 'attack', { target: 'foe1', dice: [[5, 20], [2, 8]] })
    expect(has(glance, 'foe1', 'pinned')).toBe(false)
  })

  it('Rolling with It takes Might off the first hit of a round', () => {
    // The dodge is 5 + 3 against 12, and the raider deals 2d4.
    const hit = (state: BattleState) => strike(state, 'hero', [[3, 20], [4, 4], [3, 4]])
    const grit = (state: BattleState) => value(state, 'hero', 'grit')
    let state = hit(fight({ talents: ['rolling-with-it'] }))
    expect([grit(state), notes(state)]).toEqual([30 - (7 - 3), ['4 damage from {@foe1}.', 'Rolling with It: 3 less damage.']])
    state = hit(state)
    expect(grit(state)).toBe(26 - 7)
    expect(grit(hit(emit(state, 'start-of-round', 'hero')))).toBe(19 - 4)
  })

  it('Rolling with It can stop a Wound', () => {
    const state = strike(fight({ talents: ['rolling-with-it'], grit: 0 }), 'hero', [[3, 20], [1, 4], [1, 4]])
    expect(value(state, 'hero', 'wounds')).toEqual([])
  })
})

describe('Called Shot', () => {
  const aim = (d20: number, answer: Answer[], ...dice: [number, number][]) =>
    take(take(fight({ talents: ['called-shot'], weapon: 'bow' }), 'hero', 'called-shot'), 'hero', 'attack', { target: 'foe1', dice: [[d20, 20], ...dice], answers: answer })

  it('deals half damage and knocks the target Prone or Blinds it', () => {
    const prone = aim(10, ['prone'], [6, 8])
    expect([lost(prone, 'foe1'), has(prone, 'foe1', 'prone'), has(prone, 'hero', 'called-shot')]).toEqual([4, true, false])
    const blind = aim(10, ['blind'], [6, 8])
    expect(has(blind, 'foe1', 'blinded')).toBe(true)
    // A Blinded foe attacks with a Peril.
    strike(blind, 'hero', [[15, 20], [2, 4]])
    expect(has(emit(blind, 'end-of-turn', 'foe1'), 'foe1', 'blinded')).toBe(false)
  })

  it('leaves a disarmed foe to the GM', () => {
    expect(notes(aim(10, ['disarm'], [6, 8])).some((n) => n.includes('drops what it holds'))).toBe(true)
  })

  it('does nothing on a Glancing hit, and is spent', () => {
    const state = aim(5, [], [6, 8])
    expect([lost(state, 'foe1'), has(state, 'hero', 'called-shot')]).toEqual([4, false])
  })
})

describe('minerals', () => {
  const kiln = (values: Values = {}, ally: Values = {}) => fight({ signature: 'crucible', minerals: ['sulfur', 'slate', 'rootstone', 'hushstone', 'marrowsalt'], ember: 9, ...values }, { ally })
  const swallow = (state: BattleState, mineral: string, answers: Answer[] = [], dice: [number, number][] = []) => {
    const next = structuredClone(state)
    next.uses = {}
    return take(next, 'hero', 'crucible', { answers: [mineral, ...answers], dice })
  }
  const held = (state: BattleState, id = 'hero') => Object.keys(draft.tables.minerals.rows).filter((m) => has(state, id, m))

  it('holds one, so a new one replaces it', () => {
    let state = swallow(kiln(), 'sulfur')
    expect([held(state), value(state, 'hero', 'ember')]).toEqual([['sulfur'], 8])
    state = swallow(state, 'rootstone')
    expect(held(state)).toEqual(['rootstone'])
  })

  it('holds two with Twin Draught, but never both of a Vein', () => {
    let state = swallow(swallow(kiln({ talents: ['twin-draught'] }), 'sulfur'), 'rootstone')
    expect(held(state)).toEqual(['sulfur', 'rootstone'])
    state = swallow(state, 'slate')
    expect(held(state)).toEqual(['slate', 'rootstone'])
    state = swallow(state, 'hushstone', ['slate'])
    expect(held(state)).toEqual(['rootstone', 'hushstone'])
  })

  it('counts what each one does', () => {
    const plain = kiln()
    expect(value(swallow(plain, 'slate'), 'hero', 'dodge')).toBe(Number(value(plain, 'hero', 'dodge')) + 2)
    expect(value(swallow(plain, 'hushstone'), 'hero', 'will')).toBe(Number(value(plain, 'hero', 'will')) + 2)
    const fire = take(swallow(plain, 'sulfur'), 'hero', 'attack', { target: 'foe1', dice: [[10, 20], [5, 8], [3, 4]] })
    expect(lost(fire, 'foe1')).toBe(5 + 3 + 3)
    const grabbed = kiln()
    of(grabbed, 'hero').conditions.push({ name: 'grabbed', carried: {} })
    expect(has(swallow(grabbed, 'rootstone'), 'hero', 'grabbed')).toBe(false)
  })

  it('recovers Grit with Marrowsalt at once, and never holds it', () => {
    const state = swallow(swallow(kiln({ grit: 10 }), 'sulfur'), 'marrowsalt', [], [[5, 8]])
    expect([value(state, 'hero', 'grit'), held(state)]).toEqual([10 + 5 + 3, ['sulfur']])
  })

  it('Stillsalt ignores the Perils from Wounds', () => {
    const state = swallow(kiln({ minerals: ['stillsalt'], wounds: [{ attribute: 'might' }] }), 'stillsalt', [])
    take(state, 'hero', 'attack', { target: 'foe1', dice: [[10, 20], [5, 8]] })
  })

  it('Shared Dose gives an ally one for a Fast action, and the character keeps theirs', () => {
    const state = take(swallow(kiln({ talents: ['shared-dose'] }), 'sulfur'), 'hero', 'shared-dose', { target: 'ally', answers: ['slate'] })
    expect([held(state), held(state, 'ally'), value(state, 'hero', 'fast')]).toEqual([['sulfur'], ['slate'], 0])
  })

  it('Flashpoint ends a held one for 2d6 on a hit', () => {
    let state = take(swallow(kiln({ talents: ['flashpoint'] }), 'rootstone'), 'hero', 'flashpoint')
    expect(held(state)).toEqual([])
    state = take(state, 'hero', 'attack', { target: 'foe1', dice: [[10, 20], [5, 8], [2, 6], [3, 6]] })
    expect(lost(state, 'foe1')).toBe(5 + 3 + 5)
  })

  it('Tempered Gut gives a Plunder on a Test, once until it is rolled', () => {
    const state = take(fight({ talents: ['tempered-gut'] }), 'hero', 'tempered-gut')
    expect([value(state, 'hero', 'plunders'), offer(state, 'hero', 'tempered-gut')]).toEqual([1, undefined])
  })
})

describe('Inside Out', () => {
  it('starts for the Pocketwarden alone', () => {
    const half = (row: keyof typeof foes) => emit(fight({}, { foes: [{ row, values: { grit: 5, maxGrit: 10 } }] }), 'changed:grit', 'foe1')
    expect([value(half('grubbin'), 'foe1', 'phase'), notes(half('grubbin'))]).toEqual([1, []])
    const boss = half('pocketwarden')
    expect([value(boss, 'foe1', 'phase'), notes(boss)]).toEqual([2, [expect.stringContaining('Inside Out')]])
    expect(notes(emit(boss, 'changed:grit', 'foe1'))).toHaveLength(1)
  })
})
