import { describe, expect, it } from 'vitest'
import { uncovered } from '../src/coverage.ts'
import { discover, MAX_ALLOWED_VALUES, MAX_EXAMPLES, type Discovery } from '../src/discover.ts'

// All data here is made up. Third-party data never goes in the repository.
const at = (found: Discovery, path: string) => found.properties.find((p) => p.path === path)
const group = (found: Discovery, path: string) => found.groups.find((g) => g.path === path)
const numbered = <T>(count: number, make: (i: number) => T) => Array.from({ length: count }, (_, i) => make(i))

function catalog(data: unknown): Discovery {
  const found = discover(data)
  expect(uncovered(data, found)).toEqual([])
  const paths = found.properties.map((p) => p.path)
  expect(new Set(paths).size).toBe(paths.length)
  return found
}

describe('groups of similar records', () => {
  it('finds an array of objects', () => {
    const found = catalog({ things: [{ name: 'a' }, { name: 'b', size: 2 }] })
    expect(group(found, '$.things[]')).toEqual({ path: '$.things[]', kind: 'array', records: 2, fields: ['name', 'size'] })
  })

  it('finds a map of objects and lists the keys it folded', () => {
    const found = catalog({ pets: { rex: { legs: 4 }, tweety: { legs: 2 } } })
    expect(group(found, '$.pets{}')).toMatchObject({ kind: 'map', records: 2, keys: ['rex', 'tweety'] })
    expect(at(found, '$.pets{}.legs')).toMatchObject({ count: 2, of: 2, frequency: 1 })
    expect(at(found, '$.pets.rex')).toBeUndefined()
  })

  it('treats a file that is itself a map or an array as a group', () => {
    expect(group(catalog({ a: { n: 1 }, b: { n: 2 } }), '${}')?.records).toBe(2)
    expect(group(catalog([{ n: 1 }]), '$[]')?.records).toBe(1)
  })

  it('finds nested groups and pools them across their parents', () => {
    const found = catalog({
      teams: {
        red: { members: [{ name: 'a', gear: { rope: { kg: 1 }, lamp: { kg: 2 } } }] },
        blue: { members: [{ name: 'b', gear: { map: { kg: 0 } } }, { name: 'c' }] },
      },
    })
    expect(group(found, '$.teams{}.members[]')?.records).toBe(3)
    expect(group(found, '$.teams{}.members[].gear{}')).toMatchObject({ records: 3, keys: ['rope', 'lamp', 'map'] })
    expect(at(found, '$.teams{}.members[].gear{}.kg')?.count).toBe(3)
  })

  it('walks arrays of arrays', () => {
    const found = catalog({ grid: [[{ x: 1 }], [{ x: 2 }, { x: 3 }]] })
    expect(group(found, '$.grid[][]')?.records).toBe(3)
  })

  it('does not fold an ordinary object whose parts have different shapes', () => {
    const found = catalog({ settings: { party: { min: 1 }, movement: { cost: 2 } } })
    expect(found.groups).toEqual([])
    expect(at(found, '$.settings.party.min')).toBeDefined()
  })

  it('does not fold an object that has one record, or scalar values', () => {
    expect(catalog({ only: { a: { n: 1 } } }).groups).toEqual([])
    expect(catalog({ counts: { a: 1, b: 2 } }).groups).toEqual([])
  })

  it('folds the records of a large object that also holds a few other properties', () => {
    const data = {
      version: '1',
      extras: [1],
      ...Object.fromEntries(numbered(20, (i) => [`item_${i}`, { name: `n${i}`, cost: i }])),
    }
    const found = catalog(data)
    expect(group(found, '${}')?.records).toBe(20)
    expect(group(found, '${}')?.keys).not.toContain('version')
    expect(at(found, '$.version')).toBeDefined()
    expect(at(found, '$.item_0')).toBeUndefined()
  })

  it('leaves a small mixed object as it is', () => {
    const found = catalog({ title: 'x', first: { n: 1 }, second: { n: 2 } })
    expect(found.groups).toEqual([])
  })
})

describe('property profiles', () => {
  it('counts every type found at one path', () => {
    const found = catalog({ rows: [1, 2.5, 'two', true, null, {}, []].map((v) => ({ v })) })
    expect(at(found, '$.rows[].v')?.types).toEqual({
      integer: 1,
      number: 1,
      string: 1,
      boolean: 1,
      null: 1,
      object: 1,
      array: 1,
    })
    expect(at(found, '$.rows[].v')?.allowedValues).toBeUndefined()
  })

  it('reports how often a property is missing', () => {
    const found = catalog({ rows: [{ a: 1, b: 1 }, { a: 2 }, { a: 3 }, { a: 4 }] })
    expect(at(found, '$.rows[].b')).toMatchObject({ count: 1, of: 4, frequency: 0.25 })
  })

  it('keeps properties it knows nothing about, however they are named', () => {
    const data = JSON.parse('{"__proto__": 1, "constructor": 2, "has space": 3, "a.b": 4, "": 5, "$note": 6}')
    const paths = catalog(data).properties.map((p) => p.path)
    expect(paths).toEqual([
      '$',
      '$.__proto__',
      '$.constructor',
      '$["has space"]',
      '$["a.b"]',
      '$[""]',
      '$.$note',
    ])
  })

  it('gives a few distinct examples', () => {
    const found = catalog({ rows: numbered(40, (i) => ({ id: `id-${i}` })) })
    expect(at(found, '$.rows[].id')?.examples).toHaveLength(MAX_EXAMPLES)
  })

  it('lists allowed values only when a small set of scalars repeats', () => {
    const rows = (values: unknown[]) => at(catalog({ rows: values.map((v) => ({ v })) }), '$.rows[].v')
    expect(rows(['red', 'blue', 'red'])?.allowedValues).toEqual(['red', 'blue'])
    expect(rows(['red', 'blue'])?.allowedValues).toBeUndefined()
    const small = numbered(MAX_ALLOWED_VALUES, (i) => i)
    expect(rows([...small, ...small])?.allowedValues).toEqual(small)
    const large = numbered(MAX_ALLOWED_VALUES + 1, (i) => i)
    expect(rows([...large, ...large])?.allowedValues).toBeUndefined()
  })

  it('refuses data nested too deeply to walk', () => {
    let data: unknown = 1
    for (let i = 0; i < 500; i++) data = [data]
    expect(() => discover(data)).toThrow(/nested/)
  })
})

describe('text that may be a rule or formula', () => {
  const flagged = (text: string) => at(discover({ v: text }), '$.v')?.possibleFormula

  it.each(['+1BC', 'STR+1d6', '2d6', 'd20', '4dF', '-1 ongoing', '8 + 3/level', 'level+1', 'Grace + armor', 'STR-DEX'])(
    'flags %s and keeps it as written',
    (text) => {
      expect(flagged(text)?.values).toEqual([text])
    },
  )

  it.each(['A plain sentence.', 'level-1', '2026-11-25', 'well-worn', '3D', 'and/or', 'id2'])('leaves %s alone', (text) => {
    expect(flagged(text)).toBeUndefined()
  })

  it('counts every flagged value but lists each text once', () => {
    const found = discover({ rows: [{ v: '+1' }, { v: '+1' }, { v: 'none' }, { v: '1d4' }] })
    expect(at(found, '$.rows[].v')?.possibleFormula).toEqual({
      count: 3,
      kinds: ['modifier', 'dice'],
      values: ['+1', '1d4'],
    })
  })
})

describe('coverage check', () => {
  it('reports a path the catalog lacks', () => {
    expect(uncovered({ a: 1, b: [2] }, discover({ a: 1 }))).toEqual(['$.b', '$.b[]'])
  })
})
