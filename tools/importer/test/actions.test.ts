import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parseManifest } from '../src/manifest.ts'
import { availableActions, buildCharacter, describeCost, type Tables } from '../src/rules/character.ts'
import { checkEconomy, checkRule, type Economy } from '../src/rules/check.ts'
import { checkGameSet, economyOf, gameActions, type GameSetFile, type LabelFile } from '../src/rules/records.ts'

const read = (path: string) => JSON.parse(readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8'))
const problems = (rule: unknown, economy?: Economy | null) =>
  checkRule(rule, economy === undefined ? {} : { economy }).problems.join('\n')

// Made-up economies shaped like the ones the format has to cover.
const threeActions = {
  slots: { action: { count: 3, refresh: 'start-of-turn' }, reaction: { count: 1, refresh: 'start-of-turn', offTurn: true } },
  turnOrder: 'initiative',
}
const standardMove = {
  slots: {
    standard: { count: 1, refresh: 'start-of-turn' }, move: { count: 1, refresh: 'start-of-turn' },
    swift: { count: 1, refresh: 'start-of-turn' },
    immediate: { count: 1, refresh: 'start-of-turn', offTurn: true, shares: 'swift' },
  },
  trades: [{ give: 'standard', get: 'move' }],
  composites: { 'full-round': ['standard', 'move'] },
  turnOrder: 'initiative',
}
const actionBonus = {
  slots: { action: { count: 1, refresh: 'start-of-turn' }, 'bonus-action': { count: 1, refresh: 'start-of-turn' },
    reaction: { count: 1, refresh: 'start-of-turn', offTurn: true } },
  movement: { property: 'movement', amount: 'speed', refresh: 'start-of-turn' },
  turnOrder: 'initiative',
}

describe('action economies', () => {
  it.each([
    ['three actions and a reaction', threeActions],
    ['standard, move, swift and immediate, with a trade and a full round', standardMove],
    ['an action, a bonus action and a movement budget', actionBonus],
  ])('accepts %s', (_, economy) => {
    expect(checkEconomy(economy, 'e').problems).toEqual([])
  })

  it('names the slots a cost may use, composites included, and the ones spent off your turn', () => {
    expect(checkEconomy(standardMove, 'e').economy).toEqual({
      slots: ['standard', 'move', 'swift', 'immediate', 'full-round'], offTurn: ['immediate'],
    })
  })

  it.each([
    ['no slots', { turnOrder: 'initiative' }, /needs slots/],
    ['an unknown turn order', { ...threeActions, turnOrder: 'chaos' }, /turnOrder is one of/],
    ['a refresh on no event', { slots: { action: { count: 1, refresh: 'dawn' } }, turnOrder: 'free' }, /no event "dawn"/],
    ['a trade to a missing slot', { ...threeActions, trades: [{ give: 'action', get: 'swift' }] }, /no slot "swift"/],
    ['a composite of one slot', { ...threeActions, composites: { double: ['action'] } }, /two or more/],
    ['a slot that shares itself', { slots: { a: { count: 1, refresh: 'start-of-turn', shares: 'a' } }, turnOrder: 'free' }, /another slot/],
  ])('refuses %s', (_, economy, message) => {
    expect(checkEconomy(economy, 'e').problems.join('\n')).toMatch(message)
  })
})

describe('actions', () => {
  const economy = { actionEconomy: threeActions }
  const act = (action: object, extra: object = {}) => ({ ...economy, ...extra, actions: { a: { grantedBy: 'basic', builtIn: 'manual', ...action } } })

  it.each([
    ['a two-action activity', act({ cost: { slots: { action: 2 } }, traits: ['manipulate', 'concentrate'] })],
    ['a reaction with its trigger', act({ cost: { slots: { reaction: 1 } }, trigger: 'hit' }, { events: ['hit'] })],
    ['a resource and a row paid', act({ cost: { pay: { ember: 3, slots: { row: { level: 'slot' } } } }, when: 'slot >= 1' })],
    ['a limit per battle', act({ limit: { count: 1, per: 'battle' } })],
    ['a limit per event', act({ limit: { count: 1, per: 'dawn' } }, { events: ['dawn'] })],
    ['steps of its own', act({ builtIn: undefined, steps: [{ do: 'add', property: 'movement', value: 'speed' }] })],
    ['a test on the target', act({ when: 'has(target, down)' }, { uses: ['down'] })],
    ['an activity outside battle', act({ timing: 'exploration', time: { count: 10, unit: 'minute' } })],
    ['a condition that takes away an action', { ...economy, conditions: { slowed: { modifiers: [{ on: 'slot:action', op: 'add', value: -1 }] } } }],
  ])('accepts %s', (_, rule) => {
    expect(problems(rule)).toBe('')
  })

  it.each([
    ['a slot the economy lacks', act({ cost: { slots: { swift: 1 } } }), /no slot "swift"/],
    ['a slot in a game with no economy', { actions: { a: { grantedBy: 'basic', builtIn: 'manual', cost: { slots: { action: 1 } } } } }, /no action economy/],
    ['a reaction with no trigger', act({ cost: { slots: { reaction: 1 } } }), /needs a trigger/],
    ['a trigger on no event', act({ trigger: 'hit' }), /no event "hit"/],
    ['a missing effect', act({ builtIn: undefined, effect: 'zap' }), /no effect "zap"/],
    ['two ways to act', act({ effect: 'zap' }, { uses: ['zap'] }), /exactly one of/],
    ['a limit on nothing', act({ limit: { count: 1, per: 'whenever' } }), /per is one of/],
    ['no grant', act({ grantedBy: undefined }), /grantedBy/],
    ['an unknown timing', act({ timing: 'lunch' }), /timing is one of/],
    ['an undefined condition on the target', act({ when: 'has(target, down)' }), /no condition "down"/],
    ['a slot modifier on a missing slot', { ...economy, modifiers: [{ on: 'slot:swift', op: 'add', value: 1 }] }, /no slot "swift"/],
  ])('refuses %s', (_, rule, message) => {
    const economyNone = (rule as { actionEconomy?: unknown }).actionEconomy ? undefined : null
    expect(problems(rule, economyNone)).toMatch(message)
  })
})

describe('game set files and characters', () => {
  const manifest = parseManifest(JSON.stringify({ sources: [{ id: 'made-up', name: 'x', status: 'approved', license: 'CC-BY-4.0', attribution: 'By Nobody' }] }))
  const file: GameSetFile = {
    sourceId: 'made-up', license: 'CC-BY-4.0', attribution: 'By Nobody',
    actionEconomy: threeActions, events: ['hit'],
    choices: { class: { table: 'classes' }, power: { table: 'powers', match: { class: 'class' }, count: 'class.powers' } },
    actions: {
      stride: { coverage: 'full', gaps: [], grantedBy: 'basic', builtIn: 'move', cost: { slots: { action: 1 } } },
      'shield-block': { coverage: 'full', gaps: [], grantedBy: { power: 'Block' }, builtIn: 'manual', cost: { slots: { reaction: 1 } }, trigger: 'hit' },
      fireball: { coverage: 'partial', gaps: ['spatial'], note: 'The area.', grantedBy: { power: 'Fire' }, builtIn: 'manual', cost: { slots: { action: 2 } } },
      rest: { coverage: 'full', gaps: [], grantedBy: 'basic', builtIn: 'manual', timing: 'downtime', limit: { count: 1, per: 'day' } },
    },
  }
  const tables: Tables = {
    classes: { rows: { Guard: { powers: 1 }, Mage: { powers: 2 } } },
    powers: { rows: { Block: { class: "'Guard'" }, Fire: { class: 'Mage' }, Frost: { class: 'Mage' } } },
  }

  it('checks a game set file, and its ratings', () => {
    expect(checkGameSet(file, manifest)).toEqual([])
    const bad = { ...file, none: 'x', actions: { a: { coverage: 'full', gaps: ['spatial'], grantedBy: 'basic', builtIn: 'manual' } } }
    const found = checkGameSet(bad as GameSetFile, manifest).join('\n')
    expect(found).toMatch(/declare an actionEconomy, or say/)
    expect(found).toMatch(/a full rule has no gaps/)
    expect(economyOf({ ...file, actionEconomy: undefined, none: 'Nothing is spent.', turnOrder: 'free' })).toBeNull()
  })

  it('checks the group types a game set file declares, and the steps that write to them', () => {
    const crew = { crew: { properties: { coin: { type: 'int', min: 0 } } } }
    const pay = { effects: { payoff: [{ do: 'add', property: 'coin', value: 2, target: 'group:crew' }] } }
    expect(checkGameSet({ ...file, groups: crew, ...pay } as GameSetFile, manifest)).toEqual([])
    expect(checkGameSet({ ...file, ...pay } as GameSetFile, manifest).join('\n')).toMatch(/no group type "crew"/)
    const bad = checkGameSet({ ...file, groups: { crew: {}, 'bad name': { properties: { x: {} } } } } as never, manifest).join('\n')
    expect(bad).toMatch(/group crew lists its properties/)
    expect(bad).toMatch(/group type "bad name" must be a name/)
  })

  it('builds a character from the first rows that fit, as many as the choice says', () => {
    expect(buildCharacter(file, tables).chosen).toEqual({ class: ['Guard'], power: ['Block'] })
    expect(buildCharacter(file, tables, { class: ['Mage'] }).chosen).toEqual({ class: ['Mage'], power: ['Fire', 'Frost'] })
    expect(buildCharacter(file, tables, { class: ['Guard'], power: ['Fire'] }).problems).toEqual(['power: "Fire" isn\'t one you can choose'])
  })

  it('lists the actions a character can take, on and off its turn', () => {
    const mage = availableActions(file, { class: ['Mage'], power: ['Fire'] }, ['reaction'])
    expect(mage.onTurn.map((a) => a.name)).toEqual(['stride', 'fireball'])
    expect(mage.offTurn).toEqual([])
    expect(mage.outside.map((a) => a.name)).toEqual(['rest'])
    const guard = availableActions(file, { class: ['Guard'], power: ['Block'] }, ['reaction'])
    expect(guard.offTurn).toEqual([{ name: 'shield-block', cost: '1 reaction', grantedBy: 'power: Block', trigger: 'hit' }])
    expect(describeCost(file.actions.rest!)).toBe('free, 1 per day')
  })

  it('lists a sample Emberreach character from its tables', () => {
    const ember = read('../labels/gamesets/emberreach.json') as GameSetFile
    const coverage = ['character', 'spells'].map((f) => read(`../coverage/emberreach/${f}.json`))
    const own: Tables = Object.assign({}, ...coverage.flatMap((c) => c.items).map((i: { rule?: { tables?: Tables } }) => i.rule?.tables ?? {}))
    const built = buildCharacter(ember, own, { calling: ['Rifter'] })
    expect(built.problems).toEqual([])
    expect(built.chosen.spell).toHaveLength(3)
    const list = availableActions(ember, built.chosen, economyOf(ember)!.offTurn)
    expect(list.onTurn.map((a) => a.name)).toEqual(expect.arrayContaining(['move', 'attack', `cast-${built.chosen.spell![0]!.toLowerCase().replace(/ /g, '-')}`]))
    expect(list.offTurn.map((a) => a.name)).toContain('provoked-attack')
  })
})

describe('the Emberreach game set file', () => {
  const ember = read('../labels/gamesets/emberreach.json') as GameSetFile
  // A talent's action lives in the record that grants it, so the game's actions are the file's and its records'.
  const actions = gameActions(ember, (read('../labels/records/emberreach.json') as LabelFile).records)
  const creation = read('../../../data/creation.json')
  const callings = read('../../../data/gamesets/emberreach/callings.json')
  const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-')

  it('has an action to cast each spell, at the Ember cost in /data', () => {
    for (const spell of Object.values<{ name: string; ember: number }[]>(creation.spellLists).flat()) {
      const action = ember.actions[`cast-${slug(spell.name)}`] as unknown as { cost: { pay: { ember: number } } }
      expect(action.cost.pay.ember).toBe(spell.ember)
    }
  })

  it('takes the Ember costs of talents from /data', () => {
    for (const calling of Object.values<{ talents: { name: string; cost?: string }[] }>(callings.callings)) {
      for (const talent of calling.talents) {
        const action = actions[slug(talent.name)] as unknown as { cost?: { pay?: { ember?: number } } } | undefined
        // Quick Swallow uses Crucible, which costs 1 Ember (core rules 4.7).
        const cost = talent.name === 'Quick Swallow' ? 1 : Number(/(\d+) Ember/.exec(talent.cost ?? '')?.[1] ?? 0)
        if (action) expect(action.cost?.pay?.ember ?? 0).toBe(cost)
        else expect(cost).toBe(0)
      }
    }
  })

  it('charges each talent the slot its cost in /data names (core rules 4 and 6.2)', () => {
    const slotOf: Record<string, string> = { Action: 'action', Fast: 'fast', Reaction: 'reaction' }
    for (const calling of Object.values<{ talents: { name: string; cost?: string }[] }>(callings.callings)) {
      for (const talent of calling.talents) {
        const named = /^(Action|Fast|Reaction) ·/.exec(talent.cost ?? '')?.[1]
        const action = actions[slug(talent.name)] as unknown as { cost?: { slots?: Record<string, number> } } | undefined
        if (named) expect(action?.cost?.slots, talent.name).toEqual({ [slotOf[named]!]: 1 })
        else if (action) expect(action.cost?.slots?.action, talent.name).toBeUndefined()
      }
    }
  })

  it('has a Fast action each turn, bought with the Action if you like, and items cost it', () => {
    const economy = ember.actionEconomy as { slots: Record<string, { count: number; refresh: string; offTurn?: boolean }>; trades: object[] }
    expect(economy.slots.fast).toEqual({ count: 1, refresh: 'start-of-turn' })
    expect(economy.trades).toContainEqual({ give: 'action', get: 'fast' })
    expect((ember.actions['use-item'] as unknown as { cost: object }).cost).toEqual({ slots: { fast: 1 } })
  })
})
