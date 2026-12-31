/**
 * The GameSet schema (docs/object-model/schema.md). It checks one published version of a GameSet, whole: its settings,
 * its Property declarations and PropertyTables, its rules and its map Materials. It reads data only and never runs a
 * rule. It takes a parsed object, never a path, because a GameSet may come from the app's files or from the API (ADR
 * 0014, point 14). Nothing here is specific to any game.
 */
import { checkRule, DICE, TURN_ORDERS, type Facts } from '../rules/check.ts'
import { FormulaError, namesIn, parseFormula } from '../rules/formula.ts'
import { unitProblems, type MapUnit } from '../../../../app/src/engine/mapUnits.ts'
import { cardsOf, checkCards, comboEffects } from './cards.ts'
import { movementOf, paysIn } from '../rules/records.ts'
import { definitionReads, storedReads, unresolvedNames, unusedProblems } from './resolve.ts'

export const PROPERTY_TYPES = ['string', 'int', 'boolean', 'reference', 'image', 'audio', 'pdf', 'table', 'formula', 'dice', 'card', 'pool'] as const
export type PropertyType = (typeof PROPERTY_TYPES)[number]
export const PLAYED_FROM = ['adventure', 'scenario'] as const
export const GM_ROLES = ['required', 'optional', 'required-unless-solo', 'none'] as const
/**
 * A GameSet's turn orders: the rule format's, plus `alternate-entities`, where Sides take turns activating one Entity
 * each, and `card-hands`, where cards drawn to hands set who acts when (cards.ts).
 */
export const GAMESET_TURN_ORDERS = [...TURN_ORDERS, 'alternate-entities', 'card-hands'] as const
/** `hex`: Entities move hex by hex. `hex-facing`: they also face one hexside, chosen after each move (VTTER-133). */
export const MOVEMENTS = ['hex', 'hex-facing'] as const
/** Who rolls the dice: the server, or the Player's own device (a GameSet that trusts its players). */
export const DICE_SOURCES = ['server', 'device'] as const
/** What a PropertyTable's rows are when they are game objects rather than reference data. */
export const TABLE_OBJECTS = ['entity'] as const
export const MATERIAL_ROLES = ['all', 'ground', 'barrier', 'thing'] as const
/** The columns of an `areas` table: the shape's parameters (space-separated names), its origin, and whether that counts. */
export const AREA_COLUMNS = { parameters: 'string', origin: 'string', includesOrigin: 'boolean' } as const
/** `edition.patch`: the edition is the first two numbers, so 0.6.1 is patch 1 of edition 0.6. */
export const VERSION = /^(\d+)\.(\d+)\.(\d+)$/
export const MAX_NOTE = 500

/** The settings a GameSet chooses (docs/object-model/README.md, "What a GameSet chooses"). */
export const SETTINGS = ['playedFrom', 'gm', 'sides', 'turnOrder', 'movement', 'dice'] as const
/**
 * The parts of a game beside its rules (VTTER-285): map, character record, adventure rules, sheet and screen, roller,
 * library, migrations, tokens, how a fight is set up, the table screen's dice, the pre-made characters, what the GameSet says about itself, which files make its rulebook, and its other books. sections.ts checks what is
 * in each with the app's and the API's own readers, so this file, which the app loads, only knows their names.
 */
export const SECTIONS = ['map', 'character', 'adventure', 'sheet', 'screen', 'roller', 'about', 'library', 'migrations', 'tokens', 'combat', 'table', 'premade', 'rulebook', 'books'] as const
/** Sections that are layout, wording or upkeep of saved data, so changing one needs no patch note. */
const UNNOTED: readonly string[] = ['screen', 'about', 'migrations', 'rulebook', 'books']
/** A value read from another file. A settings file may hold one; a published version is whole, so it may not. */
const POINTER = /^(\.\/)?[\w.-]+\.json#[\w.]+$/
const HEADER = ['gameSet', 'version', 'notes', 'retired', ...SETTINGS, 'groups', 'properties', 'tables', 'budgets', ...SECTIONS]
/** The rule format's sections (docs/object-model/rule-format.md). `uses` is left out: a version is whole. */
export const RULE_SECTIONS = ['events', 'formulas', 'diceChecks', 'effects', 'handlers', 'modifiers', 'conditions',
  'actionEconomy', 'actions', 'features'] as const
/** The id prefix of each named section's entries, since an action and the effect it starts often share a name. */
const NAMED_SECTIONS = {
  formulas: 'formula', diceChecks: 'check', effects: 'effect', conditions: 'condition', features: 'feature', actions: 'action',
} as const

const TYPE_KEYS: Record<PropertyType, string[]> = {
  string: ['max', 'options', 'default', 'live'],
  int: ['min', 'max', 'default', 'live'],
  boolean: ['default', 'live'],
  reference: ['table', 'group', 'default', 'live'],
  image: ['default', 'live'],
  audio: ['default', 'live'],
  pdf: ['default', 'live'],
  card: ['default', 'live'],
  table: ['table', 'max', 'default', 'live'],
  formula: ['value'],
  dice: ['default', 'live'],
  pool: ['default', 'live'],
}

export interface PropertyDecl {
  type: PropertyType
  min?: number
  max?: number
  options?: string[]
  default?: unknown
  /** Table state that belongs to the Game, never to the saved object. */
  live?: boolean
  /** The table a `reference` or `table` Property holds rows of. */
  table?: string
  /** The group type a `reference` Property joins. */
  group?: string
  /** A `formula` Property's formula. It is worked out, never stored. */
  value?: string
}

export interface TableDef {
  object?: (typeof TABLE_OBJECTS)[number]
  properties?: Record<string, PropertyDecl>
  /** Rows by id. A table with no properties is an outcome table: each row names an effect. */
  rows?: Record<string, unknown>
  /**
   * The Properties each live instance of a row holds, such as a clock's ticks or a potion's uses left. Rows are kinds,
   * fixed in the GameSet; instances are campaign state, made during play. An int's `min`, `max` and `default` may be a
   * formula over the row's columns (`"max": "maxUses"`). With no default, the Property is set when the instance is made.
   */
  instance?: Record<string, PropertyDecl>
  /** An Entity table only: the Entity leaves play when this formula is true, as a wrecked Frame does (VTTER-133). */
  removedWhen?: string
}

export interface Note {
  /** The ids the note is about: an effect, a Property (`table.property`), a row (`table.row`) and so on. */
  about?: string[]
  /** For players, in game terms: what changed and how it plays now. */
  text: string
}

/** What the app can do with a map Property. A new kind is added here and in the app, never as a Property's name (VTTER-141). */
export const MAP_EFFECTS = ['enter-cost', 'blocks-entry', 'blocks-edge', 'stops-sight', 'shelter', 'starts-open', 'secret', 'trap', 'lock', 'patrol', 'modifier'] as const
const MAP_KINDS = ['space', 'enclosure', 'route', 'portal', 'static', 'entity'] as const
const MAP_MODIFIER_OPS = ['set', 'add', 'at-least', 'at-most'] as const
const MAP_LAYOUTS = ['maze', 'chambers', 'rooms'] as const
/** The parts of each generator layout that are map object types, and the kind each must be. */
const LAYOUT_TYPES: Record<string, Record<string, (typeof MAP_KINDS)[number]>> = {
  maze: { floor: 'route', barrier: 'route', start: 'portal', exit: 'portal' },
  chambers: { whole: 'enclosure', chamber: 'enclosure', passage: 'route', barrier: 'route', start: 'portal', exit: 'portal' },
  rooms: { whole: 'enclosure', chamber: 'enclosure', passage: 'route', natural: 'route', barrier: 'route', start: 'portal', exit: 'portal' },
}

export interface MapRules {
  /** What the app calls it, what a hex is in the game's words, what slow ground costs and how tokens move on it. */
  label?: string
  scale?: string
  /** The units a map can be in (VTTER-273), checked by `unitProblems`. */
  units?: MapUnit[]
  movement?: Record<string, unknown>
  pieces?: unknown
  properties: { name: string; material?: boolean }[]
  /** Map object types: a row each, of one of the app's six kinds. */
  types?: { id: string; kind: string }[]
  generators?: { id: string; layout: string }[]
  materials?: Record<string, Partial<Record<(typeof MATERIAL_ROLES)[number], Record<string, unknown>>>>
}

export interface GameSetDefinition {
  gameSet: string
  version: string
  notes: Note[]
  retired?: true
  playedFrom: string[]
  gm: string
  sides: { fixed: string[] } | { from: 'scenario'; min: number }
  turnOrder: string
  movement: string
  dice: string
  groups?: Record<string, { properties: Record<string, PropertyDecl> }>
  /** Game-level Properties, such as a shared pool. */
  properties?: Record<string, PropertyDecl>
  tables?: Record<string, TableDef>
  map?: MapRules
  /** What an action's `points` are held to, by name. */
  budgets?: Record<string, number>
  [section: string]: unknown
}

export interface Context {
  /** Material ids from data/materials.json. */
  materials: string[]
}

export interface Checked {
  problems: string[]
  /** Event loops, for review: data/gamesets/<id>/loops.json approves the ones that end. */
  loops: string[]
  /** Things worth a look that don't fail the check, such as an action over its budget. */
  warnings: string[]
}

type Obj = Record<string, unknown>
const isObject = (value: unknown): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value)
const NAME = /^[A-Za-z_][\w-]*$/
const ID = /^[a-z][a-z0-9-]*$/

export function checkDefinition(def: unknown, context: Context): Checked {
  const problems: string[] = []
  const say = (at: string, message: string) => problems.push(`${at}: ${message}`)
  if (!isObject(def)) return { problems: ['GameSet: must be an object'], loops: [], warnings: [] }

  for (const key of Object.keys(def)) {
    if (key === 'uses') say('uses', 'a published version is whole, so it uses nothing from outside: copy the definitions in')
    else if (!HEADER.includes(key) && !(RULE_SECTIONS as readonly string[]).includes(key)) say('GameSet', `unknown key "${key}"`)
  }

  for (const name of SECTIONS) if (def[name] !== undefined && !isObject(def[name])) say(name, 'must be an object')
  for (const { at, pointer } of pointersIn(def)) say(at, `points at ${pointer}: a published version is whole, so copy the value in`)

  // Header and settings.
  if (typeof def.gameSet !== 'string' || !ID.test(def.gameSet)) say('gameSet', 'must be an id: a lower case letter, then lower case letters, digits and dashes')
  if (typeof def.version !== 'string' || !VERSION.test(def.version)) say('version', 'must be edition.patch, such as "0.6.0"')
  if (def.retired !== undefined && def.retired !== true) say('retired', 'is true, or left out')
  const playedFrom = def.playedFrom
  if (!Array.isArray(playedFrom) || !playedFrom.length || !playedFrom.every((p) => PLAYED_FROM.includes(p)) ||
    new Set(playedFrom).size !== playedFrom.length) {
    say('playedFrom', `lists one or more of ${PLAYED_FROM.join(', ')}`)
  }
  if (!GM_ROLES.includes(def.gm as never)) say('gm', `is one of ${GM_ROLES.join(', ')}`)
  checkSides(def.sides, say)
  if (!GAMESET_TURN_ORDERS.includes(def.turnOrder as never)) say('turnOrder', `is one of ${GAMESET_TURN_ORDERS.join(', ')}`)
  if (isObject(def.actionEconomy) && def.actionEconomy.turnOrder !== def.turnOrder) {
    say('actionEconomy.turnOrder', 'must match the GameSet\'s turnOrder')
  }
  if (!MOVEMENTS.includes(def.movement as never)) say('movement', `is one of ${MOVEMENTS.join(', ')}`)
  if (!DICE_SOURCES.includes(def.dice as never)) say('dice', `is one of ${DICE_SOURCES.join(', ')}`)

  const { tables, groups } = checkDeclarations(def, say)
  if (def.map !== undefined) checkMap(def.map, context, say, declaredNames(def))

  // Rules: the rule format's own checker, on the whole GameSet at once.
  const rule: Obj = {}
  for (const key of RULE_SECTIONS) if (def[key] !== undefined) rule[key] = def[key]
  // A PropertyTable's rows are data, not formulas, so the rule check sees only that the table exists.
  rule.tables = Object.fromEntries(Object.entries(tables).map(([name, table]) =>
    [name, isObject(table) && table.properties === undefined ? table : { rows: {} }]))
  const checked = checkRule(rule, {
    economy: def.actionEconomy === undefined ? null : undefined,
    turnOrders: GAMESET_TURN_ORDERS,
    groups: Object.keys(groups),
    resources: paysIn(rule),
    traits: [],
    areas: areaShapes(tables),
  })
  problems.push(...checked.problems)

  const definition = def as GameSetDefinition
  const cards = cardsOf(def.actionEconomy)
  if (def.turnOrder === 'card-hands') {
    const named = (value: unknown) => (isObject(value) ? value : {})
    const sides = isObject(def.sides) && Array.isArray(def.sides.fixed) ? def.sides.fixed.map(String) : undefined
    const entity = new Set(Object.values(tables).flatMap((table) =>
      (isObject(table) && table.object === 'entity' && isObject(table.properties) ? Object.keys(table.properties) : [])))
    checkCards(cards, { sides, checks: named(def.diceChecks), effects: named(def.effects), game: named(def.properties), entity }, say)
    // The turn order starts the joker effects, as a handler would.
    for (const bySide of Object.values(named(cards?.jokers))) checked.facts.started.push(...Object.values(named(bySide)).map(String))
    checked.facts.started.push(...comboEffects(cards?.combos))
  } else if (cards) say('actionEconomy.cards', 'only the card-hands turn order reads cards')
  for (const name of unresolvedNames(definition, checked.facts as Facts)) {
    say('names', `"${name}" is read, but no formula, table, Property or local value defines it`)
  }
  // A published GameSet has a real reader for everything it writes, and a starter for every effect.
  problems.push(...unusedProblems([{ at: 'rules', facts: checked.facts }],
    [...storedReads(definitionReads(definition)), ...movementOf(def.actionEconomy)]))
  const ids = definitionIds(definition, say)
  checkNotes(def.notes, ids, say)
  const warnings = checkPoints(definition, say)
  return { problems, loops: checked.loops, warnings }
}

/** The GameSet's budgets, and each action's `points` against them. Over budget is a warning: a person decides. */
function checkPoints(def: GameSetDefinition, say: (at: string, message: string) => void): string[] {
  const budgets: Obj = def.budgets === undefined ? {} : isObject(def.budgets) ? def.budgets : {}
  if (def.budgets !== undefined && !isObject(def.budgets)) say('budgets', 'must be an object of numbers by name')
  for (const [name, worth] of Object.entries(budgets)) {
    if (!NAME.test(name) || !Number.isInteger(worth) || (worth as number) < 0) say(`budgets.${name}`, 'must be a whole number, 0 or more, under a name')
  }
  const lists: [string, unknown][] = [['actions', def.actions]]
  for (const [name, feature] of Object.entries(isObject(def.features) ? def.features : {})) {
    if (isObject(feature)) lists.push([`features.${name}.actions`, feature.actions])
  }
  const warnings: string[] = []
  for (const [at, list] of lists) {
    for (const [name, action] of Object.entries(isObject(list) ? list : {})) {
      // The rule check reports a badly shaped `points`.
      const points = isObject(action) ? action.points : undefined
      if (!isObject(points) || typeof points.budget !== 'string' || !isObject(points.pieces)) continue
      const budget = budgets[points.budget]
      if (!Object.hasOwn(budgets, points.budget)) say(`${at}.${name}.points`, `no budget "${points.budget}": name it in budgets`)
      if (typeof budget !== 'number') continue
      const spent = Object.values(points.pieces).reduce<number>((sum, worth) => sum + Number(worth), 0)
      const allowed = budget + Number(points.extra ?? 0)
      if (spent > allowed) warnings.push(`${at}.${name}: ${spent} points, over the ${allowed} of "${points.budget}"`)
    }
  }
  return warnings
}

/**
 * The declarations of a GameSet, or of one labeled game's shared definitions: its PropertyTables (rows type-checked
 * against their columns, and the live `instance` Properties), group types and game Properties.
 */
export function checkDeclarations(def: Obj, say: (at: string, message: string) => void,
  options: { readBy?: boolean } = {}): { tables: Obj; groups: Obj } {
  // Tables first, since a reference names a table's rows.
  const tables = objectAt(def, 'tables', say)
  const groups = objectAt(def, 'groups', say)
  const rowsOf = (table: string): string[] => {
    const rows = (tables[table] as TableDef | undefined)?.rows
    return isObject(rows) ? Object.keys(rows) : []
  }
  const declarations = (at: string, value: unknown) => {
    if (!isObject(value)) return say(at, 'must be an object of Property declarations')
    for (const [name, decl] of Object.entries(value)) declaration(`${at}.${name}`, name, decl)
  }
  const declaration = (at: string, name: string, decl: unknown) => {
    if (!NAME.test(name)) say(at, 'must be a name')
    if (!isObject(decl)) return say(at, 'must be an object')
    const type = decl.type as PropertyType
    if (!PROPERTY_TYPES.includes(type)) return say(at, `unknown type "${String(decl.type)}"`)
    for (const key of Object.keys(decl)) {
      if (key === 'readBy') {
        // A labeled game may name the rule outside its sample that reads this (src/rules/records.ts checks it).
        if (!options.readBy) say(at, `readBy is only for labeled rules: a GameSet has a real rule that reads "${name}"`)
        else if (typeof decl.readBy !== 'string' || !decl.readBy.trim() || decl.readBy.length > MAX_NOTE) {
          say(at, 'readBy names the rule that reads it, by its locator')
        }
      } else if (key !== 'type' && !TYPE_KEYS[type].includes(key)) say(at, `"${key}" doesn't go on a ${type} Property`)
    }
    if (decl.live !== undefined && typeof decl.live !== 'boolean') say(at, 'live must be true or false')
    for (const key of ['min', 'max'] as const) {
      if (decl[key] !== undefined && !Number.isInteger(decl[key])) say(at, `${key} must be a whole number`)
    }
    if (typeof decl.min === 'number' && typeof decl.max === 'number' && decl.min > decl.max) say(at, 'min is above max')
    if (decl.options !== undefined && (!Array.isArray(decl.options) || !decl.options.length ||
      !decl.options.every((o) => typeof o === 'string' && o) || new Set(decl.options).size !== decl.options.length)) {
      say(at, 'options must be a list of different words')
    }
    if (type === 'reference' && (decl.table === undefined) === (decl.group === undefined)) say(at, 'a reference names a table or a group')
    if (type === 'table' && decl.table === undefined) say(at, 'a table Property names its table')
    if (decl.table !== undefined && !Object.hasOwn(tables, decl.table as string)) say(at, `no table "${String(decl.table)}"`)
    if (decl.group !== undefined && !Object.hasOwn(groups, decl.group as string)) say(at, `no group type "${String(decl.group)}"`)
    if (type === 'formula') {
      if (typeof decl.value !== 'string') say(at, 'a formula Property needs its value')
      else {
        try {
          parseFormula(decl.value)
        } catch (error) {
          if (!(error instanceof FormulaError)) throw error
          say(at, error.message)
        }
      }
    }
    if (decl.default !== undefined) {
      const wrong = valueProblem(decl as unknown as PropertyDecl, decl.default, rowsOf)
      if (wrong) say(at, `default ${wrong}`)
    }
  }

  for (const [name, table] of Object.entries(tables)) {
    const at = `tables.${name}`
    if (!NAME.test(name)) say(at, 'must be a name')
    if (!isObject(table)) {
      say(at, 'must be an object')
      continue
    }
    for (const key of Object.keys(table)) if (!['object', 'properties', 'rows', 'instance', 'removedWhen'].includes(key)) say(at, `unknown key "${key}"`)
    if (table.removedWhen !== undefined) {
      if (table.object !== 'entity') say(`${at}.removedWhen`, 'only an Entity table says when its Entities leave play')
      if (typeof table.removedWhen !== 'string') say(`${at}.removedWhen`, 'must be a formula')
      else {
        try {
          parseFormula(table.removedWhen)
        } catch (error) {
          if (!(error instanceof FormulaError)) throw error
          say(`${at}.removedWhen`, error.message)
        }
      }
    }
    if (table.instance !== undefined) {
      if (!isObject(table.instance) || !Object.keys(table.instance).length) say(`${at}.instance`, 'must be an object of Property declarations')
      else if (table.object !== undefined) say(`${at}.instance`, 'an Entity table\'s rows are already live, so it has no instances')
      else {
        const columns = isObject(table.properties) ? Object.keys(table.properties) : []
        const own = [...columns, ...Object.keys(table.instance)]
        for (const [name, decl] of Object.entries(table.instance)) {
          const here = `${at}.instance.${name}`
          if (columns.includes(name)) say(here, 'is also a column: an instance Property needs its own name')
          // A formula bound reads the row: check it here, and the rest of the declaration as usual.
          const fixed: Obj = isObject(decl) ? { ...decl } : {}
          for (const key of ['min', 'max', 'default'] as const) {
            if (!isObject(decl) || typeof decl[key] !== 'string' || decl.type !== 'int') continue
            delete fixed[key]
            try {
              for (const read of namesIn(parseFormula(decl[key] as string)).names) {
                if (!own.includes(read)) say(here, `${key} reads "${read}", which is neither a column of the row nor a Property of the instance`)
              }
            } catch (error) {
              if (!(error instanceof FormulaError)) throw error
              say(here, `${key}: ${error.message}`)
            }
          }
          declaration(here, name, isObject(decl) ? fixed : decl)
        }
      }
    }
    if (table.object !== undefined && !TABLE_OBJECTS.includes(table.object as never)) say(at, `object is one of ${TABLE_OBJECTS.join(', ')}`)
    if (table.rows !== undefined && !isObject(table.rows)) say(at, 'rows must be an object of rows by id')
    if (table.properties === undefined) {
      // An outcome table, as a `pick` reads: each row names an effect. The rule check sees that the effects exist.
      if (!isObject(table.rows) || !Object.values(table.rows).every((v) => typeof v === 'string')) {
        say(at, 'declares its properties, or is an outcome table whose rows each name an effect')
      }
      continue
    }
    declarations(`${at}.properties`, table.properties)
    const columns = isObject(table.properties) ? table.properties as Record<string, PropertyDecl> : {}
    for (const [id, cells] of Object.entries(isObject(table.rows) ? table.rows : {})) {
      const here = `${at}.rows.${id}`
      if (!NAME.test(id)) say(here, 'must be a name')
      if (!isObject(cells)) {
        say(here, 'must be an object of column values')
        continue
      }
      for (const [column, cell] of Object.entries(cells)) {
        const decl = columns[column]
        if (!decl) say(here, `no column "${column}"`)
        else if (isObject(decl)) {
          const wrong = valueProblem(decl, cell, rowsOf)
          if (wrong) say(`${here}.${column}`, wrong)
        }
      }
      for (const [column, decl] of Object.entries(columns)) {
        if (isObject(decl) && decl.type !== 'formula' && !decl.live && decl.default === undefined && !Object.hasOwn(cells, column)) {
          say(here, `needs "${column}", which has no default`)
        }
      }
    }
  }
  // The areas table is read by every `area`, so its columns are fixed (design round 2, section 3.3).
  if (isObject(tables.areas)) {
    const columns = isObject(tables.areas.properties) ? tables.areas.properties : {}
    for (const [column, type] of Object.entries(AREA_COLUMNS)) {
      if (!isObject(columns[column]) || columns[column].type !== type) say('tables.areas', `needs the ${type} column "${column}"`)
    }
  }
  for (const [name, group] of Object.entries(groups)) {
    const at = `groups.${name}`
    if (!NAME.test(name)) say(at, 'must be a name')
    if (!isObject(group)) {
      say(at, 'must be an object')
      continue
    }
    for (const key of Object.keys(group)) if (key !== 'properties') say(at, `unknown key "${key}"`)
    if (!isObject(group.properties) || !Object.keys(group.properties).length) say(at, 'lists its properties')
    else declarations(`${at}.properties`, group.properties)
  }
  // An Entity joins a group through a reference Property named after its type, so that name means nothing else
  // (docs/decisions/2026-12-03-groups.md, point 3).
  for (const [name, table] of Object.entries(tables)) {
    if (!isObject(table) || table.object !== 'entity' || !isObject(table.properties)) continue
    for (const group of Object.keys(groups)) {
      const decl = table.properties[group]
      if (decl !== undefined && !(isObject(decl) && decl.type === 'reference' && decl.group === group)) {
        say(`tables.${name}.properties.${group}`, `is named after the group type "${group}", so it must be the reference that joins it`)
      }
    }
  }
  if (def.properties !== undefined) declarations('properties', def.properties)
  return { tables, groups }
}

/**
 * The area shapes a game defines: the rows of its `areas` table, whose `parameters` column names the values the shape
 * takes, separated by spaces (`"radius height"`), as design round 2, section 3.3 describes. A game with no `areas` table
 * has no shapes, so an `area` there is refused.
 */
export function areaShapes(tables: unknown): Record<string, string[]> {
  const areas = isObject(tables) && isObject(tables.areas) && isObject(tables.areas.rows) ? tables.areas.rows : {}
  return Object.fromEntries(Object.entries(areas).map(([shape, row]) =>
    [shape, isObject(row) && typeof row.parameters === 'string' ? row.parameters.split(/\s+/).filter(Boolean) : []]))
}

function objectAt(def: Obj, key: string, say: (at: string, message: string) => void): Obj {
  const value = def[key]
  if (value === undefined) return {}
  if (isObject(value)) return value
  say(key, 'must be an object')
  return {}
}

function checkSides(sides: unknown, say: (at: string, message: string) => void) {
  if (!isObject(sides)) return say('sides', 'is { "fixed": [side ids] } or { "from": "scenario", "min": n }')
  if (sides.fixed !== undefined) {
    for (const key of Object.keys(sides)) if (key !== 'fixed') say('sides', `unknown key "${key}"`)
    const fixed = sides.fixed
    if (!Array.isArray(fixed) || fixed.length < 2 || !fixed.every((s) => typeof s === 'string' && ID.test(s)) ||
      new Set(fixed).size !== fixed.length) {
      say('sides.fixed', 'lists two or more different side ids')
    }
  } else {
    for (const key of Object.keys(sides)) if (!['from', 'min'].includes(key)) say('sides', `unknown key "${key}"`)
    if (sides.from !== 'scenario') say('sides', 'is { "fixed": [side ids] } or { "from": "scenario", "min": n }')
    if (!Number.isInteger(sides.min) || (sides.min as number) < 2) say('sides.min', 'is a whole number, 2 or more')
  }
}

/** What is wrong with a value for a Property, or undefined when it fits. */
export function valueProblem(decl: PropertyDecl, value: unknown, rowsOf: (table: string) => string[]): string | undefined {
  switch (decl.type) {
    case 'string':
      if (typeof value !== 'string') return 'must be text'
      if (decl.max !== undefined && value.length > decl.max) return `has more than ${decl.max} characters`
      if (decl.options && !decl.options.includes(value)) return `is one of ${decl.options.join(', ')}`
      return undefined
    case 'int':
      if (!Number.isInteger(value)) return 'must be a whole number'
      if (decl.min !== undefined && (value as number) < decl.min) return `is below the minimum, ${decl.min}`
      if (decl.max !== undefined && (value as number) > decl.max) return `is above the maximum, ${decl.max}`
      return undefined
    case 'boolean':
      return typeof value === 'boolean' ? undefined : 'must be true or false'
    case 'reference':
      if (decl.group !== undefined) return 'is a group, which is set during play and never stored in the GameSet'
      if (typeof value !== 'string') return 'must be a row id'
      return rowsOf(decl.table!).includes(value) ? undefined : `names no row of ${decl.table}`
    case 'table': {
      if (!Array.isArray(value)) return 'must be a list of row ids'
      const missing = value.find((v) => typeof v !== 'string' || !rowsOf(decl.table!).includes(v))
      if (missing !== undefined) return `names no row of ${decl.table}: "${String(missing)}"`
      if (decl.max !== undefined && value.length > decl.max) return `has more than ${decl.max} rows`
      return undefined
    }
    case 'dice':
      return typeof value === 'string' && DICE.test(value) ? undefined : 'must be dice, such as "2d6"'
    case 'pool':
      // Rolled dice, kept as the faces they show.
      return Array.isArray(value) && value.every((v) => Number.isInteger(v) && v >= 1) ? undefined : 'must be a list of die faces, such as [6, 3]'
    case 'formula':
      return 'is a formula, which is worked out and never stored'
    default:
      return typeof value === 'string' && value ? undefined : 'must name a file'
  }
}

/** Every Property a GameSet declares, for itself, its groups and its tables. */
function declaredNames(def: Obj): Set<string> {
  const holders = [def, ...Object.values(isObject(def.groups) ? def.groups : {}), ...Object.values(isObject(def.tables) ? def.tables : {})]
  return new Set(holders.flatMap((h) => (isObject(h) && isObject(h.properties) ? Object.keys(h.properties) : [])))
}

/**
 * A GameSet's map rules: `map` in a version file, or a whole data/gamesets/<id>/map.json. `declared` are the Properties
 * a modifier may change; left out (a map.json on its own), they aren't checked.
 */
export function checkMap(map: unknown, context: Context, say: (at: string, message: string) => void, declared?: Set<string>) {
  if (!isObject(map)) return say('map', 'must be an object')
  for (const key of Object.keys(map)) if (!['label', 'scale', 'units', 'movement', 'pieces', 'properties', 'materials', 'types', 'generators'].includes(key)) say('map', `unknown key "${key}"`)
  for (const key of ['label', 'scale']) if (map[key] !== undefined && (typeof map[key] !== 'string' || !map[key])) say(`map.${key}`, 'must be text')
  if (map.movement !== undefined) {
    const movement = isObject(map.movement) ? map.movement : {}
    for (const [key, cost] of Object.entries(movement)) {
      if (!['difficultCost', 'difficultCap'].includes(key)) say('map.movement', `unknown key "${key}"`)
      else if (!Number.isInteger(cost) || (cost as number) < 1) say(`map.movement.${key}`, 'must be a whole number, 1 or more')
    }
    if (movement.difficultCost === undefined) say('map.movement', 'needs difficultCost')
  }
  const properties = new Map<string, Obj>()
  if (!Array.isArray(map.properties)) say('map.properties', 'must be a list')
  else {
    for (const property of map.properties) {
      if (!isObject(property) || typeof property.name !== 'string' || !property.name) say('map.properties', 'each needs a name')
      else if (properties.has(property.name)) say('map.properties', `"${property.name}" is listed twice`)
      else {
        properties.set(property.name, property)
        checkMapEffect(property, say, declared)
      }
    }
  }
  if (map.units !== undefined) {
    const measure = isObject(map.pieces) && isObject(map.pieces.measure) ? map.pieces.measure : undefined
    for (const problem of unitProblems(map.units, measure)) say('map.units', problem)
  }
  checkMeasured(map, properties, say)
  const own = isObject(map.materials) ? Object.entries(map.materials).filter(([, m]) => isOwnMaterial(m)).map(([id]) => id) : []
  const materials = new Set([...context.materials, ...own])
  const types = checkMapTypes(map.types, properties, materials, say)
  checkGenerators(map.generators, types, materials, say)
  if (map.materials === undefined) return
  if (!isObject(map.materials)) return say('map.materials', 'must be an object')
  for (const [id, roles] of Object.entries(map.materials)) {
    const at = `map.materials.${id}`
    if (!materials.has(id)) say(at, 'no such material in data/materials.json')
    if (!isObject(roles)) {
      say(at, 'must be an object')
      continue
    }
    for (const [role, given] of Object.entries(roles)) {
      if (isOwnMaterial(roles) && (role === 'label' || role === 'look')) continue
      if (!MATERIAL_ROLES.includes(role as never)) say(at, `"${role}" is one of ${MATERIAL_ROLES.join(', ')}`)
      if (!isObject(given)) {
        say(`${at}.${role}`, 'must be an object')
        continue
      }
      for (const name of Object.keys(given)) {
        const property = properties.get(name)
        if (!property) say(`${at}.${role}`, `no map property "${name}"`)
        else if (property.material !== true) say(`${at}.${role}`, `"${name}" isn't marked material, so a material can't give it`)
      }
    }
  }
}

/** A material the GameSet adds itself, with its own label and look, rather than one in data/materials.json. */
export const isOwnMaterial = (rules: unknown) => isObject(rules) && typeof rules.label === 'string' && isObject(rules.look) &&
  typeof rules.look.color === 'string' && typeof rules.look.texture === 'string'

type Say = (at: string, message: string) => void

const isMeasured = (spec: unknown): boolean => isObject(spec) && (spec.measured !== undefined || (isObject(spec.fields) && Object.values(spec.fields).some(isMeasured)))

/**
 * A `measured` value is a number in its map's unit (VTTER-273), so the GameSet needs units, and only a map object of an author's may hold
 * one: what a type or a material gives is the same on every map, whatever its unit.
 */
function checkMeasured(map: Obj, properties: Map<string, Obj>, say: Say) {
  const names = new Set([...properties].filter(([, p]) => isMeasured(p.value)).map(([name]) => name))
  const wrong = (spec: unknown): boolean => isObject(spec) && ((spec.measured !== undefined && (spec.measured !== true || spec.type !== 'number')) || Object.values(isObject(spec.fields) ? spec.fields : {}).some(wrong))
  for (const name of names) {
    if (map.units === undefined) say(`map.${name}`, 'has a measured value, so the map needs units')
    if (wrong(properties.get(name)!.value)) say(`map.${name}`, 'measured is true, on a number')
    if (properties.get(name)!.material === true) say(`map.${name}`, 'is measured, so a material can\'t give it')
  }
  for (const row of Array.isArray(map.types) ? map.types : []) {
    if (!isObject(row)) continue
    for (const name of [row.props, row.whenOpen].flatMap((p) => (isObject(p) ? Object.keys(p) : []))) {
      if (names.has(name)) say(`type.${String(row.id)}`, `"${name}" is measured, so a type can't give it`)
    }
  }
}

function checkMapEffect(property: Obj, say: Say, declared?: Set<string>) {
  const at = `map.${String(property.name)}`
  if (property.effect !== undefined && !MAP_EFFECTS.includes(property.effect as never)) say(at, `effect is one of ${MAP_EFFECTS.join(', ')}`)
  if (property.effect !== 'modifier') {
    if (property.modifiers !== undefined) say(at, 'only an effect of "modifier" has modifiers')
    return
  }
  if (!Array.isArray(property.modifiers) || !property.modifiers.length) return say(at, 'a modifier lists what it changes in modifiers')
  for (const m of property.modifiers) {
    if (!isObject(m) || typeof m.on !== 'string' || !m.on) say(at, 'each modifier names the Property it changes in "on"')
    else {
      if (declared && !declared.has(m.on)) say(at, `changes "${m.on}", which is no Property of this GameSet`)
      if (!MAP_MODIFIER_OPS.includes(m.op as never)) say(at, `op is one of ${MAP_MODIFIER_OPS.join(', ')}`)
      if (typeof m.value !== 'number') say(at, 'a modifier\'s value is a number')
    }
  }
}

/** The type table: each row has its own id, one of the app's kinds, and only materials and Properties this GameSet has. */
function checkMapTypes(rows: unknown, properties: Map<string, Obj>, materials: Set<string>, say: Say): Map<string, Obj> {
  const types = new Map<string, Obj>()
  if (rows === undefined) return types
  if (!Array.isArray(rows)) { say('map.types', 'must be a list'); return types }
  for (const row of rows) {
    if (!isObject(row) || typeof row.id !== 'string' || !ID.test(row.id)) { say('map.types', 'each needs an id'); continue }
    const at = `type.${row.id}`
    if (types.has(row.id)) say('map.types', `"${row.id}" is listed twice`)
    types.set(row.id, row)
    if (typeof row.label !== 'string' || !row.label) say(at, 'needs a label')
    if (!MAP_KINDS.includes(row.kind as never)) say(at, `kind is one of ${MAP_KINDS.join(', ')}`)
    if (row.kind === 'entity' ? row.material !== undefined : typeof row.material !== 'string' || !materials.has(row.material)) {
      say(at, row.kind === 'entity' ? 'an Entity has no material' : `no material "${String(row.material)}"`)
    }
    if (row.ref !== undefined) {
      if (row.kind !== 'entity' || !isObject(row.ref) || typeof row.ref.field !== 'string' || !ID.test(row.ref.field) || !row.ref.label) {
        say(at, 'ref is { field, label }, on an Entity')
      }
    }
    const given = [row.props, row.whenOpen].flatMap((p) => (isObject(p) ? Object.keys(p) : []))
    for (const name of [...given, ...(Array.isArray(row.covers) ? row.covers : [])]) {
      if (!properties.has(String(name))) say(at, `no map property "${String(name)}"`)
    }
    for (const name of isObject(row.props) ? Object.keys(row.props) : []) {
      if (properties.get(name)?.requires === 'opens' && row.opens !== true) say(at, `"${name}" only goes on a type that opens`)
    }
  }
  return types
}

/** Each generator builds one of the app's layouts with types of this GameSet, each of the kind its part needs. */
function checkGenerators(rows: unknown, types: Map<string, Obj>, materials: Set<string>, say: Say) {
  if (rows === undefined) return
  if (!Array.isArray(rows)) return say('map.generators', 'must be a list')
  const seen = new Set<string>()
  for (const row of rows) {
    if (!isObject(row) || typeof row.id !== 'string' || !ID.test(row.id)) { say('map.generators', 'each needs an id'); continue }
    const at = `generator.${row.id}`
    if (seen.has(row.id)) say('map.generators', `"${row.id}" is listed twice`)
    seen.add(row.id)
    if (!MAP_LAYOUTS.includes(row.layout as never)) { say(at, `layout is one of ${MAP_LAYOUTS.join(', ')}`); continue }
    const needType = (id: unknown, what: string, kind?: string) => {
      const type = types.get(String(id))
      if (!type) say(at, `${what}: no map type "${String(id)}"`)
      else if (kind && type.kind !== kind) say(at, `${what}: "${String(id)}" is not of kind ${kind}`)
      return type
    }
    const needMaterial = (id: unknown) => { if (id !== undefined && !materials.has(String(id))) say(at, `no material "${String(id)}"`) }
    const parts = isObject(row.types) ? row.types : {}
    for (const [part, kind] of Object.entries(LAYOUT_TYPES[row.layout as string]!)) {
      const type = needType(parts[part], part, kind)
      if (type && (part === 'start' || part === 'exit') && type.role !== part) say(at, `${part}: "${String(parts[part])}" has no role "${part}"`)
    }
    needMaterial(row.wallMaterial)
    needMaterial(row.naturalMaterial)
    if (row.layout !== 'rooms') continue
    const doors = isObject(row.doors) ? row.doors : {}
    needType(doors.plain, 'doors.plain', 'portal')
    needType(doors.secret, 'doors.secret', 'portal')
    if (isObject(row.pool)) needType(row.pool.type, 'pool', 'space')
    const plan = isObject(row.plan) ? row.plan : {}
    const rooms = isObject(plan.rooms) ? plan.rooms : {}
    const needRoom = (id: unknown, where: string) => { if (!Object.hasOwn(rooms, String(id))) say(at, `${where}: no room "${String(id)}" in the plan`) }
    const roles = isObject(plan.roles) ? plan.roles : {}
    for (const role of ['entrance', 'goal', 'approach', 'hub', 'secret', 'cavern']) needRoom(roles[role], `roles.${role}`)
    for (const list of ['wide', 'repeatable', 'trunk']) for (const id of Array.isArray(plan[list]) ? plan[list] : []) needRoom(id, list)
    for (const [id, room] of Object.entries(rooms)) {
      if (!isObject(room)) { say(at, `room "${id}" must be an object`); continue }
      for (const other of Array.isArray(room.attach) ? room.attach : []) needRoom(other, id)
      if (room.lined !== undefined) needRoom(room.lined, id)
      if (room.type !== undefined) needType(room.type, id, 'enclosure')
      if (room.door !== undefined) needType(room.door, id, 'portal')
      for (const m of Array.isArray(room.walls) ? room.walls : []) needMaterial(m)
      // The goal room's size comes from `sizes` and a cavern's from the layout; every other room brings its own.
      if (id !== roles.goal && id !== roles.cavern && !(Array.isArray(room.sizes) && room.sizes.length)) say(at, `room "${id}" needs sizes`)
    }
    if (!Array.isArray(plan.walls) || !plan.walls.length) say(at, 'the plan needs walls')
    else for (const w of plan.walls) needMaterial(Array.isArray(w) ? w[0] : w)
    if (!Array.isArray(plan.sizes) || !plan.sizes.length) say(at, 'the plan needs sizes')
  }
}

/** Every pointer in a value, with where it is. */
function pointersIn(value: unknown, at = ''): { at: string; pointer: string }[] {
  if (typeof value === 'string') return POINTER.test(value) ? [{ at, pointer: value }] : []
  if (typeof value !== 'object' || value === null) return []
  return Object.entries(value).flatMap(([key, v]) => pointersIn(v, at ? `${at}.${key}` : key))
}

/** The map's own ids, which a note about `section.map` covers. */
const MAP_IDS = /^(map|unit|type|generator|material)\./
export const inSection = (id: string, section: string) =>
  id === section || id.startsWith(`${section}.`) || (section === 'section.map' && MAP_IDS.test(id))

/**
 * The ids of a section: `section.<name>`, which holds everything in it that has no id of its own, and one for each thing
 * a saved character, adventure or Game keeps by its id, so a patch can't remove it: a sheet field, a live property, a
 * token colour, a foe's field. A section with no patch notes has a fixed value.
 */
function sectionIds(name: string, section: Obj): [string, unknown][] {
  const id = `section.${name}`
  if (UNNOTED.includes(name)) return [[id, true]]
  const stored = (kind: string, rows: unknown): [string, unknown][] =>
    (Array.isArray(rows) ? rows : []).flatMap((row) => (isObject(row) && typeof row.id === 'string' ? [[`${id}.${kind}${row.id}`, row]] : []))
  const at = (key: string) => (isObject(section[key]) ? section[key] as Obj : {})
  if (name === 'map') {
    const { properties: _properties, units: _units, types: _types, generators: _generators, materials: _materials, ...rest } = section
    return [[id, rest]]
  }
  if (name === 'sheet') return [[id, { ...section, fields: null }], ...stored('', section.fields)]
  if (name === 'character') {
    return [[id, { ...section, live: null, table: null }], ...stored('live.', at('live').properties), ...stored('table.', at('table').properties)]
  }
  if (name === 'tokens') return [[id, { ...section, colours: null }], ...stored('', section.colours)]
  if (name === 'adventure') {
    const { foe: block, ...rest } = section
    const { fields, ...caps } = isObject(block) ? block : {}
    return [[id, { ...rest, caps }], ...stored('field.', fields)]
  }
  return [[id, section]]
}

/**
 * Every named thing in a GameSet, by the id a patch note's `about` uses, with its definition. A Property is
 * `<table>.<property>`, `<group>.<property>` or `game.<property>`; a row is `<table>.<row>`; a setting is
 * `settings.<name>`; a map property is `map.<name>`, a map type `type.<id>`, a
 * unit `unit.<id>`, a generator `generator.<id>` and a material's rules `material.<id>`. The rest take their kind:
 * `effect.<name>`, `condition.`, `feature.`, `check.` (a DiceCheck), `formula.`, `action.` and `event.`. A section is
 * `section.<name>`, and what saved data keeps by id in it `section.<name>.<id>`.
 */
export function definitionIds(def: GameSetDefinition, say?: (at: string, message: string) => void): Map<string, unknown> {
  const ids = new Map<string, unknown>()
  const add = (id: string, value: unknown) => {
    if (ids.has(id)) say?.('names', `"${id}" names two things: give them different names`)
    ids.set(id, value ?? null)
  }
  for (const key of SETTINGS) if (def[key] !== undefined) add(`settings.${key}`, def[key])
  for (const [name, decl] of Object.entries(isObject(def.properties) ? def.properties : {})) add(`game.${name}`, decl)
  for (const [group, value] of Object.entries(isObject(def.groups) ? def.groups : {})) {
    add(group, {})
    const properties = isObject(value) && isObject(value.properties) ? value.properties : {}
    for (const [name, decl] of Object.entries(properties)) add(`${group}.${name}`, decl)
  }
  for (const [table, value] of Object.entries(isObject(def.tables) ? def.tables : {})) {
    if (!isObject(value)) continue
    add(table, { object: value.object ?? null })
    for (const [name, decl] of Object.entries(isObject(value.properties) ? value.properties : {})) add(`${table}.${name}`, decl)
    for (const [name, decl] of Object.entries(isObject(value.instance) ? value.instance : {})) add(`${table}.instance.${name}`, decl)
    for (const [row, cells] of Object.entries(isObject(value.rows) ? value.rows : {})) add(`${table}.${row}`, cells)
  }
  for (const [section, prefix] of Object.entries(NAMED_SECTIONS)) {
    const value = def[section]
    for (const [name, entry] of Object.entries(isObject(value) ? value : {})) add(`${prefix}.${name}`, entry)
  }
  if (Array.isArray(def.events)) for (const event of def.events) if (typeof event === 'string') add(`event.${event}`, true)
  for (const key of ['actionEconomy', 'handlers', 'modifiers'] as const) if (def[key] !== undefined) add(key, def[key])
  for (const name of SECTIONS) if (isObject(def[name])) for (const [id, value] of sectionIds(name, def[name])) add(id, value)
  if (isObject(def.map)) {
    if (Array.isArray(def.map.properties)) {
      for (const property of def.map.properties) if (isObject(property) && typeof property.name === 'string') add(`map.${property.name}`, property)
    }
    for (const [prefix, rows] of [['unit', def.map.units], ['type', def.map.types], ['generator', def.map.generators]] as const) {
      for (const row of Array.isArray(rows) ? rows : []) if (isObject(row) && typeof row.id === 'string') add(`${prefix}.${row.id}`, row)
    }
    for (const [id, rules] of Object.entries(isObject(def.map.materials) ? def.map.materials : {})) add(`material.${id}`, rules)
  }
  return ids
}

/** Every Property declaration, by id, with the table, group or `game` that holds it. */
export function propertyDecls(def: GameSetDefinition): Map<string, { holder: string; decl: PropertyDecl }> {
  const found = new Map<string, { holder: string; decl: PropertyDecl }>()
  const take = (holder: string, properties: unknown) => {
    for (const [name, decl] of Object.entries(isObject(properties) ? properties : {})) {
      if (isObject(decl)) found.set(`${holder}.${name}`, { holder, decl: decl as unknown as PropertyDecl })
    }
  }
  take('game', def.properties)
  for (const [group, value] of Object.entries(isObject(def.groups) ? def.groups : {})) take(group, isObject(value) ? value.properties : undefined)
  for (const [table, value] of Object.entries(isObject(def.tables) ? def.tables : {})) {
    take(table, isObject(value) ? value.properties : undefined)
    // Live instances hold these, so a patch treats them as saved data too.
    take(`${table}.instance`, isObject(value) ? value.instance : undefined)
  }
  return found
}

function checkNotes(notes: unknown, ids: Map<string, unknown>, say: (at: string, message: string) => void) {
  if (!Array.isArray(notes) || !notes.length) return say('notes', 'lists at least one patch note, for players')
  notes.forEach((note, index) => {
    const at = `notes[${index}]`
    if (!isObject(note)) return say(at, 'is { "about": [ids], "text": "â€¦" }')
    for (const key of Object.keys(note)) if (!['about', 'text'].includes(key)) say(at, `unknown key "${key}"`)
    if (typeof note.text !== 'string' || !note.text.trim()) say(at, 'needs its text')
    else if (note.text.length > MAX_NOTE) say(at, `a note has at most ${MAX_NOTE} characters`)
    if (note.about === undefined) return
    if (!Array.isArray(note.about) || !note.about.length) return say(at, 'about lists the ids the note covers')
    for (const id of note.about) if (typeof id !== 'string' || !ids.has(id)) say(at, `is about "${String(id)}", which this version doesn't have`)
  })
}
