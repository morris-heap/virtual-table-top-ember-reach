/**
 * Finds every property in a parsed JSON value and profiles it. No code here is specific to any game.
 *
 * Paths: `$` is the whole file, `.name` a property, `[]` the items of an array and `{}` the records of a map
 * (the entries of an object whose keys are data, such as names, and not property names).
 */
import { flagsFor, type Flag } from './flags.ts'

export type JsonType = 'string' | 'integer' | 'number' | 'boolean' | 'null' | 'object' | 'array'
export type Scalar = string | number | boolean | null

export interface Property {
  path: string
  /** How many values of each type were found at this path. */
  types: Partial<Record<JsonType, number>>
  count: number
  /** For a named property, the objects that could have had it and the share that did. */
  of?: number
  frequency?: number
  examples: Scalar[]
  /** Listed when the path holds only a small set of scalars that repeat. */
  allowedValues?: Scalar[]
  /** Text that may be a rule or formula, as written. */
  possibleFormula?: { count: number; kinds: Flag[]; values: string[] }
}

export interface Group {
  path: string
  kind: 'array' | 'map'
  records: number
  /** The property names found on the records. */
  fields: string[]
  /** For a map, the keys that were folded into `{}`. */
  keys?: string[]
}

export interface Discovery {
  groups: Group[]
  properties: Property[]
}

export const MAX_EXAMPLES = 5
export const MAX_ALLOWED_VALUES = 12
const MAX_DEPTH = 200
const MIN_MIXED_RECORDS = 10
const MIN_MIXED_SHARE = 0.8

type JsonObject = Record<string, unknown>

export function typeOf(value: unknown): JsonType {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  if (typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'number'
  return typeof value as 'string' | 'boolean' | 'object'
}

export function propertyPath(parent: string, key: string): string {
  return /^[A-Za-z_$][\w$-]*$/.test(key) ? `${parent}.${key}` : `${parent}[${JSON.stringify(key)}]`
}

/**
 * The keys of these objects that name records in a map, rather than properties. Empty means this isn't a map.
 *
 * Records are objects that mostly share property names: at least half of a record's names are names that most
 * of the objects here have. In a map, every value is an object and on average the values pass that test. A large
 * object that also holds a few other properties (such as a version beside hundreds of records) folds only the
 * records, when there are enough of them and they are most of its entries.
 */
function mapKeys(objects: JsonObject[]): Set<string> {
  const none = new Set<string>()
  const entries = objects.flatMap((object) => Object.entries(object))
  const records = entries.map(([, value]) => value).filter((v): v is JsonObject => typeOf(v) === 'object')
  if (records.length < 2) return none
  const uses = new Map<string, number>()
  for (const record of records) {
    for (const key of Object.keys(record)) uses.set(key, (uses.get(key) ?? 0) + 1)
  }
  const common = new Set([...uses].filter(([, n]) => n > records.length / 2).map(([key]) => key))
  if (common.size === 0) return none
  const share = (record: unknown) => {
    if (typeOf(record) !== 'object') return 0
    const keys = Object.keys(record as JsonObject)
    return keys.length === 0 ? 0 : keys.filter((key) => common.has(key)).length / keys.length
  }

  if (records.length === entries.length) {
    const average = records.reduce((sum, record) => sum + share(record), 0) / records.length
    return average >= 0.5 ? new Set(entries.map(([key]) => key)) : none
  }

  const members = entries.filter(([, value]) => share(value) >= 0.5)
  if (members.length < MIN_MIXED_RECORDS || members.length < entries.length * MIN_MIXED_SHARE) return none
  const folded = new Set(members.map(([key]) => key))
  // A name that is also an ordinary property somewhere stays a property everywhere.
  for (const [key, value] of entries) if (share(value) < 0.5) folded.delete(key)
  return folded
}

function fieldNames(objects: JsonObject[]): string[] {
  const names = new Set<string>()
  for (const object of objects) for (const key of Object.keys(object)) names.add(key)
  return [...names]
}

function profile(path: string, values: unknown[], of?: number): Property {
  const types: Property['types'] = {}
  const distinct = new Set<Scalar>()
  const formulas = new Set<string>()
  const kinds = new Set<Flag>()
  let formulaCount = 0
  let scalars = 0
  for (const value of values) {
    const type = typeOf(value)
    types[type] = (types[type] ?? 0) + 1
    if (type === 'object' || type === 'array') continue
    scalars++
    distinct.add(value as Scalar)
    if (typeof value !== 'string') continue
    const flags = flagsFor(value)
    if (flags.length === 0) continue
    formulaCount++
    formulas.add(value)
    for (const flag of flags) kinds.add(flag)
  }
  const property: Property = { path, types, count: values.length, examples: [...distinct].slice(0, MAX_EXAMPLES) }
  if (of !== undefined) {
    property.of = of
    property.frequency = values.length / of
  }
  if (scalars === values.length && distinct.size <= MAX_ALLOWED_VALUES && distinct.size < scalars) {
    property.allowedValues = [...distinct]
  }
  if (formulaCount > 0) {
    property.possibleFormula = { count: formulaCount, kinds: [...kinds], values: [...formulas] }
  }
  return property
}

export function discover(value: unknown): Discovery {
  const groups: Group[] = []
  const properties: Property[] = []

  // All the values at one path are looked at together, so a path is folded or not in the same way everywhere.
  function visit(path: string, values: unknown[], depth: number, of?: number): void {
    if (depth > MAX_DEPTH) throw new Error(`The data is nested more than ${MAX_DEPTH} levels deep`)
    properties.push(profile(path, values, of))

    const objects = values.filter((v): v is JsonObject => typeOf(v) === 'object')
    if (objects.length > 0) {
      const folded = mapKeys(objects)
      const records: unknown[] = []
      // A Map, so a key such as "__proto__" is just another key.
      const byKey = new Map<string, unknown[]>()
      for (const object of objects) {
        for (const [key, child] of Object.entries(object)) {
          if (folded.has(key)) {
            records.push(child)
            continue
          }
          const list = byKey.get(key)
          if (list) list.push(child)
          else byKey.set(key, [child])
        }
      }
      for (const [key, children] of byKey) visit(propertyPath(path, key), children, depth + 1, objects.length)
      if (records.length > 0) {
        groups.push({
          path: `${path}{}`,
          kind: 'map',
          records: records.length,
          fields: fieldNames(records as JsonObject[]),
          keys: [...folded],
        })
        visit(`${path}{}`, records, depth + 1)
      }
    }

    const items: unknown[] = values.filter(Array.isArray).flat(1)
    if (items.length > 0) {
      const records = items.filter((v): v is JsonObject => typeOf(v) === 'object')
      if (records.length > 0) {
        groups.push({ path: `${path}[]`, kind: 'array', records: records.length, fields: fieldNames(records) })
      }
      visit(`${path}[]`, items, depth + 1)
    }
  }

  visit('$', [value], 0)
  return { groups, properties }
}
