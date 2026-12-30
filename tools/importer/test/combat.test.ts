// The check of a GameSet's combat.json (VTTER-36): a made-up GameSet, and every shipped one that has fights.
import { describe, expect, it } from 'vitest'
import fights from '../../../data/gamesets/fights.json' with { type: 'json' }
import shipped from '../../../data/gamesets/shipped.json' with { type: 'json' }
import { checkCombat } from '../src/gameset/combat.ts'

/** A made-up GameSet's version and combat file: two Sides, a crew and some drones. */
function madeUp() {
  const version = {
    sides: { fixed: ['crew', 'drones'] },
    properties: { alarm: { type: 'int', default: 0 }, mode: { type: 'string', options: ['calm', 'loud'], default: 'calm' } },
    conditions: { dazed: {} },
    actions: { rally: {}, scuttle: {} },
    actionEconomy: { cards: { deck: { ranks: ['1', '2', 'C'], suits: ['stars'] } } },
    tables: {
      crew: { object: 'entity', properties: { hull: { type: 'int' }, maxHull: { type: 'int' }, nerve: { type: 'int' }, broken: { type: 'boolean' } }, rows: { blank: {} } },
      drone: { object: 'entity', properties: { hull: { type: 'int' }, armour: { type: 'int' } }, rows: {} },
    },
  }
  const combat = {
    sides: ['crew', 'drones'],
    characters: { table: 'crew', row: 'blank', fields: { nerve: { sheet: 'stats.nerve', default: 0 }, maxHull: { max: 'hull' } } },
    foes: { table: 'drone', fields: { armour: { field: 'armour' }, hull: { field: 'hull' } } },
    mirror: [{ live: 'hull', value: 'hull' }, { live: 'dazed', condition: 'dazed' }, { live: 'gone', when: 'broken', set: 'wrecked' }],
    table: [{ live: 'alarm', game: 'alarm' }],
    setup: [{ game: 'mode', label: 'Mode', options: { calm: 'Calm', loud: 'Loud' } }],
    byHand: [{ game: 'alarm', label: 'Alarm' }],
    targetRolls: { game: 'mode', is: 'calm', label: 'Brace' },
    show: { crew: [{ value: 'hull', of: 'maxHull', label: 'Hull' }], drone: [{ value: 'armour', label: 'Armour', gmOnly: true }] },
    labels: { suits: { stars: '*' }, cards: { name: '{rank} in {suit}', ranks: { C: 'Captain' }, suits: { stars: { name: 'Stars', ink: '#334455' } } }, dice: { hot: { name: 'Hot', body: '#aa2200', number: '#ffffff' } }, joker: 'Wild', extraTurn: 'Overdrive', draw: 'Deal me in', won: { crew: 'The crew win', drones: 'The drones win' } },
  }
  return { version, combat, live: { character: ['hull', 'dazed', 'gone'], table: ['alarm'] } }
}

type Made = ReturnType<typeof madeUp>
const problems = (change: (g: Made) => void = () => {}) => {
  const g = madeUp()
  change(g)
  const found: string[] = []
  checkCombat(g.combat, { version: g.version, live: g.live }, (at, message) => found.push(`${at}: ${message}`))
  return found
}

describe('checkCombat', () => {
  it('takes either word for when newcomers act, and no other (VTTER-353)', () => {
    for (const arrivals of ['next-round', 'this-round']) expect(problems((g) => { Object.assign(g.combat, { arrivals }) })).toEqual([])
    expect(problems((g) => { Object.assign(g.combat, { arrivals: 'soon' }) })).toEqual(['arrivals: is one of next-round, this-round'])
  })

  it('checks what a fight does by itself, and that a GameSet has the cards for it (VTTER-360)', () => {
    const with_ = (byItself: unknown, more: (g: Made) => void = () => {}) => problems((g) => { Object.assign(g.combat, { byItself }); more(g) })
    const cards = (g: Made) => { Object.assign(g.version, { turnOrder: 'card-hands' }) }
    expect(with_({ end: true })).toEqual([])
    expect(with_({ rounds: true, turns: true, end: false, draws: { drones: 'always', crew: 'choice' } }, cards)).toEqual([])
    expect(with_({ rounds: 'yes', draws: { ghosts: 'always', crew: 'maybe' }, tea: true }, cards)).toEqual([
      expect.stringContaining('tea'), 'byItself.rounds: is true or false', 'byItself.draws: no Side "ghosts"', 'byItself.draws.crew: is one of always, choice',
    ])
    expect(with_({ rounds: true }, (g) => { Object.assign(g.version, { turnOrder: 'sides' }) })).toEqual(['byItself: rounds, turns and draws need the card-hands turn order'])
  })

  it('passes a made-up GameSet', () => {
    expect(problems()).toEqual([])
  })

  it.each<[string, (g: Made) => void, RegExp]>([
    ['Sides other than the version\'s', (g) => { g.combat.sides = ['drones', 'crew'] }, /^sides/],
    ['a base row the table hasn\'t got', (g) => { g.combat.characters.row = 'nobody' }, /characters\.row/],
    ['a field for a property the table hasn\'t got', (g) => { Object.assign(g.combat.foes.fields, { speed: { field: 'speed' } }) }, /no property of drone/],
    ['a field read from two places', (g) => { Object.assign(g.combat.characters.fields, { nerve: { sheet: 'a', max: 'b' } }) }, /one of sheet, field or max/],
    ['a live property the character hasn\'t got', (g) => { g.combat.mirror[0]!.live = 'shields' }, /no live property of a character/],
    ['a condition the version hasn\'t got', (g) => { g.combat.mirror[1] = { live: 'dazed', condition: 'stunned' } }, /no condition/],
    ['a table value for a game property it hasn\'t got', (g) => { g.combat.table[0]!.game = 'heat' }, /no game property/],
    ['a setup option the property can\'t take', (g) => { Object.assign(g.combat.setup[0]!.options, { silent: 'Silent' }) }, /options\.silent/],
    ['an unknown key', (g) => { Object.assign(g.combat, { extra: 1 }) }, /unknown key "extra"/],
    ['a card name with no suit in it', (g) => { g.combat.labels.cards.name = '{rank}' }, /labels\.cards\.name/],
    ['a name for a rank the deck hasn\'t got', (g) => { Object.assign(g.combat.labels.cards.ranks, { Z: 'Zed' }) }, /no rank "Z"/],
    ['a suit of the deck with no name', (g) => { g.combat.labels.cards.suits = {} as typeof g.combat.labels.cards.suits }, /cards\.suits\.stars: is missing/],
    ['dice in no colour', (g) => { g.combat.labels.dice.hot.body = 'red' }, /labels\.dice\.hot\.body: is a colour/],
    ['a look for dice with no name', (g) => { g.combat.labels.dice.hot.name = '' }, /labels\.dice\.hot\.name/],
    ['an ink that is no colour', (g) => { g.combat.labels.cards.suits.stars.ink = 'red' }, /#rrggbb/],
    ['something used once that nothing flags', (g) => { Object.assign(g.combat, { once: { crewAllIn: 'alarm' } }) }, /once\.crewAllIn: is a boolean/],
    ['something used once that the live table doesn\'t know', (g) => { Object.assign(g.combat, { once: { feast: 'spent' } }) }, /unknown key "feast"/],
    ['a GM action the version hasn\'t got', (g) => { Object.assign(g.combat, { gmActions: ['rally', 'flee'] }) }, /no action "flee"/],
    ['no words for a Side winning', (g) => { g.combat.labels.won = { crew: 'The crew win' } as typeof g.combat.labels.won }, /labels\.won\.drones/],
  ])('refuses %s', (_name, change, found) => {
    expect(problems(change).join('\n')).toMatch(found)
  })

  /** Someone from the stat blocks who follows one of the crew. */
  const withAllies = (over: object = {}) => (g: Made) => {
    Object.assign(g.version.actionEconomy.cards, { follower: 'boss' })
    Object.assign(g.version.tables.crew.properties, { boss: { type: 'string' } })
    Object.assign(g.combat, { allies: { row: 'blank', leader: 'boss', set: { broken: false }, fields: { hull: { field: 'hull' }, nerve: { field: 'will', or: ['grip'], less: 3 } }, ...over } })
  }
  it('takes allies made from a stat block', () => {
    expect(problems(withAllies())).toEqual([])
  })
  it.each<[string, object, RegExp]>([
    ['a base row the table hasn\'t got', { row: 'nobody' }, /allies\.row/], ['a leader the cards don\'t follow', { leader: 'nerve' }, /allies\.leader/],
    ['a value the table hasn\'t got', { set: { luck: 1 } }, /allies\.set\.luck/], ['a field the table hasn\'t got', { fields: { luck: { field: 'luck' } } }, /no property of crew/],
    ['a number to take off that is none', { fields: { nerve: { field: 'will', less: 'three' } } }, /less/],
  ])('refuses allies with %s', (_name, over, found) => {
    expect(problems(withAllies(over)).join('\n')).toMatch(found)
  })

  it('takes what can be used once an adventure and the actions that are the GM\'s alone', () => {
    expect(problems((g) => {
      Object.assign(g.version.properties, { rallied: { type: 'boolean', default: false } })
      Object.assign(g.combat, { once: { crewAllIn: 'rallied' }, gmActions: ['rally'] })
    })).toEqual([])
  })

  /** Attacks from the sheet, a value to put right and a practice roll, each as this made-up GameSet has them. */
  const withAttacks = (g: Made) => {
    Object.assign(g.version.tables, { tools: { properties: { die: { type: 'dice' }, aimMore: { type: 'int' }, hurtMore: { type: 'int' } }, rows: { fist: {}, glove: {}, wrench: {} } } })
    Object.assign(g.version.tables.crew.properties, { tool: { type: 'reference', table: 'tools' }, kit: { type: 'table', table: 'tools' } })
    const attacks = {
      sheet: 'moves', name: 'what', lines: 'kit', held: 'tool', action: 'rally', match: [{ id: 'wrench' }], skip: 'song', default: 'fist',
      swap: [{ row: 'fist', when: 'nerve > 2', to: 'glove' }],
      hit: { column: 'aim', label: 'Aim', rules: 'nerve', die: 'd10', into: 'aimMore' },
      deals: { column: 'hurt', label: 'Harm', rules: 'nerve', dice: ['die'], into: 'hurtMore', extra: 'broken' },
    }
    const practice = {
      action: 'scuttle', dummy: { hull: 9 }, target: { value: 'armour', label: 'Armour', default: 3, min: 1, max: 9 },
      amounts: [{ value: 'nerve', label: 'Nerve', max: 2 }], choices: [{ label: 'Push', options: [{ label: 'No', set: {} }, { label: 'Yes', set: { broken: true } }] }],
    }
    Object.assign(g.combat.characters, { attacks })
    Object.assign(g.combat, { practice, correct: { drone: [{ value: 'hull', of: 'armour', label: 'Hull' }] } })
    return { attacks, practice }
  }

  it('takes attacks from the sheet, values to put right and a practice roll', () => {
    expect(problems((g) => { withAttacks(g) })).toEqual([])
  })

  it.each<[string, (a: ReturnType<typeof withAttacks>, g: Made) => void, RegExp]>([
    ['a row to start from that isn\'t there', ({ attacks }) => { attacks.default = 'spoon' }, /attacks\.default: "spoon" is no row/],
    ['a swap to a row that isn\'t there', ({ attacks }) => { attacks.swap[0]!.to = 'spoon' }, /swap\.0\.to: "spoon" is no row/],
    ['a swap whose formula names nothing', ({ attacks }) => { attacks.swap[0]!.when = 'luck > 2' }, /swap\.0\.when/],
    ['a To hit of several dice', ({ attacks }) => { attacks.hit.die = '2d10' }, /hit\.die: is one die/],
    ['a number that goes nowhere', ({ attacks }) => { attacks.deals.into = 'ouch' }, /deals\.into/],
    ['an action the version hasn\'t got', ({ attacks }) => { attacks.action = 'flee' }, /no action "flee"/],
    ['a value for an unknown attack that its rows haven\'t got', ({ attacks }) => { Object.assign(attacks, { unmatched: { luck: 1 } }) }, /unmatched\.luck/],
    ['a practice target the foe hasn\'t got', ({ practice }) => { practice.target.value = 'luck' }, /practice\.target\.value/],
    ['a Game value the version hasn\'t got', ({ practice }) => { Object.assign(practice, { game: { luck: 1 } }) }, /practice\.game\.luck/],
    ['a made-up foe with a value it can\'t have', ({ practice }) => { Object.assign(practice.dummy, { luck: 1 }) }, /practice\.dummy\.luck/],
    ['a value to put right that isn\'t there', (_, g) => { Object.assign(g.combat, { correct: { drone: [{ value: 'luck', of: 'hull', label: 'Luck' }] } }) }, /correct/],
  ])('refuses %s', (_name, change, found) => {
    expect(problems((g) => change(withAttacks(g), g)).join('\n')).toMatch(found)
  })

  /** How far actions go (VTTER-240), against the ranges of this made-up GameSet's own map. */
  const withAims = (g: Made) => {
    const options = ['close', 'long', 'nobody-knows']
    Object.assign(g.version, { map: { pieces: { ranges: [{ id: 'close', label: 'Close', max: 1 }, { id: 'long', label: 'Long', max: 4 }] } } })
    Object.assign(g.version.tables, { tools: { properties: { goes: { type: 'string', options } }, rows: { hook: {} } } })
    Object.assign(g.version.tables.crew.properties, {
      tool: { type: 'reference', table: 'tools' }, reach: { type: 'formula', value: "if(broken, 'close', tool.goes)" },
    })
    Object.assign(g.version.tables.drone.properties, { sting: { type: 'string', options } })
    Object.assign(g.version.actions, { flood: { many: {} } })
    const aims = { unknown: 'nobody-knows', actions: { rally: { reach: 'reach' }, scuttle: { reach: 'sting' }, flood: { reach: "'long'", shape: 'burst', size: 1 } } as Record<string, object> }
    Object.assign(g.combat, { aims })
    const sting = { field: 'sting', match: [{ id: 'long', examples: 'dart' }], default: 'close' }
    Object.assign(g.combat.foes.fields, { sting })
    return { aims, sting }
  }

  it('takes how far each action goes, by the map\'s own ranges', () => {
    expect(problems((g) => { withAims(g) })).toEqual([])
    expect(problems((g) => { withAims(g).aims.actions.scuttle = { reach: "'long'", shape: 'strip', size: 2, stays: { does: 'slows', only: 'foes', rounds: 2 } } })).toEqual([])
  })

  it.each<[string, (a: ReturnType<typeof withAims>, g: Made) => void, RegExp]>([
    ['a range the map hasn\'t got', ({ aims }) => { aims.actions.rally = { reach: "'orbit'" } }, /rally\.reach: "orbit" is no range/],
    ['a range only one branch gives', ({ aims }) => { aims.actions.rally = { reach: "if(broken, 'close', 'orbit')" } }, /"orbit" is no range/],
    ['a property that can hold something else', (_, g) => { Object.assign(g.version.tables, { tools: { properties: { goes: { type: 'string', options: ['close', 'orbit'] } }, rows: { hook: {} } } }) }, /"orbit" is no range/],
    ['a word for not knowing that isn\'t said', ({ aims }) => { delete (aims as { unknown?: string }).unknown }, /"nobody-knows" is no range/],
    ['a property that could hold anything', (_, g) => { Object.assign(g.version.tables.drone.properties, { sting: { type: 'string' } }) }, /lists its options/],
    ['a reach that is a number', ({ aims }) => { aims.actions.rally = { reach: 'nerve + 1' } }, /gives a range by its id/],
    ['a reach nobody has', ({ aims }) => { aims.actions.rally = { reach: 'luck' } }, /reads what neither crew nor drone has/],
    ['a reach that is no formula', ({ aims }) => { aims.actions.rally = { reach: 'if(' } }, /rally\.reach/],
    ['an action the version hasn\'t got', ({ aims }) => { aims.actions.flee = {} }, /no action "flee"/],
    ['an unknown shape', ({ aims }) => { aims.actions.flood = { reach: "'long'", shape: 'blob' } }, /shape: is one of/],
    ['a burst with no size', ({ aims }) => { aims.actions.flood = { reach: "'long'", shape: 'burst' } }, /size: is a burst's size/],
    ['a cone with no angle', ({ aims }) => { aims.actions.flood = { reach: "'long'", shape: 'cone' } }, /angle: is how many degrees/],
    ['a cone too narrow to hold a hex', ({ aims }) => { aims.actions.flood = { reach: "'long'", shape: 'cone', angle: 20 } }, /from 60 to 180/],
    ['a cone with no length', ({ aims }) => { aims.actions.flood = { shape: 'cone', angle: 60 } }, /how far the cone runs/],
    ['a line with no length', ({ aims }) => { aims.actions.flood = { shape: 'line' } }, /how far the line runs/],
    ['an area for an action with one target', ({ aims }) => { aims.actions.rally = { reach: 'reach', shape: 'around' } }, /many targets/],
    ['a wall with nothing it does', ({ aims }) => { aims.actions.scuttle = { reach: "'long'", shape: 'strip', size: 1 } }, /stays: is what a strip does/],
    ['a wall with no length', ({ aims }) => { aims.actions.scuttle = { reach: "'long'", shape: 'strip', stays: { does: 'blocks' } } }, /size: .*a strip's length/],
    ['a wall that may start anywhere', ({ aims }) => { aims.actions.scuttle = { shape: 'strip', size: 1, stays: { does: 'blocks' } } }, /how far off it may start/],
    ['a wall that does something unknown', ({ aims }) => { aims.actions.scuttle = { reach: "'long'", shape: 'strip', size: 1, stays: { does: 'hums' } } }, /stays\.does: is one of/],
    ['a wall that stays no time', ({ aims }) => { aims.actions.scuttle = { reach: "'long'", shape: 'strip', size: 1, stays: { does: 'slows', rounds: 0 } } }, /stays\.rounds: is a whole number from 1/],
    ['a wall against no one we know', ({ aims }) => { aims.actions.scuttle = { reach: "'long'", shape: 'strip', size: 1, stays: { does: 'slows', only: 'friends' } } }, /stays\.only/],
    ['a wall aimed at many', ({ aims }) => { aims.actions.flood = { reach: "'long'", shape: 'strip', size: 1, stays: { does: 'slows' } } }, /aimed at nobody/],
    ['a cone that stays', ({ aims }) => { aims.actions.flood = { reach: "'long'", shape: 'cone', angle: 60, stays: { does: 'slows' } } }, /only a strip's/],
    ['a match on no option of the property', ({ sting }) => { sting.match = [{ id: 'orbit', examples: 'dart' }] }, /match: "orbit" is no option/],
    ['a default that is no option of the property', ({ sting }) => { sting.default = 'orbit' }, /default: "orbit" is no option/],
  ])('refuses %s', (_name, change, found) => {
    expect(problems((g) => change(withAims(g), g)).join('\n')).toMatch(found)
  })

  /** What a turn has to spend (VTTER-310, VTTER-307). */
  const withTurns = (g: Made) => {
    Object.assign(g.version.actions, { drift: { cost: { pay: { nerve: 1 } } }, echo: { timing: 'any-time' }, snipe: { when: 'target.hull > 0' } })
    const crew = { spend: [{ value: 'nerve', label: 'Nerve' }], also: [{ value: 'hull', label: 'Hull' }], waitFor: ['echo'], move: 'drift', stride: 'hull', passes: 'broken', unlock: 'drift', beside: { label: 'Push it', value: 'nerve', options: [{ action: 'echo', label: 'Echo', is: 'loud' }] } }
    const turns: Record<string, object> = { crew, drone: { spend: [{ value: 'hull', label: 'Hull' }] } }
    Object.assign(g.combat, { turns })
    return { turns, crew }
  }

  it('takes what a turn spends', () => {
    expect(problems((g) => { withTurns(g) })).toEqual([])
  })

  /** The list of what it can go on (VTTER-354). */
  const withList = (g: Made) => {
    const { crew } = withTurns(g)
    Object.assign(g.version.actions, { hum: { grantedBy: 'basic', traits: ['loud'], when: 'nerve > 0 and target.hull > 0' } })
    const list = Object.assign(crew, {
      spend: [{ value: 'nerve', label: 'Nerve' }, { value: 'hull', label: 'Hull', extra: true as unknown }], also: [],
      groups: [{ label: 'Loud', from: 'basic', trait: 'loud' }, { label: 'The rest' }] as { label: string; from?: string }[], needs: [{ when: 'nerve>0', why: 'You have no nerve' }],
    })
    const actions: Record<string, object> = { hum: { about: 'Hum a tune.', cost: 'some dignity' } }
    Object.assign(g.combat.labels, { actions })
    return { list, actions }
  }

  it('takes headings, reasons and words for the list of what it can go on', () => {
    expect(problems((g) => { withList(g) })).toEqual([])
  })

  it.each<[string, (l: ReturnType<typeof withList>) => void, RegExp]>([
    ['a turn that waits for nothing', ({ list }) => { Object.assign(list.spend[0]!, { extra: true }) }, /can't all be extra/],
    ['an extra that is no yes or no', ({ list }) => { Object.assign(list.spend[1]!, { extra: 'yes' }) }, /extra: is true or false/],
    ['a heading over nothing', ({ list }) => { list.groups[0]!.from = 'wizardry' }, /groups\.0: fits no action/],
    ['a reason for what no action asks', ({ list }) => { list.needs[0]!.when = 'nerve > 9' }, /no action asks "nerve > 9"/],
    ['a reason with no words', ({ list }) => { list.needs[0]!.why = '' }, /needs\.0\.why/],
    ['words for an action the version hasn\'t got', ({ actions }) => { actions.flee = { about: 'Run.' } }, /labels\.actions\.flee/],
  ])('refuses %s', (_name, change, found) => {
    expect(problems((g) => change(withList(g))).join('\n')).toMatch(found)
  })

  it('takes what everyone must agree to (VTTER-374)', () => {
    expect(problems((g) => {
      Object.assign(g.combat, { agree: { rally: { ask: '{who} asks', yes: 'Yes', no: 'No' } } })
    })).toEqual([])
    const wrong = (agree: object, more: object = {}) => problems((g) => { Object.assign(g.combat, { agree, ...more }) }).join('\n')
    expect(wrong({ flee: { ask: 'a', yes: 'b', no: 'c' } })).toMatch(/agree\.flee: no action "flee"/)
    expect(wrong({ rally: { ask: 'a', yes: 'b' } })).toMatch(/agree\.rally\.no/)
    expect(wrong({ rally: { ask: 'a', yes: 'b', no: 'c' } }, { gmActions: ['rally'] })).toMatch(/only the GM's/)
  })

  it.each<[string, (t: ReturnType<typeof withTurns>) => void, RegExp]>([
    ['a table the version hasn\'t got', ({ turns }) => { turns.ghost = { spend: [{ value: 'hull', label: 'Hull' }] } }, /turns\.ghost: "ghost" is no Entity table/],
    ['a value the table hasn\'t got', ({ crew }) => { crew.spend[0]!.value = 'luck' }, /spend\.0\.value/],
    ['a value with no label', ({ crew }) => { crew.spend[0]!.label = '' }, /spend\.0\.label/],
    ['nothing to spend', ({ crew }) => { crew.spend = [] }, /at least one value/],
    ['a value named twice', ({ crew }) => { crew.also[0]!.value = 'nerve' }, /names each value once/],
    ['waiting for an action that isn\'t any-time', ({ crew }) => { crew.waitFor = ['rally'] }, /waitFor: "rally" is an any-time action/],
    ['something beside a target that isn\'t any-time', ({ crew }) => { crew.beside.options[0]!.action = 'rally' }, /beside\.options\.0\.action: "rally" is an any-time action/],
    ['something beside a target that nothing records', ({ crew }) => { crew.beside.value = 'luck' }, /beside\.value/],
    ['a move the version hasn\'t got', ({ crew }) => { crew.move = 'flee' }, /no action "flee"/],
    ['a move aimed at someone', ({ crew }) => { crew.move = 'snipe' }, /aimed at nobody/],
    ['a stride the table hasn\'t got', ({ crew }) => { crew.stride = 'luck' }, /turns\.crew\.stride/],
    ['passing foes by a value the table hasn\'t got', ({ crew }) => { crew.passes = 'luck' }, /turns\.crew\.passes/],
    ['a lock tried with an action the version hasn\'t got', ({ crew }) => { crew.unlock = 'flee' }, /turns\.crew\.unlock: no action "flee"/],
    ['a lock tried at someone', ({ crew }) => { crew.unlock = 'snipe' }, /unlock: is taken on a turn, and aimed at nobody/],
    ['a move taken at any time', ({ crew }) => { crew.move = 'echo' }, /taken on a turn/],
  ])('refuses %s', (_name, change, found) => {
    expect(problems((g) => change(withTurns(g))).join('\n')).toMatch(found)
  })

  /** Actions that answer an attack before its target rolls (VTTER-359). */
  const withAnswers = (answers: object) => (g: Made) => { withTurns(g); Object.assign(g.combat, { answers }) }

  it('takes any-time actions that answer an attack', () => {
    expect(problems(withAnswers({ echo: ['snipe'] }))).toEqual([])
  })
  it.each<[string, object, RegExp]>([
    ['one the version hasn\'t got', { flee: ['snipe'] }, /answers\.flee: no action "flee"/], ['one that isn\'t any-time', { drift: ['snipe'] }, /answers\.drift: is an any-time action for one/],
    ['one to an action the version hasn\'t got', { echo: ['flee'] }, /answers\.echo: no action "flee"/], ['one to nothing', { echo: [] }, /at least one action/],
  ])('refuses an answer: %s', (_name, answers, found) => {
    expect(problems(withAnswers(answers)).join('\n')).toMatch(found)
  })

  /** A value a player is sent only while a character of theirs knows it (VTTER-359). */
  const withKnown = (g: Made, more: object = {}) => { g.combat.show.drone.push({ value: 'hull', label: 'Hull', knows: 'dazed', ...more } as never) }

  it('takes a value shown to those who know it, and refuses a condition the version hasn\'t got or one no player is sent', () => {
    expect(problems((g) => withKnown(g))).toEqual([])
    expect(problems((g) => withKnown(g, { knows: 'wise' })).join()).toMatch(/show\.drone\.1\.knows: "wise" is no condition/)
    expect(problems((g) => withKnown(g, { gmOnly: true })).join()).toMatch(/show\.drone\.1\.gmOnly/)
  })

  it('takes a value everyone is sent once it is known, and one shown only of a fighter that has it (VTTER-370)', () => {
    const secret = (more: object, fix: object = {}) => problems((g) => {
      Object.assign(g.version.tables.drone.properties, { flaw: { type: 'string' }, found: { type: 'boolean', default: false } })
      g.combat.show.drone.push({ value: 'flaw', label: 'Flaw', gmOnly: true, has: 'flaw', once: 'found', ...more } as never)
      Object.assign(g.combat, { correct: { drone: [{ value: 'hull', of: 'armour', label: 'Hull', has: 'flaw', ...fix }] } })
    }).join()
    expect(secret({})).toBe('')
    expect(secret({ has: 'luck' })).toMatch(/\.has/)
    expect(secret({ once: 'luck' })).toMatch(/\.once/)
    expect(secret({ gmOnly: undefined })).toMatch(/once: is for a gmOnly value/)
    expect(secret({}, { has: 'luck' })).toMatch(/correct\.drone\.0\.has/)
  })

  it('passes every shipped GameSet that has fights', () => {
    const sets = (fights as { gameSets: Record<string, { combat: unknown; version: unknown }> }).gameSets
    const all = shipped.gameSets as Record<string, { map?: unknown; character?: { live?: { properties?: { id: string }[] }; table?: { properties?: { id: string }[] } } }>
    for (const [id, fight] of Object.entries(sets)) {
      const character = all[id]?.character
      const live = { character: (character?.live?.properties ?? []).map((p) => p.id), table: (character?.table?.properties ?? []).map((p) => p.id) }
      const found: string[] = []
      // The page has the map section beside the fight's file, not in it.
      checkCombat(fight.combat, { version: { ...fight.version as object, map: all[id]?.map }, live }, (at, message) => found.push(`${at}: ${message}`))
      expect(found, id).toEqual([])
    }
  })
})
