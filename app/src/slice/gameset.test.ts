// The Fissionbreak GameSet and the table engine kept honest (VTTER-133): the engine names no Fissionbreak term, and the
// numbers written in the GameSet's rules (the ones its shared definitions don't point at /data) match data/fissionbreak.json.

import { describe, expect, it } from 'vitest'
import numbers from '../../../data/fissionbreak.json'
import { fissionbreak } from './fissionbreak.ts'

const engineFiles = import.meta.glob('../engine/gameset/*.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

/** Words of the object model, the rule format and the app's map that a game may also use as a name. */
const FORMAT_WORDS = new Set(['side', 'name', 'dice', 'open'])

function gameSetTerms(): string[] {
  const def = fissionbreak.def
  const keys = (value: unknown) => Object.keys((value ?? {}) as object)
  const tables = fissionbreak.tables
  const terms = [
    def.gameSet,
    ...keys(tables),
    ...Object.values(tables).flatMap((t) => [...keys(t.properties), ...keys(t.rows)]),
    ...keys(def.properties), ...keys(def.effects), ...keys(def.conditions), ...keys(def.actions), ...keys(def.diceChecks),
    ...(def.map?.properties ?? []).map((p) => p.name),
  ]
  return [...new Set(terms)].filter((t) => !FORMAT_WORDS.has(t))
}

describe('the table engine', () => {
  it('has its files', () => {
    expect(Object.keys(engineFiles).length).toBeGreaterThanOrEqual(5)
  })

  for (const [file, source] of Object.entries(engineFiles)) {
    if (file.endsWith('.test.ts')) continue
    it(`${file.split('/').pop()} names no Fissionbreak term`, () => {
      // Code only: comments may explain, but they name no game either.
      const found = gameSetTerms().filter((term) => new RegExp(`(?<![\\w-])${term.replace(/[-.]/g, '\\$&')}(?![\\w-])`, 'i').test(source))
      expect(found).toEqual([])
    })
  }
})

describe('the Fissionbreak GameSet', () => {
  const def = fissionbreak.def as unknown as {
    diceChecks: Record<string, { dice: string; again?: number }>
    effects: Record<string, { do: string; dice?: string; bands?: unknown }[]>
    map: { properties: { name: string; cost?: number }[] }
  }

  it('rolls the dice data/fissionbreak.json names', () => {
    expect(def.diceChecks.pull!.dice.endsWith(` ${numbers.activation.die}`)).toBe(true)
    expect(def.diceChecks.pull!.again).toBe(numbers.activation.splitOn)
    expect(def.diceChecks.attack!.dice).toBe(`1${numbers.attack.die}`)
    const breakRoll = def.effects['break-check']!.find((s) => s.do === 'roll')!
    expect(breakRoll.dice).toBe(`1${numbers.breakCheck.die}`)
  })

  it('has the Break check bands data/fissionbreak.json gives', () => {
    expect(def.effects['break-check']!.find((s) => s.do === 'pick')!.bands).toEqual(numbers.breakCheck.bands)
  })

  it('costs what data/fissionbreak.json says to enter a Difficult hex', () => {
    expect(def.map.properties.find((p) => p.name === 'difficult')!.cost).toBe(numbers.movement.difficultCost)
  })
})
