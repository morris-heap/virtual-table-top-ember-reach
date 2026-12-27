// A turn that ends by itself (VTTER-310) and a token's move that uses it (VTTER-307): Emberreach's own turns, read from its
// files, and a made-up GameSet's, which none of the code names.
import { describe, expect, it } from 'vitest'
import { parseSheet } from '../../../../api/src/sheet.ts'
import { sheetMaxima } from '../../../../api/src/sheet-maxima.ts'
import fights from '../../../../data/gamesets/fights.json'
import pocketwarden from '../../../../data/adventures/pocketwarden.json'
import pregens from '../../../../data/pregens.json'
import { spendList } from '../turnOptions.ts'
import { applyFight, buildFight, type Fight, type FightRequest, type FightRules, fightView, loadFightRules, mayMove, moveByGm, moveFighter, type Viewer } from './fight.ts'

const rules = loadFightRules(fights.gameSets.emberreach)
const turn = rules.def.turns![rules.def.characters.table]!
const [action, fast, move] = turn.spend.map((x) => x.value) as [string, string, string]
const GM: Viewer = { id: 'gm', gm: true }
const ANA: Viewer = { id: 'ana', gm: false }
const BEN: Viewer = { id: 'ben', gm: false }
const dice = () => 0.5
const TABLE = { live: { dread: { white: 1, red: 0, blue: 0 } }, bag: { white: 10, red: 5, blue: 2 }, pot: { white: 1, red: 0, blue: 0 }, apartHeld: 0, apartPot: 0 }

const go = (fight: Fight, request: FightRequest, viewer: Viewer = ANA, by = rules) => applyFight(by, fight, request, viewer, dice)
const act = (name: string, target?: string, entity = 'me'): FightRequest => ({ do: 'act', entity, action: name, ...(target ? { target } : {}) })
const skip = (property: string): FightRequest => ({ do: 'skip', property })

/** A character's turn against two foes who can take a beating, on a card that interrupted nobody. */
function fightOf(name = 'Bram Ashguard', { style = 'dice', active = 'me', waiting = [active], bonus = false }: { style?: string; active?: string; waiting?: string[]; bonus?: boolean } = {}): Fight {
  const sheet = parseSheet(pregens.heroes.find((h) => h.name === name)!) as unknown as Record<string, unknown>
  const maxima = sheetMaxima(sheet as never)
  const block = { ...pocketwarden.enemies.find((e) => e.id === 'grubbin'), grit: 500 } as unknown as Record<string, unknown>
  const fight = buildFight(rules, {
    characters: [{ id: 'me', name, owner: 'ana', sheet, maxima, live: { grit: maxima.grit ?? 0, ember: maxima.ember ?? 0 } }],
    foes: [{ id: 'raider', name: 'Raider', count: 2, block }], table: TABLE, setup: { gmStyle: style },
  }, dice)
  fight.state.turn.active = active
  const hand = Object.entries(fight.state.cards!.hands).find(([, h]) => h.members.includes(active))![0]
  fight.state.cards!.plays = [{ hand, card: null, sleeved: false, waiting, bonus, paused: { active: null, uses: {} } }]
  return fight
}
const over = (fight: Fight) => fight.state.turn.active === null && fight.state.cards!.plays.length === 0
const left = (fight: Fight, viewer = ANA) => Object.fromEntries(fightView(rules, fight, viewer).turn!.spends.map((x) => [x.id, x.left]))

describe('a turn in Emberreach', () => {
  it('ends in the same change as the last thing it had is spent, in any order', () => {
    let fight = go(fightOf(), act('attack', 'raider-1'))
    expect(left(fight)).toEqual({ [action]: 0, [fast]: 1, [move]: 1 })
    fight = go(fight, act('use-item'))
    expect(over(fight)).toBe(false)
    expect(over(go(fight, act('move')))).toBe(true)
    expect(over(go(go(go(fightOf(), act('move')), act('use-item')), act('attack', 'raider-1')))).toBe(true)
  })

  it('counts what an action gives back: a Dash is another Move', () => {
    const dashed = go(go(go(fightOf(), act('use-item')), act('move')), act('dash'))
    expect(left(dashed)).toEqual({ [action]: 0, [fast]: 0, [move]: 1 })
    expect(over(go(dashed, act('move')))).toBe(true)
  })

  it('counts a Move nothing can use as spent', () => {
    const stuck = fightOf()
    stuck.state.entities[0]!.conditions.push({ name: 'rooted', carried: {} } as never)
    const moveLeft = fightView(rules, stuck, ANA).turn!.spends.find((x) => x.id === move)
    expect(moveLeft).toMatchObject({ left: 1, usable: false })
    expect(over(go(go(stuck, act('use-item')), act('attack', 'raider-1')))).toBe(true)
  })

  it('lets a player skip what is left, one thing at a time, and nobody else but the GM', () => {
    const fight = go(fightOf(), act('attack', 'raider-1'))
    expect(() => go(fight, skip(move), BEN)).toThrow('That isn\'t yours to do')
    expect(() => go(fight, skip(action))).toThrow('Action is already spent')
    expect(() => go(fight, skip('grit'))).toThrow('no such thing')
    const skipped = go(fight, skip(fast), GM)
    expect(over(skipped)).toBe(false)
    expect(over(go(skipped, skip(move)))).toBe(true)
  })

  it('is never ended by what can be done at any time', () => {
    const fight = go(go(fightOf(), skip(fast)), skip(move))
    const bet = fightView(rules, fight, ANA).can.actions.find((a) => a.anyTime && a.targets === null)!
    expect(go(fight, { do: 'act', entity: 'me', action: bet.action }).state.turn.active).toBe('me')
    // Nor by the GM's hand, however little is left.
    const spent = structuredClone(fight)
    spent.state.entities[0]!.values[action] = 0
    expect(go(spent, { do: 'condition', entity: 'me', condition: 'hidden', on: true }, GM).state.turn.active).toBe('me')
  })

  it('that starts with nothing to spend waits to be passed', () => {
    const down = fightOf()
    down.state.entities[0]!.conditions.push({ name: 'down', carried: {} } as never)
    const view = fightView(rules, down, ANA)
    expect(view.turn!.spends.some((x) => x.usable)).toBe(false)
    expect(view.can.endTurn).toBe(true)
    expect(fightView(rules, fightOf(), ANA).can.endTurn).toBe(false)
    expect(over(go(down, { do: 'endTurn' }))).toBe(true)
  })

  it('stays open for an any-time action that only counts during it, then ends with it', () => {
    const fight = go(go(fightOf('Nim Gale'), skip(fast)), skip(move))
    const archer = fight.state.entities[0]!
    fight.rows.character!.me!.talents = ['ricochet']
    archer.values.ember = 3
    const struck = go(fight, act('attack', 'raider-1'))
    expect(struck.state.turn.active).toBe('me')
    expect(fightView(rules, struck, ANA).can.endTurn).toBe(true)
    expect(over(go(struck, act('ricochet', 'raider-2')))).toBe(true)
    expect(over(go(struck, { do: 'endTurn' }))).toBe(true)
  })

  it('waits for the roll it asked for, then ends with it', () => {
    const fight = fightOf(undefined, { style: 'storyteller', active: 'raider-1', waiting: ['raider-1'] })
    const asked = go(fight, act('foe-attack', 'me', 'raider-1'), GM)
    expect(asked.pending?.kind).toBe('roll')
    expect(asked.state.turn.active).toBe('raider-1')
    // A foe's Move isn't waited for: the GM moves its token freely.
    expect(over(go(asked, { do: 'roll' }))).toBe(true)
  })

  it('keeps the card for whoever still has a turn or a bonus action on it', () => {
    const attack = act('foe-attack', 'me', 'raider-1')
    const more = go(fightOf(undefined, { active: 'raider-1', waiting: ['raider-1', 'raider-2'] }), attack, GM)
    expect(more.state.turn.active).toBeNull()
    expect(fightView(rules, more, GM).can.begin).toEqual(['raider-2'])
    const bonus = go(fightOf(undefined, { active: 'raider-1', bonus: true }), attack, GM)
    expect(fightView(rules, bonus, GM).can).toMatchObject({ finish: true, bonus: ['raider-1', 'raider-2'] })
    // The bonus action ends itself, and the card with it.
    const taken = go(go(bonus, { do: 'bonus', entity: 'raider-2' }, GM), act('foe-attack', 'me', 'raider-2'), GM)
    expect(over(taken)).toBe(true)
  })

  it('goes back to the turn it interrupted', () => {
    const fight = fightOf()
    fight.state.cards!.plays = [
      { ...fight.state.cards!.plays[0]!, hand: Object.entries(fight.state.cards!.hands).find(([, h]) => h.members.includes('raider-1'))![0], waiting: ['raider-1'] },
      { ...fight.state.cards!.plays[0]!, paused: { active: 'raider-1', uses: {} } },
    ]
    const done = [skip(action), skip(fast), skip(move)].reduce((f, r) => go(f, r), fight)
    expect(done.state.turn.active).toBe('raider-1')
    expect(done.state.cards!.plays).toHaveLength(1)
  })

  it('tells only whoever may take it what is left, and what each action costs', () => {
    const fight = fightOf()
    expect(fightView(rules, fight, BEN).turn).toBeNull()
    expect(fightView(rules, fight, GM).turn).toMatchObject({ entity: 'me', move: turn.move })
    const find = (name: string) => fightView(rules, fight, ANA).can.actions.find((a) => a.action === name)
    expect(find('attack')).toMatchObject({ cost: 'Action', spends: [action] })
    expect(find('taunt')).toMatchObject({ cost: 'Action, 1 Ember', spends: [action], about: expect.stringContaining('Peril') })
    expect(find('bulwark')).toMatchObject({ cost: 'Reaction' })
    expect(find('bulwark')).not.toHaveProperty('spends')
    expect(find('test')).not.toHaveProperty('cost')
  })
})

describe('everything a turn can do in Emberreach (VTTER-354)', () => {
  const listed = (fight: Fight, viewer = ANA) => {
    const view = fightView(rules, fight, viewer)
    return view.turn!.spends.flatMap((s) => spendList(view, s.id, false).groups.flatMap((g) => g.options.map((o) => ({ spend: s.id, group: g.title, ...o }))))
  }

  it('lists what each thing left can go on, under the GameSet\'s headings, those that need a target included', () => {
    const lines = listed(fightOf())
    const find = (label: RegExp) => lines.find((l) => label.test(l.label))
    expect(find(/^Attack/)).toMatchObject({ spend: action, group: turn.groups![0]!.label, about: expect.stringMatching(/^Roll .+, deal /) })
    expect(find(/^Taunt/)).toMatchObject({ spend: action, group: 'Talents', cost: '1 Ember' })
    expect(find(/^Use item/)).toMatchObject({ spend: fast, byTable: true })
    expect(find(/^Move/)).toMatchObject({ spend: move })
    expect(lines.every((l) => l.about), JSON.stringify(lines.filter((l) => !l.about))).toBe(true)
  })

  it('says why something can\'t be done now, in the GameSet\'s words', () => {
    const fight = fightOf()
    expect(listed(fight).find((l) => l.label === 'Stand up')).toMatchObject({ why: 'You aren\'t Prone' })
    fight.state.entities[0]!.conditions.push({ name: 'prone', carried: {} } as never)
    expect(listed(fight).find((l) => l.label === 'Stand up')).not.toHaveProperty('why')
    expect(listed(fight).find((l) => l.label === 'Move')).toMatchObject({ why: 'You are Grabbed or Prone' })
    // What the turn has spent already isn't a reason: that thing's own bar says so.
    expect(fightView(rules, go(fight, act('attack', 'raider-1')), ANA).can.blocked!.flatMap((b) => b.spends)).not.toContain(action)
  })

  it('leaves out what isn\'t theirs, and what is held back by something the GameSet has no words for', () => {
    const lines = listed(fightOf('Bram Ashguard')).map((l) => l.label)
    for (const theirs of ['Foe attack', 'Ember bolt', 'Tripline', 'Seal the breach']) expect(lines).not.toContain(theirs)
    // A test that names a foe's trait is never one of them.
    for (const { needs = [] } of Object.values(rules.def.turns!)) for (const { when } of needs) expect(when).not.toMatch(/target\.(?!side)|hidden(?!\))/)
  })

  it('goes only to whoever may take the turn', () => {
    expect(fightView(rules, fightOf(), ANA).can.blocked!.length).toBeGreaterThan(0)
    expect(fightView(rules, fightOf(), GM).can.blocked!.length).toBeGreaterThan(0)
    const other = fightView(rules, fightOf(), BEN)
    expect(other.can).not.toHaveProperty('blocked')
    expect(other.can.actions.filter((a) => a.entity === 'me')).toEqual([])
    const foes = fightView(rules, fightOf(undefined, { active: 'raider-1' }), ANA)
    expect(foes.turn).toBeNull()
    expect(foes.can).not.toHaveProperty('blocked')
  })
})

describe('a foe\'s turn in Emberreach (VTTER-354)', () => {
  const foe = (more = {}) => fightOf(undefined, { active: 'raider-1', waiting: ['raider-1', 'raider-2'], ...more })

  it('shows the GM its Action, Fast action and Move, and ends with its Action alone', () => {
    expect(left(foe(), GM)).toEqual({ actions: 1, fast: 1, moves: 1 })
    const quick = go(foe(), act('quick-thing', undefined, 'raider-1'), GM)
    expect(left(quick, GM)).toEqual({ actions: 1, fast: 0, moves: 1 })
    expect(go(quick, act('foe-attack', 'me', 'raider-1'), GM).state.turn.active).toBeNull()
  })

  it('uses its Move when the GM moves it, never refuses the GM, and tells the players nothing', () => {
    const fight = foe()
    const moved = moveByGm(rules, fight, 'raider-1', GM, dice)
    expect(left(moved, GM)).toEqual({ actions: 1, fast: 1, moves: 0 })
    expect(fightView(rules, moved, ANA).log).toEqual(fightView(rules, fight, ANA).log)
    expect(moveByGm(rules, moved, 'raider-1', GM, dice)).toBe(moved)
    // Another's turn, or a player's character, costs nothing.
    expect(moveByGm(rules, fight, 'raider-2', GM, dice)).toBe(fight)
    const anas = fightOf()
    expect(moveByGm(rules, anas, 'me', GM, dice)).toBe(anas)
    // The GM's own character pays, as a player's does.
    const own: Fight = { ...anas, owners: { me: GM.id } }
    expect(left(moveByGm(rules, own, 'me', GM, dice), GM)[move]).toBe(0)
  })

  it('leaves one held fast where its Move was', () => {
    const stuck = foe()
    stuck.state.entities.find((e) => e.id === 'raider-1')!.conditions.push({ name: 'rooted', carried: {} } as never)
    expect(moveByGm(rules, stuck, 'raider-1', GM, dice)).toBe(stuck)
  })
})

describe('moving a token in Emberreach', () => {
  const step = (fight: Fight, viewer = ANA) => moveFighter(rules, fight, 'me', viewer, dice)

  it('uses the Move, and says nothing more is to be done by hand', () => {
    const moved = step(fightOf())
    expect(left(moved)[move]).toBe(0)
    const lines = moved.state.log.slice(-3)
    expect(lines).toContainEqual(expect.objectContaining({ kind: 'action', action: turn.move }))
    expect(moved.state.log.some((l) => l.kind === 'note' && /Speed/.test(l.text))).toBe(false)
    expect(() => step(moved)).toThrow('You have no Move left this turn')
    expect(mayMove(rules, moved, 'me')).toBe(false)
    // A Dash gives another.
    expect(left(step(go(moved, act('dash'))))[move]).toBe(0)
  })

  it('is refused on another\'s turn, by another\'s player, and under a condition that stops it', () => {
    expect(() => step(fightOf(undefined, { active: 'raider-1' }))).toThrow('You can move on your turn')
    expect(() => step(fightOf(), BEN)).toThrow('That isn\'t yours to do')
    const stuck = fightOf()
    stuck.state.entities[0]!.conditions.push({ name: 'rooted', carried: {} } as never)
    expect(() => step(stuck)).toThrow('You can\'t move now')
  })

  it('ends the turn when it was the last of it', () => {
    expect(over(step(go(go(fightOf(), act('attack', 'raider-1')), skip(fast))))).toBe(true)
  })
})

describe('a made-up GameSet', () => {
  // A crew that spends steam and takes a stroll. Its drones say nothing of turns.
  const entity = (more: object) => ({
    object: 'entity', removedWhen: 'hp <= 0', rows: { blank: {} },
    properties: { side: { type: 'string', live: true }, hp: { type: 'int', min: 0, default: 5 }, leader: { type: 'string', default: '', live: true }, dice: { type: 'pool', default: [], live: true }, ...more },
  })
  const version = {
    gameSet: 'sparkyard', version: '1.0.0', notes: [{ text: 'Made up.' }], playedFrom: ['scenario'], gm: 'required', sides: { fixed: ['crew', 'drones'] },
    turnOrder: 'card-hands', movement: 'hex', dice: 'server', properties: {},
    tables: { hand: entity({ steam: { type: 'int', min: 0, default: 2, live: true }, coal: { type: 'int', min: 0, default: 3, live: true } }), drone: entity({}) },
    actionEconomy: {
      turnOrder: 'card-hands', pool: { property: 'dice', clears: 'end-of-turn' },
      cards: { deck: { ranks: ['1', '2', '3', '4'], suits: ['bolts', 'cogs'], jokers: 0 }, draw: { check: 'ready', base: 1, gain: [], max: 1 }, sleeves: 0, openSides: ['crew'], sharedSides: ['drones'], bonusTrait: 'x', hands: [], follower: 'leader' },
    },
    diceChecks: { ready: { type: 'add-and-beat', dice: 'd20', add: '0', against: 1 } }, effects: {}, conditions: {},
    actions: {
      jab: { grantedBy: 'basic', when: 'target.side != side', cost: { pay: { steam: 2, coal: 1 } }, steps: [{ do: 'add', property: 'hp', target: 'target', value: -1 }] },
      stroll: { grantedBy: 'basic', cost: { pay: { steam: 1 } }, steps: [{ do: 'note', text: 'Go where you like.' }] },
    },
  }
  const combat = {
    sides: ['crew', 'drones'], characters: { table: 'hand', row: 'blank', fields: {} }, foes: { table: 'drone', fields: {} },
    mirror: [], table: [], setup: [], byHand: [], show: {}, labels: { suits: {}, joker: '', extraTurn: '', draw: '', won: {} },
  }
  const turns = { hand: { spend: [{ value: 'steam', label: 'Head of steam' }], move: 'stroll' } }
  const start = (more: object, active = 'me') => {
    const own: FightRules = loadFightRules({ combat: { ...combat, ...more }, version })
    const fight = buildFight(own, {
      characters: [{ id: 'me', name: 'Pip', owner: 'ana', sheet: {}, maxima: {}, live: {} }], foes: [{ id: 'd', name: 'Drone', count: 1, block: {} }],
      table: { live: {}, bag: {}, pot: {}, apartHeld: 0, apartPot: 0 }, setup: {},
    }, dice)
    fight.state.turn.active = active
    fight.state.cards!.plays = [{ hand: Object.keys(fight.state.cards!.hands)[0]!, card: null, sleeved: false, waiting: [active], bonus: false, paused: { active: null, uses: {} } }]
    return { own, fight }
  }

  it('spends its own things, and its own action moves a token', () => {
    const { own, fight } = start({ turns })
    expect(fightView(own, fight, ANA).can.actions.map((a) => a.cost)).toEqual(['2 × Head of steam, 1 Coal', 'Head of steam'])
    const once = moveFighter(own, fight, 'me', ANA, dice)
    expect(once.state.turn.active).toBe('me')
    // One left, which only a stroll can use.
    expect(fightView(own, once, ANA).turn!.spends).toEqual([{ id: 'steam', label: 'Head of steam', left: 1, usable: true }])
    expect(over(moveFighter(own, once, 'me', ANA, dice))).toBe(true)
    expect(over(go(fight, act('jab', 'd'), ANA, own))).toBe(true)
  })

  it('lists what its own things go on, with its own headings and reasons', () => {
    const { own, fight } = start({
      turns: { hand: { spend: [{ value: 'steam', label: 'Head of steam' }, { value: 'coal', label: 'Shovel', extra: true }], move: 'stroll', groups: [{ label: 'Out and about', from: 'basic' }], needs: [] } },
      labels: { ...combat.labels, actions: { jab: { about: 'Poke it.', cost: 'your dignity' } } },
    })
    const view = fightView(own, fight, ANA)
    expect(spendList(view, 'steam', false).groups).toEqual([{ title: 'Out and about', strikes: false, options: [
      expect.objectContaining({ label: 'Jab', about: 'Poke it.', cost: '2 × Head of steam, 1 Coal, your dignity'.replace('1 Coal', 'Shovel') }),
      expect.objectContaining({ label: 'Stroll', about: 'Go where you like.', byTable: true }),
    ] }])
    // With one steam a Jab is short of it, which its bar says. Coal is extra, so the turn doesn't wait for it.
    const once = go(fight, act('stroll'), ANA, own)
    expect(fightView(own, once, ANA).can.blocked).toEqual([])
    expect(over(go(once, act('stroll'), ANA, own))).toBe(true)
  })

  it('that says nothing of turns ends them by hand, and a token moves for nothing', () => {
    const { own, fight } = start({})
    expect(fightView(own, fight, ANA)).toMatchObject({ turn: null, can: { endTurn: true } })
    const spent = go(fight, act('jab', 'd'), ANA, own)
    expect(spent.state.turn.active).toBe('me')
    expect(() => go(spent, skip('steam'), ANA, own)).toThrow('no such thing')
    expect(moveFighter(own, fight, 'me', ANA, dice)).toBe(fight)
    // The card is still finished by hand too.
    expect(go(spent, { do: 'endTurn' }, ANA, own).state.cards!.plays).toHaveLength(1)
  })
})
