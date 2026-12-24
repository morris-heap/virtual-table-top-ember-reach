/**
 * The format's dice pools, numbers asked for, `each`, spatial functions, `hex-facing` and `removedWhen` (VTTER-133,
 * docs/decisions/2026-12-04-dice-pools-and-hex-facing.md), checked on Fissionbreak's draft and its shared definitions.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { publishVersion } from '../src/gameset/publish.ts'
import { gather } from '../../gameset-guard/sections.mjs'
import { checkDefinition, type GameSetDefinition } from '../src/gameset/schema.ts'
import { checkEconomy, checkRoll } from '../src/rules/check.ts'
import type { SharedFile } from '../src/rules/records.ts'

const read = (path: string) => JSON.parse(readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8'))
const materials = (read('../../../data/materials.json') as { materials: { id: string }[] }).materials.map((m) => m.id)
const draft = read('../drafts/fissionbreak.json') as GameSetDefinition
const shared = read('../labels/shared/fissionbreak.json') as SharedFile

const sections = gather(fileURLToPath(new URL('../../../', import.meta.url)), 'fissionbreak')

/** Fissionbreak as a version holds it: the draft with its shared definitions and its settings files copied in. */
function whole(): GameSetDefinition {
  const { definition, problems } = publishVersion(structuredClone(draft), shared, { materials, exists: false }, { sections })
  if (!definition) throw new Error(problems.join('\n'))
  return definition
}
/** What publishing refuses in the draft once `change` is made: publishing runs the whole GameSet check. */
const problems = (change: (def: any) => void) => {
  const def = structuredClone(draft)
  change(def)
  const merged = publishVersion(def, shared, { materials, exists: false }, { sections })
  return merged.problems.join('\n')
}

describe('Fissionbreak 0.1.4', () => {
  it('publishes: its draft and shared definitions pass the check', () => {
    expect(checkDefinition(whole(), { materials }).problems).toEqual([])
  })

  it('matches the published version file', () => {
    expect(whole()).toEqual(read('../../../data/gamesets/fissionbreak/versions/0.1.4.json'))
  })
})

describe('dice pools', () => {
  it('keeps every die with keep "all", and refuses another keep', () => {
    expect(checkRoll({ type: 'dice-pool', dice: 'pull d6', keep: 'all', again: 6 }, 'pull')).toEqual([])
    expect(checkRoll({ type: 'dice-pool', dice: 'pull d6', keep: 'most' }, 'pull')).toEqual(['pull: "keep" must be highest, lowest or all'])
  })

  it('needs a pool Property for roll into', () => {
    expect(problems((d) => { d.effects.activate[2].into = 'two words' })).toMatch(/"into" names the pool Property/)
  })

  it('pays one die of at least a value, and refuses both row and atLeast', () => {
    expect(problems((d) => { d.actions.vent.cost.pay.dice = { atLeast: 1, row: { face: 1 } } })).toMatch(/needs exactly one of row, atLeast/)
    expect(problems((d) => { d.actions.vent.cost.pay.dice = { atLeast: 'ventDie +' } })).toMatch(/atLeast: Unexpected end/)
  })

  it('takes an economy with a pool and no slots, and refuses one with neither', () => {
    expect(checkEconomy({ turnOrder: 'free', pool: { property: 'dice', clears: 'end-of-turn' } }, 'economy').problems).toEqual([])
    expect(checkEconomy({ turnOrder: 'free' }, 'economy').problems).toEqual(['economy: needs slots, or a pool'])
    expect(checkEconomy({ turnOrder: 'free', pool: { property: 'dice', clears: 'dusk' } }, 'economy').problems)
      .toEqual(['economy.pool: no event "dusk" to refresh on'])
    expect(checkEconomy({ turnOrder: 'free', pool: { property: 'dice' }, firstSide: { highest: 'flux' } }, 'economy').problems)
      .toContain('economy.firstSide: is { lowest: <Property> }')
  })

  it('stores a pool as die faces', () => {
    expect(problems((d) => { d.properties = { spare: { type: 'pool', default: ['six'] } } })).toMatch(/must be a list of die faces/)
  })
})

describe('numbers, rows and places', () => {
  it('asks for a number between min and max, and nothing else with it', () => {
    expect(problems((d) => { delete d.effects.activate[0].max })).toMatch(/a number needs both "min" and "max"/)
    expect(problems((d) => { d.effects.activate[0].options = ['a', 'b'] })).toMatch(/asks for a number, so it has no options or from/)
  })

  it('offers an action for each row of a table Property, and resolves the row\'s columns', () => {
    expect(problems((d) => { d.actions.fire.each = { in: 'weapons' } })).toMatch(/each is \{ in, as \}/)
    expect(problems((d) => { d.actions.fire.cost.pay.dice.atLeast = 'weapon.speed' })).toMatch(/"weapon\.speed" is read, but no/)
  })

  it('reads the map with distance, arc, sees and terrain, two arguments each', () => {
    expect(problems((d) => { d.actions.fire.when = 'distance(self) <= 4' })).toMatch(/Wrong number of arguments for distance/)
  })

  it('moves with hex-facing, and refuses a movement nobody built', () => {
    expect(problems((d) => { d.movement = 'teleport' })).toMatch(/movement: is one of hex, hex-facing/)
  })

  it('takes removedWhen on an Entity table only', () => {
    expect(problems((d) => { d.tables = { odd: { properties: { x: { type: 'int' } }, removedWhen: 'x > 1' } } }))
      .toMatch(/odd\.removedWhen: only an Entity table/)
  })

  it('fires the turn order\'s events', () => {
    expect(problems((d) => { d.handlers[2].on = 'end-of-round' })).toBe('')
    expect(problems((d) => { d.handlers[2].on = 'end-of-battle' })).toMatch(/no event "end-of-battle"/)
  })
})
