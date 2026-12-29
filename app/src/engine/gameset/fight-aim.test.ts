// An action held to its range in a fight (VTTER-240): Emberreach's own reaches and bands, read from its files, and a made-up
// GameSet's, which none of the code names.
import { describe, expect, it } from 'vitest'
import { parseSheet } from '../../../../api/src/sheet.ts'
import { sheetMaxima } from '../../../../api/src/sheet-maxima.ts'
import fights from '../../../../data/gamesets/fights.json'
import bestiary from '../../../../data/bestiary.json'
import pocketwarden from '../../../../data/adventures/pocketwarden.json'
import equipment from '../../../../data/gamesets/emberreach/equipment.json'
import pregens from '../../../../data/pregens.json'
import type { Field } from '../reach.ts'
import { aimedTokens, against, fieldOf, marks, placed, reached } from '../aiming.ts'
import { bandName } from '../pieceRules.ts'
import { pieceRulesOf } from '../pieces.ts'
import { applyFight, buildFight, type Fight, fightEngine, type FightRequest, type FightRules, fightView, loadFightRules, raisedBy, type Viewer } from './fight.ts'
import { read } from './battle.ts'
import { openSpace } from './space.ts'

const rules = loadFightRules(fights.gameSets.emberreach)
const { ranges, measure } = pieceRulesOf('emberreach')!
const band = (id: string) => ranges.find((b) => b.id === id)!
const grid = { width: 21, height: 21 }
const at = (col: number, row: number) => row * grid.width + col
/** A hex this many north of the attacker's. */
const north = (hexes: number) => at(10, 15 - hexes)
const HERE = at(10, 15)

const GM: Viewer = { id: 'gm', gm: true }
const ANA: Viewer = { id: 'ana', gm: false }
const dice = () => 0.5

const TABLE = { live: { dread: { white: 1, red: 0, blue: 0 } }, bag: { white: 10, red: 5, blue: 2 }, pot: { white: 1, red: 0, blue: 0 }, apartHeld: 0, apartPot: 0 }

/** A fight with one playtest character, theirs to act, against three foes alike. */
function fightOf(name: string, { active = 'me', attacks, block }: { active?: string; attacks?: object[]; block?: object } = {}): Fight {
  const pregen = pregens.heroes.find((h) => h.name === name)!
  const sheet = parseSheet(attacks ? { ...pregen, attacks } : pregen) as unknown as Record<string, unknown>
  const maxima = sheetMaxima(sheet as never)
  const foe = { ...pocketwarden.enemies.find((e) => e.id === 'grubbin'), ...block } as unknown as Record<string, unknown>
  const fight = buildFight(rules, {
    characters: [{ id: 'me', name, owner: 'ana', sheet, maxima, live: { grit: maxima.grit ?? 0, ember: maxima.ember ?? 0 } }],
    foes: [{ id: 'raider', name: 'Raider', count: 3, block: foe }], table: TABLE, setup: { gmStyle: 'dice' },
  }, dice)
  fight.state.turn.active = active
  fight.state.cards!.plays = [{ hand: Object.keys(fight.state.cards!.hands)[0]!, card: null, sleeved: false, waiting: [active], bonus: false, paused: { active: null, uses: {} } }]
  return fight
}
const field = (others: Record<string, number>): Field => ({ grid, ranges, hex: measure!.hex, at: { me: HERE, ...others } })
const attack = (target: string, action = 'attack', entity = 'me'): FightRequest => ({ do: 'act', entity, action, target })
const go = (fight: Fight, request: FightRequest, f?: Field, viewer: Viewer = ANA) => applyFight(rules, fight, request, viewer, dice, f)
const offered = (fight: Fight, f: Field | undefined, action: string, viewer: Viewer = ANA) => fightView(rules, fight, viewer, f).can.actions.find((a) => a.action === action)

describe('reach in Emberreach', () => {
  it('strikes with a melee weapon in its band and is refused one hex past it, the GM no less', () => {
    const fight = fightOf('Bram Ashguard')
    const reach = band('reach').max
    expect(go(fight, attack('raider-2'), field({ 'raider-2': north(reach) })).state.log).toContainEqual(expect.objectContaining({ kind: 'action', target: 'raider-2' }))
    const out = field({ 'raider-2': north(reach + 1) })
    for (const viewer of [ANA, GM]) expect(() => go(fight, attack('raider-2'), out, viewer)).toThrow(/Near. This attack reaches Reach/)
  })

  it('shoots a bow at Far, and at Extreme only after Steady Aim, until the turn ends', () => {
    const fight = fightOf('Nim Gale')
    const far = field({ 'raider-1': north(band('far').max) })
    const extreme = field({ 'raider-1': north(band('extreme').max) })
    expect(() => go(fight, attack('raider-1'), far)).not.toThrow()
    expect(() => go(fight, attack('raider-1'), extreme)).toThrow(/Extreme. This attack reaches Far/)
    const aimed = go(fight, { do: 'act', entity: 'me', action: 'steady-aim' }, extreme)
    expect(offered(aimed, extreme, 'attack')).toMatchObject({ rangeName: 'Extreme (35 ft)', targets: expect.arrayContaining(['raider-1']) })
    expect(() => go(aimed, attack('raider-1'), extreme)).not.toThrow()
    expect(() => go(aimed, attack('raider-1'), field({ 'raider-1': north(band('extreme').max + 1) }))).toThrow(/Out of range/)
    // It wears off with the turn, by the rule itself.
    expect(aimed.state.entities[0]!.conditions).toContainEqual(expect.objectContaining({ name: 'steady-aim', until: 'end-of-turn' }))
  })

  it('does not block an attack whose range nobody can read, and says so', () => {
    const fight = fightOf('Bram Ashguard', { attacks: [{ name: 'Anchor on a chain', toHit: '+4', damage: '1d8 + 2' }] })
    const far = field({ 'raider-1': north(9) })
    expect(offered(fight, far, 'attack')).toMatchObject({ rangeName: null, targets: expect.arrayContaining(['raider-1']) })
    expect(() => go(fight, attack('raider-1'), far)).not.toThrow()
  })

  it('knows a weapon by the name a player gives it, with no other word to go by', () => {
    const weapons = equipment.weapons as { id: string; examples?: string; range: string }[]
    const like = (example: string) => band(weapons.find((w) => w.examples?.split(', ').includes(example))!.range)
    for (const [name, example] of [['Sword', 'sword'], ['Longsword', 'sword'], ['Bram\'s broadsword', 'sword'], ['Short sword', 'short sword'], ['Shortsword', 'short sword'], ['Greatsword', 'greatsword']]) {
      const fight = fightOf('Bram Ashguard', { attacks: [{ name: name!, toHit: '+6', damage: 'd8 + 4' }] })
      const a = offered(fight, field({ 'raider-1': north(1), 'raider-2': north(9) }), 'attack')
      expect(a?.rangeName, name).toBe(bandName(like(example!)))
      expect(a?.targets, name).not.toContain('raider-2')
    }
  })

  it('does not block, and says it can\'t tell, when either has no token', () => {
    const fight = fightOf('Bram Ashguard')
    expect(offered(fight, field({ 'raider-1': north(1), 'raider-2': north(6) }), 'attack')).toMatchObject({
      rangeName: 'Reach (5 ft)', targets: ['raider-1', 'raider-3'], unsure: ['raider-3'], far: [{ id: 'raider-2', why: 'Extreme. This attack reaches Reach (5 ft)' }],
    })
    expect(() => go(fight, attack('raider-3'), field({}))).not.toThrow()
    expect(() => go(fight, attack('raider-2'), { grid, ranges, at: { 'raider-2': north(9) } })).not.toThrow()
    // With no map up nothing is said of range at all.
    expect(offered(fight, undefined, 'attack')).not.toHaveProperty('range')
  })

  it('reads how far each foe\'s attack goes from its stat block', () => {
    const says = (damage: string) => {
      const fight = fightOf('Bram Ashguard', { block: { damage } })
      return read(fightEngine(rules, fight), fight.state, openSpace, 'raider-1', 'attackRange')
    }
    expect(['2d4', '2d4 (bow)', '2d4 + 1 (Reach-bolt, Near)', '3d8 force (Far)', '2d6 x2 (bite, reach 2 zones)'].map(says)).toEqual(['reach', 'far', 'near', 'far', 'far'])
    // Every foe in the book has one.
    for (const foe of bestiary.enemies) expect(ranges.map((r) => r.id), foe.damage).toContain(says(foe.damage))
  })

  it('holds a foe\'s attack to its own reach, and one from an old fight, which has none, to nothing', () => {
    const fight = fightOf('Bram Ashguard', { active: 'raider-1' })
    const out = field({ 'raider-1': north(3) })
    expect(() => go(fight, attack('me', 'foe-attack', 'raider-1'), out, GM)).toThrow(/This attack reaches Reach/)
    delete fight.rows.foe!.raider!.attackRange
    expect(() => go(fight, attack('me', 'foe-attack', 'raider-1'), out, GM)).not.toThrow()
  })
})

describe('areas in a fight', () => {
  const caster = () => { const f = fightOf('Tally Brasswick'); f.state.entities[0]!.values.ember = 9; return f }
  const centre = north(3)
  const spots = field({ 'raider-1': centre, 'raider-2': north(4), 'raider-3': north(5) })

  it('catches exactly who stands in it, whatever the request says', () => {
    const fight = caster()
    const cast = (more: object) => go(fight, { do: 'act', entity: 'me', action: 'shatter', hex: centre, ...more } as FightRequest, spots)
    expect(cast({}).aimed).toEqual({ entity: 'me', targets: ['raider-1', 'raider-2'] })
    expect(() => cast({ targets: ['raider-3'] })).toThrow(/Raider 3 isn't in that area/)
    expect(() => cast({ hex: north(5) })).toThrow(/This attack reaches Far/)
    expect(() => cast({ hex: at(13, 15) })).toThrow('Nobody is in that area')
    expect(() => cast({ hex: undefined, targets: ['raider-1'] })).toThrow('Pick a hex')
  })

  it('fans a cone out from whoever acts to Near, whichever way it is turned (VTTER-372)', () => {
    const fight = caster()
    fight.state.entities[0]!.values.spells = ['cinderfan']
    // One beside them, one at Near in the same direction, one at Near behind them, and one straight past Near.
    const stood = field({ 'raider-1': north(1), 'raider-2': north(2), 'raider-3': at(10, 17) })
    const cast = (hex: number, f = stood) => go(fight, { do: 'act', entity: 'me', action: 'cinderfan', hex }, f)
    expect(cast(north(2)).aimed!.targets).toEqual(['raider-1', 'raider-2'])
    expect(cast(at(10, 17)).aimed!.targets).toEqual(['raider-3'])
    expect(() => cast(HERE)).toThrow(/not your own/)
    expect(() => cast(north(2), field({ 'raider-1': north(3), 'raider-2': north(4) }))).toThrow('Nobody is in that area')
    expect(offered(fight, stood, 'cinderfan')).toMatchObject({ rangeName: 'Near (10 ft)', area: { kind: 'cone', angle: 60, reach: 'near' } })
  })

  it('taunts every foe out to Near at once, for one cost and with nobody picked (VTTER-374)', () => {
    const fight = fightOf('Bram Ashguard')
    const near = band('near').max
    const stood = field({ 'raider-1': north(1), 'raider-2': at(10, 15 + near), 'raider-3': north(near + 1) })
    const offer = offered(fight, stood, 'taunt')
    expect(offer).toMatchObject({ area: { kind: 'around', reach: 'near' } })
    const taunt = go(fight, { do: 'act', entity: 'me', action: 'taunt' }, stood)
    const had = (f: Fight, value: string) => Number(read(fightEngine(rules, f), f.state, openSpace, 'me', value))
    for (const value of ['actions', 'ember']) expect(had(taunt, value), value).toBe(had(fight, value) - 1)
    const taunted = taunt.state.entities.filter((e) => e.conditions.some((c) => c.name === 'taunted')).map((e) => e.id)
    expect(taunted).toEqual(['raider-1', 'raider-2'])
    expect(() => go(fight, { do: 'act', entity: 'me', action: 'taunt' } as FightRequest, field({ 'raider-1': north(near + 1), 'raider-2': north(5), 'raider-3': north(6) }))).toThrow()
  })

  it('raises a wall from the hex picked, in the way picked, whatever cells a request says', () => {
    const fight = caster()
    fight.state.entities[0]!.values.spells = ['reachglass', 'hearthline']
    const raise = (more: object, f: Field | undefined = field({}), action = 'reachglass') => go(fight, { do: 'act', entity: 'me', action, ...more } as FightRequest, f)
    const after = raise({ hex: north(2), towards: north(3), cells: [0, 1] })
    const [glass] = raisedBy(rules, fight, after)
    const { round } = fight.state.turn
    expect(glass).toEqual({ label: 'Reachglass', by: fight.names.me, cells: [north(2), north(3), north(4)], does: 'blocks', hostile: false, until: round + 3 })
    expect(raisedBy(rules, fight, raise({ hex: north(1), towards: north(2) }, field({}), 'hearthline'))).toEqual([expect.objectContaining({ does: 'slows', only: 'foes', hostile: false })])
    expect(raisedBy(rules, fight, raise({ hex: north(1), towards: north(2) }, field({}), 'hearthline'))[0]).not.toHaveProperty('until')
    expect(raisedBy(rules, after, after)).toEqual([])
    expect(offered(fight, field({}), 'reachglass')).toMatchObject({ targets: null, area: { kind: 'strip', hexes: 3, reach: 'near' } })
    for (const bad of [{}, { hex: north(1) }, { hex: north(1), towards: north(1) }, { hex: north(1), towards: 9999 }]) expect(() => raise(bad)).toThrow('Pick a hex for it to start in, and the way it runs')
    expect(() => raise({ hex: north(3), towards: north(4) })).toThrow(/reaches Near/)
    expect(() => raise({ hex: HERE, towards: north(1) })).toThrow(/not your own/)
    // With no map, or no token on it, the table places it: it still goes, and nothing stands.
    for (const f of [undefined, { grid, ranges, at: {} }]) {
      const plain = go(fight, { do: 'act', entity: 'me', action: 'reachglass' }, f)
      expect(raisedBy(rules, fight, plain)).toEqual([])
      expect(plain.state.log).toContainEqual(expect.objectContaining({ kind: 'note', text: expect.stringContaining('Reachglass') }))
      expect(offered(fight, f, 'reachglass')).not.toHaveProperty('area')
    }
  })

  it('gives a Blunderbuss a cone, and no other weapon', () => {
    const near = field({ 'raider-1': north(1), 'raider-2': north(2), 'raider-3': north(4) })
    const armed = (name: string) => fightOf('Nim Gale', { attacks: [{ name, toHit: '+5', damage: '1d10 + 3' }] })
    expect(offered(armed('Longbow'), near, 'scattershot')).toBeUndefined()
    const fired = go(armed('Blunderbuss'), { do: 'act', entity: 'me', action: 'scattershot', hex: north(1) }, near)
    expect(fired.aimed!.targets).toEqual(['raider-1', 'raider-2'])
    // One roll to hit for them both.
    expect(fired.state.log.filter((l) => l.kind === 'roll' && 'dice' in l && String((l as { check?: string }).check) === 'volley').length).toBeLessThanOrEqual(1)
  })

  it('takes someone with no token by name, beside those in it', () => {
    const { 'raider-3': _gone, ...seen } = spots.at
    const cast = go(caster(), { do: 'act', entity: 'me', action: 'shatter', hex: centre, targets: ['raider-3'] }, { ...spots, at: seen })
    expect(cast.aimed!.targets).toEqual(['raider-1', 'raider-2', 'raider-3'])
  })

  it('shows the same area on the page as the API works out', () => {
    const view = { ...fightView(rules, caster(), ANA, spots), tokens: { me: 'c:me', 'raider-1': 'e:1', 'raider-2': 'e:2', 'raider-3': 'e:3' } }
    const pieces = Object.entries(view.tokens).map(([id, token]) => ({ id: token, at: spots.at[id]! }))
    const page = fieldOf(view, pieces, ranges)!
    expect(page).toEqual({ grid, ranges, at: spots.at })
    const shatter = view.can.actions.find((a) => a.action === 'shatter')!
    expect(placed(page, shatter, null)).toBeNull()
    expect(placed(page, shatter, centre)).toMatchObject({ caught: ['raider-1', 'raider-2'] })
    expect(placed(page, shatter, north(6))).toHaveProperty('why')
    expect(reached(page, shatter)).toContain(north(band('far').max))
    expect(reached(page, shatter)).not.toContain(north(band('far').max + 1))
    expect(marks(view, shatter, ['raider-1'])).toEqual({ 'e:1': 'picked' })
    const bolt = view.can.actions.find((a) => a.action === 'attack')!
    expect(marks(view, bolt, [])).toEqual({ 'e:1': 'far', 'e:2': 'far', 'e:3': 'far' })
    expect(against(view, 'raider-1').find((o) => o.action.action === 'attack')?.why).toMatch(/reaches Near/)
    expect(against(view, 'raider-1').find((o) => o.action.action === 'ember-bolt')).toEqual({ action: expect.anything() })
    expect(against(view, 'me')).toEqual([])
  })
})

describe('the line to who is aimed at', () => {
  it('is there until the turn moves on, and only between tokens a member is shown', () => {
    const struck = go(fightOf('Bram Ashguard'), attack('raider-2'), field({ 'raider-2': north(1) }))
    const view = fightView(rules, struck, ANA)
    expect(view.aimed).toEqual({ entity: 'me', targets: ['raider-2'] })
    expect(aimedTokens({ ...view, tokens: { me: 'c:me', 'raider-2': 'e:2' } })).toEqual(['c:me', 'e:2'])
    expect(aimedTokens({ ...view, tokens: { me: 'c:me' } })).toEqual([])
    expect(aimedTokens({ ...view, tokens: { 'raider-2': 'e:2' } })).toEqual([])
    expect(go(struck, { do: 'endTurn' }).aimed).toBeUndefined()
  })
})

describe('a made-up GameSet', () => {
  // Its own bands, table names and actions: a crew with a hook or a flare gun against drones.
  const bands = [{ id: 'arm', label: 'Arm\'s length', max: 2 }, { id: 'shot', label: 'In shot', max: 5 }, { id: 'sky', label: 'Sky high', max: 9 }]
  const version = {
    gameSet: 'sparkyard', version: '1.0.0', notes: [{ text: 'Made up.' }], playedFrom: ['scenario'], gm: 'required', sides: { fixed: ['crew', 'drones'] },
    turnOrder: 'card-hands', movement: 'hex', dice: 'server', properties: {},
    tables: {
      kit: { properties: { goes: { type: 'string', options: ['arm', 'shot', 'sky'], default: 'arm' } }, rows: { hook: {}, flare: { goes: 'shot' } } },
      hand: {
        object: 'entity', removedWhen: 'hp <= 0',
        properties: {
          side: { type: 'string', live: true }, hp: { type: 'int', min: 0, default: 5 }, tool: { type: 'reference', table: 'kit', default: 'hook' }, leader: { type: 'string', default: '', live: true },
          dice: { type: 'pool', default: [], live: true }, length: { type: 'formula', value: 'if(has(braced), \'sky\', tool.goes)' },
        },
        rows: { blank: {} },
      },
      drone: {
        object: 'entity', removedWhen: 'hp <= 0',
        properties: { side: { type: 'string', live: true }, hp: { type: 'int', min: 0, default: 5 }, leader: { type: 'string', default: '', live: true }, dice: { type: 'pool', default: [], live: true } }, rows: {},
      },
    },
    actionEconomy: {
      turnOrder: 'card-hands', pool: { property: 'dice', clears: 'end-of-turn' },
      cards: { deck: { ranks: ['1', '2', '3', '4'], suits: ['bolts', 'cogs'], jokers: 0 }, draw: { check: 'ready', base: 1, gain: [], max: 1 }, sleeves: 0, openSides: ['crew'], sharedSides: ['drones'], bonusTrait: 'x', hands: [], follower: 'leader' },
    },
    diceChecks: { ready: { type: 'add-and-beat', dice: 'd20', add: '0', against: 1 } },
    effects: {}, conditions: { braced: {} },
    actions: {
      jab: { grantedBy: 'basic', when: 'target.side != side', steps: [{ do: 'add', property: 'hp', target: 'target', value: -1 }] },
      wave: { grantedBy: 'basic', when: 'target.side != side', steps: [{ do: 'add', property: 'hp', target: 'target', value: 0 }] },
    },
  }
  const combat = {
    sides: ['crew', 'drones'], characters: { table: 'hand', row: 'blank', fields: { tool: { sheet: 'tool' } } }, foes: { table: 'drone', fields: {} },
    aims: { actions: { jab: { reach: 'length' } } }, mirror: [], table: [], setup: [], byHand: [], show: {},
    labels: { suits: {}, joker: '', extraTurn: '', draw: '', won: {} },
  }
  const own: FightRules = loadFightRules({ combat, version })
  const start = (tool: string, braced = false) => {
    const fight = buildFight(own, {
      characters: [{ id: 'me', name: 'Pip', owner: 'ana', sheet: { tool }, maxima: {}, live: {} }], foes: [{ id: 'd', name: 'Drone', count: 1, block: {} }],
      table: { live: {}, bag: {}, pot: {}, apartHeld: 0, apartPot: 0 }, setup: {},
    }, dice)
    fight.state.turn.active = 'me'
    if (braced) fight.state.entities[0]!.conditions.push({ name: 'braced', carried: {} } as never)
    return fight
  }
  const jab = (fight: Fight, hexes: number, action = 'jab') =>
    applyFight(own, fight, { do: 'act', entity: 'me', action, target: 'd' }, GM, dice, { grid, ranges: bands, at: { me: HERE, d: north(hexes) } })

  it('goes by its own reaches and bands', () => {
    expect(() => jab(start('hook'), 2)).not.toThrow()
    expect(() => jab(start('hook'), 3)).toThrow('In shot. This attack reaches Arm\'s length')
    expect(() => jab(start('flare'), 5)).not.toThrow()
    expect(() => jab(start('flare'), 6)).toThrow('Sky high. This attack reaches In shot')
    expect(() => jab(start('flare', true), 9)).not.toThrow()
  })

  it('says nothing of range for an action it lists none for, and draws no line', () => {
    const waved = jab(start('hook'), 9, 'wave')
    expect(waved.aimed).toBeUndefined()
    const view = fightView(own, waved, GM, { grid, ranges: bands, at: { me: HERE, d: north(9) } })
    expect(view.can.actions.find((a) => a.action === 'wave')).not.toHaveProperty('range')
    expect(view.can.actions.find((a) => a.action === 'jab')).toMatchObject({ targets: [], rangeName: 'Arm\'s length', far: [{ id: 'd' }] })
  })
})
