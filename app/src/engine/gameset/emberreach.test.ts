// VTTER-134: one Emberreach attack and one dodge run from tables, without changing a rule. The draft GameSet
// (tools/importer/drafts/emberreach.json) takes its turn order from turns.json, its numbers are held to /data, and its
// results to today's Test (dice.ts) and to the combat simulator, the independent reference.

import { beforeEach, describe, expect, it } from 'vitest'
import { checkDefinition } from '../../../../tools/importer/src/gameset/schema.ts'
import * as sim from '../../../../tools/combat-sim/src/rules.ts'
import draft from '../../../../tools/importer/drafts/emberreach.json'
import turns from '../../../../data/gamesets/emberreach/turns.json'
import combat from '../../../../data/gamesets/emberreach/combat.json'
import shipped from '../../../../data/gamesets/shipped.json'
import character from '../../../../data/character.json'
import equipment from '../../../../data/gamesets/emberreach/equipment.json'
import callings from '../../../../data/gamesets/emberreach/callings.json'
import core from '../../../../data/core.json'
import bestiary from '../../../../data/bestiary.json'
import materials from '../../../../data/materials.json'
import map from '../../../../data/gamesets/emberreach/map.json'
import creation from '../../../../data/creation.json'
import { rollCheck } from '../dice.ts'
import { readRoller } from '../roller.ts'
import { act, endLimit, newBattle, offers, read, setCondition } from './battle.ts'
import { drawHand, playable, playCard, beginMember, startCards } from './cards.ts'
import { loadGameSet } from './load.ts'
import { Run } from './run.ts'
import { openSpace } from './space.ts'
import type { BattleState, LogEntry, Rng, Value } from './types.ts'
import { drawFirst } from './draws.fixture.ts'

beforeEach(() => { drawFirst() })

type Obj = Record<string, unknown>

/** The draft with the turn order's sections folded in, as publishing does. */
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

/** A die face as the random number that rolls it. */
const face = (value: number, die: number) => (value - 0.5) / die
function faces(...rolls: [number, number][]): Rng {
  const queue = rolls.map(([value, die]) => face(value, die))
  return () => {
    const next = queue.shift()
    if (next === undefined) throw new Error('More dice were rolled than expected')
    return next
  }
}

interface Setup {
  hero?: Record<string, Value>
  foe?: Record<string, Value>
  foeRow?: 'unwoken-sentry' | 'drift-raider' | 'bloatmice'
}

/** A hero and a foe, with the turn handed straight to one of them. */
function fight(active: 'hero' | 'foe', setup: Setup = {}): BattleState {
  const state = newBattle(engine, [
    { id: 'hero', table: 'character', row: 'custom', side: sides[0]!, at: 0, facing: 0 },
    { id: 'foe', table: 'foe', row: setup.foeRow ?? 'unwoken-sentry', side: sides[1]!, at: 1, facing: 0 },
  ], sides)
  Object.assign(state.entities[0]!.values, { grit: 20 }, setup.hero)
  Object.assign(state.entities[1]!.values, setup.foe)
  state.turn.active = active
  return state
}

const attack = (rng: Rng, setup?: Setup) =>
  act(engine, fight('hero', setup), openSpace, { entity: 'hero', action: 'attack', target: 'foe' }, rng).state
const dodge = (rng: Rng, setup?: Setup) =>
  act(engine, fight('foe', setup), openSpace, { entity: 'foe', action: 'foe-attack', target: 'hero' }, rng).state

const of = (state: BattleState, id: string) => state.entities.find((e) => e.id === id)!
const rolls = (state: BattleState) => state.log.filter((l): l is Extract<LogEntry, { kind: 'roll' }> => l.kind === 'roll')
const lost = (state: BattleState, id: string, from: number) => from - Number(of(state, id).values.grit ?? from)

describe('the Emberreach draft', () => {
  it('passes the GameSet check with its turn order folded in', () => {
    const ids = materials.materials.map((m) => m.id)
    expect(checkDefinition(definition(), { materials: ids }).problems).toEqual([])
  })

  it('has every weapon of /data, its two-handed die with it', () => {
    // The rows a Calling's own strikes use in a fight (combat.json `swap`) are no weapon anyone can buy.
    const own = new Set(combat.characters.attacks.swap.map((s) => s.to))
    const rows = Object.entries(draft.tables.weapons.rows).filter(([id]) => !own.has(id))
    expect(rows.map(([id]) => id).sort()).toEqual(equipment.weapons.map((w) => w.id).sort())
    const ranges = map.pieces.ranges.map((r) => r.id)
    for (const [id, row] of rows) {
      expect(ranges).toContain(row.range)
      const weapon = equipment.weapons.find((w) => w.id === id)! as { die: string; twoHandedDie?: string; might: boolean; grace: boolean; skill: string; range: string }
      // Unarmed has no die in /data: it deals 1 + Might, which a one-sided die says.
      const die = weapon.die || 'd1'
      expect(row).toEqual({ die, twoHandedDie: weapon.twoHandedDie ?? die, might: weapon.might, grace: weapon.grace, skill: weapon.skill, range: weapon.range,
        // What a talent asks of the weapon in hand (VTTER-308).
        ...(id === 'light' ? { lightWeapon: true } : {}), ...(weapon.die ? {} : { bareHands: true }),
        // One that scatters has an Action of its own for the cone (VTTER-372).
        ...(equipment.weapons.find((w) => w.id === id)!.properties.some((p) => p.id === 'scatter') ? { spread: true } : {}) })
    }
  })

  it('has the die ladder of the combat simulator', () => {
    const name = (d: { n: number; sides: number }) => `${d.n === 1 ? '' : d.n}d${d.sides}`
    for (const [die, row] of Object.entries(draft.tables['die-ladder'].rows)) {
      if (die === 'd1') continue
      const sides = Number(die.slice(1))
      expect([die, row.one, row.two]).toEqual([die, name(sim.stepDie(sides, 1)), name(sim.stepDie(sides, 2))])
    }
  })

  it('has the limits of /data', () => {
    const hero = draft.tables.character.properties
    expect([hero.might.min, hero.might.max, hero.grace.min, hero.grace.max]).toEqual(
      [character.attributeRange.min, character.attributeRange.max, character.attributeRange.min, character.attributeRange.max])
    expect(hero.melee.max).toBe(character.skillRank.maxAtLevel7)
    expect([hero.woundSlots.min, hero.woundSlots.max]).toEqual([character.woundSlots.base, character.woundSlots.max])
    expect(draft.tables.wounds.properties.attribute.options).toEqual(core.attributes.map((a) => a.toLowerCase()))
  })

  it.each(Object.entries(draft.tables.foe.rows))('has the bestiary numbers of %s, its damage as dice', (id, row) => {
    const foe = bestiary.enemies.find((e) => e.id === id)!
    expect([row.defense, row.attackDc]).toEqual([foe.defense, foe.attackDc])
    // A swarm's Grit counts its Minions, 3 to 6 of them (GM guide §2.3).
    if ('swarm' in row) {
      expect(foe.tags).toContain('swarm')
      expect(row.grit / foe.grit).toBeGreaterThanOrEqual(3)
      expect(row.grit / foe.grit).toBeLessThanOrEqual(6)
    } else expect(row.grit).toBe(foe.grit)
    const [dice] = sim.foeDamageDice(foe.damage)
    expect([row.damageDice, row.damageBonus]).toEqual([`${dice!.n}d${dice!.sides}`, dice!.bonus])
  })
})

/** The Test roller's degree for a result of the tables, which the attack reads from the same margin. */
const roll = readRoller('emberreach', shipped.gameSets.emberreach.roller)!.check

describe('the same seed gives the same Test as today (dice.ts)', () => {
  const cases = [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [0, 1], [0, 2], [0, 3], [2, 1]] as const

  it.each(cases)('with %i Plunders and %i Perils', (ups, downs) => {
    for (let seed = 1; seed <= 200; seed++) {
      const today = rollCheck(roll, { values: { attribute: 2, skill: 1 }, target: 14, ups, downs }, sim.makeRng(seed))
      const state = attack(sim.makeRng(seed), { hero: { might: 2, melee: 1, plunders: ups, perils: downs } })
      const [d20, die] = rolls(state)
      expect(d20!.dice).toEqual([today.natural])
      expect(d20!.total).toBe(today.natural + 3)
      const swung = today.modDie ? die!.dice[0]! * today.modDie.sign : 0
      if (today.modDie) expect(die!.dice).toEqual([today.modDie.roll])
      expect(d20!.total + swung).toBe(today.total)
    }
  })

  it('reads the degrees the roller has', () => {
    expect(roll.degrees.map((d) => d.id)).toEqual(['triumph', 'fumble', 'strong', 'success', 'cost', 'failure'])
    expect([core.degrees.strongMargin, core.degrees.costMissMax, core.plunderDice]).toEqual([5, 3, [4, 6, 8]])
  })
})

describe('an attack agrees with the combat simulator on every d20 face', () => {
  const faces20 = Array.from({ length: 20 }, (_, i) => i + 1)

  it.each(['unwoken-sentry', 'drift-raider'] as const)('against %s', (foeRow) => {
    const dc = draft.tables.foe.rows[foeRow].defense
    for (const d20 of faces20) {
      const toHit = 3
      const result = sim.attackResult(d20, d20 + toHit, dc, sim.V032)
      const damage = sim.heroDamage(result, { dice: 1 })
      const hit = result !== 'miss' && result !== 'fumble'
      const rng = faces([d20, 20], ...(hit ? Array.from({ length: damage.dice }, () => [5, 8] as [number, number]) : []))
      const state = attack(rng, { hero: { might: 2, melee: 1 }, foeRow, foe: { grit: 200 } })
      const expected = hit ? Math.floor((5 * damage.dice + 2) * damage.multiplier) : 0
      expect([d20, lost(state, 'foe', 200)]).toEqual([d20, expected])
    }
  })

  it('halves a Glancing hit, rounding down', () => {
    // 12 + 2 against Defense 14 meets it; 10 + 2 misses by 2.
    expect(lost(attack(faces([10, 20], [4, 8]), { hero: { might: 2 }, foe: { grit: 14 } }), 'foe', 14)).toBe(3)
  })

  it('adds a weapon die on a Strong success, and doubles a critical after it', () => {
    expect(lost(attack(faces([17, 20], [4, 8], [3, 8]), { hero: { might: 2 }, foe: { grit: 100 } }), 'foe', 100)).toBe(9)
    expect(lost(attack(faces([20, 20], [4, 8], [3, 8]), { hero: { might: 2 }, foe: { grit: 100 } }), 'foe', 100)).toBe(18)
  })

  it('uses the better Attribute the weapon allows', () => {
    expect(lost(attack(faces([12, 20], [4, 8]), { hero: { might: 0, grace: 3 }, foe: { grit: 100 } }), 'foe', 100)).toBe(7)
    expect(lost(attack(faces([14, 20], [4, 12]), { hero: { might: 0, grace: 3, weapon: 'heavy' }, foe: { grit: 100 } }), 'foe', 100)).toBe(4)
  })

  it('takes a foe at 0 Grit out of the fight', () => {
    const state = attack(faces([12, 20], [8, 8]), { hero: { might: 2 }, foe: { grit: 3 } })
    expect(of(state, 'foe').inPlay).toBe(false)
    expect(state.over).toEqual({ winner: sides[0] })
  })
})

describe('a swarm loses Minions, not damage (core rules §6.4, GM guide §2.3)', () => {
  const standing = draft.tables.foe.rows.bloatmice.grit
  // Against Defense 10 with +3: a d20 of 17 or 20 is a Strong success, 7 meets it, 5 misses by 2 and 2 misses by 5.
  it.each([
    ['a Strong success', 17, 2, 2],
    ['a natural 20', 20, 2, 2],
    ['a hit', 7, 1, 1],
    ['a Glancing hit', 5, 1, 1],
    ['a miss', 2, 0, 0],
  ] as const)('%s', (_, d20, dice, dropped) => {
    const rng = faces([d20, 20], ...Array.from({ length: dice }, () => [8, 8] as [number, number]))
    const state = attack(rng, { hero: { might: 2, melee: 1 }, foeRow: 'bloatmice' })
    expect(lost(state, 'foe', standing)).toBe(dropped)
  })

  it('is out of the fight when its last Minion drops', () => {
    const state = attack(faces([17, 20], [8, 8], [8, 8]), { hero: { might: 2, melee: 1 }, foeRow: 'bloatmice', foe: { grit: 2 } })
    expect(of(state, 'foe').inPlay).toBe(false)
  })
})

describe('a dodge agrees with the combat simulator on every d20 face', () => {
  it.each(['unwoken-sentry', 'drift-raider'] as const)('against %s', (foeRow) => {
    const foe = draft.tables.foe.rows[foeRow]
    for (let d20 = 1; d20 <= 20; d20++) {
      const dodgeBonus = 3
      const result = sim.dodgeResult(d20, d20 + dodgeBonus, foe.attackDc, sim.V032)
      const hit = result === 'critical' || result === 'half' || result === 'full'
      const rng = faces([d20, 20], ...(hit ? [[3, 4], [4, 4]] as [number, number][] : []))
      const state = dodge(rng, { hero: { grace: 2, armorDodge: 1 }, foeRow })
      const full = 7 + foe.damageBonus
      const expected = !hit ? 0 : result === 'critical' ? full * 2 : result === 'half' ? Math.floor(full / 2) : full
      expect([d20, lost(state, 'hero', 20)]).toEqual([d20, expected])
    }
  })
})

describe('the Wounds paper test (core rules §6.6)', () => {
  // A Drift-raider deals 2d4. A d20 of 2 is a full hit, and 10 a Glancing one.
  const hit = (grit: number, blow: [number, number], glancing = false, wound?: number) =>
    dodge(faces([glancing ? 10 : 2, 20], [blow[0], 4], [blow[1], 4], ...(wound ? [[wound, 6] as [number, number]] : [])),
      { hero: { grit, grace: 0 }, foeRow: 'drift-raider' })
  const wounds = (state: BattleState) => (of(state, 'hero').values.wounds ?? []) as { attribute: string }[]

  it('5 Grit, 3 damage: Grit 2', () => {
    const state = hit(5, [1, 2])
    expect([of(state, 'hero').values.grit, wounds(state).length]).toEqual([2, 0])
  })

  it('5 Grit, 5 damage: Grit 0, no Wound', () => {
    const state = hit(5, [2, 3])
    expect([of(state, 'hero').values.grit, wounds(state).length]).toEqual([0, 0])
  })

  it('5 Grit, 8 damage: Grit 0 and 1 Wound', () => {
    const state = hit(5, [4, 4], false, 2)
    expect([of(state, 'hero').values.grit, wounds(state)]).toEqual([0, [{ attribute: 'grace' }]])
  })

  it('0 Grit, any damage: 1 Wound', () => {
    const state = hit(0, [1, 1], true, 1)
    expect(wounds(state)).toEqual([{ attribute: 'might' }])
  })

  it('0 Grit, half of 1: nothing', () => {
    // A Glancing hit from one d4 showing 1.
    const state = dodge(faces([10, 20], [1, 4]), { hero: { grit: 0 }, foe: { damageDice: '1d4' }, foeRow: 'drift-raider' })
    expect(rolls(state)).toHaveLength(2)
    expect(wounds(state)).toEqual([])
  })

  it.each([[1, 'might'], [2, 'grace'], [3, 'wits'], [4, 'lore'], [5, 'spirit'], [6, 'presence']])('a d6 of %i is a %s Wound', (d6, attribute) => {
    expect(wounds(hit(0, [1, 1], false, d6))).toEqual([{ attribute }])
  })

  it('two Grace Wounds make a d6 Peril, and one Plunder leaves a d4', () => {
    const two = [{ attribute: 'grace' }, { attribute: 'grace' }]
    const [, peril] = rolls(dodge(faces([20, 20], [6, 6]), { hero: { wounds: two } }))
    expect(peril!.dice).toEqual([6])
    const [, lighter] = rolls(dodge(faces([20, 20], [4, 4]), { hero: { wounds: two, plunders: 1 } }))
    expect(lighter!.dice).toEqual([4])
  })

  it('a Peril comes off the dodge, and only a Wound on the Test\'s Attribute gives one', () => {
    // 12 + 0 meets DC 12; a Grace Wound's d4 takes it under by 3: a Glancing hit, floor(7 / 2).
    const wounded = dodge(faces([12, 20], [3, 4], [3, 4], [4, 4]), { hero: { wounds: [{ attribute: 'grace' }] }, foeRow: 'drift-raider' })
    expect(lost(wounded, 'hero', 20)).toBe(3)
    expect(lost(dodge(faces([12, 20]), { hero: { wounds: [{ attribute: 'might' }] } }), 'hero', 20)).toBe(0)
  })

  it('the third Wound puts the hero Down, who then can\'t attack', () => {
    const two = [{ attribute: 'might' }, { attribute: 'wits' }]
    const state = dodge(faces([2, 20], [1, 4], [1, 4], [4, 6]), { hero: { grit: 0, wounds: two }, foeRow: 'drift-raider' })
    expect(of(state, 'hero').conditions.map((c) => c.name)).toEqual(['down'])
    state.turn.active = 'hero'
    expect(() => act(engine, state, openSpace, { entity: 'hero', action: 'attack', target: 'foe' }, faces())).toThrow('possible')
  })

  it('a hero with 4 Wound slots is not Down at three', () => {
    const two = [{ attribute: 'might' }, { attribute: 'wits' }]
    const state = dodge(faces([2, 20], [1, 4], [1, 4], [4, 6]), { hero: { grit: 0, wounds: two, woundSlots: 4 }, foeRow: 'drift-raider' })
    expect(of(state, 'hero').conditions).toEqual([])
  })
})

describe('played through the Ember deck', () => {
  it('the hero attacks on their own card', () => {
    const rng = sim.makeRng(7)
    let state = fight('hero', { hero: { might: 2, wits: 2 }, foe: { grit: 100 } })
    state.turn.active = null
    state = startCards(engine, state, openSpace, rng)
    for (const key of Object.keys(state.cards!.hands)) state = drawHand(engine, state, openSpace, key, rng)
    const [first] = playable(engine, state, openSpace)
    const who = state.cards!.hands[first!.hand]!.members[0]!
    state = playCard(engine, state, openSpace, { hand: first!.hand, card: first!.card })
    state = beginMember(engine, state, openSpace, who, rng).state
    const action = who === 'hero' ? { action: 'attack', target: 'foe' } : { action: 'foe-attack', target: 'hero' }
    const after = act(engine, state, openSpace, { entity: who, ...action }, rng).state
    expect(after.log.some((l) => l.kind === 'action' && l.entity === who)).toBe(true)
  })
})

describe('Heat from Wounds and legendary moments (core rules §6.6 and §6.11, VTTER-185)', () => {
  const offered = (state: BattleState) => offers(engine, state, openSpace, 'hero').map((o) => o.action)
  const use = (state: BattleState, action: string) => act(engine, state, openSpace, { entity: 'hero', action }, faces()).state
  const hero = (state: BattleState) => of(state, 'hero')
  const foeHits = (state: BattleState, rng: Rng) =>
    act(engine, state, openSpace, { entity: 'foe', action: 'foe-attack', target: 'hero' }, rng).state
  const wounded = [{ attribute: 'grace' }]

  it('holds chips up to the cap in tokens.json, and draws none for a Wound', () => {
    const tokens = shipped.gameSets.emberreach.tokens
    for (let level = 1; level <= 10; level++) {
      const cap = tokens.cap.base + level * tokens.cap.perLevel
      expect(read(engine, fight('hero', { hero: { level } }), openSpace, 'hero', 'chipCap')).toBe(cap)
    }
    const hit = (white: number) => hero(foeHits(fight('foe', { hero: { grit: 0, white }, foeRow: 'drift-raider' }),
      faces([2, 20], [1, 4], [1, 4], [1, 6]))).values.white ?? 0
    expect([hit(0), hit(5)]).toEqual([0, 5])
  })

  it('gives the called shot a Plunder, once per scene, on the next Test only', () => {
    const called = use(fight('hero', { foe: { grit: 200 } }), 'call-your-shot')
    expect(hero(called).values.called).toBe(true)
    const swung = act(engine, called, openSpace, { entity: 'hero', action: 'attack', target: 'foe' }, faces([5, 20], [3, 4])).state
    expect(rolls(swung).map((r) => r.dice)).toEqual([[5], [3]])
    expect(hero(swung).values.called).toBe(false)
    expect(offered(swung)).not.toContain('call-your-shot')
    expect(offered(endLimit(swung, 'scene'))).toContain('call-your-shot')
  })

  it('can be called for a dodge, on the foe’s turn', () => {
    const called = use(fight('foe', { foeRow: 'drift-raider' }), 'call-your-shot')
    const after = foeHits(called, faces([12, 20], [1, 4]))
    expect(rolls(after)).toHaveLength(2)
    expect(hero(after).values.called).toBe(false)
  })

  it('ignores Wound Perils on an Oath Surge, once per session', () => {
    const surged = use(fight('foe', { hero: { wounds: wounded }, foeRow: 'drift-raider' }), 'oath-surge')
    // Only the d20 rolls: the Grace Wound gives no Peril.
    expect(rolls(foeHits(surged, faces([12, 20])))).toHaveLength(1)
    expect(offered(endLimit(surged, 'scene'))).not.toContain('oath-surge')
    expect(draft.actions['oath-surge'].limit).toEqual({ count: 1, per: 'session' })
  })

  it('ends the Surge with the round', () => {
    const state = use(fight('hero', { hero: { wounds: wounded } }), 'oath-surge')
    expect(hero(state).conditions).toEqual([{ name: 'surging', carried: {}, until: 'end-of-round' }])
    const run = new Run(engine, state, openSpace, faces())
    run.emit('end-of-round', run.entity('hero'))
    expect(hero(run.state).conditions).toEqual([])
  })

  it('refuses a Surge while carrying an Oathbreak', () => {
    expect(offered(fight('hero', { hero: { oathbreaks: 1 } }))).not.toContain('oath-surge')
    expect(draft.tables.character.properties.oathbreaks.max).toBe(core.oathbreaks.max)
  })
})

describe('dice damage (core rules §6.4 and §7.1, VTTER-219)', () => {
  const tough = { grit: 500 }
  const holding = (names: string[], state: BattleState) =>
    names.reduce((at, name) => setCondition(engine, at, openSpace, 'hero', name, true, faces()).state, state)
  const swing = (state: BattleState, rng: Rng, action = 'attack') =>
    lost(act(engine, state, openSpace, { entity: 'hero', action, target: 'foe' }, rng).state, 'foe', tough.grit)
  const armed = (hero: Record<string, Value> = {}) => fight('hero', { hero: { might: 2, ...hero }, foe: tough })

  it('explodes a chain of highest faces when something says so', () => {
    expect(swing(armed({ exploding: true }), faces([12, 20], [8, 8], [8, 8], [3, 8]))).toBe(21)
    expect(swing(armed(), faces([12, 20], [8, 8]))).toBe(10)
    for (const condition of ['combo-exploding', 'combo-chaos']) {
      expect(swing(holding([condition], armed()), faces([12, 20], [8, 8], [1, 8]))).toBe(11)
    }
  })

  it('doubles a critical after the Strong success die, explosions and all', () => {
    // (8 + 1 + 4 + 2) × 2
    expect(swing(armed({ exploding: true }), faces([20, 20], [8, 8], [1, 8], [4, 8]))).toBe(30)
  })

  it.each([
    ['Kindled', 1, [[5, 8]], 7],
    ['Burning', 2, [[9, 10]], 11],
    ['Ignited', 3, [[11, 12]], 13],
  ] as [string, number, [number, number][], number][])('steps the die for a %s Spark in the attack', (_, sparkStage, dice, dealt) => {
    expect(swing(armed({ spark: 'gnaw', sparkStage }), faces([12, 20], ...dice), 'spark-attack')).toBe(dealt)
  })

  it('steps the die only when the Spark is part of the attack', () => {
    expect(swing(armed({ sparkStage: 3 }), faces([12, 20], [5, 8]))).toBe(7)
    const after = act(engine, armed({ spark: 'gnaw', sparkStage: 3 }), openSpace, { entity: 'hero', action: 'spark-attack', target: 'foe' }, faces([12, 20], [1, 12])).state
    expect(of(after, 'hero').conditions).toEqual([])
  })

  it('rolls two dice once the ladder reaches them', () => {
    expect(swing(armed({ weapon: 'heavy', spark: 'gnaw', sparkStage: 2 }), faces([12, 20], [5, 6], [4, 6]), 'spark-attack')).toBe(11)
  })

  it('uses the two-handed die of a versatile weapon, and 1 + Might unarmed', () => {
    expect(swing(armed({ twoHanded: true }), faces([12, 20], [10, 10]))).toBe(12)
    expect(swing(armed({ weapon: 'unarmed' }), faces([12, 20], [1, 1]))).toBe(3)
  })

  it('Stokes a chip on a Strong success, up to the cap', () => {
    const chips = (d20: number, have: number, ...dice: [number, number][]) =>
      of(attack(faces([d20, 20], ...dice), { hero: { white: have }, foe: tough }), 'hero').values.white ?? 0
    expect(chips(19, 0, [1, 8], [1, 8])).toBe(1)
    expect(chips(12, 0, [1, 8])).toBe(0)
    expect(chips(19, 6, [1, 8], [1, 8])).toBe(6)
  })

  it('averages about 66 on the §6.14 Aces combo of Hearts and Clubs', () => {
    const state = holding(['combo-hearts-a', 'combo-exploding'], armed())
    const rng = sim.makeRng(7)
    let total = 0
    const runs = 4000
    for (let i = 0; i < runs; i++) {
      let first = true
      // The Clubs row makes the roll a natural 20.
      total += swing(state, () => (first ? ((first = false), face(20, 20)) : rng()))
    }
    expect(Math.abs(total / runs - 66)).toBeLessThan(2)
  }, 60_000)

  it('explodes a foe’s blow only on a Dread gamble', () => {
    const taken = (foe: Record<string, Value>, ...dice: [number, number][]) =>
      lost(dodge(faces([2, 20], ...dice), { hero: { grit: 100 }, foeRow: 'drift-raider', foe }), 'hero', 100)
    expect(taken({}, [4, 4], [4, 4])).toBe(8)
    expect(taken({ dreadGambled: true }, [4, 4], [4, 4], [4, 4], [1, 4], [2, 4])).toBe(15)
  })
})

const engineFiles = import.meta.glob('./*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

describe('the table engine', () => {
  const terms = [draft.gameSet, 'weapons', 'wounds', 'grit', 'woundSlots', 'plunders', 'perils', 'might', 'grace', 'dodge',
    'melee', 'ranged', 'defense', 'attackDc', ...Object.keys(draft.tables.weapons.rows), ...Object.keys(draft.tables.foe.rows)]
    .filter((t) => t !== 'light' && t !== 'heavy')

  it.each(Object.entries(engineFiles).filter(([file]) => !file.endsWith('.test.ts')))('%s names no Emberreach term', (_, source) => {
    expect(terms.filter((term) => new RegExp(`(?<![\\w-])${term}(?![\\w-])`, 'i').test(source))).toEqual([])
  })
})

describe('effects applied by hand, and the Spark counter', () => {
  const able = { ember: 2, white: 3, spark: 'threadweave', sparkStage: 3, talents: ['taunt'] }
  const offered = (state: BattleState) => offers(engine, state, openSpace, 'hero').map((o) => o.action)
  const countered = (state: BattleState) => setCondition(engine, state, openSpace, 'hero', 'countered', true, faces()).state
  const notes = (state: BattleState) => state.log.flatMap((l) => (l.kind === 'note' ? [l.text] : []))
  const use = (state: BattleState, action: string, rng: Rng = faces()) =>
    act(engine, state, openSpace, { entity: 'hero', action, target: 'foe' }, rng).state

  it('shuts off the Trick and the Technique while countered, and nothing else', () => {
    const state = fight('hero', { hero: able })
    expect(offered(state)).toEqual(expect.arrayContaining(['tripline', 'bind', 'bind-the-ember', 'taunt']))
    const shut = offered(countered(state))
    expect(shut).not.toContain('tripline')
    expect(shut).not.toContain('bind')
    expect(shut).toEqual(expect.arrayContaining(['bind-the-ember', 'taunt']))
  })

  it('gives the Ignited Feat one more Peril while countered', () => {
    const state = fight('hero', { hero: able })
    // Its own Peril is a d4: 15 + 3 (stage) − 1 = 17 against Defense 14.
    const clean = use(state, 'bind-the-ember', faces([15, 20], [1, 4]))
    expect(rolls(clean).map((r) => r.dice)).toEqual([[15], [1]])
    expect(notes(clean)).toContain('Bind the Ember hits: you control the foe\'s next Move and Action.')
    expect(of(clean, 'hero').values.white).toBe(0)
    // Countered, the two Perils make a d6: 15 + 3 − 6 = 12, a Glancing hit.
    const shut = use(countered(state), 'bind-the-ember', faces([15, 20], [6, 6]))
    expect(notes(shut)).toContain('A Glancing hit: its on-hit effect doesn\'t happen.')
  })

  it('has the spell and talent of /data at their Ember', () => {
    const spell = creation.spellLists.Divine.find((s) => s.name === 'Mend Wounds')!
    expect(draft.actions['mend-wounds'].steps[0]).toMatchObject({ effect: 'spend-ember', with: { cost: spell.ember } })
    expect(JSON.stringify(callings.callings)).toContain(`"Taunt","cost":"Action · ${draft.actions.taunt.cost.pay.ember} Ember"`)
  })

  it('has the tier budgets of rules/sparks.md, with nothing over', () => {
    expect(draft.budgets).toEqual({ trick: 1, 'technique-1': 3, 'technique-2': 5, 'technique-3': 7, feat: 10 })
    expect(checkDefinition(definition(), { materials: materials.materials.map((m) => m.id) }).warnings).toEqual([])
  })
})
