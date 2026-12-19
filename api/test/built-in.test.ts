// The built-in adventures come from data/adventures through the generated data/gamesets/built-ins.json (VTTER-252), so a
// new one needs no code change.
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { BUILT_IN_IDS, builtInId, findBuiltIn, fullBuiltIn, listBuiltIns } from '../src/built-in.ts'
import { adventureRulesOf } from '../src/gameset.ts'

const DIR = new URL('../../data/adventures/', import.meta.url)
const FILES = readdirSync(DIR).filter(f => f.endsWith('.json')).sort()
const read = (file: string) => JSON.parse(readFileSync(new URL(file, DIR), 'utf8')) as { id: string; formerIds?: string[] }

describe('the built-in adventures', () => {
  it('are every file in data/adventures, each for a GameSet with adventure rules', () => {
    expect(BUILT_IN_IDS).toEqual(FILES.map(f => f.replace('.json', '')))
    for (const id of BUILT_IN_IDS) expect(adventureRulesOf(findBuiltIn(id)!.gameSet), id).toBeDefined()
  })

  it('are found by an id they had before, and any other id stays as it is', () => {
    const renamed = FILES.map(read).flatMap(a => (a.formerIds ?? []).map(old => [old, a.id]))
    expect(renamed).toContainEqual(['soot-kings-hearth', 'pocketwarden']) // Games saved before VTTER-199 hold it
    for (const [old, id] of renamed) {
      expect(builtInId(old)).toBe(id)
      expect(findBuiltIn(old)?.id).toBe(id)
    }
    expect(builtInId('constructor')).toBe('constructor')
    expect(findBuiltIn('nope')).toBeUndefined()
  })

  it('never send the file\'s note or former ids', () => {
    for (const sent of [...listBuiltIns(), ...BUILT_IN_IDS.map(id => fullBuiltIn(findBuiltIn(id)!))]) {
      expect(sent).not.toHaveProperty('formerIds')
      expect(sent).not.toHaveProperty('$comment')
    }
  })
})
