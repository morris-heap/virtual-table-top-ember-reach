/**
 * Shared definitions (design round 2, section 3), named checks, areas, live instances and the dead-end checks, on
 * made-up games. Tallowmarch is a made-up third-party game, and Hearthlings a made-up game of our own: nothing here
 * comes from a real source, and nothing ships.
 */
import { describe, expect, it } from 'vitest'
import { checkDefinition } from '../src/gameset/schema.ts'
import { parseManifest } from '../src/manifest.ts'
import { checkRoll, checkRule, rollWarning } from '../src/rules/check.ts'
import {
  addedActions, checkRecord, checkShared, dataProblems, escapesReport, gameProblems, OWN_WORK, readByOf, sharedCounts, type Gap,
  type LabelFile, type RollTypes,
  type RuleRecord, type SharedFile,
} from '../src/rules/records.ts'
import { pebblefall } from './fixtures/pebblefall.ts'

const manifest = parseManifest(JSON.stringify({
  sources: [
    { id: 'tallow', name: 'Tallowmarch', status: 'approved', license: 'CC-BY-4.0', attribution: 'By Nobody' },
    { id: 'hearth', name: 'Hearthlings', status: 'approved', license: OWN_WORK, attribution: 'Not required' },
  ],
}))
const label = { locator: 'core#tallies', coverage: 'full' as const, gaps: [] as Gap[] }

/** Tallowmarch's shared definitions: a creature with a derived Guard, a candle table with live instances, one area. */
function tallow(over: Partial<SharedFile> = {}): SharedFile {
  return {
    sourceId: 'tallow',
    license: 'CC-BY-4.0',
    attribution: 'By Nobody',
    properties: { dusk: { type: 'int', min: 0, default: 0, ...label } },
    tables: {
      creature: {
        ...label,
        object: 'entity',
        properties: {
          nerve: { type: 'int', min: 0 },
          guard: { type: 'formula', value: '10 + nerve' },
          burns: { type: 'int', min: 0, default: 0 },
        },
      },
      candles: {
        ...label,
        properties: { wicks: { type: 'int', min: 1 } },
        rows: { taper: { wicks: 3 } },
        instance: { lit: { type: 'int', min: 0, max: 'wicks', default: 'wicks' }, owner: { type: 'string' } },
      },
      areas: {
        ...label,
        coverage: 'partial',
        gaps: ['spatial'],
        properties: { parameters: { type: 'string' }, origin: { type: 'string' }, includesOrigin: { type: 'boolean' } },
        rows: { ring: { parameters: 'radius', origin: 'point', includesOrigin: true } },
      },
    },
    none: { clocks: 'The game keeps no clocks.' },
    ...over,
  }
}

const rollTypes: RollTypes[] = [{
  sourceId: 'tallow', license: 'CC-BY-4.0', attribution: 'By Nobody',
  checks: {
    'singe-attack': {
      coverage: 'full', gaps: [],
      check: { type: 'add-and-beat', dice: '1d20', add: 'nerve', against: 'target.guard', traits: ['attack', 'fire'], resolution: 'attack-roll' },
    },
  },
}]

const record = (key: string, rule: object): RuleRecord => ({
  id: `tallow:core:${key}`, sourceId: 'tallow', license: 'CC-BY-4.0', attribution: 'By Nobody', category: 'core',
  locator: `core#${key}`, sha256: '0'.repeat(64), coverage: 'full', gaps: [], rule, labeledBy: 'agent', reviewed: false,
})
const files = (...records: RuleRecord[]): LabelFile[] => [{ records }]

/** A rule that writes `burns`, which the shared definitions declare and nothing in the sample reads. */
const scorch = record('scorch', {
  effects: { scorch: [{ do: 'add', target: 'target', property: 'burns', value: 1 }] },
  actions: { singe: { cost: {}, steps: [
    { do: 'roll', check: 'singe-attack', as: 'attackRoll' },
    { do: 'apply', effect: 'scorch', target: 'target', when: 'attackRoll.total >= target.guard' },
  ], grantedBy: 'basic' } },
})

describe('a shared file', () => {
  it('passes when it is labeled and well formed', () => {
    expect(checkShared(tallow(), manifest)).toEqual([])
  })

  it('refuses a stamp that differs from the manifest', () => {
    expect(checkShared(tallow({ license: 'MIT' }), manifest).join('\n')).toMatch(/license differs/)
  })

  it('refuses an entry with no locator, and one with no rating', () => {
    const noLocator = tallow()
    delete (noLocator.properties!.dusk as Partial<typeof label>).locator
    expect(checkShared(noLocator, manifest).join('\n')).toMatch(/properties\.dusk: needs the locator/)
    const unrated = tallow()
    delete (unrated.properties!.dusk as Partial<typeof label>).coverage
    expect(checkShared(unrated, manifest).join('\n')).toMatch(/coverage must be full, partial or manual/)
  })

  it('refuses a table cell of the wrong type', () => {
    const bad = tallow()
    ;(bad.tables!.candles!.rows as Record<string, object>).taper = { wicks: 'three' }
    expect(checkShared(bad, manifest).join('\n')).toMatch(/rows\.taper\.wicks: must be a whole number/)
  })

  it('refuses an unknown kind, and a kind it both lacks and defines', () => {
    expect(checkShared(tallow({ none: { lanterns: 'none' } }), manifest).join('\n')).toMatch(/none\.lanterns: is one of/)
    expect(checkShared(tallow({ none: { areas: 'none' } }), manifest).join('\n')).toMatch(/says it has none, but defines the table/)
  })

  it('counts its definitions and readBy for the report', () => {
    const counted = sharedCounts(tallow())
    expect(counted).toEqual({ kinds: { properties: 1, tables: 3 }, readBy: 0, none: ['clocks'] })
  })
})

describe('readBy', () => {
  const excused = () => {
    const file = tallow()
    ;(file.tables!.creature!.properties as Record<string, object>).burns = { type: 'int', min: 0, default: 0, readBy: 'core#embers' }
    return file
  }

  it('refuses a Property written that no rule reads', () => {
    expect(gameProblems(files(scorch), rollTypes, [], [tallow()])).toContain('tallow:core:scorch: no rule reads "burns"')
  })

  it('passes it in a third-party file that names the rule outside the sample that reads it', () => {
    expect(readByOf(excused())).toEqual(new Map([['burns', 'tables.creature.properties.burns']]))
    expect(gameProblems(files(scorch), rollTypes, [], [excused()])).toEqual([])
  })

  it('fails as stale once a rule in the sample reads it', () => {
    const reader = record('embers', { modifiers: [{ on: 'roll:singe-attack', op: 'add', value: 1, when: 'target.burns > 0' }] })
    expect(gameProblems(files(scorch, reader), rollTypes, [], [excused()]).join('\n')).toMatch(/readBy is stale/)
  })

  it('fails when no rule writes what it excuses', () => {
    expect(gameProblems(files(), rollTypes, [], [excused()]).join('\n')).toMatch(/readBy excuses a Property no rule writes/)
  })

  it('is refused in our own work, which is published and needs a real reader', () => {
    const own: SharedFile = { ...excused(), sourceId: 'hearth', license: OWN_WORK, attribution: 'Not required' }
    expect(checkShared(own, manifest).join('\n')).toMatch(/readBy is for labeled third-party games/)
  })

  it('is refused in a GameSet version', () => {
    const def = pebblefall()
    ;(def.tables!.walker!.properties!.wear as unknown as Record<string, unknown>).readBy = 'core#wear'
    expect(checkDefinition(def, { materials: ['none', 'mud', 'stone'] }).problems.join('\n')).toMatch(/readBy is only for labeled rules/)
  })
})

describe('an action added to start an effect', () => {
  const withAdded = (added: unknown) => record('flare', {
    effects: { flare: [{ do: 'add', target: 'game', property: 'dusk', value: 1 }] },
    actions: { flare: { effect: 'flare', grantedBy: 'basic', added } },
  })
  const manifestTallow = manifest

  it('is labeled like a record, and the rule check never sees the label', () => {
    const ok = withAdded({ locator: 'core#flare', coverage: 'full', gaps: [] })
    expect(checkRecord(ok, manifestTallow, rollTypes, [], [], [tallow()])).toEqual([])
    expect(addedActions([ok])).toEqual([{ id: 'tallow:core:flare', at: 'actions.flare', added: { locator: 'core#flare', coverage: 'full', gaps: [] } }])
  })

  it('needs its source locator and a rating', () => {
    expect(checkRecord(withAdded({ coverage: 'full', gaps: [] }), manifestTallow, rollTypes, [], [], [tallow()]).join('\n'))
      .toMatch(/actions\.flare\.added: names the source rule/)
    expect(checkRecord(withAdded({ locator: 'core#flare', coverage: 'partial', gaps: [] }), manifestTallow, rollTypes, [], [], [tallow()]).join('\n'))
      .toMatch(/a partial rule names its gaps/)
  })

  it('is listed with every readBy in the report', () => {
    const file = tallow()
    ;(file.tables!.creature!.properties as Record<string, object>).burns = { type: 'int', min: 0, default: 0, readBy: 'core#embers' }
    const listed = escapesReport([file], [withAdded({ locator: 'core#flare', coverage: 'full', gaps: [] })])
    expect(listed).toMatch(/\| tallow \| `burns` \| tables\.creature\.properties\.burns \| core#embers \|/)
    expect(listed).toMatch(/\| tallow:core:flare \| actions\.flare \| core#flare \| full \|/)
    expect(listed).toMatch(/2 escapes in all/)
  })
})

describe('dead ends and names across a game', () => {
  it('refuses a name nothing defines', () => {
    const reads = record('a', { modifiers: [{ on: 'roll:singe-attack', op: 'add', value: 'target.soot' }] })
    expect(gameProblems(files(reads), rollTypes, [], [tallow()])).toContain('tallow: "target.soot" is read, but no formula, table, Property or local value defines it')
  })

  it('resolves names the shared definitions declare, and their formulas\' reads', () => {
    const reads = record('a', { modifiers: [{ on: 'roll:singe-attack', op: 'add', value: 'target.guard + game.dusk' }] })
    expect(gameProblems(files(reads), rollTypes, [], [tallow()]).filter((p) => p.includes('is read'))).toEqual([])
  })

  it('refuses an effect nothing starts', () => {
    const lonely = record('a', { effects: { flicker: [{ do: 'add', property: 'dusk', value: 1 }] } })
    expect(gameProblems(files(lonely), rollTypes, [], [tallow()])).toContain('tallow:core:a: nothing starts the effect "flicker"')
  })

  it('refuses the same in a GameSet version', () => {
    const def = pebblefall()
    def.effects = { ...(def.effects as object), idle: [{ do: 'add', target: 'self', property: 'wear', value: 1 }] }
    expect(checkDefinition(def, { materials: ['none', 'mud', 'stone'] }).problems).toContain('rules: nothing starts the effect "idle"')
    const unread = pebblefall()
    ;(unread.tables!.walker!.properties as Record<string, object>).dust = { type: 'int', min: 0, default: 0 }
    unread.effects = { hit: [{ do: 'add', target: 'target', property: 'wear', value: 'sling.harm' },
      { do: 'add', target: 'target', property: 'dust', value: 1 }] }
    expect(checkDefinition(unread, { materials: ['none', 'mud', 'stone'] }).problems).toContain('rules: no rule reads "dust"')
  })
})

describe('live instances', () => {
  const definition = (instance: object) => {
    const def = pebblefall()
    def.tables!.sling!.instance = instance as never
    return checkDefinition(def, { materials: ['none', 'mud', 'stone'] }).problems.join('\n')
  }

  it('accepts a formula bound over the row, and a Property with no default, set when the instance is made', () => {
    expect(definition({ stones: { type: 'int', min: 0, max: 'harm', default: 'harm' }, owner: { type: 'string' } })).toBe('')
  })

  it('refuses a bad default, and a formula bound that reads a missing column', () => {
    expect(definition({ stones: { type: 'int', min: 0, default: 'lots' } })).toMatch(/default reads "lots"/)
    expect(definition({ stones: { type: 'int', min: 0, max: 'weight' } })).toMatch(/max reads "weight"/)
    expect(definition({ stones: { type: 'int', min: 0, default: -1 } })).toMatch(/default is below the minimum/)
  })

  it('refuses an instance Property named like a column', () => {
    expect(definition({ aim: { type: 'int' } })).toMatch(/is also a column/)
  })

  it('lets a rule reach an instance through a local, and only its columns and Properties', () => {
    const chosen = (property: string) => record('c', {
      actions: { relight: { cost: {}, steps: [
        { do: 'ask', who: 'player', from: 'candles', as: 'candle' },
        { do: 'set', property: `candle.${property}`, value: 'candle.wicks' },
      ], grantedBy: 'basic' } },
    })
    expect(gameProblems(files(chosen('lit')), rollTypes, [], [tallow()]).filter((p) => p.includes('is read'))).toEqual([])
    // Written through the local, it is the instance Property candles.lit, which nothing here reads.
    expect(gameProblems(files(chosen('lit')), rollTypes, [], [tallow()])).toContain('tallow:core:c: no rule reads "candles.lit"')
    const missing = record('d', { modifiers: [{ on: 'roll:singe-attack', op: 'add', value: 1, when: 'candle.smoke > 0' }],
      actions: { look: { cost: {}, steps: [{ do: 'ask', who: 'player', from: 'candles', as: 'candle' }], grantedBy: 'basic' } } })
    expect(gameProblems(files(missing), rollTypes, [], [tallow()]).join('\n')).toMatch(/"candle\.smoke" is read/)
  })

  it('gives an instance\'s own action the instance by name, to pay with', () => {
    const snuff = record('e', { actions: { snuff: {
      instance: { table: 'candles', as: 'candle' }, cost: { pay: { 'candle.lit': 1 } }, steps: [{ do: 'add', property: 'dusk', value: 1, target: 'game' }],
      grantedBy: { item: 'Candle' },
    } } })
    expect(gameProblems(files(snuff), rollTypes, [], [tallow()]).filter((p) => p.includes('is read'))).toEqual([])
    expect(checkRule(snuff.rule, { defined: { tables: ['candles'] } }).problems).toEqual([])
    expect(checkRule({ actions: { snuff: { instance: { table: 'candles' }, builtIn: 'manual', grantedBy: 'basic' } } }).problems.join('\n'))
      .toMatch(/instance is \{ table, as \}/)
  })
})

describe('named checks', () => {
  it('take traits and a resolution', () => {
    expect(checkRoll({ type: 'add-and-beat', dice: '1d20', add: 'x', against: 'y', traits: ['save', 'area'], resolution: 'save' }, 'c')).toEqual([])
  })

  it('refuse an attack or save with no resolution, and an unknown resolution', () => {
    expect(checkRoll({ type: 'add-and-beat', dice: '1d20', add: 'x', against: 'y', traits: ['attack'] }, 'c').join('\n')).toMatch(/says how it resolves/)
    expect(checkRoll({ type: 'add-and-beat', dice: '1d20', add: 'x', against: 'y', resolution: 'contest' }, 'c').join('\n')).toMatch(/resolution is one of/)
    expect(checkRoll({ type: 'add-and-beat', dice: '1d20', add: 'x', against: 'y', traits: 'attack' }, 'c').join('\n')).toMatch(/traits must be a list/)
  })

  it('let a modifier or handler match every roll with a trait, and refuse a trait no check has', () => {
    const rule = (on: string) => ({ modifiers: [{ on, op: 'add', value: 1 }] })
    expect(checkRule(rule('trait:fire'), { traits: ['attack', 'fire'] }).problems).toEqual([])
    expect(checkRule(rule('trait:frost'), { traits: ['attack', 'fire'] }).problems.join('\n')).toMatch(/no DiceCheck of the game has the trait "frost"/)
    const handler = (on: string) => ({ handlers: [{ on, apply: [{ do: 'add', property: 'roll', value: 1 }] }] })
    expect(checkRule(handler('rolled:trait:fire'), { traits: ['fire'] }).problems).toEqual([])
    expect(checkRule(handler('rolled:trait:frost'), { traits: ['fire'] }).problems.join('\n')).toMatch(/no event "rolled:trait:frost"/)
  })

  it('warn about a d20 check that adds nothing', () => {
    expect(rollWarning({ type: 'add-and-beat', dice: '1d20', against: 'dc' })).toMatch(/adds nothing/)
    expect(rollWarning({ type: 'add-and-beat', dice: '1d20', add: 'nerve', against: 'dc' })).toBeUndefined()
  })
})

describe('dice from a Property', () => {
  it('rolls the dice a dice Property holds, and reads that Property', () => {
    const rule = { effects: { hit: [{ do: 'roll', dice: 'weapon.damageDie', as: 'damageRoll' }] } }
    const checked = checkRule(rule)
    expect(checked.problems).toEqual([])
    expect(checked.facts.reads).toContain('weapon.damageDie')
    expect(checkRule({ effects: { hit: [{ do: 'roll', dice: '2 d six', as: 'damageRoll' }] } }).problems.join('\n')).toMatch(/name a dice Property/)
  })
})

describe('areas', () => {
  const rule = (area: object) => ({ actions: { burst: { area, builtIn: 'manual', grantedBy: 'basic' } } })
  const areas = { ring: ['radius'], tube: ['radius', 'height'] }

  it('take a shape the game has, with exactly its parameters', () => {
    expect(checkRule(rule({ shape: 'tube', from: 'self', radius: 10, height: 20 }), { areas }).problems).toEqual([])
  })

  it('refuse an unknown shape, a missing or extra parameter, and any shape in a game with no areas table', () => {
    expect(checkRule(rule({ shape: 'cone', length: 30 }), { areas }).problems.join('\n')).toMatch(/no area shape "cone"/)
    expect(checkRule(rule({ shape: 'tube', radius: 10 }), { areas }).problems.join('\n')).toMatch(/a tube needs "height"/)
    expect(checkRule(rule({ shape: 'ring', radius: 10, length: 5 }), { areas }).problems.join('\n')).toMatch(/a ring has no "length"/)
    expect(checkRule(rule({ shape: 'ring', radius: 10 }), { areas: {} }).problems.join('\n')).toMatch(/has no areas table/)
  })

  it('need the areas table to have its columns', () => {
    const def = pebblefall()
    def.tables!.areas = { properties: { parameters: { type: 'string' } }, rows: { ring: { parameters: 'radius' } } }
    expect(checkDefinition(def, { materials: ['none', 'mud', 'stone'] }).problems.join('\n')).toMatch(/needs the string column "origin"/)
  })
})

describe('our own numbers', () => {
  const own = (over: Partial<SharedFile> = {}): SharedFile => ({
    sourceId: 'hearth', license: OWN_WORK, attribution: 'Not required',
    properties: { warmth: { type: 'int', min: 0, max: 6, ...label } },
    data: { 'properties.warmth.max': 'core.json#warmth.cap' },
    ...over,
  })
  const data = (cap: number) => (name: string) => (name === 'core.json' ? { warmth: { cap } } : undefined)

  it('pass when each number points at the /data value it equals', () => {
    expect(dataProblems(own(), data(6))).toEqual([])
  })

  it('fail when a pointed value differs, a number has no pointer, or a pointer is stale', () => {
    expect(dataProblems(own(), data(5)).join('\n')).toMatch(/max is 6, but core\.json#warmth\.cap is 5/)
    expect(dataProblems(own({ data: {} }), data(6)).join('\n')).toMatch(/properties\.warmth\.max is 6: point it/)
    expect(dataProblems(own({ data: { 'properties.warmth.max': 'core.json#warmth.cap', 'properties.x': 'core.json#x' } }), data(6)).join('\n'))
      .toMatch(/data\.properties\.x points at nothing/)
  })

  it('fail on a number written inside a formula, but not 0 or 1', () => {
    const file = own({ formulas: { glow: { value: 'warmth + 1', ...label }, blaze: { value: 'warmth * 3', ...label } } })
    expect(dataProblems(file, data(6))).toEqual(['shared hearth: formulas.blaze.value is "warmth * 3": point it at the /data value it copies in "data"'])
  })

  it('leave third-party files alone', () => {
    expect(dataProblems(tallow(), data(6))).toEqual([])
  })
})
