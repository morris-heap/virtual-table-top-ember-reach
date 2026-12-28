import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parseManifest } from '../src/manifest.ts'
import { ACTIONS, APP_EVENTS, checkEconomy, checkRoll, checkRule, FREQUENCIES, ROLL_TYPES } from '../src/rules/check.ts'
import { lookedUp, parseFormula } from '../src/rules/formula.ts'
import {
  checkRecord, checkRollTypes, checkSet, dataProblems, GAPS, MAX_NOTE, type GameSetFile, type LabelFile, type RollTypes,
  type RuleRecord, type SharedFile,
} from '../src/rules/records.ts'
import { COPIED_WORDS, copies, report, REVIEW_SIZE, reviewSheet, spotCheck, verify } from '../src/rules/report.ts'
import {
  anchoredEntries, jsonEntries, markdownBlocks, pick, sha256, strayTitles, type Category, type Picked, type Sampling,
} from '../src/rules/sample.ts'

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const read = (path: string) => readFileSync(here(path), 'utf8')
const folder = <T>(path: string) =>
  readdirSync(here(path)).map((f) => JSON.parse(readFileSync(join(here(path), f), 'utf8')) as T)

const manifest = parseManifest(JSON.stringify({
  sources: [
    { id: 'made-up', name: 'Made-up game', status: 'approved', license: 'CC-BY-4.0', attribution: 'By Nobody' },
    { id: 'held', name: 'Held game', status: 'hold', license: 'CC-BY-4.0', attribution: 'By Nobody' },
  ],
}))
const record = (over: Partial<RuleRecord> = {}): RuleRecord => ({
  id: 'made-up:a:1',
  sourceId: 'made-up',
  license: 'CC-BY-4.0',
  attribution: 'By Nobody',
  category: 'a',
  locator: 'file#one',
  sha256: sha256('text'),
  coverage: 'full',
  gaps: [],
  rule: { effects: { heal: [{ do: 'add', property: 'grit', value: 1 }] } },
  labeledBy: 'agent',
  reviewed: false,
  ...over,
})
const problems = (rule: unknown) => checkRule(rule).problems.join('\n')
const step = (over: object) => ({ effects: { e: [over] } })

describe('formulas', () => {
  it.each([
    'max(0, grit - amount)',
    'count(wounds, attribute, test.attribute) + test.banes',
    "if(boons > 0 and not has(down), lookup(wound-attribute, r, 'name'), -1)",
    'min(abs(net), 3, floor(containment / 2)) >= 1 or true',
  ])('reads %s', (source) => {
    expect(() => parseFormula(source)).not.toThrow()
  })

  it('binds multiplication before addition and addition before comparison', () => {
    expect(parseFormula('1 + 2 * 3 > 4')).toMatchObject({
      op: '>', left: { op: '+', right: { op: '*' } },
    })
  })

  it('keeps a hyphen inside a name and needs spaces to subtract', () => {
    expect(parseFormula('wound-attribute')).toEqual({ kind: 'name', name: 'wound-attribute' })
    expect(parseFormula('flux - containment')).toMatchObject({ kind: 'binary', op: '-' })
  })

  it.each([
    ['eval(x)', /Unknown function/],
    ['constructor(x)', /Unknown function/],
    ['floor(1, 2)', /number of arguments/],
    ['min(1)', /number of arguments/],
    ['a = 1', /Unexpected "="/],
    ['a < b < c', /chained/],
    ['grit; drop', /Unexpected ";"/],
    ['(1 + 2', /Expected "\)"/],
    ['1 2', /Unexpected "2"/],
    ['', /Unexpected end/],
    [`${'('.repeat(30)}1${')'.repeat(30)}`, /too deeply/],
    ['1 + '.repeat(80) + '1', /at most 200/],
  ])('refuses %s', (source, message) => {
    expect(() => parseFormula(source)).toThrow(message)
  })

  it('lists the tables it looks rows up in', () => {
    expect(lookedUp(parseFormula('1 + max(lookup(a, 1), -lookup(b, 2), count(c))'))).toEqual(['a', 'b'])
  })
})

describe('a rule', () => {
  it('shares its triggers and frequencies with the map (data/map.json)', () => {
    const map = JSON.parse(read('../../../data/map.json')) as { triggers: string[]; frequencies: string[] }
    expect([...APP_EVENTS]).toEqual(map.triggers)
    expect([...FREQUENCIES]).toEqual(map.frequencies)
  })

  it('accepts every table of the paper tests', () => {
    const blocks = [...read('../../../docs/object-model/paper-tests.md').matchAll(/```json\r?\n([\s\S]*?)```/g)]
    expect(blocks).toHaveLength(3)
    // C (death rolls and the Last Stand) spends Emberreach's action slots, so it is read with that economy.
    const ember = JSON.parse(read('../labels/gamesets/emberreach.json'))
    const economy = checkEconomy(ember.actionEconomy, 'actionEconomy', ember.events).economy
    for (const [, block] of blocks) expect(checkRule(JSON.parse(block!), { economy }).problems).toEqual([])
  })

  const good: Record<(typeof ACTIONS)[number], object> = {
    set: { do: 'set', property: 'grit', value: 'max(0, grit - 1)' },
    add: { do: 'add', property: 'wounds', row: { attribute: "'might'" } },
    roll: { do: 'roll', dice: 'rods d6', as: 'r', by: 'player' },
    pick: { do: 'pick', from: 'r', bands: [[4, null], [null, null]] },
    apply: { do: 'apply', condition: 'prone', until: 'start-of-turn', target: 'within 2' },
    remove: { do: 'remove', property: 'wounds', row: { attribute: "'might'" } },
    move: { do: 'move', distance: 1, away: 'self' },
    ask: { do: 'ask', who: 'gm', as: 'a', options: ['yes', 'no'] },
    note: { do: 'note', text: 'Decide what the rope holds.', target: 'target' },
  }
  it('takes a sum in a note, and refuses a part it can\'t work out', () => {
    const sum = (part: object) => problems({ effects: { e: [{ do: 'roll', dice: '2d6', as: 'fell' }, { do: 'note', sum: { name: 'Hurt', total: 'fell', parts: [part] } }] } })
    for (const part of [{ roll: 'fell' }, { add: 'grit', label: 'Grit', when: 'grit > 0' }, { times: 2 }, { divide: '2' }]) expect(sum(part), JSON.stringify(part)).toBe('')
    for (const part of [{}, { roll: 'fallen' }, { roll: 'fell', add: 1 }, { add: 1, dice: 'd6' }, { add: 'grit +' }, { add: 1, label: '' }]) expect(sum(part), JSON.stringify(part)).not.toBe('')
  })

  it('takes a move by zones or by a range band, over things or not, and never both or neither (VTTER-359)', () => {
    for (const move of [{ distance: 2, jumps: true }, { within: "'far'", jumps: true }]) expect(problems(step({ do: 'move', ...move })), JSON.stringify(move)).toBe('')
    for (const move of [{}, { distance: 1, within: "'far'" }, { distance: 1, jumps: false }, { within: "'far" }]) expect(problems(step({ do: 'move', ...move })), JSON.stringify(move)).not.toBe('')
  })

  it('takes a formula in the text of a note', () => {
    expect(problems(step({ do: 'note', text: 'It has {max(0, grit - 1)} left.' }))).toBe('')
  })

  it.each(ACTIONS)('accepts the basic action %s', (action) => {
    expect(problems({ uses: ['prone'], ...step(good[action]) })).toBe('')
  })

  it.each([
    ['an unknown action', step({ do: 'run' }), /unknown action "run"/],
    ['a note with no text', step({ do: 'note', text: ' ' }), /needs "text"/],
    ['a note with a formula that can\'t be read', step({ do: 'note', text: 'It takes {1 +} damage.' }), /./],
    ['a note with a stray brace', step({ do: 'note', text: 'It takes {grit damage.' }), /brace|\{/],
    ['a note that is too long', step({ do: 'note', text: 'x'.repeat(501) }), /needs "text"/],
    ['an unknown field', step({ ...good.set, script: 'x' }), /unknown key "script"/],
    ['an unknown top key', { code: 'x' }, /unknown key "code"/],
    ['a bad formula', step({ do: 'set', property: 'a', value: 'a +' }), /Unexpected end/],
    ['a bad target', step({ ...good.set, target: 'everyone' }), /target must be/],
    // A bare name is a dice Property, such as weapon.damageDie; anything else that isn't dice is refused.
    ['bad dice', step({ do: 'roll', dice: 'many dice' }), /dice must look like/],
    ['an unknown DiceCheck', step({ do: 'roll', check: 'attack' }), /no DiceCheck "attack"/],
    ['a missing effect', step({ do: 'apply', effect: 'damage' }), /no effect "damage"/],
    ['a missing table', step({ do: 'set', property: 'a', value: 'lookup(t, 1)' }), /no table "t"/],
    ['both a value and a row', step({ ...good.add, value: 1 }), /exactly one of/],
    ['falling bands', step({ do: 'pick', from: 'r', bands: [[4, null], [2, null]] }), /rising/],
    ['an open band before the end', step({ do: 'pick', from: 'r', bands: [[null, null], [2, null]] }), /only the last/],
    ['an undeclared event', { handlers: [{ on: 'scene-end', apply: [good.set] }] }, /no event "scene-end"/],
    ['an unknown frequency', { handlers: [{ on: 'touch', every: 'always', apply: [good.set] }] }, /frequency/],
    ['an effect that applies itself', step({ do: 'apply', effect: 'e' }), /applies itself/],
    [
      'a longer cycle through pick',
      { effects: { a: [{ do: 'apply', effect: 'b' }], b: [{ do: 'pick', from: 'r', bands: [[null, 'a']] }] } },
      /applies itself/,
    ],
    ['an empty rule', {}, /is empty/],
    ['text instead of a rule', 'roll a die', /must be an object/],
  ])('refuses %s', (_, rule, message) => {
    expect(problems(rule)).toMatch(message)
  })

  it('accepts a name another rule defines when it is listed in uses', () => {
    expect(problems({ uses: ['damage'], ...step({ do: 'apply', effect: 'damage' }) })).toBe('')
  })

  it('accepts a roll type the game defines', () => {
    expect(checkRule(step({ do: 'roll', check: 'attack' }), { checks: ['attack'] }).problems).toEqual([])
  })

  it.each([
    ['an undefined condition applied', step({ do: 'apply', condition: 'prone' })],
    ['an undefined condition removed', step({ do: 'remove', condition: 'prone' })],
    ['an undefined condition tested', step({ do: 'set', property: 'a', value: 'has(prone)' })],
  ])('refuses %s', (_, rule) => {
    expect(problems(rule)).toMatch(/no condition "prone": define it or list it in uses/)
    expect(problems({ ...rule, uses: ['prone'] })).toBe('')
    expect(problems({ ...rule, conditions: { prone: {} } })).toBe('')
  })

  it('refuses a loop whose handler has nothing to stop it, and lists one through a condition', () => {
    const loop = (when?: string) => ({
      conditions: { winged: {} },
      effects: { fold: [{ do: 'remove', condition: 'winged' }] },
      handlers: [{ on: 'changed:winged', ...(when ? { when } : {}), apply: 'fold' }],
    })
    expect(problems(loop())).toMatch(/can set itself off again: give it a "when"/)
    expect(checkRule(loop('has(winged)'))).toMatchObject({ problems: [], loops: ['handlers[0]: changed:winged can change winged again'] })
  })

  it('lets a condition count on itself with target condition', () => {
    const rule = {
      conditions: { down: { handlers: [{ on: 'start-of-turn', apply: [{ do: 'add', target: 'condition', property: 'failures', value: 1 }] }] } },
      effects: { fall: [{ do: 'apply', condition: 'down', with: { failures: 0 } }] },
    }
    expect(problems(rule)).toBe('')
  })

  it.each(['changed:down', 'rolled:attack'])('ends a condition at the app event %s without listing it', (until) => {
    expect(checkRule({ uses: ['prone'], ...step({ do: 'apply', condition: 'prone', until }) }, { checks: ['attack'] }).problems).toEqual([])
  })

  it('ends a condition at the end of its holder\'s next turn, which is no event a handler hears (VTTER-359)', () => {
    expect(problems({ uses: ['prone'], ...step({ do: 'apply', condition: 'prone', until: 'end-of-next-turn' }) })).toBe('')
    expect(problems({ handlers: [{ on: 'end-of-next-turn', apply: [{ do: 'note', text: 'Never.' }] }] })).toMatch(/no event "end-of-next-turn"/)
  })

  it('takes an action aimed at its user too, and nothing but true for it', () => {
    const own = (self: unknown) => problems({ actions: { rest: { grantedBy: 'basic', self, steps: [{ do: 'note', text: 'Rest.', target: 'target' }] } } })
    expect(own(true)).toBe('')
    expect(own('yes')).toMatch(/self is true, or left out/)
  })

  it('refuses rolled: for a roll the game has no DiceCheck for', () => {
    expect(problems({ uses: ['prone'], ...step({ do: 'apply', condition: 'prone', until: 'rolled:attack' }) })).toMatch(/no event "rolled:attack"/)
  })

  it.each([
    ['an app event with no name', 'changed:'],
    ['an event that is not an app event or listed', 'turn-end'],
  ])('refuses until on %s', (_, until) => {
    expect(problems({ uses: ['prone'], ...step({ do: 'apply', condition: 'prone', until }) })).toMatch(/until must name an event|no event "turn-end"/)
  })

  it('lists an event loop without refusing it', () => {
    const rule = {
      effects: { cool: [{ do: 'set', property: 'flux', value: 0 }] },
      handlers: [{ on: 'changed:flux', when: 'flux > 3', apply: 'cool' }],
    }
    expect(checkRule(rule)).toMatchObject({ problems: [], loops: ['handlers[0]: changed:flux can change flux again'] })
  })
})

describe('local values', () => {
  const effect = (...steps: object[]) => ({ effects: { e: steps } })
  const gate = { do: 'set', as: 'ok', value: 'ember >= 2' }

  it('keeps a value with as, for the rest of the effect', () => {
    expect(problems(effect(gate, { do: 'add', property: 'ember', value: -2, when: 'ok' }))).toBe('')
  })

  it.each([
    ['a value read before the step that sets it', effect({ do: 'add', property: 'ember', value: -2, when: 'ok' }, gate), /reads "ok" before it is set/],
    ['a dice count read before it is set', effect({ do: 'roll', dice: 'n d6' }, { do: 'set', as: 'n', value: 2 }), /reads "n" before/],
    ['a name that is both', effect({ do: 'ask', who: 'player', as: 'calling', options: ['a', 'b'] }, { do: 'set', property: 'calling', value: 'calling' }),
      /both a local value and a Property/],
    ['a Property set only to be read by the same effect', effect(
      { do: 'set', property: 'ready', value: 'actions >= 1' }, { do: 'add', property: 'actions', value: -1, when: 'ready' }), /"ready" is only read while this runs/],
    ['a Property handed on to an applied effect', {
      effects: { a: [{ do: 'set', property: 'n', value: 'slot + 1' }, { do: 'apply', effect: 'b' }], b: [{ do: 'roll', dice: 'n d6' }] },
    }, /"n" is only read while this runs/],
  ])('refuses %s', (_, rule, message) => {
    expect(problems(rule)).toMatch(message)
  })

  it('keeps a Property an action reads in its when, before its steps change it', () => {
    const action = (when?: string) => ({ actions: { 'last-stand': {
      grantedBy: 'basic', ...(when ? { when } : {}), steps: [{ do: 'set', property: 'oath', value: false }] } } })
    expect(problems(action('oath'))).toBe('')
    // A step's own when is not an offer: the same read there is still a temporary value.
    expect(problems({ actions: { a: { grantedBy: 'basic', steps: [
      { do: 'set', property: 'ready', value: true }, { do: 'set', property: 'x', value: 1, when: 'ready' }] } } }))
      .toMatch(/"ready" is only read while this runs/)
  })

  it.each([
    ['one read before it is written', effect({ do: 'set', property: 'hp', value: 'min(maxHp, hp + 1)' }, { do: 'set', property: 'full', value: 'hp == maxHp' })],
    ['one added to', effect({ do: 'add', property: 'stress', value: 2 }, { do: 'set', as: 'x', value: 'stress' })],
    ['one another effect reads', { effects: { a: [{ do: 'set', property: 'marked', value: true }], b: [{ do: 'set', as: 'm', value: 'marked' }] } }],
  ])('accepts a Property that keeps its value: %s', (_, rule) => {
    expect(problems(rule)).toBe('')
  })
})

describe('modifiers, conditions and picks (round 2)', () => {
  const modifier = (over: object) => ({ modifiers: [{ on: 'roll:attack', op: 'add', value: 1, ...over }] })

  it.each([
    ['dice added', modifier({ op: 'extra-dice', value: '1d4' })],
    ['dice taken away', modifier({ value: '-1d4' })],
    ['a kept die', modifier({ op: 'keep', value: 'lowest' })],
    ['a condition with a length and a handler', {
      conditions: { c: { lasts: { count: 1, unit: 'minute' }, handlers: [{ on: 'touch', apply: [{ do: 'remove', condition: 'c' }] }] } },
    }],
    ['named values and a length on apply', { uses: ['c'], ...step({ do: 'apply', condition: 'c', with: { type: "'fire'" }, for: { count: 'h', unit: 'hour' } }) }],
    ['a barred value', { conditions: { c: { bars: [{ property: 'hp', against: 'less', note: 'Nothing harms {self}.' }] } } }],
    ['rows picked from a table', { uses: ['spells'], ...step({ do: 'ask', who: 'player', as: 's', from: 'spells', count: 2 }) }],
  ])('accepts %s', (_, rule) => {
    expect(problems(rule)).toBe('')
  })

  it.each([
    ['an unknown op', modifier({ op: 'run' }), /unknown op/],
    ['a bad selector', modifier({ on: 'roll:' }), /must name a Property/],
    ['keeping neither die', modifier({ op: 'keep', value: 'both' }), /highest or lowest/],
    ['dice for an op that takes a number', modifier({ op: 'set', value: '1d4' }), /Unexpected/],
    ['an empty list', { modifiers: [] }, /list of modifiers/],
    ['a bar on nothing', { conditions: { c: { bars: [{ property: '', against: 'less' }] } } }, /must name a Property/],
    ['a bar with no direction', { conditions: { c: { bars: [{ property: 'hp', against: 'both' }] } } }, /less|more/],
    ['an unknown time unit', { conditions: { c: { lasts: { count: 1, unit: 'year' } } } }, /count and a unit/],
    ['a bad handler inside a condition', { conditions: { c: { handlers: [{ on: 'never', apply: [] }] } } }, /no event "never"/],
    ['both options and a table', { uses: ['t'], ...step({ do: 'ask', who: 'gm', as: 'a', options: ['x', 'y'], from: 't' }) }, /exactly one of/],
    ['a pick from a missing table', step({ do: 'ask', who: 'gm', as: 'a', from: 't' }), /no table "t"/],
  ])('refuses %s', (_, rule, message) => {
    expect(problems(rule)).toMatch(message)
  })
})

describe('a DiceCheck', () => {
  const examples: Record<(typeof ROLL_TYPES)[number], object> = {
    'add-and-beat': { dice: '1d20', add: 'skill', against: 'dc' },
    'result-bands': { dice: '2d6', bands: [[6, 'miss'], [null, 'hit']] },
    'dice-pool': { dice: 'rating d6', keep: 'highest', again: 6 },
    'roll-under': { dice: '1d100', against: 'skill' },
    custom: { dice: 2, faces: ['hit', 'blank'], count: 'hits' },
    manual: {},
  }
  it.each(ROLL_TYPES)('describes %s', (type) => {
    expect(checkRoll({ type, ...examples[type] }, 'check', true)).toEqual([])
  })

  it.each([
    ['no type in a roll type file', { dice: '1d6' }, /needs a type/],
    ['an unknown type', { type: 'cards', dice: '1d6' }, /unknown roll type/],
    ['nothing to beat', { type: 'roll-under', dice: '1d100' }, /needs "against"/],
    ['no bands', { type: 'result-bands', dice: '2d6' }, /needs "bands"/],
    ['a pool with nothing to read', { type: 'dice-pool', dice: '3d6' }, /"keep" or "count"/],
    ['custom dice with no faces', { type: 'custom', dice: 2 }, /faces/],
    ['bands out of order', { type: 'result-bands', dice: '2d6', bands: [[9, 'a'], [6, 'b']] }, /rising/],
  ])('refuses %s', (_, check, message) => {
    expect(checkRoll(check, 'check', true).join('\n')).toMatch(message)
  })
})

describe('a record', () => {
  const check = (over: object) => checkRecord(record(over), manifest, []).join('\n')

  it('passes when complete', () => {
    expect(check({})).toBe('')
  })

  it.each([
    ['a source that is not approved', { sourceId: 'held' }, /not "approved"/],
    ['a source that is not listed', { sourceId: 'other' }, /not listed/],
    ['a changed license', { license: 'MIT' }, /license differs/],
    ['missing attribution', { attribution: '' }, /attribution differs/],
    ['the rule text', { text: 'Heal one Grit' }, /unknown field "text"/],
    ['a long note', { note: 'x'.repeat(MAX_NOTE + 1) }, /at most/],
    ['no hash', { sha256: '' }, /SHA-256/],
    ['gaps on a full rule', { gaps: ['spatial'] }, /full rule has no gaps/],
    ['a partial rule with no gap', { coverage: 'partial' }, /names its gaps/],
    ['an unknown gap', { coverage: 'partial', gaps: ['magic'] }, /unknown gap/],
    ['a manual rule that holds a rule', { coverage: 'manual', gaps: ['spatial'] }, /manual rule is null/],
    ['a full rule with no rule', { rule: null }, /needs its rule/],
    ['a rule the format refuses', { rule: step({ do: 'run' }) }, /unknown action/],
    ['a bad first rating', { draft: { coverage: 'partial', gaps: [] } }, /draft/],
  ])('is refused with %s', (_, over, message) => {
    expect(check(over)).toMatch(message)
  })

  it('may not share its id', () => {
    expect(checkSet([{ records: [record(), record()] }], manifest, []).join()).toMatch(/used twice/)
  })

  it('checks roll type files the same way', () => {
    const file: RollTypes = { sourceId: 'held', license: 'CC-BY-4.0', attribution: 'By Nobody', checks: {} }
    expect(checkRollTypes(file, manifest).join('\n')).toMatch(/not "approved"[\s\S]*lists no checks/)
  })
})

describe('the committed labels', () => {
  const repo = parseManifest(read('../data-sources.json'))
  const files = folder<LabelFile>('../labels/records')
  const rollTypes = folder<RollTypes>('../labels/rolltypes')
  const gameSets = folder<GameSetFile>('../labels/gamesets')
  const shared = folder<SharedFile>('../labels/shared')
  const records = files.flatMap((file) => file.records)
  const plan = JSON.parse(read('../labels/sampling.json')) as Sampling

  it('are all valid, from approved and credited sources', () => {
    expect(checkSet(files, repo, rollTypes, gameSets, shared)).toEqual([])
  })

  it('give every sampled game its shared definitions', () => {
    for (const { sourceId } of plan.sources) expect(shared.map((s) => s.sourceId)).toContain(sourceId)
  })

  it("copy our own games' numbers from /data, so they can't drift", () => {
    const data = (name: string) => JSON.parse(read(`../../../data/${name}`)) as unknown
    expect(shared.flatMap((file) => dataProblems(file, data))).toEqual([])
  })

  it('give every sampled game an action economy, or say why it has none', () => {
    for (const { sourceId } of plan.sources) {
      const file = gameSets.find((g) => g.sourceId === sourceId)!
      expect(file).toBeDefined()
      expect(Boolean(file.actionEconomy) !== Boolean(file.none)).toBe(true)
    }
  })

  it('spend action slots and limits through actions, not by hand', () => {
    const spelled = records.filter((r) => r.sourceId === 'dnd-srd-5.2.1' && r.category === 'spells')
    for (const r of spelled) {
      expect(Object.keys((r.rule as { actions?: object }).actions ?? {})).toContain('cast')
      expect(JSON.stringify((r.rule as { effects?: object }).effects ?? {})).not.toMatch(/slots\d|"property":"slots"/)
    }
    for (const key of ['15542925', '306de0c7', '3b09884d', '0b921d60', '063b05a3']) {
      expect((records.find((r) => r.id.endsWith(key))!.rule as { actions?: object }).actions).toBeDefined()
    }
  })

  it('hold as many rules as the sample asks for, between 200 and 300', () => {
    for (const { sourceId, categories } of plan.sources) {
      for (const { id, quota } of categories) {
        expect(records.filter((r) => r.sourceId === sourceId && r.category === id)).toHaveLength(quota)
      }
    }
    expect(records.length).toBeGreaterThanOrEqual(200)
    expect(records.length).toBeLessThanOrEqual(300)
  })

  it('include Emberreach, a 2d6 game, a dice pool game and another d20 game', () => {
    const sources = new Set(records.map((r) => r.sourceId))
    for (const id of ['emberreach', 'dnd-srd-5.2.1', 'dungeon-world-data', 'blades-in-the-dark-srd']) {
      expect(sources.has(id)).toBe(true)
      expect(rollTypes.some((r) => r.sourceId === id)).toBe(true)
    }
  })

  it('never rate a rule worse after the format change', () => {
    const rank = { manual: 0, partial: 1, full: 2 }
    for (const r of records) if (r.draft) expect(rank[r.coverage]).toBeGreaterThanOrEqual(rank[r.draft.coverage])
  })
})

describe('sampling', () => {
  it('takes the paragraphs, list items and table rows of the chosen sections', () => {
    const markdown = [
      '# Game', '## 1. Rolls', 'A paragraph that is long enough', 'and carries on.', '',
      '- a list item that is long enough', '- short', '',
      '| Result | Outcome |', '|---|---|', '| Nine or less | You miss the mark |', '',
      '## 2. Other', 'This section is not chosen at all.',
    ].join('\n')
    expect(markdownBlocks('r.md', markdown, /> 1\. /)).toEqual([
      { locator: 'r.md#Game > 1. Rolls/1', text: 'A paragraph that is long enough and carries on.' },
      { locator: 'r.md#Game > 1. Rolls/2', text: '- a list item that is long enough' },
      { locator: 'r.md#Game > 1. Rolls/3', text: '| Result | Outcome |\n| Nine or less | You miss the mark |' },
    ])
  })

  it('takes the entries of a JSON map', () => {
    const data = { moves: { a: { name: 'Leap', text: 'Jump over a wide gap' }, b: { name: 'x' } } }
    expect(jsonEntries('d.json', data, 'moves', ['name', 'text'])).toEqual([
      { locator: 'd.json#moves.a', text: 'name: Leap\ntext: Jump over a wide gap' },
    ])
    expect(() => jsonEntries('d.json', data, 'none', ['name'])).toThrow(/nothing at "none"/)
  })

  it('splits plain text at the lines that start an entry, across page breaks', () => {
    const content = ['intro', '\fSpells', 'Spark', 'Level 1', 'Burns.', 'Gust', 'Level 2', 'Blows. ', 'End'].join('\n')
    const from = { kind: 'anchored', file: 't', start: '^Spells$', end: '^End$', anchor: '^Level \\d', back: 1 } as const
    expect(anchoredEntries('t', content, from)).toEqual([
      { locator: 't#Spark', text: 'Spark\nLevel 1\nBurns.' },
      { locator: 't#Gust', text: 'Gust\nLevel 2\nBlows.' },
    ])
    expect(() => anchoredEntries('t', content, { ...from, end: '^Nowhere$' })).toThrow(/matches the end/)
  })

  it('ends an entry at the title of one that is not sampled', () => {
    const long = 'A sentence that is long enough to be the start of a definition in a glossary.'
    const content = ['Terms', 'Prone [Condition]', long, 'Pace', long, 'Size', '', 'Tiny', 'Rest [Action]', long, 'End'].join('\n')
    const from = {
      kind: 'anchored', file: 't', start: '^Terms$', end: '^End$', anchor: '\\[(Condition|Action)\\]$', back: 0,
      split: "^[A-Z][A-Za-z0-9' ()-]{0,40}( \\[[A-Za-z ]+\\])?$", splitNext: '^[A-Z].{59,}',
    } as const
    expect(anchoredEntries('t', content, from).map((c) => c.text)).toEqual([
      `Prone [Condition]\n${long}`,
      `Rest [Action]\n${long}`,
    ])
    // A table cell is no title: the line after it is short.
    expect(anchoredEntries('t', content, { ...from, anchor: '^Pace$' })[0]!.text).toBe(`Pace\n${long}\nSize\n\nTiny`)
  })

  it('keeps the rule out of a locator that names an entry, and draws the order from the whole line', () => {
    const content = ['Traits', 'Bite. The beast bites hard.', 'Bite. Another beast bites.', 'End'].join('\n')
    const from = { kind: 'anchored', file: 't', start: '^Traits$', end: '^End$', anchor: '^[A-Z][a-z]+\\. ', back: 0 } as const
    const found = anchoredEntries('t', content, from)
    expect(found.map((c) => c.locator)).toEqual(['t#Bite', 't#Bite (2)'])
    expect(found.map((c) => c.key)).toEqual(['t#Bite. The beast bites hard.', 't#Bite. Another beast bites.'])
    const picked = pick('s', 'x', { id: 'c', quota: 2, from }, found, [])
    expect(picked.every((p) => !('key' in p))).toBe(true)
    expect(picked.map((p) => p.id.split(':')[2])).toEqual(found
      .map((c) => sha256(`s\nx\n${c.key}`).slice(0, 8)).sort())
    expect(copies({ ...record(), locator: 't#Bite. The beast bites hard and long, as beasts do.' },
      'Bite. The beast bites hard and long, as beasts do.')).toBe(true)
  })

  it('warns when an entry seems to hold the title of another', () => {
    const long = 'A sentence that is long enough to be the start of a definition in a glossary.'
    expect(strayTitles(['Spark', long, 'Fire burns.', 'Encounter', long].join('\n'))).toEqual(['Encounter'])
    expect(strayTitles(['Spark', long, 'Size', 'Tiny'].join('\n'))).toEqual([])
  })

  const category: Category = { id: 'c', quota: 3, from: { kind: 'markdown', files: [], sections: '' } }
  const candidates = [1, 2, 3, 4, 5, 6].map((n) => ({ locator: `f#${n}`, text: `rule ${n}` }))

  it('picks in an order set by the seed, whatever order the candidates come in', () => {
    const first = pick('seed', 's', category, candidates, [])
    expect(first).toHaveLength(category.quota)
    expect(pick('seed', 's', category, [...candidates].reverse(), [])).toEqual(first)
    expect(pick('another', 's', category, candidates, [])).not.toEqual(first)
    expect(first[0]!.sha256).toBe(sha256(first[0]!.text))
  })

  it('replaces a skipped pick with the next in order', () => {
    const four = pick('seed', 's', { ...category, quota: 4 }, candidates, [])
    const skip = [{ sourceId: 's', locator: four[0]!.locator, reason: 'advice' }]
    expect(pick('seed', 's', category, candidates, skip)).toEqual(four.slice(1))
  })
})

describe('the report', () => {
  const records = [
    record({ id: '1' }),
    record({ id: '2', draft: { coverage: 'manual', gaps: ['modifier'] }, reviewed: 'agree', review: { round: 1 } }),
    record({ id: '3', coverage: 'partial', gaps: ['spatial'], reviewed: 'disagree', review: { round: 1, kind: 'rule' } }),
    record({ id: '4', coverage: 'manual', gaps: ['spatial', 'judgment'], rule: null }),
  ]
  const text = report(records)
  const [first, second] = text.split('## Round 2') as [string, string]

  it('counts each round, using the first rating for round 1', () => {
    expect(first).toContain('| All | 4 | 1 (25%) | 1 (25%) | 2 (50%) |')
    expect(second).toContain('| All | 4 | 2 (50%) | 1 (25%) | 1 (25%) |')
  })

  it('counts each gap, and where it is the only one', () => {
    expect(second).toContain('| `spatial` | 2 | 50% | 1 | 2 |')
    expect(Object.keys(GAPS).every((gap) => second.includes(`| \`${gap}\` |`))).toBe(true)
  })

  it('says how often a person disagreed, by round, kind and game, or that nobody checked', () => {
    expect(second).toContain('| Round 1 | 1 of 2 (50%) | 0 | 1 | 1 of 2 (50%) |')
    const later = [...records, record({ id: '5', reviewed: 'disagree', review: { round: 2, kind: 'rating' } })]
    expect(spotCheck(later)).toContain('| Round 2 | 1 of 1 (100%) | 1 | 0 | 1 of 1 (100%) |')
    expect(report([record()])).toContain('No record has been checked by a person.')
  })

  it('splits disagreements into labeling errors and format changes, counting both in each, from round 2', () => {
    const disagree = (id: string, cause: 'labeling' | 'format' | 'both', sourceId = 'made-up') =>
      record({ id, sourceId, reviewed: 'disagree', review: { round: 2, kind: 'rule', cause } })
    const later = [...records, disagree('5', 'labeling'), disagree('6', 'both'), disagree('7', 'format', 'other'),
      record({ id: '8', reviewed: 'agree', review: { round: 2 } })]
    const text = spotCheck(later)
    expect(text).toContain('| Round 2 | 2 of 4 (50%) | 2 of 4 (50%) | 1 | 2 / 1 | 0 / 1 |')
    expect(text).toContain('Round 1 was not split by cause.')
    expect(spotCheck(records)).not.toContain('### Labeling errors')
  })

  it.each([
    [{ reviewed: 'agree' }, /names its review round/],
    [{ reviewed: 'disagree', review: { round: 1 } }, /whether the rating or the rule/],
    [{ reviewed: 'agree', review: { round: 1, kind: 'rule' } }, /an agreement has no kind/],
    [{ review: { round: 1 } }, /an unchecked record has no review/],
    [{ reviewed: 'disagree', review: { round: 2, kind: 'rule' } }, /labeling, format or both/],
    [{ reviewed: 'disagree', review: { round: 2, kind: 'rule', cause: 'typo' } }, /a cause is labeling, format or both/],
    [{ reviewed: 'agree', review: { round: 2, cause: 'format' } }, /an agreement has no cause/],
  ])('refuses a review that doesn\'t add up: %o', (over, message) => {
    expect(checkRecord(record(over as Partial<RuleRecord>), manifest, []).join()).toMatch(message)
  })
})

describe('checking against the sources', () => {
  const source = 'When you stand your ground against a charging beast you may strike it first'
  const copied = source.split(' ').slice(0, COPIED_WORDS).join(' ')
  const picked = (id: string, text = source) => ({ id, text, sha256: sha256(text), locator: 'f', sourceId: 'made-up', category: 'a' }) as Picked
  const made = (over: Partial<RuleRecord> = {}) => record({ sha256: sha256(source), ...over })

  it('passes a record that copies nothing', () => {
    expect(verify([made({ note: 'Striking first is not written.' })], [picked('made-up:a:1')])).toEqual([])
  })

  it(`finds ${COPIED_WORDS} copied words in a note or a rule, and not fewer`, () => {
    expect(copies(made({ note: copied.toUpperCase() }), source)).toBe(true)
    expect(copies(made({ rule: { note: copied } }), source)).toBe(true)
    expect(copies(made({ note: copied.split(' ').slice(1).join(' ') }), source)).toBe(false)
    expect(verify([made({ note: copied })], [picked('made-up:a:1')]).join()).toMatch(/repeats/)
  })

  it('finds changed text, an unsampled record and an unlabeled pick', () => {
    expect(verify([made()], [picked('made-up:a:1', 'Different text')]).join()).toMatch(/source text changed/)
    expect(verify([made()], [picked('other')]).join('\n')).toMatch(/not in the sample[\s\S]*not labeled/)
  })

  it('writes the same seeded sample for a person to check', () => {
    const records = Array.from({ length: REVIEW_SIZE + 10 }, (_, n) => made({ id: `r${n}` }))
    const sheet = reviewSheet('seed', records, [])
    expect(sheet.match(/^## /gm)).toHaveLength(REVIEW_SIZE)
    expect(reviewSheet('seed', [...records].reverse(), [])).toBe(sheet)
  })

  it('leaves out records already checked, so a second round is all new', () => {
    const records = Array.from({ length: REVIEW_SIZE * 2 }, (_, n) => made({ id: `r${n}` }))
    const ids = (sheet: string) => [...sheet.matchAll(/^## \d+\. (\S+)/gm)].map((m) => m[1]!)
    const first = ids(reviewSheet('seed', records, []))
    const checked = records.map((r) => (first.includes(r.id) ? { ...r, reviewed: 'agree' as const, review: { round: 1 } } : r))
    const second = reviewSheet('seed', checked, [], 2)
    expect(second).toMatch(/^# Spot-check, round 2: 30 of 60 records/)
    expect(ids(second).filter((id) => first.includes(id))).toEqual([])
    expect(ids(second)).toHaveLength(REVIEW_SIZE)
  })
})
