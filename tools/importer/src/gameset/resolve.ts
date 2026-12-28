/**
 * Name resolution (design round 2, section 3.1): every name a GameSet's rules read must be defined. A name resolves to
 * a local value (`as`, including a roll's `.total`, `.natural` and `.margin`), a value a condition carries
 * (`condition.<name>`, handed in with `with`), a formula, a table or one of its columns, a game Property (`game.<name>`),
 * or a Property of an Entity (`self.`, `target.`, `actor.`, or bare), following one `reference` or `table` Property to
 * its table's columns or its group's Properties.
 */
import type { Facts } from '../rules/check.ts'
import { cardsOf } from './cards.ts'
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

/**
 * A name a definition reads, the declarations it may read without a prefix, and, for an instance Property, the name it
 * is stored by (`clocks.ticks`), which the check for unread Properties matches writes against.
 */
export interface DefinitionRead {
  name: string
  own: Record<string, PropertyDecl>
  stored?: string
}

/** The names the definitions read, as the check for unread Properties matches them. */
export const storedReads = (reads: DefinitionRead[]) => reads.map((read) => read.stored ?? read.name)

/**
 * What the definitions themselves read, apart from the rules: DiceChecks' formulas, formula Properties (of the game, a
 * group, a table, or a table's instances), an instance Property's formula `default` or `max`, and game formulas. Each is
 * given with the declarations it may read without a prefix, its holder's own.
 */
export function definitionReads(def: GameSetDefinition): DefinitionRead[] {
  const tables = isObject(def.tables) ? def.tables : {}
  const groups = isObject(def.groups) ? def.groups : {}
  const found: DefinitionRead[] = []
  const take = (formula: unknown, own: Record<string, PropertyDecl> = {}): void => {
    for (const name of readsOf(formula)) found.push({ name, own })
  }
  for (const check of Object.values(isObject(def.diceChecks) ? def.diceChecks : {})) {
    if (isObject(check)) for (const key of ['add', 'against', 'count']) take(check[key])
  }
  for (const value of Object.values(isObject(def.formulas) ? def.formulas : {})) take(value)
  const holders: Record<string, PropertyDecl>[] = [declsOf(def.properties),
    ...Object.values(groups).map((g) => declsOf(isObject(g) ? g.properties : undefined)),
    ...Object.values(tables).map((t) => declsOf(isObject(t) ? t.properties : undefined))]
  for (const holder of holders) {
    for (const decl of Object.values(holder)) if (isObject(decl) && decl.type === 'formula') take(decl.value, holder)
  }
  // Which hands a hand rule of the card-hands turn order holds for, and what that turn order reads itself.
  const cards = cardsOf(def.actionEconomy)
  if (cards) {
    for (const rule of Array.isArray(cards.hands) ? cards.hands : []) {
      if (!isObject(rule)) continue
      take(rule.when)
      if (isObject(rule.extraTurn) && typeof rule.extraTurn.property === 'string') {
        found.push({ name: rule.extraTurn.property, own: {} })
        if (typeof rule.extraTurn.back === 'string') found.push({ name: rule.extraTurn.back, own: {} })
      }
    }
    if (typeof cards.follower === 'string') found.push({ name: cards.follower, own: {} })
    if (typeof cards.again === 'string') found.push({ name: cards.again, own: {} })
    const sides = isObject(cards.combos) && isObject(cards.combos.sides) ? cards.combos.sides : {}
    for (const formulas of Object.values(sides)) for (const formula of Array.isArray(formulas) ? formulas : []) take(formula)
  }
  // When an Entity leaves play, read from its own Properties.
  for (const table of Object.values(tables)) {
    if (isObject(table) && typeof table.removedWhen === 'string') take(table.removedWhen, declsOf(table.properties))
  }
  // An instance Property reads its row's columns, and the instance's other Properties, which are stored as
  // `<table>.<name>` (a rule writes `clock.ticks` through a local as `clocks.ticks`).
  for (const [name, table] of Object.entries(tables)) {
    if (!isObject(table)) continue
    const instance = declsOf(table.instance)
    const own = { ...declsOf(table.properties), ...instance }
    for (const decl of Object.values(instance)) {
      if (!isObject(decl)) continue
      const formulas = [...(['default', 'max', 'min'] as const).map((key) => decl[key]), decl.type === 'formula' ? decl.value : undefined]
      for (const formula of formulas) {
        for (const read of readsOf(formula)) found.push({ name: read, own, ...(Object.hasOwn(instance, read) ? { stored: `${name}.${read}` } : {}) })
      }
    }
  }
  return found
}

/**
 * A Property name as stored: `target.grit` and `game.heat` are the Properties grit and heat, and through a local
 * holding a live instance, `clock.ticks` is the Property `clocks.ticks` of the clocks table's instances.
 */
export function storedName(name: string, instances: Record<string, string> = {}): string {
  const bare = name.replace(/^(self|target|actor|game|condition)\./, '')
  const [head, ...rest] = bare.split('.')
  return Object.hasOwn(instances, head!) && rest.length ? [instances[head!], ...rest].join('.') : bare
}

/**
 * Every Property something reads, as stored: the rules' reads and the Properties their actions pay with, plus `reads`
 * (what the definitions read). Through a reference, `crew.heat` also reads `heat`, which a step on `group:crew` writes.
 */
export function readSet(owners: Owner[], reads: string[] = []): Set<string> {
  const through = (name: string) => [name, ...(name.includes('.') ? [name.slice(name.lastIndexOf('.') + 1)] : [])]
  return new Set([...reads.map((name) => storedName(name)), ...owners.flatMap(({ facts }) =>
    [...facts.reads, ...facts.pays].map((name) => storedName(name, facts.instances)))].flatMap(through))
}

/** Who says what: a rule's facts, under the name problems are reported by. */
export interface Owner {
  at: string
  facts: Facts
}

/**
 * Dead ends across a whole GameSet, or a whole labeled game: an effect that nothing starts, and a Property that a rule
 * writes and nothing reads (design round 2, sections 2.1 and 2.2). `reads` adds what the definitions read; `excused`
 * holds Properties a labeled rule outside the sample reads (`readBy`). Each problem is reported once, by its writer.
 */
export function unusedProblems(owners: Owner[], reads: string[] = [], excused: ReadonlySet<string> = new Set()): string[] {
  const problems: string[] = []
  const started = new Set(owners.flatMap(({ facts }) => facts.started))
  const read = readSet(owners, reads)
  for (const { at, facts } of owners) {
    for (const effect of facts.effects) if (!started.has(effect)) problems.push(`${at}: nothing starts the effect "${effect}"`)
    for (const property of new Set(facts.writes.map((name) => storedName(name, facts.instances)))) {
      if (!read.has(property) && !excused.has(property)) problems.push(`${at}: no rule reads "${property}"`)
    }
  }
  return problems
}

export function unresolvedNames(def: GameSetDefinition,
  facts: Pick<Facts, 'reads' | 'locals' | 'carried'> & Partial<Pick<Facts, 'instances' | 'rows'>>): string[] {
  const tables = isObject(def.tables) ? def.tables : {}
  const groups = isObject(def.groups) ? def.groups : {}
  const game = declsOf(def.properties)
  const formulas = isObject(def.formulas) ? def.formulas : {}
  const locals = new Set(facts.locals)
  const carried = new Set(facts.carried)
  const instances = facts.instances ?? {}
  const rows = facts.rows ?? {}
  const columns = (table: string) => declsOf(isObject(tables[table]) ? tables[table].properties : undefined)
  const instanceOf = (table: string) => declsOf(isObject(tables[table]) ? tables[table].instance : undefined)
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
    // A local holding a live instance, such as a clock chosen with `ask`: one of its table's columns or instance Properties.
    if (Object.hasOwn(instances, head)) {
      const table = instances[head]!
      return rest.length === 0 || (rest.length === 1 && (hasColumn(table, rest[0]!) || Object.hasOwn(instanceOf(table), rest[0]!)))
    }
    // A local holding one row of a table Property the Entity has, bound by an action's `each`: one of that table's columns.
    if (Object.hasOwn(rows, head)) {
      const table = entity.get(rows[head]!)?.table
      return table !== undefined && entity.get(rows[head]!)?.type === 'table' && (rest.length === 0 || (rest.length === 1 && hasColumn(table, rest[0]!)))
    }
    // `roll` is the roll a `rolled:x` handler changes; the rule check limits where it may be used.
    if (head === 'roll' || locals.has(head)) return true
    // What `apply` hands an effect: its `amount`, and the values in `with` (rule-format.md, "Steps").
    if (rest.length === 0 && (head === 'amount' || carried.has(head))) return true
    if (head === 'condition') return rest.length === 1 && carried.has(rest[0]!)
    if (head === 'game') return rest.length === 1 && Object.hasOwn(game, rest[0]!)
    if (ENTITIES.includes(head)) return rest.length === 0 || path(entity, rest)
    if (Object.hasOwn(formulas, name)) return true
    if (Object.hasOwn(tables, head)) return rest.length === 0 || (rest.length === 1 && hasColumn(head, rest[0]!))
    return path(own, parts) || path(entity, parts) || (rest.length === 0 && Object.hasOwn(game, head))
  }

  const missing = new Set<string>()
  for (const name of facts.reads) if (!resolves(name)) missing.add(name)

  // What the definitions read: a formula Property reads the other Properties of its own table, group or game.
  for (const { name, own } of definitionReads(def)) if (!resolves(name, new Map(Object.entries(own)))) missing.add(name)
  return [...missing].sort()
}
