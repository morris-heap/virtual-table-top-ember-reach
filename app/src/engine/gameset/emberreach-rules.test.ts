// VTTER-155: the rest of Emberreach's combat run from tables (core rules §2, §5, §6 and §8), on the draft GameSet with
// its turn order folded in. Each rule is checked with chosen dice, numbers held to /data, and the two GM styles and the
// chips to the combat simulator, the independent reference.

import { beforeEach, describe, expect, it } from 'vitest'
import * as sim from '../../../../tools/combat-sim/src/rules.ts'
import draft from '../../../../tools/importer/drafts/emberreach.json'
import turns from '../../../../data/gamesets/emberreach/turns.json'
import tokens from '../../../../data/gamesets/emberreach/tokens.json'
import callings from '../../../../data/gamesets/emberreach/callings.json'
import creation from '../../../../data/creation.json'
import pregens from '../../../../data/pregens.json'
import published from '../../../../data/gamesets/emberreach/versions/0.35.49.json'
import bestiary from '../../../../data/bestiary.json'
import { act, newBattle, offers, read, setCondition, setValue } from './battle.ts'
import { publishVersion } from '../../../../tools/importer/src/gameset/publish.ts'
import fights from '../../../../data/gamesets/fights.json'
import shipped from '../../../../data/gamesets/shipped.json'
import materialData from '../../../../data/materials.json'
import { loadGameSet } from './load.ts'
import { Run } from './run.ts'
import { openSpace } from './space.ts'
import type { Answer, BattleState, LogEntry, Rng, Value } from './types.ts'
import { drawFirst } from './draws.fixture.ts'

/** From here on, a draw uses the test's own dice too. */
let dieAsRolled: () => void
beforeEach(() => { dieAsRolled = drawFirst() })

type Obj = Record<string, unknown>

function definition(): Obj {
  const out = structuredClone(draft) as unknown as Obj
  // The engine runs the rules without the version's sections, which the notes may be about.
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
const HEROES = Object.keys(draft.tables.character.rows)

const face = (value: number, die: number) => (value - 0.5) / die
function faces(...rolls: [number, number][]): Rng {
  const queue = rolls.map(([value, die]) => face(value, die))
  return () => {
    const next = queue.shift()
    if (next === undefined) throw new Error('More dice were rolled than expected')
    return next
  }
}

/** A character, an ally of theirs and a foe, with the turn handed to one. */
function fight(active: string, setup: { hero?: Record<string, Value>; ally?: Record<string, Value>; foe?: Record<string, Value>; row?: string; foeRow?: string } = {}) {
  const state = newBattle(engine, [
    { id: 'hero', table: 'character', row: setup.row ?? 'custom', side: sides[0]!, at: 0, facing: 0 },
    { id: 'ally', table: 'character', row: 'custom', side: sides[0]!, at: 1, facing: 0 },
    { id: 'foe', table: 'foe', row: setup.foeRow ?? 'drift-raider', side: sides[1]!, at: 2, facing: 0 },
  ], sides)
  if (!setup.row) Object.assign(state.entities[0]!.values, { grit: 20, maxGrit: 20 })
  Object.assign(state.entities[0]!.values, setup.hero)
  Object.assign(state.entities[1]!.values, { grit: 20, maxGrit: 20 }, setup.ally)
  Object.assign(state.entities[2]!.values, setup.foe)
  state.turn.active = active
  return state
}

/** The chips the GM holds and what the bag has, as [white, red, blue]. */
const pot = (state: BattleState) => [state.game.potWhite ?? 0, state.game.potRed ?? 0, state.game.potBlue ?? 0]
const bag = (state: BattleState) => [state.game.bagWhite ?? tokens.bag.white, state.game.bagRed ?? tokens.bag.red, state.game.bagBlue ?? tokens.bag.blue]
function withPot(state: BattleState, white = 0, red = 0, blue = 0): BattleState {
  Object.assign(state.game, { potWhite: white, potRed: red, potBlue: blue })
  return state
}

const of = (state: BattleState, id: string) => state.entities.find((e) => e.id === id)!
const value = (state: BattleState, id: string, name: string) => read(engine, state, openSpace, id, name)
const has = (state: BattleState, id: string, name: string) => of(state, id).conditions.some((c) => c.name === name)
const rolls = (state: BattleState) => state.log.filter((l): l is Extract<LogEntry, { kind: 'roll' }> => l.kind === 'roll')
const offered = (state: BattleState, id: string) => offers(engine, state, openSpace, id).map((o) => o.action)

interface More { target?: string; targets?: string[]; rng?: Rng; answers?: Answer[] }
function take(state: BattleState, id: string, action: string, more: More = {}): BattleState {
  const out = act(engine, state, openSpace, { entity: id, action, target: more.target, targets: more.targets }, more.rng ?? faces(), more.answers)
  if (out.pending) throw new Error(`Asked ${JSON.stringify(out.pending)}`)
  return out.state
}
const asks = (state: BattleState, id: string, action: string, more: More = {}) =>
  act(engine, state, openSpace, { entity: id, action, target: more.target, targets: more.targets }, more.rng ?? faces(), more.answers).pending
function emit(state: BattleState, event: string, id: string, rng: Rng = faces()) {
  const run = new Run(engine, state, openSpace, rng)
  run.emit(event, run.entity(id))
  run.settle()
  return run.state
}

describe('the numbers come from the GameSet\'s files', () => {
  it('publishes the draft with its turn order and its sections, unchanged', () => {
    const { version: _version, map, ...rest } = shipped.gameSets.emberreach
    const { id: _id, ...section } = map
    const { definition: made, problems } = publishVersion(structuredClone(draft), null, { materials: materialData.materials.map((m) => m.id), exists: false },
      { turns: structuredClone(turns) as Obj, sections: { ...rest, map: section, combat: fights.gameSets.emberreach.combat } })
    expect(problems).toEqual([])
    expect(published).toEqual(made)
  })

  it('holds the bag, the cap and the Mythic chips of tokens.json', () => {
    for (const [colour, n] of Object.entries(tokens.bag)) {
      expect((draft.properties as Record<string, { default?: unknown }>)[`bag${colour[0]!.toUpperCase()}${colour.slice(1)}`]!.default).toBe(n)
    }
    expect(draft.properties.mythicOut.max).toBe(tokens.apart.tableTotal)
    expect(draft.effects['session-draw']).toHaveLength(tokens.sessionDraw)
    expect(value(fight('hero', { hero: { level: 3 } }), 'hero', 'chipCap')).toBe(tokens.cap.base + 3 * tokens.cap.perLevel)
  })

  it.each(pregens.heroes.map((h) => [h.name, h] as const))('has %s as data/pregens.json has them', (name, hero) => {
    const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
    expect(HEROES).toContain(id)
    const state = fight('hero', { row: id })
    expect([value(state, 'hero', 'grit'), value(state, 'hero', 'ember'), value(state, 'hero', 'might'), value(state, 'hero', 'spirit')])
      .toEqual([hero.grit, hero.ember, hero.attributes.might, hero.attributes.spirit])
    // The to-hit of the first attack on the sheet, weapon users only.
    const toHit = Number(hero.attacks[0]!.toHit)
    if (!('spells' in hero) || hero.attacks[0]!.name !== 'Ember Bolt') {
      expect(Number(value(state, 'hero', 'attackValue')) + Number(value(state, 'hero', 'attackSkill'))).toBe(toHit)
    }
  })

  it('has every talent of the Callings and every spell, at their cost', () => {
    const actions = draft.actions as unknown as Record<string, { grantedBy: unknown; cost?: { pay: Obj } }>
    const named = (kind: string) => Object.values(actions).flatMap((a) => {
      const by = (a.grantedBy as Record<string, string>)[kind]
      return by === undefined ? [] : [by]
    })
    for (const calling of Object.values(callings.callings)) {
      for (const talent of calling.talents as { name: string; cost?: string }[]) {
        expect(named('talent')).toContain(talent.name)
        const ember = /(\d+) Ember/.exec(talent.cost ?? '')?.[1]
        const action = Object.values(actions).find((a) => (a.grantedBy as { talent?: string }).talent === talent.name)!
        expect(action.cost?.pay.ember, talent.name).toBe(ember === undefined ? undefined : Number(ember))
      }
    }
    for (const spell of Object.values(creation.spellLists).flat()) expect(named('spell')).toContain(spell.name)
  })

  it('has the Pocketwarden as the bestiary does', () => {
    const boss = bestiary.enemies.find((e) => e.id === 'pocketwarden')!
    const row = draft.tables.foe.rows.pocketwarden
    expect([row.defense, row.grit, row.attackDc, row.willDc, row.damageBonus ? `${row.damageDice} + ${row.damageBonus}` : row.damageDice])
      .toEqual([boss.defense, boss.grit, boss.attackDc, boss.willDc, boss.damage])
  })
})

describe('the two GM styles (§6.5) have the same odds, as the combat simulator has them', () => {
  const dc = draft.tables.foe.rows['drift-raider'].attackDc
  const dodge = 3

  it.each(['storyteller', 'dice'])('in the %s style, on every d20 face with every die', (style) => {
    for (let d20 = 1; d20 <= 20; d20++) {
      for (const net of [-1, 0, 1]) {
        for (const die of net === 0 ? [0] : [1, 4]) {
          const yours = d20 + dodge + net * die
          const result = sim.dodgeResult(d20, yours, dc, sim.V032)
          const hit = result === 'critical' || result === 'half' || result === 'full'
          // The GM's die reads as 21 less the character's.
          const first = style === 'dice' ? 21 - d20 : d20
          const rng = faces([first, 20], ...(net ? [[die, 4] as [number, number]] : []), ...(hit ? [[3, 4], [4, 4]] as [number, number][] : []))
          let state = fight('foe', { hero: { grit: 100, maxGrit: 100, grace: 2, armorDodge: 1, plunders: Math.max(0, net), perils: Math.max(0, -net) } })
          state = setValue(engine, state, openSpace, null, 'gmStyle', style, faces()).state
          const after = take(state, 'foe', 'foe-attack', { target: 'hero', rng })
          const taken = !hit ? 0 : result === 'critical' ? 14 : result === 'half' ? 3 : 7
          expect([d20, net, die, 100 - Number(value(after, 'hero', 'grit'))]).toEqual([d20, net, die, taken])
          if (style === 'dice') {
            const gm = sim.diceStyleAttack(first, net * die, dc, dodge, sim.V032)
            expect(gm.result === 'critical' ? 14 : gm.result === 'half' ? 3 : gm.result === 'full' ? 7 : 0).toBe(taken)
          }
        }
      }
    }
  })

  it('agree on a foe\'s Strong success, whose natural 1 on the dodge keeps the gambled chip', () => {
    for (let d20 = 1; d20 <= 20; d20++) {
      for (const net of [-1, 0, 1]) {
        const die = net === 0 ? 0 : 2
        const run = (style: string) => {
          let state = withPot(fight('foe', { hero: { grit: 100, maxGrit: 100, grace: 2, armorDodge: 1, plunders: Math.max(0, net), perils: Math.max(0, -net) }, foe: { dreadGambled: true } }))
          state = setValue(engine, state, openSpace, null, 'gmStyle', style, faces()).state
          const first = style === 'dice' ? 21 - d20 : d20
          return take(state, 'foe', 'foe-attack', { target: 'hero', rng: faces([first, 20], ...(net ? [[die, 4] as [number, number]] : []), [3, 4], [2, 4]) })
        }
        const [story, dice] = [run('storyteller'), run('dice')]
        expect([d20, net, value(dice, 'hero', 'grit'), pot(dice)]).toEqual([d20, net, value(story, 'hero', 'grit'), pot(story)])
        expect([d20, net, pot(story)[0]]).toEqual([d20, net, d20 === 1 ? 1 : 0])
      }
    }
  })

  it('agree on a mental attack, on every d20 face with every die', () => {
    const { willDc } = draft.tables.foe.rows.mistmimic
    for (let d20 = 1; d20 <= 20; d20++) {
      for (const net of [-1, 0, 1]) {
        for (const die of net === 0 ? [0] : [1, 4]) {
          const run = (style: string) => {
            const state = setValue(engine, fight('foe', { foeRow: 'mistmimic', hero: { spirit: 2, plunders: Math.max(0, net), perils: Math.max(0, -net) } }), openSpace, null, 'gmStyle', style, faces()).state
            return has(take(state, 'foe', 'foe-will', { target: 'hero', rng: faces([style === 'dice' ? 21 - d20 : d20, 20], ...(net ? [[die, 4] as [number, number]] : [])) }), 'hero', 'frightened')
          }
          // Missing by 1 to 3 is a success at a cost (§2.2).
          const fails = d20 === 1 || (d20 !== 20 && d20 + 2 + net * die < willDc - 3)
          expect([d20, net, die, run('storyteller'), run('dice')]).toEqual([d20, net, die, fails, fails])
        }
      }
    }
  })

  it('has the GM roll every die of a foe\'s attack in Dice-rolling style, and none in Storyteller style', () => {
    const by = (style: string, action: string) => {
      const state = setValue(engine, fight('foe', { foeRow: 'mistmimic', hero: { grit: 100, maxGrit: 100, perils: 1 } }), openSpace, null, 'gmStyle', style, faces()).state
      const d20 = style === 'dice' ? 18 : 3
      return rolls(take(state, 'foe', action, { target: 'hero', rng: faces([d20, 20], [2, 4], [2, 4], [2, 4]) })).map((r) => r.by)
    }
    expect([by('dice', 'foe-attack'), by('dice', 'foe-will')]).toEqual([['gm', 'gm', 'gm'], ['gm', 'gm']])
    expect([by('storyteller', 'foe-attack'), by('storyteller', 'foe-will')]).toEqual([[undefined, undefined, undefined], [undefined, undefined]])
  })

  it('rolls a mental attack against Will, and Frightens on a failure', () => {
    const state = fight('foe', { foeRow: 'mistmimic', hero: { spirit: 2 } })
    expect(has(take(state, 'foe', 'foe-will', { target: 'hero', rng: faces([12, 20]) }), 'hero', 'frightened')).toBe(false)
    const failed = take(state, 'foe', 'foe-will', { target: 'hero', rng: faces([5, 20]) })
    expect([has(failed, 'hero', 'frightened'), value(failed, 'hero', 'perils')]).toEqual([true, 1])
    const gm = setValue(engine, state, openSpace, null, 'gmStyle', 'dice', faces()).state
    expect(has(take(gm, 'foe', 'foe-will', { target: 'hero', rng: faces([16, 20]) }), 'hero', 'frightened')).toBe(true)
  })
})

describe('a turn (§6.2)', () => {
  it('has one Action, one Fast action and a Move, and the Action trades for a Fast action', () => {
    const state = fight('hero')
    const traded = take(state, 'hero', 'trade-action')
    expect([value(traded, 'hero', 'actions'), value(traded, 'hero', 'fast')]).toEqual([0, 2])
    expect(offered(traded, 'hero')).not.toContain('attack')
    expect(offered(traded, 'hero')).toContain('use-item')
    expect(value(take(state, 'hero', 'dash'), 'hero', 'moves')).toBe(2)
  })

  it('starts fresh, and gives a Stunned character nothing', () => {
    const fresh = emit(fight('hero', { hero: { actions: 0, fast: 0, moves: 0 } }), 'start-of-turn', 'hero')
    expect([value(fresh, 'hero', 'actions'), value(fresh, 'hero', 'fast'), value(fresh, 'hero', 'moves')]).toEqual([1, 1, 1])
    const stunned = emit(setCondition(engine, fight('hero'), openSpace, 'hero', 'stunned', true, faces()).state, 'start-of-turn', 'hero')
    expect([value(stunned, 'hero', 'actions'), value(stunned, 'hero', 'fast')]).toEqual([0, 0])
    // A Stunned character dodges with a Peril.
    stunned.turn.active = 'foe'
    expect(rolls(take(stunned, 'foe', 'foe-attack', { target: 'hero', rng: faces([14, 20], [1, 4]) })).map((r) => r.dice)).toEqual([[14], [1]])
  })

  it('gives the Boss one attack on each turn', () => {
    const state = emit(fight('foe', { foeRow: 'pocketwarden' }), 'start-of-turn', 'foe')
    expect(value(state, 'foe', 'actions')).toBe(1)
    const once = take(state, 'foe', 'foe-attack', { target: 'hero', rng: faces([20, 20]) })
    expect(offered(once, 'foe')).not.toContain('foe-attack')
  })

  it('burns an Aflame character as their turn starts, until put out', () => {
    let state = setCondition(engine, fight('hero'), openSpace, 'hero', 'aflame', true, faces()).state
    state = emit(state, 'start-of-turn', 'hero', faces([4, 6]))
    expect(value(state, 'hero', 'grit')).toBe(16)
    expect(has(take(state, 'hero', 'put-out'), 'hero', 'aflame')).toBe(false)
  })

  it('gives melee a Plunder against a Prone foe and a ranged weapon a Peril', () => {
    const prone = (weapon: string) => setCondition(engine, fight('hero', { hero: { weapon } }), openSpace, 'foe', 'prone', true, faces()).state
    const melee = take(prone('versatile'), 'hero', 'attack', { target: 'foe', rng: faces([1, 20], [2, 4]) })
    // The third is the GM's chip for the Fumble.
    expect(rolls(melee).map((r) => r.dice)).toEqual([[1], [2], [1]])
    expect(melee.log.length).toBeGreaterThan(0)
    const bow = take(prone('bow'), 'hero', 'attack', { target: 'foe', rng: faces([11, 20], [4, 4]) })
    // 11 − 4 against Defense 12 misses by 5.
    expect(value(bow, 'foe', 'grit')).toBe(10)
  })
})

describe('death and the Last Stand (§6.6)', () => {
  const down = (hero: Record<string, Value> = {}) =>
    setCondition(engine, fight('hero', { hero: { grit: 0, ...hero } }), openSpace, 'hero', 'down', true, faces()).state

  it('rolls a death Test at the start of a Down turn: 10+ holds, three failures die', () => {
    const held = emit(down({ spirit: 2 }), 'start-of-turn', 'hero', faces([8, 20]))
    expect(value(held, 'hero', 'deathFails')).toBe(0)
    let state = down()
    for (const n of [1, 2]) {
      state = emit(state, 'start-of-turn', 'hero', faces([5, 20]))
      expect(value(state, 'hero', 'deathFails')).toBe(n)
      state = emit(state, 'start-of-round', 'hero')
    }
    state = emit(state, 'start-of-turn', 'hero', faces([5, 20]))
    expect(of(state, 'hero').inPlay).toBe(false)
  })

  it('makes one death roll a round, however many cards they play (VTTER-314)', () => {
    let state = emit(down(), 'start-of-turn', 'hero', faces([5, 20]))
    state = emit(state, 'start-of-turn', 'hero')
    expect(value(state, 'hero', 'deathFails')).toBe(1)
    state = emit(emit(state, 'start-of-round', 'hero'), 'start-of-turn', 'hero', faces([5, 20]))
    expect(value(state, 'hero', 'deathFails')).toBe(2)
  })

  it('gets back up with 1 Grit on a natural 20', () => {
    const up = emit(down(), 'start-of-turn', 'hero', faces([20, 20]))
    expect([value(up, 'hero', 'grit'), has(up, 'hero', 'down')]).toEqual([1, false])
  })

  it('gives a Spirit Wound and an Oathbreak their Perils on the death roll', () => {
    const state = emit(down({ wounds: [{ attribute: 'spirit' }], oathbreaks: 1 }), 'start-of-turn', 'hero', faces([14, 20], [5, 6]))
    expect(rolls(state).map((r) => r.dice)).toEqual([[14], [5]])
    expect(value(state, 'hero', 'deathFails')).toBe(1)
  })

  it('stops death rolls once an ally stabilizes them, and stands them up when healed', () => {
    let state = down()
    state.turn.active = 'ally'
    state = take(state, 'ally', 'stabilize', { target: 'hero', rng: faces([12, 20]) })
    expect(has(state, 'hero', 'stable')).toBe(true)
    expect(rolls(emit(state, 'start-of-turn', 'hero'))).toHaveLength(1)
    state.turn.active = 'ally'
    Object.assign(of(state, 'ally').values, { actions: 1, ember: 1, spells: ['mend-wounds'] })
    const healed = take(state, 'ally', 'mend-wounds', { target: 'hero', rng: faces([3, 6], [4, 6]) })
    expect([value(healed, 'hero', 'grit'), has(healed, 'hero', 'down'), has(healed, 'hero', 'stable')]).toEqual([7, false, false])
  })

  it('gives a Last Stand of three Actions, then a heroic death', () => {
    let state = take(down(), 'hero', 'last-stand')
    expect([value(state, 'hero', 'oathSpent'), value(state, 'hero', 'actions')]).toEqual([true, 3])
    state = emit(state, 'start-of-turn', 'hero')
    expect(value(state, 'hero', 'actions')).toBe(3)
    expect(offered(state, 'hero')).toContain('attack')
    expect(of(emit(state, 'end-of-turn', 'hero'), 'hero').inPlay).toBe(false)
  })
})

describe('chips (§6.7)', () => {
  const chips = (state: BattleState, id = 'hero') => tokens.colours.map((c) => value(state, id, c.id))

  it('draws 2 from the bag at a session, at random, stopping at the cap', () => {
    dieAsRolled()
    const state = take(fight('hero'), 'hero', 'session-draw', { rng: faces([1, 48], [30, 47]) })
    expect(chips(state)).toEqual([1, 1, 0])
    expect(bag(state)).toEqual([24, 14, 8])
    const near = take(fight('hero', { hero: { white: 5 } }), 'hero', 'session-draw', { rng: faces([48, 48]) })
    expect(chips(near)).toEqual([5, 0, 1])
  })

  it('pays for a spend with its own colour, or the cheapest better one, with no change', () => {
    const plunder = (hero: Record<string, Value>) => {
      const state = take(fight('hero', { hero }), 'hero', 'flare-plunder')
      return [value(state, 'hero', 'plunders'), ...chips(state)]
    }
    expect(plunder({ white: 1, red: 1, blue: 1 })).toEqual([1, 0, 1, 1])
    expect(plunder({ red: 1, blue: 1 })).toEqual([1, 0, 0, 1])
    expect(plunder({ blue: 1 })).toEqual([1, 0, 0, 0])
    // Lower colours never add up to a higher one.
    const poor = offered(emit(fight('hero', { hero: { white: 5, red: 1 } }), 'start-of-turn', 'hero'), 'hero')
    expect([poor.includes('flare-move'), poor.includes('flare-action')]).toEqual([true, false])
  })

  it('buys one more Action a turn with a blue chip, and only on your own turn', () => {
    const mine = emit(fight('hero', { hero: { blue: 3 } }), 'start-of-turn', 'hero')
    const more = take(mine, 'hero', 'flare-action')
    expect([value(more, 'hero', 'actions'), value(more, 'hero', 'blue')]).toEqual([2, 2])
    expect(offered(more, 'hero')).not.toContain('flare-action')
    const over = { ...emit(more, 'end-of-turn', 'hero'), uses: {} }
    expect(offered(over, 'hero')).not.toContain('flare-action')
    expect(offered(emit(over, 'start-of-turn', 'hero'), 'hero')).toContain('flare-action')
  })

  it('heals a Wound for a white chip and two for a red one, for no Action', () => {
    const hurt = { wounds: [{ attribute: 'wits' }, { attribute: 'might' }, { attribute: 'lore' }] as unknown as Value }
    const left = (action: string, hero: Record<string, Value>) => {
      const state = take(fight('hero', { hero: { ...hurt, ...hero } }), 'hero', action, { answers: ['might', 'wits'] })
      return [(value(state, 'hero', 'wounds') as unknown[]).length, value(state, 'hero', 'actions'), ...chips(state)]
    }
    expect(left('heal-wound', { white: 1 })).toEqual([2, 1, 0, 0, 0])
    expect(left('heal-two-wounds', { red: 1 })).toEqual([1, 1, 0, 0, 0])
    expect(offered(fight('hero', { hero: { white: 1 } }), 'hero')).not.toContain('heal-wound')
  })

  it('gets a Down teammate back up, and refills Ember, for a blue chip', () => {
    const down = setCondition(engine, fight('ally', { ally: { blue: 1 }, hero: { grit: 0, wounds: [{ attribute: 'wits' }] as unknown as Value } }), openSpace, 'hero', 'down', true, faces()).state
    const up = take(down, 'ally', 'back-on-your-feet', { target: 'hero' })
    expect([has(up, 'hero', 'down'), value(up, 'hero', 'grit'), value(up, 'hero', 'wounds'), value(up, 'ally', 'blue')]).toEqual([false, 10, [], 0])
    const lit = take(fight('hero', { hero: { ember: 0, maxEmber: 4, blue: 1 } }), 'hero', 'refill-ember')
    expect([value(lit, 'hero', 'ember'), value(lit, 'hero', 'blue')]).toEqual([4, 0])
  })

  it('takes one chip from the crew on a roll, gambled or spent', () => {
    const state = take(fight('hero', { hero: { white: 2, red: 2 } }), 'hero', 'bet-white')
    expect(offered(state, 'hero').filter((a) => /^(bet|flare-plunder|flare-die)/.test(a))).toEqual([])
    // A Glancing hit with a chip already on it isn't offered a red to clean it.
    state.turn.active = 'hero'
    expect(asks(state, 'hero', 'attack', { target: 'foe', rng: faces([10, 20], [5, 8], [5, 8]) })).toBeUndefined()
  })

  it('turns a Glancing hit clean for a red chip', () => {
    const state = fight('hero', { hero: { red: 1 }, foe: { grit: 100 } })
    const answers = (a: string) => take(state, 'hero', 'attack', { target: 'foe', rng: faces([10, 20], [5, 8]), answers: [a] })
    expect([100 - Number(value(answers('keep'), 'foe', 'grit')), 100 - Number(value(answers('clean'), 'foe', 'grit'))]).toEqual([2, 5])
    expect(value(answers('clean'), 'hero', 'red')).toBe(0)
  })

  const bet = (colour: 'white' | 'red', d20: number, ...dice: [number, number][]) => {
    const staked = take(fight('hero', { hero: { [colour]: 1 }, foe: { grit: 100 } }), 'hero', `bet-${colour}`)
    return take(staked, 'hero', 'attack', { target: 'foe', rng: faces([d20, 20], ...dice) })
  }

  it('wins a gambled white: one more weapon die, they explode, and the chip goes back to the bag', () => {
    const state = bet('white', 12, [8, 8], [3, 8], [2, 8])
    expect([value(state, 'foe', 'grit'), value(state, 'hero', 'white'), state.game.bagWhite]).toEqual([100 - 8 - 3 - 2, 0, 26])
  })

  it('keeps a gambled chip on a natural 20 only, and not on another Strong success', () => {
    // A Strong success draws a chip of its own, so one white is the draw and two are the draw and the gambled one.
    expect(value(bet('white', 17, [3, 8], [3, 8], [3, 8]), 'hero', 'white')).toBe(1)
    expect(value(bet('white', 20, [3, 8], [3, 8], [3, 8]), 'hero', 'white')).toBe(2)
  })

  it('makes a red bet\'s hit a critical, and a critical triple', () => {
    expect(value(bet('red', 12, [5, 8]), 'foe', 'grit')).toBe(90)
    expect(value(bet('red', 20, [5, 8], [5, 8]), 'foe', 'grit')).toBe(70)
  })

  it('loses a bet to the GM, as that very chip', () => {
    const state = bet('red', 2)
    expect([pot(state), value(state, 'hero', 'red')]).toEqual([[0, 1, 0], 0])
  })

  it('backs a teammate\'s roll, and the chip rides home to whoever staked it', () => {
    let state = fight('ally', { ally: { white: 1 }, foe: { grit: 100 } })
    state = take(state, 'ally', 'back-white', { target: 'hero' })
    state.turn.active = 'hero'
    state = take(state, 'hero', 'attack', { target: 'foe', rng: faces([20, 20], [3, 8], [3, 8], [3, 8]) })
    expect([value(state, 'ally', 'white'), value(state, 'hero', 'white')]).toEqual([1, 1])
  })

  it('goes all in: a die a chip on a hit that a critical doesn\'t double, and the pot on a miss', () => {
    const state = () => fight('hero', { hero: { white: 2, red: 1 }, foe: { grit: 100 } })
    const hit = take(state(), 'hero', 'all-in', { target: 'foe', rng: faces([20, 20], [4, 8], [4, 8], [2, 8], [2, 8], [2, 8]) })
    // (4 + 4) × 2 for the critical, then three more dice.
    expect(value(hit, 'foe', 'grit')).toBe(100 - 16 - 6)
    const miss = take(state(), 'hero', 'all-in', { target: 'foe', rng: faces([2, 20]) })
    expect([pot(miss), value(miss, 'hero', 'chips')]).toEqual([[2, 1, 0], 0])
  })

  describe('the crew all in (VTTER-281)', () => {
    const crew = (over: Record<string, Value> = {}, foe: Record<string, Value> = {}) =>
      fight('hero', { hero: { white: 2, red: 1 }, ally: { white: 1, red: 1, blue: 1, ...over }, foe: { grit: 100, ...foe } })
    const push = (d20: number, ...dice: [number, number][]) => take(crew(), 'hero', 'crew-all-in', { target: 'foe', rng: faces([d20, 20], ...dice) })
    const twos = (n: number): [number, number][] => Array.from({ length: n }, () => [2, 8])

    it('adds a die for every chip of everyone\'s, which a critical doesn\'t double', () => {
      const plain = push(12, [5, 8], ...twos(6))
      expect(value(plain, 'foe', 'grit')).toBe(100 - 5 - 12)
      const critical = push(20, [4, 8], [4, 8], ...twos(6))
      expect(value(critical, 'foe', 'grit')).toBe(100 - 16 - 12)
      expect([value(plain, 'hero', 'chips'), value(plain, 'ally', 'chips'), pot(plain)]).toEqual([0, 0, [0, 0, 0]])
      // What was staked goes back to the bag.
      expect(bag(plain)).toEqual([25 + 3, 15 + 2, 8 + 1])
    })

    it('explodes on a chip\'s highest face', () => {
      expect(value(push(12, [5, 8], [8, 8], [3, 8], ...twos(5)), 'foe', 'grit')).toBe(100 - 5 - 11 - 10)
    })

    it('gives the GM every chip on a miss', () => {
      const missed = push(2)
      expect([value(missed, 'foe', 'grit'), pot(missed), value(missed, 'hero', 'chips'), value(missed, 'ally', 'chips')]).toEqual([100, [3, 2, 1], 0, 0])
    })

    it('needs enough chips from everyone, a Downed character included, and is offered once', () => {
      expect(offered(crew(), 'hero')).toContain('crew-all-in')
      const min = tokens.crewAllIn.min
      expect(offered(crew({ white: min - 1, red: 0, blue: 0 }), 'hero')).not.toContain('crew-all-in')
      const down = crew({ white: 0, red: 0, blue: 0 })
      Object.assign(of(down, 'ally').values, { down: true })
      expect(offered(down, 'hero')).not.toContain('crew-all-in')
      const after = push(2)
      Object.assign(of(after, 'hero').values, { white: 3, actions: 2 })
      Object.assign(of(after, 'ally').values, { white: 3 })
      expect(offered(after, 'hero')).not.toContain('crew-all-in')
    })

    it('leaves Mythic chips out of it', () => {
      const state = crew({ mythic: 1 })
      const after = take(state, 'hero', 'crew-all-in', { target: 'foe', rng: faces([2, 20]) })
      expect(value(after, 'ally', 'mythic')).toBe(1)
    })
  })

  it('takes loot from the pot when the villain is beaten', () => {
    const state = setValue(engine, fight('hero'), openSpace, null, 'potRed', 1, faces()).state
    const after = take(state, 'hero', 'take-loot')
    expect([value(after, 'hero', 'red'), after.game.potRed]).toEqual([1, 0])
  })

  it('has two Mythic chips, and spends one for its menu', () => {
    let state = take(fight('hero'), 'hero', 'award-mythic')
    state.turn.active = 'ally'
    state = take(state, 'ally', 'award-mythic')
    expect(offered(state, 'hero')).not.toContain('award-mythic')
    state.turn.active = 'hero'
    state = take(state, 'hero', 'mythic-legend')
    state = take(state, 'hero', 'attack', { target: 'foe', rng: faces([2, 20], [1, 8], [1, 8]) })
    // A hit of 2, doubled as a Triumph.
    expect([value(state, 'foe', 'grit'), state.game.mythicOut]).toEqual([6, 1])
  })
})

describe('Dread (§6.8)', () => {
  const strong = { hero: { grit: 100, maxGrit: 100 } }
  const gambled = (d20: number, ...dice: [number, number][]) => {
    const state = take(withPot(fight('foe', strong), 3), 'foe', 'gamble')
    return take(state, 'foe', 'foe-attack', { target: 'hero', rng: faces([d20, 20], ...dice) })
  }

  it('keeps a gambled chip on a natural 1 against it, returns it on any other hit, and gives it up on a miss', () => {
    expect(pot(gambled(1, [1, 4], [1, 4]))).toEqual([3, 0, 0])
    expect(pot(gambled(2, [1, 4], [1, 4]))).toEqual([2, 0, 0])
    expect(pot(gambled(10, [1, 4], [1, 4]))).toEqual([2, 0, 0])
    // A natural 20 on the dodge takes the chip, and draws one of its own as a Strong success.
    const missed = gambled(20)
    expect([pot(missed), value(missed, 'hero', 'white')]).toEqual([[2, 0, 0], 2])
  })

  const reds = (d20: number, answers: Answer[] = [], ...dice: [number, number][]) =>
    take(take(withPot(fight('foe', strong), 0, 1, 1), 'foe', 'gamble-red'), 'foe', 'foe-attack', { target: 'hero', rng: faces([d20, 20], ...dice), answers })

  it('doubles a hit on a red gamble, triples a critical, and leaves a Glancing hit at half', () => {
    // A foe that deals 2d4, with both dice on 4: neither explodes.
    expect(value(reds(2, [], [4, 4], [4, 4]), 'hero', 'grit')).toBe(100 - 16)
    expect(value(reds(1, [], [4, 4], [4, 4]), 'hero', 'grit')).toBe(100 - 24)
    expect(value(reds(10, [], [4, 4], [4, 4]), 'hero', 'grit')).toBe(100 - 4)
    expect(pot(reds(1, [], [4, 4], [4, 4]))).toEqual([0, 1, 1])
    expect(pot(reds(2, [], [4, 4], [4, 4]))).toEqual([0, 0, 1])
    const missed = reds(20, ['keep'])
    expect([pot(missed), value(missed, 'hero', 'red'), value(missed, 'foe', 'redGambled')]).toEqual([[0, 0, 1], 1, false])
  })

  it('gambles that very chip, never a better one', () => {
    expect(offered(withPot(fight('foe'), 0, 1, 1), 'foe')).not.toContain('gamble')
    expect(offered(withPot(fight('foe'), 9, 0, 1), 'foe')).not.toContain('gamble-red')
  })

  it('plays on in a fight saved before the red gamble and the blue chip were there', () => {
    const state = fight('foe', strong)
    for (const k of ['redGambled', 'pressed']) delete state.entities[2]!.values[k]
    expect(value(take(state, 'foe', 'foe-attack', { target: 'hero', rng: faces([2, 20], [3, 4], [3, 4]) }), 'hero', 'grit')).toBe(94)
  })

  it('asks the GM, after a miss, to spend a blue chip for a hit', () => {
    const pressed = (press: string, ...dice: [number, number][]) =>
      take(withPot(fight('foe', strong), 1, 0, 1), 'foe', 'foe-attack', { target: 'hero', rng: faces([19, 20], ...dice), answers: [press] })
    const hit = pressed('blue', [4, 4], [4, 4])
    expect([pot(hit), value(hit, 'hero', 'grit')]).toEqual([[1, 0, 0], 92])
    expect(value(hit, 'foe', 'pressed')).toBe(false)
    // The GM is asked, as the foe, never the character's player.
    expect(asks(withPot(fight('foe'), 0, 0, 1), 'foe', 'foe-attack', { target: 'hero', rng: faces([19, 20]) })).toMatchObject({ entity: 'foe', options: ['keep', 'blue'] })
    const kept = pressed('keep')
    expect([pot(kept), value(kept, 'hero', 'grit')]).toEqual([[1, 0, 1], 100])
    // Reds and whites worth as much aren't a blue: nobody is asked.
    expect(asks(withPot(fight('foe', strong), 9, 9), 'foe', 'foe-attack', { target: 'hero', rng: faces([19, 20]) })).toBeUndefined()
  })

  it('draws a chip at random from a fumble, and none from an empty bag', () => {
    const fumble = (state: BattleState) => take(state, 'hero', 'attack', { target: 'foe', rng: faces([1, 20]) })
    const after = fumble(fight('hero'))
    expect([pot(after), bag(after)]).toEqual([[1, 0, 0], [24, 15, 8]])
    dieAsRolled()
    expect(pot(take(fight('hero'), 'hero', 'attack', { target: 'foe', rng: faces([1, 20], [48, 48]) }))).toEqual([0, 0, 1])
    const empty = fight('hero')
    Object.assign(empty.game, { bagWhite: 0, bagRed: 0, bagBlue: 0 })
    expect(pot(fumble(empty))).toEqual([0, 0, 0])
  })

  it('gives a Wound with a rolled Attribute, which is a Peril after, for a hit at 0 Grit, and no chip', () => {
    // A 2 on the dodge is a hit for 1 + 1, and a d6 of 3 is Wits (VTTER-89).
    const after = take(fight('foe', { hero: { grit: 0 } }), 'foe', 'foe-attack', { target: 'hero', rng: faces([2, 20], [1, 4], [1, 4], [3, 6]) })
    expect([value(after, 'hero', 'wounds'), value(after, 'hero', 'white')]).toEqual([[{ attribute: 'wits' }], 0])
  })

  it('adds poison and Searing Faith to a hit, and not to a Glancing one (§6.4)', () => {
    const strike = (d20: number, ...dice: [number, number][]) => {
      const state = fight('hero', { hero: { searing: true, bonusDice: 1 }, foe: { grit: 100 } })
      return 100 - Number(value(take(state, 'hero', 'attack', { target: 'foe', rng: faces([d20, 20], ...dice) }), 'foe', 'grit'))
    }
    expect(strike(15, [6, 8], [5, 6], [3, 4])).toBe(6 + 5 + 3)
    expect(strike(10, [6, 8])).toBe(3)
  })

  it('spends the cheapest chip that covers a Peril, and offers nothing it can\'t pay for', () => {
    expect(offered(fight('foe'), 'foe')).not.toContain('add-peril')
    const peril = (...chips: [number, number, number]) => take(withPot(fight('foe'), ...chips), 'foe', 'add-peril', { target: 'hero' })
    const after = peril(1, 1, 1)
    expect([pot(after), bag(after), value(after, 'hero', 'perils')]).toEqual([[0, 1, 1], [26, 15, 8], 1])
    expect(pot(peril(0, 1, 1))).toEqual([0, 0, 1])
    expect(pot(peril(0, 0, 1))).toEqual([0, 0, 0])
  })

  it('never offers an ability of a higher colour for any number of lower ones', () => {
    const red = (...chips: [number, number, number]) => offered(withPot(fight('foe', { foeRow: 'pocketwarden' }), ...chips), 'foe')
    expect(red(9, 0, 0)).not.toContain('pocket-a-hero')
    expect(red(0, 1, 0)).toContain('pocket-a-hero')
    expect(red(0, 0, 1)).toContain('pocket-a-hero')
  })
})

describe('hiding (§6.2, §6.9, VTTER-314)', () => {
  const hide = (d20: number, hero: Record<string, Value> = {}, ...more: [number, number][]) =>
    take(fight('hero', { hero: { grace: 2, stealth: 1, ...hero }, foe: { wits: 1 } }), 'hero', 'hide', { rng: faces([d20, 20], ...more) })

  it('is a Stealth Test against 10 + the highest Wits among the foes', () => {
    expect(rolls(hide(8))[0]!.against).toBe(11)
    expect([has(hide(8), 'hero', 'hidden'), has(hide(4), 'hero', 'hidden')]).toEqual([true, false])
    const two = fight('hero', { hero: { grace: 2 }, foe: { wits: 0 } })
    two.entities.push({ ...structuredClone(of(two, 'foe')), id: 'sharp', values: { ...of(two, 'foe').values, wits: 3 } })
    expect(rolls(take(two, 'hero', 'hide', { rng: faces([15, 20]) }))[0]!.against).toBe(13)
  })

  it('takes a Peril in armor heavier than light', () => {
    expect(rolls(hide(8, { armorDodge: 2 }, [4, 4]))).toHaveLength(2)
    expect(rolls(hide(8, { armorDodge: 1 }))).toHaveLength(1)
  })

  it('rolls again when a foe spends its Action searching', () => {
    const search = (d20: number) => {
      const state = hide(10)
      state.turn.active = 'foe'
      return take(state, 'foe', 'search', { target: 'hero', rng: faces([d20, 20]) })
    }
    expect([has(search(10), 'hero', 'hidden'), has(search(2), 'hero', 'hidden')]).toEqual([true, false])
    expect(value(search(10), 'foe', 'actions')).toBe(0)
  })
})

describe('casting (§5)', () => {
  const caster = (hero: Record<string, Value> = {}) => fight('hero', {
    hero: { casting: 'lore', lore: 3, spellcraft: 2, ember: 3, maxEmber: 3, spells: ['ember-bolt', 'binding-glyph', 'shatter', 'cinderfan', 'reach-lance'], ...hero },
    foe: { grit: 100 },
  })
  const bolt = (d20: number, ...dice: [number, number][]) => take(caster(), 'hero', 'ember-bolt', { target: 'foe', rng: faces([d20, 20], ...dice) })

  it('rolls d20 + casting Attribute + Spellcraft against Defense', () => {
    expect(value(bolt(7, [6, 10]), 'foe', 'grit')).toBe(94)
    expect(value(bolt(2), 'foe', 'grit')).toBe(100)
  })

  it('doubles the damage on a natural 20, and adds no die on a Strong success (VTTER-314)', () => {
    expect(value(bolt(20, [6, 10]), 'foe', 'grit')).toBe(88)
    expect(value(bolt(19, [6, 10]), 'foe', 'grit')).toBe(94)
  })

  it('takes Strain on a Success at a cost, and still works', () => {
    const state = take(caster(), 'hero', 'binding-glyph', { target: 'foe', rng: faces([5, 20]) })
    expect([value(state, 'hero', 'ember'), value(state, 'hero', 'grit'), has(state, 'foe', 'rooted')]).toEqual([2, 19, true])
  })

  it('Cinderfan costs 2 Ember once and burns each foe in it for 3d6', () => {
    const state = caster()
    state.entities.push({ ...structuredClone(of(state, 'foe')), id: 'other' })
    const after = take(state, 'hero', 'cinderfan', { targets: ['foe', 'other'], rng: faces([15, 20], [3, 6], [4, 6], [5, 6], [2, 20]) })
    expect([value(after, 'hero', 'ember'), value(after, 'foe', 'grit'), value(after, 'other', 'grit')]).toEqual([1, 88, 100])
  })

  it('Gutters: a Wound for each missing point of Ember', () => {
    const state = take(caster({ ember: 1 }), 'hero', 'reach-lance', { targets: ['foe'], rng: faces([2, 6], [3, 6], [12, 20], [1, 8], [1, 8], [1, 8]) })
    expect([(value(state, 'hero', 'wounds') as unknown[]).length, value(state, 'hero', 'ember'), value(state, 'foe', 'grit')]).toEqual([2, 0, 97])
  })

  it('rolls Backlash on a fumble', () => {
    const state = take(caster(), 'hero', 'ember-bolt', { target: 'foe', rng: faces([1, 20], [2, 6]) })
    expect([value(state, 'hero', 'ember'), pot(state)]).toEqual([0, [1, 0, 0]])
  })

  it('pays once for a spell on a zone, and rolls against each foe in it', () => {
    const state = caster()
    state.entities.push({ ...structuredClone(of(state, 'foe')), id: 'other' })
    const after = take(state, 'hero', 'shatter', { targets: ['foe', 'other'], rng: faces([15, 20], [3, 6], [3, 6], [2, 20]) })
    expect([value(after, 'hero', 'ember'), value(after, 'foe', 'grit'), value(after, 'other', 'grit')]).toEqual([2, 94, 100])
  })

  it('offers no spell nobody learned', () => {
    expect(offered(caster(), 'hero')).not.toContain('smite-the-dark')
  })
})

describe('Tests out of combat (§2)', () => {
  const degree = (d20: number) => value(take(fight('hero', { hero: { wits: 2 } }), 'hero', 'test',
    { answers: ['wits', 1, 12], rng: faces([d20, 20]) }), 'hero', 'degree')

  it.each([[20, 'triumph'], [1, 'fumble'], [14, 'strong'], [9, 'success'], [6, 'cost'], [5, 'failure']])('a %i is a %s', (d20, expected) => {
    expect(degree(d20)).toBe(expected)
  })

  it('succeeds as a group when at least half do', () => {
    const run = (first: number, second: number) => take(fight('hero'), 'hero', 'group-test',
      { targets: ['ally'], answers: ['might', 0, 12], rng: faces([first, 20], [second, 20]) })
    expect(run(15, 2).log.filter((l) => l.kind === 'note').map((l) => (l as { text: string }).text)).toContain('The group succeeds.')
    expect(run(2, 2).log.filter((l) => l.kind === 'note').map((l) => (l as { text: string }).text)).toContain('The group fails.')
  })

  it('contests at 10 + the other\'s Attribute', () => {
    const state = take(fight('hero'), 'hero', 'contest', { target: 'foe', answers: ['might', 0, 3], rng: faces([13, 20]) })
    expect([rolls(state)[0]!.against, value(state, 'hero', 'degree')]).toEqual([13, 'success'])
  })

  it('lends a Plunder by helping', () => {
    expect(value(take(fight('hero'), 'hero', 'help', { target: 'ally' }), 'ally', 'plunders')).toBe(1)
  })
})

describe('Supply and rests (§8.1, §8.2)', () => {
  it('steps the Supply die down on a 1 or 2', () => {
    const roll = (n: number, die: string, sides_: number) =>
      value(take(fight('hero', { hero: { supply: die } }), 'hero', 'supply-roll', { rng: faces([n, sides_]) }), 'hero', 'supply')
    expect([roll(3, 'd8', 8), roll(2, 'd8', 8), roll(1, 'd4', 4)]).toEqual(['d8', 'd6', 'out'])
  })

  it('recovers half on a short rest, and everything and a Wound on a long one', () => {
    const tired = { grit: 2, maxGrit: 15, ember: 0, maxEmber: 5, wounds: [{ attribute: 'might' }, { attribute: 'wits' }] }
    const short = take(fight('hero', { hero: tired }), 'hero', 'short-rest', { answers: [8] })
    expect([value(short, 'hero', 'grit'), value(short, 'hero', 'ember')]).toEqual([10, 3])
    const out = take(fight('hero', { hero: tired }), 'hero', 'long-rest', { answers: ['outdoors', 'wits'] })
    expect([value(out, 'hero', 'grit'), value(out, 'hero', 'ember'), value(out, 'hero', 'wounds')]).toEqual([15, 5, [{ attribute: 'might' }]])
    const town = take(fight('hero', { hero: tired }), 'hero', 'long-rest', { answers: ['town', 'wits', 'might'] })
    expect(value(town, 'hero', 'wounds')).toEqual([])
  })
})

describe('the Pocketwarden (GM guide §3 and §5)', () => {
  /** `known` is whether the GM has shown his counter; null is a stat block with none written down. */
  const row = draft.tables.foe.rows.pocketwarden
  const boss = (grit = row.grit, hero: Record<string, Value> = {}, known: boolean | null = true) => fight('hero', {
    hero: { might: 3, athletics: 2, ...hero }, foe: { grit, ...(known === null ? {} : { counter: 'Upend him', counterKnown: known }) }, foeRow: 'pocketwarden',
  })
  const half = row.maxGrit / 2

  it('turns Inside Out at half Grit, once', () => {
    const state = take(boss(half + 2), 'hero', 'attack', { target: 'foe', rng: faces([14, 20], [2, 8]) })
    expect([value(state, 'foe', 'phase'), value(state, 'foe', 'grit')]).toEqual([2, half])
    expect(state.log.filter((l) => l.kind === 'note' && l.entity === 'foe')).toHaveLength(1)
  })

  it('shows a big attack, which lands on his next turn for 4d8', () => {
    let state = emit(boss(half, { grit: 40, maxGrit: 40 }), 'changed:grit', 'foe')
    state.turn.active = 'foe'
    state = take(state, 'foe', 'show-big-attack', { target: 'hero' })
    expect(offered(state, 'foe')).not.toContain('land-big-attack')
    state = emit(state, 'start-of-turn', 'foe')
    state = take(state, 'foe', 'land-big-attack', { target: 'hero', rng: faces([2, 20], [5, 8], [5, 8], [5, 8], [5, 8]) })
    expect([value(state, 'hero', 'grit'), has(state, 'hero', 'marked'), value(state, 'foe', 'actions')]).toEqual([20, false, 1])
  })

  it('is upended and shaken, and everything falls out', () => {
    let state = take(boss(), 'hero', 'upend', { target: 'foe', rng: faces([9, 20]) })
    expect(has(state, 'foe', 'prone')).toBe(true)
    state.turn.active = 'ally'
    state = take(state, 'ally', 'shake', { target: 'foe' })
    expect([state.game.heartOut, has(state, 'foe', 'emptied'), value(state, 'foe', 'tough')]).toEqual([true, true, false])
  })

  it('is not upended while his counter is unknown, and is once the GM shows it', () => {
    const state = boss(undefined, {}, false)
    expect(offered(state, 'hero')).not.toContain('upend')
    state.turn.active = 'foe'
    const shown = take(state, 'foe', 'show-counter')
    shown.turn.active = 'hero'
    expect(offered(shown, 'hero')).toContain('upend')
    expect(offered(shown, 'foe')).not.toContain('show-counter')
    // A fight begun before counters were written down has nothing to show, so it goes on as it did.
    expect(offered(boss(undefined, {}, null), 'hero')).toContain('upend')
  })

  it('needs DC 16 to knock down once Inside Out', () => {
    const state = take(emit(boss(half), 'changed:grit', 'foe'), 'hero', 'upend', { target: 'foe', rng: faces([10, 20]) })
    // 10 + 5 against 16: a Success at a cost still lands it.
    expect([rolls(state)[0]!.against, value(state, 'hero', 'degree')]).toEqual([16, 'cost'])
  })

  it('is brought back by redemption with the heart out and Oswin in Reach', () => {
    expect(offered(boss(), 'hero')).not.toContain('redeem')
    let state = setValue(engine, boss(), openSpace, null, 'heartOut', true, faces()).state
    state = setValue(engine, state, openSpace, null, 'oswinNear', true, faces()).state
    state = take(state, 'hero', 'redeem', { target: 'foe', rng: faces([15, 20]) })
    expect([of(state, 'foe').inPlay, state.over]).toEqual([false, { winner: sides[0] }])
  })

  it('can\'t reach a pocketed character', () => {
    const state = setCondition(engine, fight('foe', { foeRow: 'pocketwarden' }), openSpace, 'hero', 'pocketed', true, faces()).state
    const aimed = offers(engine, state, openSpace, 'foe').find((o) => o.action === 'foe-attack')!.targets
    expect(aimed).toEqual(['ally'])
  })

  it('pockets a character, who climbs out', () => {
    let state = take(withPot(boss(), 0, 1), 'foe', 'pocket-a-hero', { target: 'hero', rng: faces([2, 20]) })
    expect([has(state, 'hero', 'pocketed'), pot(state)]).toEqual([true, [0, 0, 0]])
    state = emit(state, 'start-of-turn', 'hero')
    state.turn.active = 'hero'
    expect(offered(state, 'hero')).not.toContain('attack')
    expect(has(take(state, 'hero', 'climb-out', { rng: faces([10, 20]) }), 'hero', 'pocketed')).toBe(false)
  })
})

describe('chips on a dodge, and the villain\'s Mythic chip (§6.7)', () => {
  const dodged = (hero: Record<string, Value>, d20: number, dice: [number, number][] = [], answers: Answer[] = []) =>
    take(fight('foe', { hero }), 'foe', 'foe-attack', { target: 'hero', rng: faces([d20, 20], ...dice), answers })
  const lost = (state: BattleState) => 20 - Number(value(state, 'hero', 'grit'))

  it('adds two Plunders for a gambled white chip', () => {
    let state = take(fight('hero', { hero: { white: 1 } }), 'hero', 'bet-white')
    state.turn.active = 'foe'
    state = take(state, 'foe', 'foe-attack', { target: 'hero', rng: faces([12, 20], [2, 6]) })
    expect(rolls(state).map((r) => r.dice)).toEqual([[12], [2]])
  })

  it('cancels a hit for a blue chip, a critical too, and leaves it be when kept', () => {
    expect(lost(dodged({ blue: 1 }, 2, [], ['blue']))).toBe(0)
    expect(lost(dodged({ blue: 1 }, 1, [], ['blue']))).toBe(0)
    expect(lost(dodged({ blue: 1 }, 2, [[3, 4], [4, 4]], ['keep']))).toBe(7)
  })

  it('cancels a teammate\'s hit for a blue chip set aside for it, which costs nothing if it isn\'t needed', () => {
    const armed = () => {
      const state = take(fight('ally', { ally: { blue: 1 } }), 'ally', 'guard-a-teammate', { target: 'hero' })
      state.turn.active = 'foe'
      return state
    }
    const saved = take(armed(), 'foe', 'foe-attack', { target: 'hero', rng: faces([2, 20]), answers: ['blue'] })
    expect([lost(saved), value(saved, 'ally', 'blue')]).toEqual([0, 0])
    const missed = take(armed(), 'foe', 'foe-attack', { target: 'hero', rng: faces([19, 20]) })
    expect([lost(missed), value(missed, 'ally', 'blue')]).toEqual([0, 1])
  })

  it('turns a Glancing hit into none for a red chip', () => {
    expect(lost(dodged({ red: 1 }, 10, [[3, 4], [4, 4]], ['clean']))).toBe(0)
  })

  it('doesn\'t raise a Glancing hit with a red chip', () => {
    const state = take(fight('hero', { hero: { red: 1 }, foe: { grit: 100 } }), 'hero', 'bet-red')
    expect(value(take(state, 'hero', 'attack', { target: 'foe', rng: faces([10, 20], [8, 8]) }), 'foe', 'grit')).toBe(96)
  })

  it('lets a villain rise at 0 Grit on a Mythic chip lost on a bet', () => {
    const state = setValue(engine, fight('hero', { foe: { grit: 3 }, foeRow: 'pocketwarden' }), openSpace, null, 'gmMythic', 1, faces()).state
    const rng = () => faces([15, 20], [8, 8])
    const risen = take(state, 'hero', 'attack', { target: 'foe', rng: rng(), answers: ['rise'] })
    expect([of(risen, 'foe').inPlay, value(risen, 'foe', 'grit'), risen.game.gmMythic]).toEqual([true, Math.floor(draft.tables.foe.rows.pocketwarden.maxGrit / 2), 0])
    expect(of(take(state, 'hero', 'attack', { target: 'foe', rng: rng(), answers: ['fall'] }), 'foe').inPlay).toBe(false)
  })

  it('stands a Prone foe up for its Move', () => {
    const prone = setCondition(engine, fight('foe'), openSpace, 'foe', 'prone', true, faces()).state
    const up = take(emit(prone, 'start-of-turn', 'foe'), 'foe', 'stand-up')
    expect([has(up, 'foe', 'prone'), value(up, 'foe', 'moves')]).toEqual([false, 0])
  })
})

describe('what the table says of each action (VTTER-354)', () => {
  type Step = { do?: string; when?: string; effect?: string; with?: { cost?: number } }
  const said = fights.gameSets.emberreach.combat.labels.actions as Record<string, { about?: string; cost?: string }>
  const effects = draft.effects as unknown as Record<string, Step[]>
  /** The Ember an action's own effects spend, whatever a roll comes to. */
  const ember = (steps: Step[], seen: string[] = []): number => steps.reduce((sum, s) => sum + (s.do !== 'apply' || s.when || !s.effect || seen.includes(s.effect) ? 0
    : s.effect === 'spend-ember' ? Number(s.with?.cost ?? 0) : ember(effects[s.effect] ?? [], [...seen, s.effect])), 0)

  const owed = effects.feat!.filter(s => s.do === 'apply').length

  it('has a cost that agrees with the Ember, or the chips, the rules take', () => {
    for (const [name, { cost }] of Object.entries(said)) {
      const { many, steps, effect } = engine.actions[name]! as unknown as { many?: { before?: string }; steps?: Step[]; effect?: string }
      const takes = ember([...(many?.before ? [{ do: 'apply', effect: many.before }] : []), ...(effect ? [{ do: 'apply', effect }] : []), ...(steps ?? [])])
      const feat = (engine.actions[name] as { points?: { budget?: string } }).points?.budget === 'feat'
      expect(cost, name).toBe(feat ? `${owed} chips` : takes ? `${takes} Ember` : undefined)
    }
  })
})

describe('studying a foe for its counter (§6.2, VTTER-370)', () => {
  const foe = { counter: 'Ring the bell', byInsight: true, byArcana: true }
  const studied = (d20: number, more: { hero?: Record<string, Value>; foe?: Record<string, Value> } = {}) =>
    take(fight('hero', { hero: { wits: 2, insight: 1, ...more.hero }, foe: { ...foe, ...more.foe } }), 'hero', 'study', { target: 'foe', rng: faces([d20, 20]) })
  const clues = (state: BattleState) => value(state, 'foe', 'cluesFound')
  const notes = (state: BattleState, id: string) => state.log.filter((l) => l.kind === 'note' && l.entity === id).length

  // +3 against DC 12: a miss by up to 3 is a Success at a cost, and 5 over is a Strong success.
  it.each([[1, 0, 'fumble'], [5, 0, 'failure'], [6, 1, 'cost'], [8, 1, 'cost'], [9, 1, 'success'], [13, 1, 'success'], [14, 2, 'strong'], [20, 2, 'triumph']])(
    'on a %i earns %i clues, a %s', (d20, found, degree) => {
      const state = studied(d20)
      expect([value(state, 'hero', 'degree'), clues(state), value(state, 'hero', 'actions')]).toEqual([degree, found, 0])
    })

  it('is DC 16 for a Boss and 12 for any other foe', () => {
    expect([false, true].map((boss) => rolls(studied(10, { foe: { boss } }))[0]!.against)).toEqual([12, 16])
  })

  it('uses the best skill its stat block allows, with its Attribute, and any of the four when it names none', () => {
    const bonus = (state: BattleState) => Number(rolls(state)[0]!.total) - 10
    const hero = { wits: 1, lore: 3, notice: 5, insight: 1, arcana: 1, nature: 4 }
    expect(bonus(studied(10, { hero }))).toBe(4)
    expect(bonus(studied(10, { hero, foe: { byInsight: false, byArcana: false } }))).toBe(7)
    expect(bonus(studied(10, { hero, foe: { byArcana: false } }))).toBe(2)
  })

  it('stops at the clues it needs, tells the GM alone, and never says the counter in the log', () => {
    const state = studied(20, { foe: { cluesFound: 2 } })
    expect([clues(state), value(state, 'foe', 'counterKnown'), notes(state, 'foe')]).toEqual([value(state, 'foe', 'cluesNeeded'), false, 1])
    expect(JSON.stringify(state.log)).not.toContain(foe.counter)
    expect(notes(studied(10), 'foe')).toBe(0)
  })

  it('finds nothing on a foe with no counter, and isn\'t offered once the counter is shown', () => {
    expect(clues(studied(20, { foe: { counter: '' } }))).toBe(0)
    expect(offered(fight('hero', { foe: { ...foe, counterKnown: true } }), 'hero')).not.toContain('study')
    expect(offered(fight('hero', { foe }), 'hero')).toContain('study')
  })

  it('gets a clue for free when a Boss with a counter changes phase, once', () => {
    const boss = (over: Record<string, Value>) => emit(fight('hero', { foe: { grit: 50, ...over }, foeRow: 'pocketwarden' }), 'changed:grit', 'foe')
    expect(clues(boss(foe))).toBe(1)
    expect(clues(boss({}))).toBe(0)
  })
})
