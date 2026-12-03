/**
 * Name resolution (design round 2, section 3.1): every name a GameSet's rules read must be defined. A name resolves to
 * a local value (`as`, including a roll's `.total`, `.natural` and `.margin`), a value a condition carries
 * (`condition.<name>`, handed in with `with`), a formula, a table or one of its columns, a game Property (`game.<name>`),
 * or a Property of an Entity (`self.`, `target.`, `actor.`, or bare), following one `reference` or `table` Property to
 * its table's columns or its group's Properties.
 */
import type { Facts } from '../rules/check.ts'
import { ENTITIES, FormulaError, namesIn, parseFormula } from '../rules/formula.ts'
import type { GameSetDefinition, PropertyDecl } from './schema.ts'

type Obj = Record<string, unknown>
const isObject = (value: unknown): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value)
const declsOf = (value: unknown): Record<string, PropertyDecl> => (isObject(value) ? value as Record<string, PropertyDecl> : {})

/** Names `formula` reads, or none when it doesn't parse (the schema check reports that). */
function readsOf(formula: unknown): string[] {
  if (typeof formula !== 'string') return []
  try {
    return namesIn(parseFormula(formula)).names
  } catch (error) {
    if (!(error instanceof FormulaError)) throw error
    return []
  }
}

export function unresolvedNames(def: GameSetDefinition, facts: Pick<Facts, 'reads' | 'locals' | 'carried'>): string[] {
  const tables = isObject(def.tables) ? def.tables : {}
  const groups = isObject(def.groups) ? def.groups : {}
  const game = declsOf(def.properties)
  const formulas = isObject(def.formulas) ? def.formulas : {}
  const locals = new Set(facts.locals)
  const carried = new Set(facts.carried)
  const columns = (table: string) => declsOf(isObject(tables[table]) ? tables[table].properties : undefined)
  const groupProperties = (group: string) => declsOf(isObject(groups[group]) ? groups[group].properties : undefined)
  /** A table's column: declared, or, in a table with no declarations, a cell some row has. */
  const hasColumn = (table: string, column: string) => {
    if (Object.hasOwn(columns(table), column)) return true
    const rows = isObject(tables[table]) && isObject(tables[table].rows) ? Object.values(tables[table].rows) : []
    return isObject(tables[table]) && tables[table].properties === undefined && rows.some((row) => isObject(row) && Object.hasOwn(row, column))
  }

  // An Entity's Properties: the columns of every Entity table.
  const entity = new Map<string, PropertyDecl>()
  for (const table of Object.keys(tables)) {
    if (isObject(tables[table]) && tables[table].object === 'entity') {
      for (const [name, decl] of Object.entries(columns(table))) if (!entity.has(name)) entity.set(name, decl)
    }
  }

  /** `weapon.aim`: a Property, then one step through a reference or table Property it holds. */
  const path = (scope: Map<string, PropertyDecl>, parts: string[]): boolean => {
    const decl = scope.get(parts[0]!)
    if (!decl) return false
    if (parts.length === 1) return true
    if (parts.length !== 2 || !isObject(decl)) return false
    if (decl.table !== undefined) return hasColumn(decl.table, parts[1]!)
    if (decl.group !== undefined) return Object.hasOwn(groupProperties(decl.group), parts[1]!)
    return false
  }

  const resolves = (name: string, own = new Map<string, PropertyDecl>()): boolean => {
    const parts = name.split('.')
    const [head, ...rest] = parts as [string, ...string[]]
    // `roll` is the roll a `rolled:x` handler changes; the rule check limits where it may be used.
    if (head === 'roll' || locals.has(head)) return true
    if (head === 'condition') return rest.length === 1 && carried.has(rest[0]!)
    if (head === 'game') return rest.length === 1 && Object.hasOwn(game, rest[0]!)
    if (ENTITIES.includes(head)) return rest.length === 0 || path(entity, rest)
    if (Object.hasOwn(formulas, name)) return true
    if (Object.hasOwn(tables, head)) return rest.length === 0 || (rest.length === 1 && hasColumn(head, rest[0]!))
    return path(own, parts) || path(entity, parts) || (rest.length === 0 && Object.hasOwn(game, head))
  }

  const missing = new Set<string>()
  for (const name of facts.reads) if (!resolves(name)) missing.add(name)

  // DiceChecks' formulas, which the rule check parses but doesn't list.
  for (const check of Object.values(isObject(def.diceChecks) ? def.diceChecks : {})) {
    if (!isObject(check)) continue
    for (const key of ['add', 'against', 'count']) for (const name of readsOf(check[key])) if (!resolves(name)) missing.add(name)
  }
  // A formula Property reads the other Properties of its own table, group or game.
  const holders: Record<string, PropertyDecl>[] = [game, ...Object.keys(groups).map(groupProperties), ...Object.keys(tables).map(columns)]
  for (const holder of holders) {
    const own = new Map(Object.entries(holder))
    for (const decl of Object.values(holder)) {
      if (isObject(decl) && decl.type === 'formula') for (const name of readsOf(decl.value)) if (!resolves(name, own)) missing.add(name)
    }
  }
  return [...missing].sort()
}
