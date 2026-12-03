/**
 * The format rules settled on 2026-12-03 (VTTER-131): features, filtered choices, rolled: events and changing a roll,
 * dice pools with zero dice, costs only through actions, and the warnings across a whole game.
 */
import { describe, expect, it } from 'vitest'
import { checkRoll, checkRule, slotProperty, type Economy } from '../src/rules/check.ts'
import { lookedUp, parseFormula } from '../src/rules/formula.ts'
import { costsWithoutAction, gameActions, gameProblems, type GameSetFile, type RuleRecord } from '../src/rules/records.ts'

const economy: Economy = { slots: ['action', 'bonus-action', 'reaction'], offTurn: ['reaction'] }
const problems = (rule: unknown, outside = {}) => checkRule(rule, { economy, ...outside }).problems.join('\n')
const effect = (...steps: object[]) => ({ effects: { e: steps } })

describe('features', () => {
  const steadyHand = { modifiers: [{ on: 'roll:ranged', op: 'add', value: 1 }] }

  it('grants and removes a feature the rule defines', () => {
    expect(problems({ features: { 'steady-hand': steadyHand }, ...effect({ do: 'apply', feature: 'steady-hand' }) })).toBe('')
    expect(problems({ features: { 'steady-hand': steadyHand }, ...effect({ do: 'remove', feature: 'steady-hand' }) })).toBe('')
  })

  it('refuses a feature that is neither defined nor in uses', () => {
    expect(problems(effect({ do: 'apply', feature: 'steady-hand' }))).toMatch(/no feature "steady-hand"/)
    expect(problems({ uses: ['steady-hand'], ...effect({ do: 'apply', feature: 'steady-hand' }) })).toBe('')
  })

  it('checks the actions a feature grants like any other action', () => {
    const feature = { actions: { strike: { cost: { slots: { swift: 1 } }, builtIn: 'attack', grantedBy: 'basic' } } }
    expect(problems({ features: { f: feature } })).toMatch(/features\.f\.actions\.strike\.cost: no slot "swift"/)
  })

  it('takes only actions, modifiers and handlers', () => {
    expect(problems({ features: { f: { effects: {} } } })).toMatch(/unknown key "effects"/)
  })
})

describe('a filtered choice', () => {
  const ask = { do: 'ask', who: 'player', as: 'move', from: 'moves', filter: 'row.class != class and row.level <= level - 1' }

  it('offers the rows of a table that pass the filter', () => {
    expect(problems({ uses: ['moves'], ...effect(ask) })).toBe('')
  })

  it('needs a table to filter', () => {
    const { from: _, ...noTable } = ask
    expect(problems(effect({ ...noTable, options: ['a', 'b'] }))).toMatch(/a filter needs rows/)
  })

  it('reads a row\'s columns as the row, not as Properties', () => {
    const { facts } = checkRule({ uses: ['moves'], ...effect(ask) })
    expect(facts.reads).toEqual(expect.arrayContaining(['class', 'level']))
    expect(facts.reads.some((name) => name.startsWith('row'))).toBe(false)
  })
})

describe('formulas (VTTER-131)', () => {
  it('rounds up with ceil', () => {
    expect(() => parseFormula('ceil(level / 2)')).not.toThrow()
    expect(() => parseFormula('ceil(1, 2)')).toThrow()
  })

  it('reads the Property a value names from an Entity, which is not a table', () => {
    expect(lookedUp(parseFormula('lookup(self, castingAttribute)'))).toEqual([])
    expect(lookedUp(parseFormula('lookup(spells, name)'))).toEqual(['spells'])
  })
})

describe('changing a roll that already happened', () => {
  const luck = (over: object = {}) => ({
    actions: { luck: { trigger: 'rolled:d20-test', steps: [
      { do: 'roll', dice: '1d10', as: 'luckRoll' }, { do: 'add', property: 'roll', value: 'luckRoll' }], grantedBy: 'basic', ...over } },
  })

  it('lets an action on rolled:x add to the roll', () => {
    expect(problems(luck(), { checks: ['d20-test'] })).toBe('')
  })

  it('lets a handler on rolled:x replace the roll', () => {
    const rule = { handlers: [{ on: 'rolled:d20-test', when: 'roll.margin < 0', apply: [{ do: 'set', property: 'roll', value: 'roll + 2' }] }] }
    expect(problems(rule, { checks: ['d20-test'] })).toBe('')
  })

  it('refuses rolled: for a DiceCheck the game does not have', () => {
    expect(problems(luck())).toMatch(/no event "rolled:d20-test"/)
  })

  it('refuses a change to the roll from anything not started by rolled:', () => {
    expect(problems(luck({ trigger: undefined }), { checks: ['d20-test'] })).toMatch(/only a handler or action started by "rolled:x"/)
    expect(problems(effect({ do: 'add', property: 'roll', value: 1 }))).toMatch(/only a handler or action started by "rolled:x"/)
  })

  it('changes the roll only with add or set on "roll"', () => {
    const rule = { handlers: [{ on: 'rolled:d20-test', apply: [{ do: 'set', property: 'roll.total', value: 3 }] }] }
    expect(problems(rule, { checks: ['d20-test'] })).toMatch(/change the roll with add or set on "roll"/)
  })
})

describe('a dice pool with no dice', () => {
  const pool = { type: 'dice-pool', dice: 'rating d6', keep: 'highest' }

  it('rolls what zero says', () => {
    expect(checkRoll({ ...pool, zero: { dice: '2d6', keep: 'lowest' } }, 'c')).toEqual([])
  })

  it.each([
    ['on a roll that is not a pool', { type: 'add-and-beat', dice: '1d20', against: 10, zero: { dice: '2d6', keep: 'lowest' } }, /only a dice pool/],
    ['without keep', { ...pool, zero: { dice: '2d6' } }, /"zero" is \{ dice, keep \}/],
    ['with other fields', { ...pool, zero: { dice: '2d6', keep: 'lowest', again: 6 } }, /"zero" is \{ dice, keep \}/],
  ])('refuses zero %s', (_, check, message) => {
    expect(checkRoll(check, 'c').join('\n')).toMatch(message)
  })
})

describe('costs go through actions (design round 2, section 2.2)', () => {
  it.each(['action', 'actions', 'bonusActions', 'reactions'])('names the slot behind the Property %s', (property) => {
    expect(slotProperty(property, economy)).toBeDefined()
  })

  it('leaves other Properties alone', () => {
    expect(slotProperty('grit', economy)).toBeUndefined()
    expect(slotProperty('actions', null)).toBeUndefined()
  })

  it('refuses an effect that spends a slot', () => {
    expect(problems(effect({ do: 'add', property: 'actions', value: -1 }))).toMatch(/spends the "action" slot by hand/)
  })

  it('refuses an effect that refreshes a slot, which the economy does', () => {
    expect(problems(effect({ do: 'set', property: 'reactions', value: 1 }))).toMatch(/keeps the "reaction" slot by hand/)
  })

  it('refuses a modifier on a slot written as a Property', () => {
    expect(problems({ conditions: { stunned: { modifiers: [{ on: 'actions', op: 'set', value: 0 }] } } }))
      .toMatch(/"actions" is the "action" slot: write "slot:action"/)
    expect(problems({ conditions: { stunned: { modifiers: [{ on: 'slot:action', op: 'set', value: 0 }] } } })).toBe('')
  })

  it('refuses an effect that pays a resource an action pays', () => {
    const spend = effect({ do: 'add', property: 'ember', value: -2 })
    expect(problems(spend, { resources: ['ember'] })).toMatch(/pays ember by hand/)
    expect(problems(spend)).toBe('')
  })

  it('lets a resource go down for any other reason than a spend', () => {
    expect(problems(effect({ do: 'set', property: 'ember', value: 0 }), { resources: ['ember'] })).toBe('')
  })

  it('records what each action pays', () => {
    const rule = { actions: { cast: { cost: { pay: { ember: 2 } }, builtIn: 'manual', grantedBy: 'basic' } } }
    expect(checkRule(rule).facts.pays).toEqual(['ember'])
  })
})

describe('a priced row needs an action', () => {
  const spells = { tables: { spells: { rows: { 'ember-bolt': { ember: 2 } } } } }
  const file = { sourceId: 'g', actions: { 'cast-ember-bolt': { coverage: 'full', gaps: [], grantedBy: { spell: 'Ember Bolt' } } } } as unknown as GameSetFile

  it('refuses a row that costs a resource no action pays', () => {
    expect(costsWithoutAction(spells, ['ember'])).toEqual(['tables.spells.ember-bolt: costs ember but no action pays it'])
  })

  it('accepts an action in the same rule, or one the game set file grants for the row', () => {
    expect(costsWithoutAction({ ...spells, actions: { cast: {} } }, ['ember'])).toEqual([])
    expect(costsWithoutAction(spells, ['ember'], file)).toEqual([])
  })

  it('does not count what an item holds, a true/false cell, or a column that is no resource', () => {
    const rule = { tables: { gear: { rows: { bread: { uses: 7, ember: true, weight: 1 } } } } }
    expect(costsWithoutAction(rule, ['uses', 'ember', 'charges'])).toEqual([])
  })
})

describe('dead ends across a game', () => {
  const record = (id: string, rule: object) =>
    ({ id: `g:x:${id}`, sourceId: 'g', rule, coverage: 'full', gaps: [] }) as unknown as RuleRecord
  const files = (...records: RuleRecord[]) => [{ records }]

  it('refuses an effect that nothing starts, in any rule of the game', () => {
    const lonely = record('a', effect({ do: 'set', property: 'grit', value: 1 }))
    expect(gameProblems(files(lonely), [])).toContain('g:x:a: nothing starts the effect "e"')
  })

  it('counts an effect another rule of the same game starts', () => {
    const defines = record('a', { effects: { heal: [{ do: 'set', property: 'grit', value: 'maxGrit' }] } })
    const starts = record('b', { uses: ['heal'], actions: { mend: { effect: 'heal', grantedBy: 'basic' } } })
    expect(gameProblems(files(defines, starts), []).filter((w: string) => w.includes('nothing starts'))).toEqual([])
  })

  it('refuses a Property written that no rule reads', () => {
    const writes = record('a', { actions: { mark: { steps: [{ do: 'set', property: 'marked', value: true }], grantedBy: 'basic' } } })
    expect(gameProblems(files(writes), [])).toContain('g:x:a: no rule reads "marked"')
    const reads = record('b', { modifiers: [{ on: 'boons', op: 'add', value: 1, when: 'target.marked' }] })
    expect(gameProblems(files(writes, reads), [])).not.toContain('g:x:a: no rule reads "marked"')
  })
})

describe("a game's actions", () => {
  it('joins the actions records grant to the game set file\'s, the file winning a name both use', () => {
    const file = { sourceId: 'g', actions: { move: { from: 'file' } } } as unknown as GameSetFile
    const records = [
      { sourceId: 'g', rule: { actions: { move: { from: 'record' }, taunt: { from: 'record' } } } },
      { sourceId: 'g', rule: { features: { f: { actions: { surge: { from: 'feature' } } } } } },
      { sourceId: 'other', rule: { actions: { elsewhere: {} } } },
    ] as unknown as RuleRecord[]
    expect(gameActions(file, records)).toEqual({ move: { from: 'file' }, taunt: { from: 'record' }, surge: { from: 'feature' } })
  })
})

describe('groups', () => {
  const coin = (target: string) => effect({ do: 'add', property: 'coin', value: 2, target })

  it('writes once to a group of a type the game declares', () => {
    expect(problems(coin('group:crew'), { groups: ['crew'] })).toBe('')
    expect(problems({ formulas: { rich: 'crew.coin >= 4' } }, { groups: ['crew'] })).toBe('')
  })

  it('refuses a group type the game does not declare', () => {
    expect(problems(coin('group:gang'), { groups: ['crew'] })).toMatch(/no group type "gang"/)
    expect(problems(coin('group:crew'), { groups: [] })).toMatch(/no group type "crew"/)
  })

  it('accepts any group type when the game is not known here', () => {
    expect(problems(coin('group:crew'))).toBe('')
  })

  it('refuses a group target that names no type', () => {
    expect(problems(coin('group:'))).toMatch(/target must be/)
    expect(problems(coin('group'))).toMatch(/target must be/)
  })
})
