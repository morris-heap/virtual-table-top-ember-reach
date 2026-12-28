// VTTER-186: a character's Spark in a fight, and Threadweave's effects as rules/sparks.md writes them. Each runs on the draft
// GameSet with chosen dice; stage and Ember numbers come from the GameSet's sparks.json. VTTER-359 adds the other Sparks' Tricks.
import { describe, expect, it } from 'vitest'
import { parseSheet } from '../../../../api/src/sheet.ts'
import combat from '../../../../data/gamesets/emberreach/combat.json'
import fights from '../../../../data/gamesets/fights.json'
import data from '../../../../data/gamesets/emberreach/sparks.json'
import turns from '../../../../data/gamesets/emberreach/turns.json'
import draft from '../../../../tools/importer/drafts/emberreach.json'
import { act, newBattle, offers, read, refusals } from './battle.ts'
import { characterRow, loadFightRules } from './fight.ts'
import { loadGameSet } from './load.ts'
import { Run } from './run.ts'
import { tableSpace } from './space.ts'
import type { Answer, BattleState, LogEntry, Rng, Value } from './types.ts'

type Obj = Record<string, unknown>
type Values = Record<string, Value>
type Dice = [number, number][]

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
// A fight at the table with no map up: a rule that would move a token moves nobody.
const space = tableSpace()
const sides = turns.sides.fixed
const DEFENSE = draft.tables.foe.rows['drift-raider'].defense
const GRACE = 3
const weave = data.sparks.find(s => s.name === 'Threadweave')!
const stage = (id: string) => data.stages.find(s => s.id === id)!.test
const [KINDLED, BURNING, IGNITED] = ['kindled', 'burning', 'ignited'].map(stage) as [number, number, number]
const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
const ember = (name: string) => Number(/(\d+) Ember/.exec(weave.techniques.find(t => t.name === name)!.cost)![1])

/** Dice in the order they are rolled, each as [what it shows, its sides]. */
function faces(...rolls: Dice): Rng & { left: () => number } {
  const queue = [...rolls]
  return Object.assign(() => {
    const next = queue.shift()
    if (!next) throw new Error('More dice were rolled than expected')
    return (next[0] - 0.5) / next[1]
  }, { left: () => queue.length })
}

function fight(hero: Values = {}, foes: Values[] = [{}, {}], ally: Values = {}): BattleState {
  const state = newBattle(engine, [
    { id: 'hero', table: 'character', row: 'custom', side: sides[0]!, at: 0, facing: 0 },
    { id: 'ally', table: 'character', row: 'custom', side: sides[0]!, at: 1, facing: 0 },
    ...foes.map((_, i) => ({ id: `foe${i + 1}`, table: 'foe', row: 'drift-raider', side: sides[1]!, at: i + 2, facing: 0 })),
  ], sides)
  Object.assign(of(state, 'hero').values, { grit: 30, maxGrit: 30, ember: 6, maxEmber: 6, grace: GRACE, ranged: 2, spark: 'threadweave', sparkStage: BURNING }, hero)
  Object.assign(of(state, 'ally').values, { grit: 10, maxGrit: 30 }, ally)
  foes.forEach((f, i) => Object.assign(of(state, `foe${i + 1}`).values, { grit: 40 }, f))
  state.turn.active = 'hero'
  return state
}
const of = (state: BattleState, id: string) => state.entities.find(e => e.id === id)!
const value = (state: BattleState, id: string, name: string) => read(engine, state, space, id, name)
const has = (state: BattleState, id: string, name: string) => of(state, id).conditions.some(c => c.name === name)
const put = (state: BattleState, id: string, name: string) => { of(state, id).conditions.push({ name, carried: {} }); return state }
const offered = (state: BattleState) => offers(engine, state, space, 'hero').map(o => o.action)
const notes = (state: BattleState) => state.log.filter((l): l is Extract<LogEntry, { kind: 'note' }> => l.kind === 'note' && l.text !== '').map(l => l.text)
function take(state: BattleState, action: string, more: { target?: string; targets?: string[]; dice?: Dice; answers?: Answer[] } = {}): BattleState {
  const rng = faces(...more.dice ?? [])
  const out = act(engine, state, space, { entity: 'hero', action, target: more.target, targets: more.targets }, rng, more.answers)
  if (out.pending) throw new Error(`Asked ${JSON.stringify(out.pending)}`)
  expect(rng.left(), 'dice left over').toBe(0)
  return out.state
}
function emit(state: BattleState, event: string, id: string): BattleState {
  const run = new Run(engine, state, space, faces())
  run.emit(event, run.entity(id))
  run.settle()
  return run.state
}
/** The d20 that comes to exactly this many over a DC, for a Spark Test at a stage. */
const d20 = (dc: number, over: number, at = BURNING): [number, number] => [dc + over - GRACE - at, 20]

describe('a character’s Spark from their sheet', () => {
  const rules = loadFightRules(fights.gameSets.emberreach)
  const row = (more: object) => characterRow(rules, { sheet: parseSheet({ name: 'Wren', ...more }) as unknown as Obj, maxima: {}, live: {} }).row

  it.each(data.stages)('comes in at $name', ({ id, test }) => {
    expect(row({ spark: weave.name, sparkStage: id })).toMatchObject({ spark: 'threadweave', sparkStage: test })
  })

  it('is none for a sheet without one, which offers no Spark attack', () => {
    expect(row({})).toMatchObject({ spark: '' })
    expect(offered(fight({ spark: '' }))).not.toContain('spark-attack')
    expect(offered(fight({ spark: 'gnaw' }))).toContain('spark-attack')
  })
})

describe('Threadweave', () => {
  const tricks = weave.tricks.map(t => slug(t.name))
  const techniques = weave.techniques.map(t => slug(t.name))
  const feats = weave.feat.options.map(t => slug(t.name))
  const mine = (state: BattleState) => offered(state).filter(a => [...tricks, ...techniques, ...feats].includes(a)).sort()

  it('has every Trick, Technique and Feat, at the stage that unlocks it, for nobody else', () => {
    const chips = { white: 3 }
    expect(mine(fight({ ...chips, sparkStage: KINDLED }))).toEqual([...tricks].sort())
    expect(mine(fight(chips))).toEqual([...tricks, ...techniques].sort())
    expect(mine(fight({ ...chips, sparkStage: IGNITED }))).toEqual([...tricks, ...techniques, ...feats].sort())
    expect(mine(fight({ ...chips, sparkStage: IGNITED, spark: 'gnaw' }))).toEqual([])
  })

  it('spends the turn the catalogue says', () => {
    const slots: Record<string, string> = { Action: 'actions', Fast: 'fast', Reaction: 'reactions' }
    const actions = draft.actions as unknown as Record<string, { cost: { pay: Record<string, number> } }>
    for (const e of [...weave.tricks, ...weave.techniques]) {
      expect(actions[slug(e.name)]!.cost.pay, e.name).toEqual({ [slots[e.cost.split(' · ')[0]!]!]: 1 })
    }
    for (const id of feats) expect(actions[id]!.cost.pay).toEqual({ actions: 1 })
  })

  it.each(['countered', 'aflame'])('loses its Tricks and Techniques while %s, and keeps the Feat', (condition) => {
    expect(mine(put(fight({ white: 3, sparkStage: IGNITED }), 'hero', condition))).toEqual([...feats].sort())
  })

  it('Tripline: Prone on a hit, nothing on a Glancing hit or a miss', () => {
    const trip = (over: number) => take(fight({ sparkStage: KINDLED }), 'tripline', { target: 'foe1', dice: [d20(DEFENSE, over, KINDLED)] })
    expect(has(trip(0), 'foe1', 'prone')).toBe(true)
    expect(has(trip(-1), 'foe1', 'prone')).toBe(false)
    expect(notes(trip(-1))).toEqual(['A Glancing hit: its on-hit effect doesn\'t happen.'])
    expect(has(trip(-4), 'foe1', 'prone')).toBe(false)
  })

  it('adds Proficiency to a Spark Test', () => {
    const trip = (level: number) => has(take(fight({ level }), 'tripline', { target: 'foe1', dice: [d20(DEFENSE, -data.proficiency.bonus)] }), 'foe1', 'prone')
    expect(trip(data.proficiency.level - 1)).toBe(false)
    expect(trip(data.proficiency.level)).toBe(true)
  })

  it('takes a Wound in Grace as a Peril', () => {
    const state = take(fight({ wounds: [{ attribute: 'grace' }] as unknown as Value }), 'tripline', { target: 'foe1', dice: [d20(DEFENSE, 0), [1, 4]] })
    expect(has(state, 'foe1', 'prone')).toBe(false)
  })

  it('Lifeline: an ally who fell is on their feet, for your Reaction', () => {
    const state = take(put(fight(), 'ally', 'prone'), 'lifeline', { target: 'ally' })
    expect([has(state, 'ally', 'prone'), value(state, 'hero', 'reactions')]).toEqual([false, 0])
  })

  it('Bind: against Resolve, or Defense when the foe has none, and says how to escape', () => {
    const bind = (resolve: number, dc: number) => take(fight({}, [{ resolve }]), 'bind', { target: 'foe1', dice: [d20(dc, 0)] })
    for (const state of [bind(DEFENSE + 2, DEFENSE + 2), bind(0, DEFENSE)]) {
      expect(has(state, 'foe1', 'grabbed')).toBe(true)
      expect(value(state, 'hero', 'ember')).toBe(6 - ember('Bind'))
      expect(notes(state)[0]).toContain(`escape DC ${10 + GRACE + BURNING}`)
    }
  })

  it('Gutters: a Technique without the Ember costs a Wound for each point', () => {
    const state = take(fight({ ember: 0 }), 'web-line', { dice: [[1, 6]] })
    expect((value(state, 'hero', 'wounds') as unknown as unknown[]).length).toBe(ember('Web Line'))
  })

  it('Stitch: heals an ally 2d6 + Grace', () => {
    const state = take(fight(), 'stitch', { target: 'ally', dice: [[4, 6], [5, 6]] })
    expect([value(state, 'ally', 'grit'), value(state, 'hero', 'ember'), value(state, 'hero', 'fast')]).toEqual([10 + 9 + GRACE, 6 - ember('Stitch'), 0])
  })

  it('Snare Net: one roll against every foe’s own Defense, Rooted to the end of its next turn', () => {
    const state = take(fight({}, [{}, { defense: DEFENSE + 1 }]), 'snare-net', { targets: ['foe1', 'foe2'], dice: [d20(DEFENSE, 0)] })
    expect([has(state, 'foe1', 'rooted'), has(state, 'foe2', 'rooted')]).toEqual([true, false])
    expect(value(state, 'hero', 'ember')).toBe(6 - ember('Snare Net'))
    expect(has(emit(state, 'end-of-turn', 'foe1'), 'foe1', 'rooted')).toBe(false)
  })

  it('Snare Net: a Strong success Stokes one chip, and a Natural 1 feeds Dread one', () => {
    const net = (dice: Dice) => take(fight({}, [{}, {}]), 'snare-net', { targets: ['foe1', 'foe2'], dice })
    expect(value(net([d20(DEFENSE, 5)]), 'hero', 'white')).toBe(1)
    const flop = net([[1, 20]])
    expect([flop.game.potWhite, has(flop, 'foe1', 'rooted')]).toEqual([1, false])
  })

  it('Puppet Strings: says where it goes on a hit', () => {
    const state = take(fight({}, [{ resolve: DEFENSE }]), 'puppet-strings', { target: 'foe1', dice: [d20(DEFENSE, 0)] })
    expect(notes(state)[0]).toContain('move the foe 1 zone')
    expect(value(state, 'hero', 'ember')).toBe(6 - ember('Puppet Strings'))
  })

  it('a Feat costs 3 chips, and only one works each scene', () => {
    const state = take(fight({ sparkStage: IGNITED, white: 1, red: 1, blue: 1, actions: 2 }), 'mend', { answers: ['blue'] })
    expect([value(state, 'hero', 'white'), value(state, 'hero', 'red'), value(state, 'hero', 'blue')]).toEqual([1, 1, 0])
    expect(mine(state).filter(a => feats.includes(a))).toEqual([])
  })

  it('Bind the Ember: a miss Roots the foe, a hit doesn’t', () => {
    const bind = (over: number) => take(fight({ sparkStage: IGNITED, blue: 1 }), 'bind-the-ember', { target: 'foe1', dice: [d20(DEFENSE, over, IGNITED), [1, 4]], answers: ['blue'] })
    expect(has(bind(1), 'foe1', 'rooted')).toBe(false)
    expect(has(bind(-4), 'foe1', 'rooted')).toBe(true)
  })

  describe('Numbness', () => {
    const numb = (state: BattleState) => value(state, 'hero', 'numbness')

    it('lasts to the end of your next turn, and stacks', () => {
      let state = take(fight({ fast: 2 }), 'web-line')
      expect(numb(state)).toBe(1)
      state = take(state, 'web-line')
      expect(numb(state)).toBe(2)
      state = emit(state, 'end-of-turn', 'hero')
      expect(numb(state)).toBe(2)
      expect(numb(emit(state, 'end-of-turn', 'hero'))).toBe(0)
    })

    it('lasts the scene after a Feat, and no Trick causes it', () => {
      let state = take(fight({ sparkStage: IGNITED, blue: 1 }), 'seam', { answers: ['blue'] })
      for (let i = 0; i < 3; i++) state = emit(state, 'end-of-turn', 'hero')
      expect(numb(state)).toBe(1)
      expect(numb(take(fight(), 'tug'))).toBe(0)
    })

    it('is a Peril on a Ranged attack and Volley, not on a Melee one', () => {
      const shoot = (weapon: string, action: string, dice: Dice) => {
        const state = take(fight({ weapon, talents: ['volley'], actions: 1 }), 'web-line')
        return take(state, action, action === 'volley' ? { targets: ['foe1'], dice } : { target: 'foe1', dice })
      }
      const miss: [number, number] = [2, 20]
      shoot('bow', 'attack', [miss, [1, 4]])
      shoot('bow', 'volley', [miss, [1, 4]])
      shoot('light', 'attack', [miss])
    })
  })

  it('has a range for everything it aims', () => {
    const aims = combat.aims.actions as Record<string, unknown>
    for (const id of [...tricks, ...techniques, ...feats]) {
      if ((draft.actions as unknown as Record<string, { when: string }>)[id]!.when.includes('target.side')) expect(aims[id], id).toBeDefined()
    }
  })
})

describe('the other Sparks\' Tricks (VTTER-359)', () => {
  const others = data.sparks.filter(s => s.name !== weave.name)
  // What a Trick can also do, where its text offers two things.
  const besides: Record<string, string[]> = { Foulwind: ['waft-back'], Shrimpfist: ['claw-strike'], Gnaw: ['eat-wood'] }
  const actions = draft.actions as unknown as Record<string, { grantedBy: unknown; when: string; points?: { budget: string }; cost: { pay: Record<string, number> } }>
  const everything = (name: string) => Object.keys(actions).filter(id => (actions[id]!.grantedBy as { spark?: string }).spark === name)
  const ofSpark = (name: string) => everything(name).filter(id => actions[id]!.points?.budget === 'trick' || id === 'claw-strike')
  const withSpark = (spark: string, more: Values = {}, foes?: Values[], ally?: Values) => fight({ spark, sparkStage: KINDLED, spirit: 2, might: 2, ...more }, foes, ally)
  /** The state once a turn of someone's is over. */
  const turnOver = (state: BattleState, id = 'hero') => { const next = emit(state, 'end-of-turn', id); next.turn.active = null; return next }
  const turnOf = (state: BattleState, id: string) => { state.turn.active = id; return state }
  const wound = (attribute: string) => [{ attribute }] as unknown as Value

  it.each(others)('$name has each of its Tricks from Kindled on, for nobody else, and none while it is countered', ({ name, tricks }) => {
    const mine = ofSpark(name)
    expect([...mine].sort()).toEqual([...tricks.map(t => slug(t.name)), ...besides[name] ?? []].sort())
    const open = (state: BattleState) => offered(state).filter(a => mine.includes(a)).sort()
    // Claws strike once they are out.
    const first = mine.filter(a => a !== 'claw-strike').sort()
    for (const stage of [KINDLED, BURNING, IGNITED]) expect(open(withSpark(slug(name), { sparkStage: stage }))).toEqual(first)
    expect(open(withSpark(slug(name), { sparkStage: 0 }))).toEqual([])
    expect(open(withSpark(weave.name.toLowerCase()))).toEqual([])
    expect(open(put(withSpark(slug(name)), 'hero', 'countered'))).toEqual([])
    expect(open(put(withSpark(slug(name)), 'hero', 'stunned'))).toEqual([])
  })

  it.each(others)('$name\'s Tricks spend what the catalogue says, no Ember, and nothing when they can\'t be used', ({ name, tricks }) => {
    const slots: Record<string, string> = { Action: 'actions', Fast: 'fast', Reaction: 'reactions' }
    for (const t of tricks) {
      const id = slug(t.name)
      const slot = slots[t.cost.split(' · ')[0]!]!
      expect(actions[id]!.cost.pay, t.name).toEqual({ [slot]: 1 })
      const none = withSpark(slug(name), { [slot]: 0 })
      expect(offered(none), t.name).not.toContain(id)
      expect(() => take(none, id, { target: 'foe1', targets: ['foe1'] }), t.name).toThrow('isn\'t possible now')
    }
  })

  it.each([
    ['soup', 'ladle', 'turn small things'], ['soup', 'taste', 'one true thing'], ['foulwind', 'waft-back', 'nobody smells'],
    ['null', 'pocket', 'nobody finds them'], ['null', 'safekeeping', 'next turn'], ['rebirth', 'warmth', 'lights a zone'],
    ['shrimpfist', 'snap', 'three zones'], ['gnaw', 'chew', 'chew through wood'], ['gnaw', 'grip', 'disarmed'], ['idle', 'honey', 'one object'],
  ])('%s: %s says what the table applies, and changes nothing else', (spark, action, says) => {
    const before = withSpark(spark)
    const state = take(before, action)
    expect(notes(state).join()).toContain(says)
    const paid = Object.keys(actions[action]!.cost.pay)[0]!
    expect(state.entities.map(e => ({ ...e, values: { ...e.values, [paid]: undefined } }))).toEqual(before.entities.map(e => ({ ...e, values: { ...e.values, [paid]: undefined } })))
  })

  it('Safekeeping and Lull answer on someone else\'s turn, once a round', () => {
    for (const [spark, action, target] of [['null', 'safekeeping'], ['idle', 'lull', 'foe1']] as const) {
      const state = take(turnOf(withSpark(spark), 'foe1'), action, { target })
      expect(value(state, 'hero', 'reactions')).toBe(0)
      expect(offered(state)).not.toContain(action)
      expect(value(emit(state, 'start-of-round', 'hero'), 'hero', 'reactions')).toBe(1)
    }
  })

  it('Reek: a Peril for everyone caught, friends too, and never for whoever stinks', () => {
    const state = take(withSpark('foulwind'), 'reek', { targets: ['ally', 'foe1'] })
    expect([has(state, 'foe1', 'shaken'), has(state, 'foe2', 'shaken')]).toEqual([true, false])
    expect([value(state, 'ally', 'perils'), value(state, 'hero', 'perils')]).toEqual([1, 0])
    expect(() => take(withSpark('foulwind'), 'reek', { targets: ['hero'] })).toThrow()
  })

  it('Waft: a Peril for one creature', () => {
    expect(has(take(withSpark('foulwind'), 'waft', { target: 'foe2' }), 'foe2', 'shaken')).toBe(true)
    expect(value(take(withSpark('foulwind'), 'waft', { target: 'ally' }), 'ally', 'perils')).toBe(1)
  })

  it('Emberblood: 1d6 + Spirit Grit for you or an ally, once a scene', () => {
    const burn = (target: string) => take(withSpark('rebirth', { grit: 10, fast: 2 }), 'emberblood', { target, dice: [[4, 6]] })
    expect(value(burn('hero'), 'hero', 'grit')).toBe(10 + 4 + 2)
    const helped = burn('ally')
    expect([value(helped, 'ally', 'grit'), value(helped, 'hero', 'grit')]).toEqual([10 + 4 + 2, 10])
    expect(offered(helped)).not.toContain('emberblood')
    expect(() => take(withSpark('rebirth'), 'emberblood', { target: 'foe1' })).toThrow('out of reach')
  })

  it('Eat wood: 1d6 Grit, once a scene, never past full', () => {
    const eat = (grit: number) => take(withSpark('gnaw', { grit, fast: 2 }), 'eat-wood', { dice: [[5, 6]] })
    expect([value(eat(10), 'hero', 'grit'), value(eat(28), 'hero', 'grit')]).toEqual([15, 30])
    expect(offered(eat(10))).not.toContain('eat-wood')
    expect(offered(eat(10))).toContain('chew')
  })

  describe('Carapace', () => {
    const out = (more: Values = {}) => take(withSpark('shrimpfist', more), 'carapace')

    it('gives +1 Dodge until the counter bites, and can\'t be put out twice', () => {
      const dodge = value(withSpark('shrimpfist'), 'hero', 'dodge')
      const state = out({ fast: 2 })
      expect(value(state, 'hero', 'dodge')).toBe(Number(dodge) + 1)
      expect(value(put(state, 'hero', 'countered'), 'hero', 'dodge')).toBe(dodge)
      const again = out({ fast: 2 })
      expect(offered(again)).not.toContain('carapace')
      expect(refusals(engine, again, space, 'hero', combat.turns.character.needs).find(r => r.action === 'carapace')?.why).toEqual(['Your claws are out already'])
    })

    it('makes a bare hand a d8, a better one stays as it is, and a weapon is no claw', () => {
      const die = (weapon: string, state = out({ weapon })) => value(state, 'hero', 'heldDie')
      const row = (id: string) => (draft.tables.weapons.rows as Record<string, { die: string }>)[id]!.die
      expect(die('unarmed', withSpark('shrimpfist', { weapon: 'unarmed' }))).toBe(row('unarmed'))
      expect([die('unarmed'), die('undertow-5'), die('light')]).toEqual(['d8', row('undertow-5'), row('light')])
    })

    it('Claw strike: the claws hit for a d8 with a weapon in hand, which stays there', () => {
      const state = take(out({ weapon: 'light' }), 'claw-strike', { target: 'foe1', dice: [[15, 20], [6, 8], [3, 8]].slice(0, 15 + 2 - DEFENSE >= 5 ? 3 : 2) as Dice })
      const dealt = 15 + 2 - DEFENSE >= 5 ? 6 + 3 + 2 : 6 + 2
      expect([value(state, 'foe1', 'grit'), value(state, 'hero', 'weapon'), value(state, 'hero', 'actions')]).toEqual([40 - dealt, 'light', 0])
      expect(offered(out({ weapon: 'unarmed' }))).not.toContain('claw-strike')
      expect(offered(withSpark('shrimpfist', { weapon: 'light' }))).not.toContain('claw-strike')
    })
  })

  describe('Redline', () => {
    const fast = (more: Values = {}) => take(withSpark('overdrive', { fast: 2, ...more }), 'redline')

    it('adds a zone of Speed until the end of your next turn, once a scene', () => {
      let state = fast()
      expect([value(withSpark('overdrive'), 'hero', 'stride'), value(state, 'hero', 'stride')]).toEqual([0, 1])
      expect(offered(state)).not.toContain('redline')
      state = turnOf(turnOver(state), 'hero')
      expect(value(state, 'hero', 'stride')).toBe(1)
      expect(value(turnOver(state), 'hero', 'stride')).toBe(0)
    })

    it('takes the Peril of a Wound away, and only while it lasts', () => {
      const swing = (state: BattleState, dice: Dice) => take(state, 'attack', { target: 'foe1', dice })
      const hurt = { weapon: 'light', wounds: wound('grace') }
      swing(withSpark('overdrive', hurt), [[2, 20], [1, 4]])
      swing(fast(hurt), [[2, 20]])
      swing(put(fast(hurt), 'hero', 'countered'), [[2, 20], [1, 4]])
    })
  })

  it('Read the Room: how hurt each foe is, for this turn', () => {
    const state = take(withSpark('overdrive', {}, [{ grit: 40, maxGrit: 40 }, { grit: 21, maxGrit: 40 }, { grit: 20, maxGrit: 40 }]), 'read-the-room')
    expect(['foe1', 'foe2', 'foe3'].map(id => value(state, id, 'looks'))).toEqual(['Unhurt', 'Hurt', 'Badly hurt'])
    expect([has(state, 'hero', 'reading'), has(turnOver(state), 'hero', 'reading')]).toEqual([true, false])
    expect(notes(state)[0]).toContain('The GM tells you')
  })

  it('Lull: one Move of a creature\'s turn is a zone shorter, and no later turn', () => {
    const slow = take(turnOf(withSpark('idle'), 'ally'), 'lull', { target: 'ally' })
    expect(value(slow, 'ally', 'stride')).toBe(-1)
    expect(value(turnOver(slow, 'ally'), 'ally', 'stride')).toBe(0)
    const moved = act(engine, slow, space, { entity: 'ally', action: 'move' }, faces()).state
    expect(value(moved, 'ally', 'stride')).toBe(0)
    expect(offered(withSpark('idle')).includes('lull')).toBe(true)
  })

  it('has a range for everything it aims', () => {
    const aims = combat.aims.actions as Record<string, unknown>
    for (const { name } of others) for (const id of everything(name)) if (/\b(target|hurt)\b/.test(actions[id]!.when)) expect(aims[id], id).toBeDefined()
  })
})

describe('the other Sparks\' Techniques (VTTER-359)', () => {
  const others = data.sparks.filter(s => s.name !== weave.name)
  const actions = draft.actions as unknown as Record<string, { grantedBy: { spark?: string }; when: string; points?: { budget: string; extra: number; pieces: Record<string, number> }; cost?: { pay: Record<string, number> } }>
  // Those that answer something the rules do are asked about there and then, so nobody has to find a button in time.
  const asked = ['brace', 'push-on', 'rise-again']
  // What a Technique can also do, where its text offers two things, and what ends a cost that says how it ends.
  const besides: Record<string, string[]> = { Soup: ['pour-on-a-thing'], Gnaw: ['gnaw-it-down'] }
  const ofSpark = (name: string) => Object.keys(actions).filter(id => actions[id]!.grantedBy.spark === name && (actions[id]!.points?.budget.startsWith('technique') || id === 'gnaw-it-down'))
  const about = (id: string) => others.flatMap(s => s.techniques).find(t => slug(t.name) === id)!
  const spends = (id: string) => Number(/(\d+) Ember/.exec(about(id).cost)![1])
  const EMBER = 6
  /** A Burning character with this Spark, every Attribute the same so one roll fits any Spark. */
  const withSpark = (spark: string, more: Values = {}, foes?: Values[], ally?: Values) =>
    fight({ spark, lore: GRACE, spirit: GRACE, presence: GRACE, might: GRACE, wits: GRACE, actions: 1, fast: 1, ...more }, foes, { grit: 10, ...ally })
  const at = (over: number, dc = DEFENSE) => d20(dc, over)
  const turnOver = (state: BattleState, id = 'hero') => { const next = emit(state, 'end-of-turn', id); next.turn.active = null; return next }
  const turnStarts = (state: BattleState, id = 'hero') => { state.turn.active = id; return emit(state, 'start-of-turn', id) }
  const grit = (state: BattleState, id: string) => Number(value(state, id, 'grit'))
  const woundsIn = (...attributes: string[]) => attributes.map(attribute => ({ attribute })) as unknown as Value
  /** Runs someone else's action, or an effect on someone, with chosen dice and answers. */
  function run(state: BattleState, effect: string, on: string, dice: Dice, answers: Answer[] = [], by = 'foe1', amount?: number): BattleState {
    const rng = faces(...dice)
    const r = new Run(engine, state, space, rng, answers)
    r.applyEffect(effect, { self: r.entity(on), actor: r.entity(by), locals: new Map(), ...(amount === undefined ? {} : { amount }) })
    r.settle()
    expect(rng.left(), 'dice left over').toBe(0)
    return r.state
  }

  it.each(others)('$name has each of its Techniques from Burning on, for nobody else, and none while it is countered', ({ name, techniques }) => {
    const mine = ofSpark(name)
    expect([...mine, ...techniques.map(t => slug(t.name)).filter(id => asked.includes(id))].sort()).toEqual([...techniques.map(t => slug(t.name)), ...besides[name] ?? []].sort())
    const open = (state: BattleState) => offered(state).filter(a => mine.includes(a)).sort()
    const all = mine.filter(a => a !== 'gnaw-it-down').sort()
    for (const stage of [BURNING, IGNITED]) expect(open(withSpark(slug(name), { sparkStage: stage }))).toEqual(all)
    expect(open(withSpark(slug(name), { sparkStage: KINDLED }))).toEqual([])
    expect(open(withSpark(weave.name.toLowerCase()))).toEqual([])
    expect(open(put(withSpark(slug(name)), 'hero', 'countered'))).toEqual([])
    expect(open(put(withSpark(slug(name)), 'hero', 'stunned'))).toEqual([])
  })

  it.each(others)('$name\'s Techniques take what the catalogue says, and keep to its budget', ({ name, techniques }) => {
    const slots: Record<string, string> = { Action: 'actions', Fast: 'fast', Reaction: 'reactions' }
    for (const t of techniques.filter(x => !asked.includes(slug(x.name)))) {
      const { cost, points } = actions[slug(t.name)]!
      expect(cost!.pay, t.name).toEqual({ [slots[t.cost.split(' · ')[0]!]!]: 1 })
      expect(points!.budget, t.name).toBe(`technique-${spends(slug(t.name))}`)
      const total = Object.values(points!.pieces).reduce((a, b) => a + b, 0)
      expect(total, t.name).toBeLessThanOrEqual((draft.budgets as Record<string, number>)[points!.budget]! + points!.extra)
      const none = withSpark(slug(name), { [slots[t.cost.split(' · ')[0]!]!]: 0 })
      expect(offered(none), t.name).not.toContain(slug(t.name))
    }
  })

  // Each that tests against one foe: its dice after the d20 on a clean hit, the damage it deals, and the dice its cost rolls.
  const single: [string, string, 'resolve' | 'defense', Dice, number, Dice, Answer[]][] = [
    ['soup', 'quench', 'defense', [], 0, [], []],
    ['foulwind', 'choke', 'resolve', [], 0, [], []],
    ['foulwind', 'souring', 'resolve', [], 0, [], []],
    ['null', 'hollow', 'resolve', [], 0, [], ['warmth']],
    ['null', 'severance', 'resolve', [], 0, [], ['warmth']],
    ['rebirth', 'pyre', 'defense', [[3, 8], [4, 8]], 7, [], []],
    ['shrimpfist', 'shockwave', 'defense', [[3, 8], [4, 8]], 7, [[2, 4]], []],
    ['shrimpfist', 'cavitation', 'defense', [[3, 8], [4, 8]], 7, [[2, 4]], []],
    ['overdrive', 'follow-through', 'defense', [[3, 8], [4, 8]], 7, [], []],
    ['overdrive', 'desperation', 'defense', [[3, 8], [4, 8]], 7, [], []],
    ['gnaw', 'rend', 'defense', [[3, 8], [4, 8]], 7, [], []],
    ['gnaw', 'lockjaw', 'defense', [[3, 6], [4, 6]], 7, [], []],
    ['idle', 'drag', 'resolve', [], 0, [[4, 6]], []],
    ['idle', 'lag', 'resolve', [], 0, [[4, 6]], []],
  ]
  const lands: Record<string, string> = {
    quench: 'rooted', choke: 'frightened', hollow: 'blinded', severance: 'severed', rend: 'rent', lockjaw: 'grabbed', drag: 'pinned', lag: 'stunned',
  }

  it.each(single)('%s: %s against its %s, on a hit, a Glancing hit, a miss and a critical', (spark, action, against, damage, dealt, after, answers) => {
    // A Resolve apart from the Defense, so the wrong one would show.
    const dc = against === 'resolve' ? DEFENSE + 2 : DEFENSE
    const use = (d: [number, number], dice: Dice) => take(withSpark(spark, {}, [{ resolve: DEFENSE + 2 }, {}]), action, { target: 'foe1', dice: [d, ...dice, ...after], answers })
    const hit = use(at(0, dc), damage)
    expect([40 - grit(hit, 'foe1'), value(hit, 'hero', 'ember')]).toEqual([dealt, EMBER - spends(action)])
    if (lands[action]) expect(has(hit, 'foe1', lands[action]!)).toBe(true)
    const glancing = use(at(-1, dc), damage)
    expect(40 - grit(glancing, 'foe1')).toBe(Math.floor(dealt / 2))
    if (lands[action]) expect(has(glancing, 'foe1', lands[action]!)).toBe(false)
    const miss = use(at(-4, dc), [])
    expect([grit(miss, 'foe1'), notes(miss).join()]).toEqual([40, expect.stringContaining('misses')])
    if (lands[action]) expect(has(miss, 'foe1', lands[action]!)).toBe(false)
    if (dealt) expect(40 - grit(use([20, 20], damage), 'foe1')).toBe(dealt * 2)
    expect(value(miss, 'hero', 'ember')).toBe(EMBER - spends(action))
  })

  it.each([['choke', 'foulwind', 'frightened'], ['hollow', 'null', 'blinded'], ['quench', 'soup', 'rooted'], ['drag', 'idle', 'pinned'], ['lag', 'idle', 'stunned'], ['severance', 'null', 'severed']])(
    '%s lasts to the end of the foe\'s next turn', (action, spark, condition) => {
      const state = take(withSpark(spark), action, { target: 'foe1', dice: [at(0), ...(spark === 'idle' ? [[4, 6]] as Dice : [])], answers: spark === 'null' ? ['voice'] : [] })
      expect(has(turnOver(state), 'foe1', condition)).toBe(true)
      expect(has(turnOver(turnOver(state), 'foe1'), 'foe1', condition)).toBe(false)
    })

  // Each that catches everyone in an area: one roll, each foe against its own number.
  const zones: [string, string, 'resolve' | 'defense', number, string | null, Dice, Answer[]][] = [
    ['foulwind', 'miasma', 'resolve', 0, 'blinded', [], []], ['rebirth', 'flashover', 'defense', 2, 'blinded', [], []],
    ['shrimpfist', 'concussion', 'defense', 2, 'prone', [[2, 4]], []], ['gnaw', 'splinters', 'defense', 2, null, [], []],
    ['idle', 'stillness', 'resolve', 0, 'rooted', [[4, 6]], []],
  ]
  it.each(zones)('%s: %s makes one Spark Test for everyone caught', (spark, action, against, dice, condition, after) => {
    const foes = [{}, { [against]: DEFENSE + 1 }]
    const state = take(withSpark(spark, {}, foes), action, { targets: ['foe1', 'foe2'], dice: [at(0), ...Array.from({ length: dice }, (): [number, number] => [3, 6]), ...after] })
    expect([grit(state, 'foe1'), grit(state, 'foe2')]).toEqual([40 - dice * 3, 40])
    if (condition) expect([has(state, 'foe1', condition), has(state, 'foe2', condition)]).toEqual([true, false])
    expect(value(state, 'hero', 'ember')).toBe(EMBER - spends(action))
  })

  it.each(zones)('%s: %s takes seven foes, each on a critical', (spark, action, _against, dice, _condition, after) => {
    const foes = Array.from({ length: 7 }, () => ({}))
    const state = take(withSpark(spark, { white: 3 }, foes), action, {
      targets: foes.map((_, i) => `foe${i + 1}`), dice: [[20, 20], ...Array.from({ length: dice * 7 }, (): [number, number] => [3, 6]), ...after],
    })
    expect(grit(state, 'foe7')).toBe(40 - dice * 3 * 2)
    // A Strong success Stokes one chip, however many it catches.
    expect(Number(value(state, 'hero', 'heat'))).toBeGreaterThan(3)
  })

  // Every one of them made a clean hit: the most any level can hold the Heat for.
  const CLEAN = 7
  it.each(zones)('%s: %s asks about each near miss of seven foes, and still fits in one go', (spark, action, against, dice, _condition, after) => {
    const foes = Array.from({ length: 7 }, () => ({ [against]: DEFENSE + 1 }))
    const state = take(withSpark(spark, { white: CLEAN * 2, bet: 'white', bettor: 'hero' }, foes), action, {
      targets: foes.map((_, i) => `foe${i + 1}`), dice: [at(-1), [1, 4], ...Array.from({ length: dice * CLEAN }, (): [number, number] => [3, 6]), ...after], answers: Array.from({ length: CLEAN }, () => 'clean'),
    })
    expect([grit(state, 'foe1'), grit(state, 'foe7')]).toEqual([40 - dice * 3, 40 - dice * 3])
    expect(value(state, 'hero', 'white')).toBe(0)
  })

  it('drops Minions from a swarm: one a hit, two on a Strong success, and all of them from an area', () => {
    const swarm = { swarm: true, grit: 5 }
    const hit = (over: number) => grit(take(withSpark('rebirth', {}, [swarm]), 'pyre', { target: 'foe1', dice: [at(over), [8, 8], [8, 8]] }), 'foe1')
    expect([hit(0), hit(5)]).toEqual([4, 3])
    const burst = take(withSpark('rebirth', {}, [swarm, {}]), 'flashover', { targets: ['foe1', 'foe2'], dice: [at(0), [1, 6], [1, 6], [1, 6], [1, 6]] })
    expect([burst.entities.some(e => e.id === 'foe1' && e.inPlay), grit(burst, 'foe2')]).toEqual([false, 38])
  })

  it('Gutters: a Technique with too little Ember costs a Wound for each point', () => {
    const state = take(withSpark('null', { ember: 1 }), 'severance', { target: 'foe1', dice: [[2, 6], at(4)], answers: ['warmth'] })
    expect([value(state, 'hero', 'ember'), (value(state, 'hero', 'wounds') as unknown as unknown[]).length]).toEqual([0, 1])
  })

  it.each([
    ['soup', 'pour-on-a-thing', 'a door or a cart wheel', [], []], ['soup', 'slick', 'Difficult terrain', [], []], ['null', 'unmake', 'falls into the void', [], ['warmth']],
    ['gnaw', 'through', 'crawl through', [], []], ['gnaw', 'barricade', 'cover', [], []], ['idle', 'drift', 'ranged attacks', [[4, 6]], []],
  ] as [string, string, string, Dice, Answer[]][])('%s: %s says what the table applies, and still takes its Ember', (spark, action, says, dice, answers) => {
    const state = take(withSpark(spark), action, { dice, answers })
    expect(notes(state)[0]).toContain(says)
    expect(value(state, 'hero', 'ember')).toBe(EMBER - (action === 'pour-on-a-thing' ? spends('pour') : spends(action)))
    expect(state.entities.filter(e => e.id !== 'hero')).toEqual(withSpark(spark).entities.filter(e => e.id !== 'hero'))
  })

  describe('Soup', () => {
    it('Pour: -2 Defense, with no Test', () => {
      const state = take(withSpark('soup'), 'pour', { target: 'foe1' })
      expect([value(state, 'foe1', 'defense'), value(state, 'foe2', 'defense')]).toEqual([DEFENSE - 2, DEFENSE])
      expect(value(turnOver(turnOver(state), 'foe1'), 'foe1', 'defense')).toBe(DEFENSE - 2)
    })

    it.each([['d4', 'd6'], ['d6', 'd8'], ['d8', 'd8'], ['out', 'd4']])('Broth: 2d6 + Lore, and a Supply die at %s goes to %s', (supply, next) => {
      const state = take(withSpark('soup', {}, undefined, { supply }), 'broth', { target: 'ally', dice: [[3, 6], [4, 6]] })
      expect([grit(state, 'ally'), value(state, 'ally', 'supply')]).toEqual([10 + 7 + GRACE, next])
      // Whoever cooks goes hungry.
      expect(value(state, 'hero', 'supply')).toBe('d6')
    })

    it('Reduce: everyone in the zone falls Prone, friends and yourself too', () => {
      const state = take(withSpark('soup'), 'reduce', { targets: ['foe1', 'ally', 'hero'] })
      expect(['foe1', 'foe2', 'ally', 'hero'].map(id => has(state, id, 'prone'))).toEqual([true, false, true, true])
      expect(value(state, 'hero', 'supply')).toBe('d6')
    })

    it('Always hungry: a step a Technique, and a Peril on Might and Grace Tests until it is back at d8', () => {
      let state = take(withSpark('soup', { actions: 5, weapon: 'light' }), 'slick')
      take(state, 'attack', { target: 'foe1', dice: [[2, 20], [1, 4]] })
      take(state, 'test', { answers: ['grace', 0, 12], dice: [[2, 20], [1, 4]] })
      take(state, 'test', { answers: ['wits', 0, 12], dice: [[2, 20]] })
      for (const left of ['d4', 'out', 'out']) { state = take(state, 'slick'); expect(value(state, 'hero', 'supply')).toBe(left) }
      take(withSpark('soup', { supply: 'd8', weapon: 'light' }), 'attack', { target: 'foe1', dice: [[2, 20]] })
      // Only this Spark's cost makes a short Supply die hurt.
      take(withSpark('gnaw', { supply: 'd4', weapon: 'light' }), 'attack', { target: 'foe1', dice: [[2, 20]] })
    })
  })

  describe('Foulwind', () => {
    const dodges = (state: BattleState, id: string, plunder: boolean) => run(state, 'dodge', id, [[19, 20], ...(plunder ? [[1, 4]] as Dice : [])])

    it('Shroud: attacks from outside take a Peril until the end of your next turn, and one in Reach doesn\'t', () => {
      const cloud = (attackRange: string) => take(withSpark('foulwind', {}, [{ attackRange }]), 'shroud', { targets: ['hero', 'ally'] })
      for (const id of ['hero', 'ally']) { dodges(cloud('far'), id, true); dodges(cloud('reach'), id, false) }
      const later = turnOver(cloud('far'))
      expect(has(later, 'ally', 'shrouded')).toBe(true)
      later.turn.active = 'hero'
      expect(has(turnOver(later), 'ally', 'shrouded')).toBe(false)
    })

    it('Choke: a Frightened foe attacks with a Peril', () => {
      dodges(take(withSpark('foulwind'), 'choke', { target: 'foe1', dice: [at(0)] }), 'ally', true)
    })

    it('Souring: each ally\'s next Test against that foe gains a Plunder, once, and yours don\'t', () => {
      const state = take(withSpark('foulwind', { actions: 2, weapon: 'light' }, undefined, { weapon: 'light', actions: 3 }), 'souring', { target: 'foe1', dice: [at(0)] })
      take(structuredClone(state), 'attack', { target: 'foe1', dice: [[2, 20]] })
      state.turn.active = 'ally'
      const swing = (s: BattleState, target: string, dice: Dice) => act(engine, s, space, { entity: 'ally', action: 'attack', target }, faces(...dice)).state
      const other = swing(structuredClone(state), 'foe2', [[2, 20]])
      const first = swing(other, 'foe1', [[2, 20], [1, 4]])
      swing(first, 'foe1', [[2, 20]])
    })

    it('Everyone smells you: a Peril on Presence Tests, and no hiding, for the scene', () => {
      const state = take(withSpark('foulwind', { fast: 2, talents: ['vanish'], actions: 2 }), 'blast')
      expect(offered(state)).not.toContain('hide')
      expect(offered(state)).not.toContain('vanish')
      expect(offered(withSpark('foulwind'))).toContain('hide')
      take(state, 'test', { answers: ['presence', 0, 12], dice: [[2, 20], [1, 4]] })
      take(state, 'choke', { target: 'foe1', dice: [[2, 20], [1, 4]] })
      take(state, 'test', { answers: ['wits', 0, 12], dice: [[2, 20]] })
      expect(refusals(engine, state, space, 'hero', combat.turns.character.needs).find(r => r.action === 'hide')?.why).toEqual(['Everyone can smell you'])
    })
  })

  describe('Null', () => {
    it.each([['null', 'swallow'], ['idle', 'slack']])('%s: %s is +3 Dodge against one attack, on anyone\'s turn, for you or an ally', (spark, action) => {
      for (const target of ['hero', 'ally']) {
        const before = withSpark(spark)
        before.turn.active = 'foe1'
        const state = take(before, action, { target, dice: spark === 'idle' ? [[4, 6]] : [], answers: spark === 'null' ? ['warmth'] : [] })
        expect(Number(value(state, target, 'dodge'))).toBe(Number(value(before, target, 'dodge')) + 3)
        expect([value(state, 'hero', 'reactions'), value(state, 'hero', 'ember')]).toEqual([0, EMBER - 1])
        expect(value(run(state, 'dodge', target, [[19, 20]]), target, 'dodge')).toBe(value(before, target, 'dodge'))
        // One nobody attacked is gone when the round is.
        expect(value(emit(state, 'end-of-round', target), target, 'dodge')).toBe(value(before, target, 'dodge'))
      }
    })

    it('takes your warmth or your voice, whichever you pick, then the other, then nothing more', () => {
      let state = take(withSpark('null', { actions: 3 }), 'unmake', { answers: ['warmth'] })
      expect([has(state, 'hero', 'warmth-gone'), has(state, 'hero', 'voice-gone')]).toEqual([true, false])
      state = take(state, 'unmake')
      expect(has(state, 'hero', 'voice-gone')).toBe(true)
      expect(notes(take(state, 'unmake')).at(-1)).toContain('already')
    })

    it('no voice, no spells, unless you know Quiet Casting', () => {
      const silent = (talents: string[]) => put(withSpark('null', { casting: 'lore', spells: ['ember-bolt'], talents }), 'hero', 'voice-gone')
      expect(offered(silent([]))).not.toContain('ember-bolt')
      expect(offered(silent(['quiet-casting']))).toContain('ember-bolt')
    })
  })

  describe('Rebirth', () => {
    it('Cauterize: 2d6 + Spirit, or one Wound off an ally with no Grit missing, and nobody who needs neither', () => {
      expect(grit(take(withSpark('rebirth'), 'cauterize', { target: 'ally', dice: [[3, 6], [4, 6]] }), 'ally')).toBe(10 + 7 + GRACE)
      const whole = { grit: 30, maxGrit: 30 }
      const state = take(withSpark('rebirth', {}, undefined, { ...whole, wounds: woundsIn('might', 'wits') }), 'cauterize', { target: 'ally', answers: ['wits'] })
      expect(value(state, 'ally', 'wounds')).toEqual(woundsIn('might'))
      expect(offered(withSpark('rebirth', {}, undefined, whole))).not.toContain('cauterize')
    })

    const falls = (more: Values, answers: Answer[], dice: Dice = []) =>
      run(withSpark('rebirth', { grit: 0, wounds: woundsIn('might', 'might'), ...more }), 'damage', 'hero', [[1, 6], ...dice], answers, 'foe1', 5)

    it('Rise Again: up at Spirit + stage with a Wound slot clear, once an adventure', () => {
      const state = falls({}, ['yes'])
      expect([has(state, 'hero', 'down'), grit(state, 'hero'), value(state, 'hero', 'ember'), value(state, 'hero', 'reactions')]).toEqual([false, GRACE + BURNING, EMBER - 2, 0])
      expect([value(state, 'hero', 'wounds'), value(state, 'hero', 'riseSpent')]).toEqual([woundsIn('might', 'might'), true])
    })

    it.each([[{ ember: 1 }], [{ reactions: 0 }], [{ riseSpent: true }], [{ sparkStage: KINDLED }], [{ spark: 'gnaw' }]])('Rise Again isn\'t asked about with %j', more => {
      expect(has(falls(more, []), 'hero', 'down')).toBe(true)
    })

    it('goes Down when you say no', () => {
      const state = falls({}, ['no'])
      expect([has(state, 'hero', 'down'), value(state, 'hero', 'ember'), value(state, 'hero', 'riseSpent')]).toEqual([true, EMBER, false])
    })
  })

  describe('Shrimpfist', () => {
    const struck = (more: Values, dice: Dice, answers: Answer[] = []) => run(withSpark('shrimpfist', more, [{ damageDice: 'd8', damageBonus: 0 }]), 'dodge', 'hero', dice, answers)

    it('Brace: half the damage of an attack that hits you, rounded down, then the cost', () => {
      const state = struck({}, [[2, 20], [7, 8], [2, 4]], ['yes'])
      expect([grit(state, 'hero'), value(state, 'hero', 'ember'), value(state, 'hero', 'reactions')]).toEqual([30 - 3 - 2, EMBER - 1, 0])
      expect(grit(struck({}, [[2, 20], [7, 8]], ['no']), 'hero')).toBe(23)
    })

    it.each([[{ reactions: 0 }], [{ sparkStage: KINDLED }], [{ spark: 'gnaw' }]])('Brace isn\'t asked about with %j', more => {
      expect(grit(struck(more, [[2, 20], [7, 8]]), 'hero')).toBe(23)
    })

    it('Pistol Strike: 3d8 with a Plunder', () => {
      const state = take(withSpark('shrimpfist'), 'pistol-strike', { target: 'foe1', dice: [at(-1), [1, 4], [1, 8], [2, 8], [3, 8], [1, 4]] })
      expect(grit(state, 'foe1')).toBe(40 - 6)
    })

    it('Hands crack: 1d4 Grit that no healing gives back until you rest, and never a Wound', () => {
      const state = take(withSpark('shrimpfist', { grit: 20 }), 'shockwave', { target: 'foe1', dice: [at(-4), [3, 4]] })
      expect(grit(state, 'hero')).toBe(17)
      expect(grit(run(state, 'heal', 'hero', [], [], 'ally', 30), 'hero')).toBe(27)
      const rested = take(state, 'long-rest', { answers: ['outdoors'] })
      expect([grit(rested, 'hero'), value(rested, 'hero', 'cracks')]).toEqual([30, 0])
      const empty = take(withSpark('shrimpfist', { grit: 0 }), 'shockwave', { target: 'foe1', dice: [at(-4), [3, 4]] })
      expect([grit(empty, 'hero'), value(empty, 'hero', 'wounds')]).toEqual([0, []])
    })
  })

  describe('Overdrive', () => {
    it('Push On: 1d6 + Grace back and +1 Dodge to the end of your next turn, when you take damage', () => {
      const before = withSpark('overdrive')
      const state = run(before, 'damage', 'hero', [[4, 6]], ['yes'], 'foe1', 10)
      expect([grit(state, 'hero'), value(state, 'hero', 'ember'), value(state, 'hero', 'reactions')]).toEqual([30 - 10 + 4 + GRACE, EMBER - 1, 0])
      expect(value(state, 'hero', 'dodge')).toBe(GRACE + 1)
      expect(grit(run(before, 'damage', 'hero', [], ['no'], 'foe1', 10), 'hero')).toBe(20)
      expect(grit(run(withSpark('overdrive', { reactions: 0 }), 'damage', 'hero', [], [], 'foe1', 10), 'hero')).toBe(20)
    })

    it('Desperation: a damage die more for each Wound', () => {
      const state = take(withSpark('overdrive', { wounds: woundsIn('might', 'wits') }), 'desperation', { target: 'foe1', dice: [at(0), [1, 8], [2, 8], [3, 8], [4, 8]] })
      expect(grit(state, 'foe1')).toBe(40 - 10)
    })

    it('Afterimage: attacks on you take a Peril and you pass through foes, until the end of your next turn', () => {
      const state = take(withSpark('overdrive'), 'afterimage')
      run(state, 'dodge', 'hero', [[19, 20], [1, 4]])
      run(state, 'dodge', 'ally', [[19, 20]])
      expect(value(state, 'hero', 'passes')).toBe(true)
      const next = turnOver(state)
      next.turn.active = 'hero'
      expect([value(next, 'hero', 'passes'), value(turnOver(next), 'hero', 'passes')]).toEqual([true, false])
    })

    it('Rush needs your feet under you', () => {
      for (const c of ['rooted', 'pinned', 'grabbed', 'prone']) expect(offered(put(withSpark('overdrive'), 'hero', c)), c).not.toContain('rush')
    })

    it('You crash: the next Action goes, this turn\'s if it is still there, or the next turn\'s', () => {
      expect(value(take(withSpark('overdrive'), 'rush'), 'hero', 'actions')).toBe(0)
      const swung = take(withSpark('overdrive'), 'follow-through', { target: 'foe1', dice: [at(-4)] })
      expect(notes(swung).at(-1)).toContain('next Action')
      const next = turnStarts(turnOver(swung))
      expect(['actions', 'fast', 'moves', 'crashes'].map(p => value(next, 'hero', p))).toEqual([0, 1, 1, 0])
      expect(value(turnStarts(turnOver(next)), 'hero', 'actions')).toBe(1)
    })
  })

  describe('Gnaw', () => {
    it('Rend: -1 Defense for the scene', () => {
      const state = take(withSpark('gnaw'), 'rend', { target: 'foe1', dice: [at(0), [1, 8], [1, 8]] })
      expect(value(turnOver(turnOver(state), 'foe1'), 'foe1', 'defense')).toBe(DEFENSE - 1)
    })

    it('Lockjaw: says how to escape, and lets go when the foe is no longer Grabbed', () => {
      const state = take(withSpark('gnaw'), 'lockjaw', { target: 'foe1', dice: [at(0), [1, 6], [1, 6]] })
      expect(notes(state).join()).toContain(`escape DC ${10 + GRACE + BURNING}`)
      expect(has(state, 'foe1', 'lockjaw')).toBe(true)
      const r = new Run(engine, state, space, faces())
      r.removeCondition(r.entity('foe1'), 'grabbed')
      r.settle()
      expect(has(r.state, 'foe1', 'lockjaw')).toBe(false)
    })

    it('Teeth keep growing: a Peril on Presence Tests until you gnaw something, or eat wood', () => {
      const state = take(withSpark('gnaw', { fast: 2 }), 'through')
      take(state, 'test', { answers: ['presence', 0, 12], dice: [[2, 20], [1, 4]] })
      take(state, 'test', { answers: ['might', 0, 12], dice: [[2, 20]] })
      for (const done of [take(state, 'gnaw-it-down'), take(state, 'eat-wood', { dice: [[1, 6]] })]) {
        take(done, 'test', { answers: ['presence', 0, 12], dice: [[2, 20]] })
        expect(offered(done)).not.toContain('gnaw-it-down')
      }
    })
  })

  it('Drowsiness: on a 1 you lose your next turn, and only that one', () => {
    const drift = (face: number) => take(withSpark('idle'), 'drift', { dice: [[face, 6]] })
    const lost = drift(1)
    expect(value(lost, 'hero', 'actions')).toBe(1)
    const next = turnStarts(turnOver(lost))
    expect(['actions', 'fast', 'moves'].map(p => value(next, 'hero', p))).toEqual([0, 0, 0])
    expect(value(turnStarts(turnOver(next)), 'hero', 'actions')).toBe(1)
    expect(value(turnStarts(turnOver(drift(2))), 'hero', 'actions')).toBe(1)
  })
})

describe('the other Sparks\' Ignited Feats (VTTER-359)', () => {
  const others = data.sparks.filter(s => s.name !== weave.name)
  type Said = { grantedBy: { spark?: string }; points?: { budget: string; pieces: Record<string, number> }; cost?: { pay: Record<string, number> } }
  const actions = draft.actions as unknown as Record<string, Said>
  const feats = (name: string) => Object.keys(actions).filter(id => actions[id]!.grantedBy.spark === name && actions[id]!.points?.budget === 'feat')
  const CHIPS = draft.effects.feat.find(step => step.effect === 'pay')!.with!.owed
  /** An Ignited character with this Spark and the chips for one Feat, every Attribute the same so one roll fits any Spark. */
  const ignited = (spark: string, more: Values = {}, foes?: Values[], ally?: Values) =>
    fight({ spark, sparkStage: IGNITED, white: CHIPS, lore: GRACE, spirit: GRACE, presence: GRACE, might: GRACE, wits: GRACE, actions: 1, fast: 1, ...more }, foes, { grit: 10, ...ally })
  // The three white chips a Feat takes are asked for one at a time only where there is a choice: with white alone there is none.
  const at = (over: number, dc = DEFENSE) => d20(dc, over, IGNITED)
  const grit = (state: BattleState, id: string) => Number(value(state, id, 'grit'))
  const wounds = (state: BattleState, id: string) => (value(state, id, 'wounds') as unknown as { attribute: string }[]).map(w => w.attribute)
  const woundsIn = (...attributes: string[]) => attributes.map(attribute => ({ attribute })) as unknown as Value
  const ends = (state: BattleState, id = 'hero') => { const next = emit(state, 'end-of-turn', id); next.turn.active = null; return next }
  function starts(state: BattleState, id = 'hero', ...dice: Dice): BattleState {
    const rng = faces(...dice)
    const run = new Run(engine, state, space, rng)
    run.state.turn.active = id
    run.emit('start-of-turn', run.entity(id))
    run.settle()
    expect(rng.left(), 'dice left over').toBe(0)
    return run.state
  }
  const left = (state: BattleState, id = 'hero') => ['actions', 'fast', 'moves'].map(p => value(state, id, p))
  /** An effect on someone, with chosen dice and answers, as the other side's doing. */
  function run(state: BattleState, effect: string, on: string, dice: Dice, answers: Answer[] = [], amount?: number, by = 'foe1'): BattleState {
    const rng = faces(...dice)
    const r = new Run(engine, state, space, rng, answers)
    r.applyEffect(effect, { self: r.entity(on), actor: r.entity(by), locals: new Map(), ...(amount === undefined ? {} : { amount }) })
    r.settle()
    expect(rng.left(), 'dice left over').toBe(0)
    return r.state
  }
  const roundEnds = (state: BattleState) => ['hero', 'ally', 'foe1', 'foe2'].reduce((s, id) => (of(s, id).inPlay ? emit(s, 'end-of-round', id) : s), state)
  const down = (state: BattleState, id = 'ally') => put(state, id, 'down')

  it.each(others)('$name has each option of its Feat once Ignited, for an Action and 3 chips, once a scene', ({ name, feat }) => {
    const mine = feat.options.map(o => slug(o.name)).sort()
    expect(feats(name).sort()).toEqual(mine)
    const open = (state: BattleState) => offered(down(state)).filter(a => mine.includes(a)).sort()
    const spark = slug(name)
    expect(open(ignited(spark))).toEqual(mine)
    expect(open(ignited(spark, { sparkStage: BURNING }))).toEqual([])
    expect(open(ignited('threadweave'))).toEqual([])
    expect(open(ignited(spark, { white: CHIPS - 1 }))).toEqual([])
    expect(open(ignited(spark, { actions: 0 }))).toEqual([])
    expect(open(ignited(spark, { featUsed: true }))).toEqual([])
    // The counter shuts off Tricks and Techniques, never a Feat.
    expect(open(put(ignited(spark), 'hero', 'countered'))).toEqual(mine)
    for (const id of mine) {
      expect(actions[id]!.cost!.pay, id).toEqual({ actions: 1 })
      expect(Object.values(actions[id]!.points!.pieces).reduce((a, b) => a + b, 0), id).toBeLessThanOrEqual(draft.budgets.feat)
    }
  })

  // Each that says what happens and leaves it to the table, and the dice its Spark's cost rolls.
  const told: [string, string, string, Dice][] = [
    ['soup', 'hull', 'slumps', []], ['soup', 'setting', 'until the scene ends', []], ['foulwind', 'fill-the-sails', 'becalmed ship', []],
    ['foulwind', 'clear-the-air', 'stays clean', []], ['null', 'doorway', 'whole party', []], ['shrimpfist', 'hullbreaker', 'comes apart', [[2, 4]]],
    ['shrimpfist', 'true-colors', 'The GM tells you', [[2, 4]]], ['gnaw', 'anything', 'a round', []], ['gnaw', 'the-dam', 'change where', []],
  ]
  it.each(told)('%s: %s says what the table applies, and takes its chips', (spark, action, says, dice) => {
    const state = take(ignited(spark), action, { dice })
    expect(notes(state)[0]).toContain(says)
    expect(['white', 'actions', 'featUsed'].map(p => value(state, 'hero', p))).toEqual([0, 0, true])
    expect(state.entities.filter(e => e.table === 'foe')).toEqual(ignited(spark).entities.filter(e => e.table === 'foe'))
  })

  // Each that catches everyone in an area with one Spark Test: against what, its damage dice, what lands, and its cost's dice.
  const zones: [string, string, 'resolve' | 'defense', Dice, string, Dice][] = [
    ['soup', 'cauldron', 'defense', [[3, 6], [3, 6], [3, 6]], 'rooted', []],
    ['foulwind', 'rout', 'resolve', [], 'frightened', []],
    ['shrimpfist', 'thunderclap', 'defense', [[3, 8], [3, 8], [3, 8]], 'stunned', [[2, 4]]],
  ]
  const many = (n: number, foe: Values = {}) => ({ foes: Array.from({ length: n }, () => foe), targets: Array.from({ length: n }, (_, i) => `foe${i + 1}`) })
  it.each(zones)('%s: %s holds each foe to its own number, and a countered Spark takes a Peril', (spark, action, against, dice, condition, after) => {
    const foes = [{}, { [against]: DEFENSE + 1 }]
    const more = { targets: ['foe1', 'foe2'] }
    const state = take(ignited(spark, {}, foes), action, { ...more, dice: [at(0), ...dice, ...after] })
    expect([grit(state, 'foe1'), grit(state, 'foe2')]).toEqual([40 - dice.length * 3, 40])
    expect([has(state, 'foe1', condition), has(state, 'foe2', condition)]).toEqual([true, false])
    const countered = take(put(ignited(spark, {}, foes), 'hero', 'countered'), action, { ...more, dice: [at(0), [4, 4], ...after] })
    expect([has(countered, 'foe1', condition), value(countered, 'hero', 'perils')]).toEqual([false, 0])
  })

  it.each(zones)('%s: %s asks about each near miss, for as many foes as there are', (spark, action, against, dice, condition, after) => {
    const { foes, targets } = many(12, { [against]: DEFENSE + 1 })
    const state = take(ignited(spark, { white: CHIPS + 24, bet: 'white', bettor: 'hero' }, foes), action, {
      targets, dice: [at(-1), [1, 4], ...targets.flatMap(() => dice), ...after], answers: targets.map(() => 'clean'),
    })
    expect(targets.every(id => has(state, id, condition))).toBe(true)
    expect(value(state, 'hero', 'white')).toBe(0)
  })

  it('Cauldron and Thunderclap end with the foe\'s next turn, and Rout with the scene', () => {
    const after = (spark: string, action: string, dice: Dice) => ends(take(ignited(spark), action, { targets: ['foe1'], dice }), 'foe1')
    expect(has(after('soup', 'cauldron', [at(0), [1, 6], [1, 6], [1, 6]]), 'foe1', 'rooted')).toBe(false)
    expect(has(after('shrimpfist', 'thunderclap', [at(0), [1, 8], [1, 8], [1, 8], [1, 4]]), 'foe1', 'stunned')).toBe(false)
    expect(has(after('foulwind', 'rout', [at(0)]), 'foe1', 'frightened')).toBe(true)
  })

  it('Soup: the Supply die is out, and hunger bites', () => {
    expect(value(take(ignited('soup'), 'hull'), 'hero', 'supply')).toBe('out')
    take(take(ignited('soup'), 'hull'), 'test', { answers: ['might', 0, 12], dice: [[2, 20], [1, 4]] })
  })

  it('Foulwind: nobody in the party can Hide until the scene ends, and only its user stinks', () => {
    const state = take(ignited('foulwind'), 'clear-the-air')
    const hides = (id: string, s = state) => { const mine = structuredClone(s); Object.assign(mine.turn, { active: id }); of(mine, id).values.actions = 1; return offers(engine, mine, space, id).some(o => o.action === 'hide') }
    expect([hides('hero'), hides('ally'), hides('ally', ignited('foulwind'))]).toEqual([false, false, true])
    expect([has(state, 'hero', 'reeking'), has(state, 'ally', 'reeking')]).toEqual([true, false])
    const asks = structuredClone(state)
    Object.assign(asks.turn, { active: 'ally' })
    expect(refusals(engine, asks, space, 'ally', combat.turns.character.needs).find(r => r.action === 'hide')?.why).toContain('The wind gives you all away')
  })

  describe('Null', () => {
    it('Erasure: whoever it hits is gone for good, and a miss is thrown and Prone, friends too', () => {
      const state = take(ignited('null', {}, [{ boss: true }, { defense: DEFENSE + 1 }], { armorDodge: 5 }), 'erasure', { targets: ['foe1', 'foe2', 'ally'], dice: [at(0)] })
      expect([of(state, 'foe1').inPlay, grit(state, 'foe1')]).toEqual([false, 40])
      expect([of(state, 'foe2').inPlay, has(state, 'foe2', 'prone')]).toEqual([true, true])
      // The ally's own Defense decides, as anyone's there does.
      expect(value(state, 'ally', 'defense')).toBeGreaterThan(DEFENSE)
      expect([of(state, 'ally').inPlay, has(state, 'ally', 'prone')]).toEqual([true, true])
      expect(() => take(ignited('null'), 'erasure', { targets: ['hero'] })).toThrow('out of reach')
    })

    it('Erasure leaves what becomes of a character to the GM', () => {
      const state = take(ignited('null'), 'erasure', { targets: ['ally'], dice: [[20, 20]] })
      expect([of(state, 'ally').inPlay, notes(state).join()]).toEqual([true, expect.stringContaining('The GM says what becomes of {@ally}')])
    })

    it('Erasure takes a full zone of seven', () => {
      const { foes, targets } = many(7, { defense: DEFENSE + 1 })
      const state = take(ignited('null', { white: CHIPS + 14 }, [...foes, {}]), 'erasure', { targets, dice: [at(0)], answers: targets.map(() => 'clean') })
      expect(targets.some(id => of(state, id).inPlay)).toBe(false)
    })

    it('Silence: every foe is cut off to the end of its next turn, with no Test', () => {
      const state = take(ignited('null'), 'silence', { targets: ['foe1', 'foe2'] })
      expect([has(state, 'foe1', 'severed'), has(state, 'foe2', 'severed'), has(ends(state, 'foe1'), 'foe1', 'severed')]).toEqual([true, true, false])
    })

    it('takes both warmth and voice, whatever went before', () => {
      const state = take(put(ignited('null'), 'hero', 'voice-gone'), 'doorway')
      expect(['warmth-gone', 'voice-gone'].map(c => has(state, 'hero', c))).toEqual([true, true])
    })
  })

  describe('Rebirth', () => {
    it('Immolation: no harm comes to you, and each foe you pass takes 2d8 once, until the end of your next turn', () => {
      const state = take(ignited('rebirth'), 'immolation')
      expect(value(state, 'hero', 'passes')).toBe(true)
      const hit = run(state, 'damage', 'hero', [], [], 99)
      expect([grit(hit, 'hero'), wounds(hit, 'hero'), notes(hit).at(-1)]).toEqual([30, [], '{@hero} is living fire, and isn\'t harmed.'])
      const burned = take(state, 'burn-through', { targets: ['foe1'], dice: [[3, 8], [4, 8]] })
      expect(grit(burned, 'foe1')).toBe(40 - 7)
      expect(() => take(burned, 'burn-through', { targets: ['foe1'] })).toThrow('out of reach')
      const over = ends(starts(ends(burned)))
      expect([offered(over).includes('burn-through'), has(over, 'foe1', 'singed'), value(over, 'hero', 'passes')]).toEqual([false, false, false])
      expect(grit(run(over, 'damage', 'hero', [], [], 5), 'hero')).toBe(25)
    })

    const falls = (more: Values = {}, prepare = (s: BattleState) => s, answers: Answer[] = ['wits']) =>
      run(prepare(take(ignited('rebirth', { grit: 1, ember: 0, wounds: woundsIn('might', 'wits'), ...more }), 'from-the-ashes')), 'damage', 'hero', [[1, 6]], answers, 5)

    it('From the Ashes: going Down bursts on every foe near, and at the end of the round you rise', () => {
      const state = falls()
      expect(has(state, 'hero', 'down')).toBe(true)
      const burst = take(state, 'burst-into-flame', { targets: ['foe1', 'foe2'], dice: [[2, 8], [2, 8], [2, 8], [1, 8], [1, 8], [1, 8]] })
      expect([grit(burst, 'foe1'), grit(burst, 'foe2'), offered(burst).includes('burst-into-flame')]).toEqual([34, 37, false])
      const up = roundEnds(burst)
      expect([has(up, 'hero', 'down'), grit(up, 'hero'), wounds(up, 'hero')]).toEqual([false, 15, ['might', 'might']])
      // Once: the next fall is a fall.
      const again = run(up, 'damage', 'hero', [[1, 6]], [], 99)
      expect([has(again, 'hero', 'down'), has(again, 'hero', 'rising')]).toEqual([true, false])
    })

    it('From the Ashes does nothing while its Spark is countered, and Rise Again still comes first', () => {
      const wet = falls({}, s => put(s, 'hero', 'countered'), [])
      expect([has(wet, 'hero', 'down'), has(wet, 'hero', 'rising')]).toEqual([true, false])
      const rose = falls({ ember: 2 }, s => s, ['yes', 'wits'])
      expect([has(rose, 'hero', 'down'), has(rose, 'hero', 'phoenix')]).toEqual([false, true])
    })

    it('Pass the Flame: a Down ally rises with half their Grit and a Wound slot cleared', () => {
      const fallen = down(ignited('rebirth', {}, undefined, { grit: 0, wounds: woundsIn('might', 'wits', 'wits'), deathFails: 2 }))
      const state = take(fallen, 'pass-the-flame', { target: 'ally', answers: ['wits'] })
      expect([has(state, 'ally', 'down'), grit(state, 'ally'), wounds(state, 'ally'), value(state, 'ally', 'deathFails')]).toEqual([false, 15, ['might', 'wits'], 0])
      expect(offered(ignited('rebirth'))).not.toContain('pass-the-flame')
    })
  })

  it('Shrimpfist: 1d4 Grit and a Peril on fine hand work until the scene ends', () => {
    const state = take(ignited('shrimpfist'), 'hullbreaker', { dice: [[3, 4]] })
    expect([grit(state, 'hero'), value(ends(starts(ends(state))), 'hero', 'numbness')]).toEqual([27, 1])
  })

  describe('Overdrive', () => {
    it('Fight On: full Wound slots don\'t put you Down for three rounds, and then they do', () => {
      const full = run(take(ignited('overdrive', { grit: 0, wounds: woundsIn('might', 'wits') }), 'fight-on'), 'damage', 'hero', [[1, 6]], ['no'], 5)
      expect([wounds(full, 'hero').length, has(full, 'hero', 'down')]).toEqual([3, false])
      const two = roundEnds(roundEnds(full))
      expect(has(two, 'hero', 'down')).toBe(false)
      const over = roundEnds(two)
      expect([has(over, 'hero', 'down'), wounds(over, 'hero').length]).toEqual([true, 3])
      expect(has(roundEnds(roundEnds(roundEnds(take(ignited('overdrive'), 'fight-on')))), 'hero', 'down')).toBe(false)
    })

    it('All at Once: a Spark Test for each foe, a Glancing hit halved, and the turn over ends it', () => {
      const set = take(ignited('overdrive', {}, [{}, {}]), 'all-at-once', { targets: ['foe1', 'foe2'] })
      const one = take(set, 'all-at-once-strike', { target: 'foe1', dice: [at(0), [3, 8], [4, 8]] })
      expect(() => take(one, 'all-at-once-strike', { target: 'foe1' })).toThrow('out of reach')
      const both = take(one, 'all-at-once-strike', { target: 'foe2', dice: [at(-1), [3, 8], [4, 8]] })
      expect([grit(both, 'foe1'), grit(both, 'foe2'), offered(both).includes('all-at-once-strike')]).toEqual([33, 37, false])
      const late = ends(one)
      late.turn.active = 'hero'
      expect([offered(late).includes('all-at-once-strike'), has(late, 'foe2', 'outpaced')]).toEqual([false, false])
      // Countered, each Test takes its own Peril.
      const slowed = put(structuredClone(set), 'hero', 'countered')
      take(take(slowed, 'all-at-once-strike', { target: 'foe1', dice: [at(0), [4, 4]] }), 'all-at-once-strike', { target: 'foe2', dice: [at(0), [4, 4]] })
    })

    it('You crash: the whole next turn goes, and a Peril on everything stays for the scene', () => {
      const state = ends(take(ignited('overdrive'), 'fight-on'))
      expect(value(state, 'hero', 'perils')).toBe(1)
      const next = starts(state)
      expect(left(next)).toEqual([0, 0, 0])
      const later = starts(ends(next))
      expect([left(later), value(later, 'hero', 'perils')]).toEqual([[1, 1, 1], 1])
    })

    it('Blur: the crash waits until its three turns are over', () => {
      let state = ends(take(ignited('overdrive'), 'blur'))
      expect(value(state, 'hero', 'moreTurns')).toBe(3)
      for (let turn = 1; turn <= 3; turn++) {
        state = starts(state)
        expect([left(state), value(state, 'hero', 'perils')], `turn ${turn}`).toEqual([[1, 1, 1], 0])
        state = ends(state)
      }
      expect([left(starts(state)), value(state, 'hero', 'perils')]).toEqual([[0, 0, 0], 1])
    })
  })

  describe('Gnaw', () => {
    it('Devour: a Plunder, 4d8, and half the damage back as Grit on a hit', () => {
      const bite = (over: number, face = 1) => take(ignited('gnaw', { grit: 10 }), 'devour', { target: 'foe1', dice: [at(over - face), [face, 4], [5, 8], [5, 8], [5, 8], [5, 8]] })
      expect([grit(bite(0), 'foe1'), grit(bite(0), 'hero')]).toEqual([20, 20])
      expect([grit(bite(-1), 'foe1'), grit(bite(-1), 'hero')]).toEqual([30, 10])
      const miss = take(ignited('gnaw', { grit: 10 }), 'devour', { target: 'foe1', dice: [at(-5), [1, 4]] })
      expect([grit(miss, 'foe1'), grit(miss, 'hero')]).toEqual([40, 10])
    })

    it('the teeth stay until you rest, whatever you gnaw', () => {
      const state = take(ignited('gnaw', { fast: 2 }), 'anything')
      expect(offered(state)).not.toContain('gnaw-it-down')
      const ate = take(state, 'eat-wood', { dice: [[1, 6]] })
      take(ate, 'test', { answers: ['presence', 0, 12], dice: [[2, 20], [1, 4]] })
      take(take(ate, 'short-rest', { answers: [15] }), 'test', { answers: ['presence', 0, 12], dice: [[2, 20]] })
    })
  })

  describe('Idle', () => {
    it('Nearly Stopped: nobody there acts or is harmed, friends too, until the end of your next turn', () => {
      const state = take(ignited('idle'), 'nearly-stopped', { targets: ['ally', 'foe1'] })
      expect([left(starts(state, 'foe1'), 'foe1'), left(starts(state, 'ally'), 'ally'), left(starts(state, 'foe2'), 'foe2')]).toEqual([[0, 0, 0], [0, 0, 0], [1, 1, 1]])
      expect([grit(run(state, 'damage', 'ally', [], [], 9), 'ally'), wounds(run(state, 'damage', 'ally', [], [], 99), 'ally')]).toEqual([10, []])
      expect(grit(run(state, 'harm', 'foe1', [], [], 9), 'foe1')).toBe(40)
      // Neither burning nor a death roll goes on there.
      expect(grit(starts(put(structuredClone(state), 'ally', 'aflame'), 'ally'), 'ally')).toBe(10)
      expect(value(starts(down(structuredClone(state)), 'ally'), 'ally', 'deathRolled')).toBe(false)
      const next = starts(ends(state), 'hero', [4, 6])
      expect(has(next, 'foe1', 'stopped')).toBe(true)
      const over = ends(next)
      expect(['ally', 'foe1'].map(id => has(over, id, 'stopped'))).toEqual([false, false])
      expect(grit(run(over, 'harm', 'foe1', [], [], 9), 'foe1')).toBe(31)
    })

    it('Nearly Stopped may catch you too', () => {
      const state = take(ignited('idle'), 'nearly-stopped', { targets: ['hero', 'foe1'] })
      expect([left(state), offered(state).includes('move')]).toEqual([[0, 0, 0], false])
      expect(has(ends(starts(ends(state))), 'hero', 'stopped')).toBe(false)
    })

    it('The Slow Hour: Speed 0, one turn every other round, and a Peril on its attacks', () => {
      let state = take(ignited('idle'), 'the-slow-hour', { target: 'foe1' })
      const round = (s: BattleState) => emit(s, 'start-of-round', 'foe1')
      const acts: unknown[] = []
      for (let n = 0; n < 4; n++) {
        state = round(starts(state, 'foe1'))
        acts.push(value(state, 'foe1', 'actions'))
      }
      expect(acts).toEqual([1, 0, 1, 0])
      const mine = starts(round(round(state)), 'foe1')
      expect(offers(engine, mine, space, 'foe1').map(o => o.action)).not.toContain('move')
      expect(refusals(engine, mine, space, 'foe1', combat.turns.foe.needs).find(r => r.action === 'move')?.why).toEqual(['It is slowed to a crawl'])
      // Twice in one round is once too many.
      expect(value(starts(mine, 'foe1'), 'foe1', 'actions')).toBe(0)
      // A foe's Peril is the dodger's Plunder.
      run(state, 'dodge', 'ally', [[19, 20], [1, 4]])
    })

    it('Drowsiness: a d6 at the start of every turn, and a 1 loses that one', () => {
      const state = ends(take(ignited('idle'), 'out-of-step'))
      expect(value(state, 'hero', 'moreTurns')).toBe(2)
      const lost = starts(state, 'hero', [1, 6])
      expect(left(lost)).toEqual([0, 0, 0])
      expect(left(starts(ends(lost), 'hero', [2, 6]))).toEqual([1, 1, 1])
    })
  })
})
