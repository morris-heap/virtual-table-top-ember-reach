// What a GameSet's character sheet is made of (VTTER-250): its fields, its maximums, what a one-line summary shows and
// what the new character form asks for. Each GameSet lists them in data/gamesets/<id>/sheet.json; this file reads that
// list and knows only a small fixed set of field types, so it names no game's stats. Pure. Shared by the API and the app.
import shipped from '../../data/gamesets/shipped.json'
import { DEFAULT_GAMESET } from './live-props.ts'
import { checkFormula, evaluate, type SheetValue } from './sheet-formula.ts'

/** The field types shared code understands. A GameSet picks from these; a new type is a code change, never a GameSet's. */
export type FieldType = 'text' | 'int' | 'choice' | 'flag' | 'numbers' | 'ranks' | 'list' | 'rows' | 'items'
const FIELD_TYPES: readonly string[] = ['text', 'int', 'choice', 'flag', 'numbers', 'ranks', 'list', 'rows', 'items']

export interface Column {
  id: string
  label: string
  type: 'text' | 'int'
  min: number
  max: number
  /** An older sheet stored a number under this name instead: 5 reads as "+5", 0 as blank. */
  legacy?: { id: string; min: number; max: number }
}

export interface SheetField {
  id: string
  label: string
  type: FieldType
  /** The shortest text, or the lowest number or rank. */
  min: number
  /** The longest text (or text in a list), or the highest number. */
  max: number
  /** A ranks field's highest rank: a formula. */
  maxFormula?: string
  /** A choice's options, or what a list may hold. A list with none holds text. */
  options: string[]
  /** What each option says about itself, when the GameSet lists options as rows: a formula reads `field.column`. */
  optionRows: Record<string, Record<string, unknown>>
  /** A choice may be ''. */
  blank: boolean
  /** The names a numbers or ranks field has a value for. */
  names: string[]
  /** The same names in the lists the GameSet gave, for a screen that sets them apart. */
  groups: string[][]
  /** What one name of a ranks field is called, with its article ("a skill"). */
  one: string
  /** The most entries a list or rows may have. */
  maxItems: number
  columns: Column[]
  /**
   * An int field a Game keeps (VTTER-358): its live value there is the only one that changes. Everywhere else it reads as the
   * maximum named here, or as this number, whatever was sent or stored, so nobody changes it on the sheet.
   */
  kept?: string | number
  /** Only the character's owner reads it. Everyone else at a Game's table is told it is kept back (VTTER-233). */
  private: boolean
}

/** A field whose value names a row of a table. */
export interface Pick { field: string; names: string[]; rows: Record<string, unknown>; defaults: Record<string, SheetValue> }

/** What a pick puts on a new sheet. `copy`: a column to a field. `lone`: the one name a column lists, and `by` on it. */
export type Give =
  | { kind: 'copy'; column: string; to: string }
  | { kind: 'lone'; column: string; to: string; raise: string; by: number }

export interface SheetDefinition {
  gameSet: string
  rulesVersion: string
  levels: { min: number; max: number }
  fields: SheetField[]
  picks: Pick[]
  constants: Record<string, number>
  /** Formulas by name. A live property names one as its `max`. */
  maxima: Record<string, string>
  /** More formulas by name: numbers the sheet shows that no live value is held to. */
  derived: Record<string, string>
  /** The fields a one-line summary shows. Everyone at a Game's table sees them. */
  summary: string[]
  create: { field: string; missing: string; gives: Give[] }[]
  equipment?: EquipmentDefinition
}

/** A row of a table a character can carry something from (VTTER-357). Its other columns are the GameSet's. */
export interface EquipmentRow { id: string; name: string; properties?: { id: string; value?: unknown; column?: string }[]; [column: string]: unknown }
export interface EquipmentTable {
  id: string
  label: string
  rows: EquipmentRow[]
  /** The choice or flag field that says which is worn. Picking from this table fills it in, in place of adding an item. */
  to?: string
  /** The choice that means nothing is worn. */
  none?: string
}
/** A way to hold a row, and the column of its die. */
export interface Grip { id: string; label: string; column: string }
/** What a character can carry, and which of it attacks. */
export interface EquipmentDefinition {
  /** The items field. */
  field: string
  properties: { id: string; label: string; rule: string }[]
  tables: EquipmentTable[]
  attacks?: {
    /** The rows field the attacks are kept in. */
    field: string
    /** The table whose rows attack. */
    table: string
    grips: Grip[]
    /** Rows of the table nobody has to carry. */
    always: string[]
    /** What another rows field lists by name attacks too, such as a spell. */
    entries?: { field: string; rows: Record<string, Record<string, unknown>> }
  }
}

/** One thing carried, as it is stored. One the player wrote in has no table or row, and properties in their own words. */
export interface CarriedItem { id: string; table: string; row: string; name: string; count: number; properties: string[] }
/** What an attack was made from: a carried item (`source` is the items field), an entry of another field by its name, or a row nobody has to carry. */
export interface AttackFrom { source: string; id: string; grip?: string }
/** The `source` of an attack nobody has to carry anything for. */
export const ALWAYS = 'always'

/** What every sheet and character record has, whatever the GameSet, so no field may take these names. */
export const HEADER = [
  'id', 'ownerId', 'kind', 'gameSet', 'createdAt', 'updatedAt', 'lastWriteBack', 'name', 'level', 'rulesVersion', 'leftPlay',
] as const

const MAX_TEXT = 2000
const MAX_ITEMS = 50

export const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** Follow "a.b" into a row. Undefined when it isn't there. */
export function columnOf(row: unknown, path: string): unknown {
  let at = row
  for (const key of path.split('.')) at = isObject(at) && Object.hasOwn(at, key) ? at[key] : undefined
  return at
}

/** The row a field's value names, or undefined when it names none (nothing picked, or a name of the player's own). */
export function pickedRow(def: SheetDefinition, field: string, value: unknown): unknown {
  const rows = def.picks.find(p => p.field === field)?.rows
  return rows && typeof value === 'string' && Object.hasOwn(rows, value) ? rows[value] : undefined
}

function readField(raw: Record<string, unknown>, where: string): SheetField {
  const at = `${where} field ${String(raw.id)}`
  if (typeof raw.id !== 'string' || !/^[a-zA-Z][a-zA-Z0-9]*$/.test(raw.id)) throw new Error(`${at}: bad id`)
  if ((HEADER as readonly string[]).includes(raw.id)) throw new Error(`${at}: every sheet already has one`)
  if (!FIELD_TYPES.includes(raw.type as string)) throw new Error(`${at}: unknown type ${String(raw.type)}`)
  const type = raw.type as FieldType
  const whole = (v: unknown, fallback: number, name: string) => {
    const n = v ?? fallback
    if (!Number.isInteger(n)) throw new Error(`${at}: ${name} must be a whole number`)
    return n as number
  }
  const names = (v: unknown, name: string): string[] => {
    if (v === undefined) return []
    const list = Array.isArray(v) ? v.map(x => (isObject(x) ? x.id : x)) : []
    if (!list.length || !list.every(x => typeof x === 'string')) throw new Error(`${at}: ${name} must be a list of names`)
    return list as string[]
  }
  const lists = raw.nameLists as unknown[] | undefined
  const field: SheetField = {
    id: raw.id,
    label: typeof raw.label === 'string' ? raw.label : raw.id,
    type,
    min: whole(raw.min, type === 'list' ? 1 : 0, 'min'),
    max: type === 'ranks' ? 0 : whole(raw.max, MAX_TEXT, 'max'),
    options: names(raw.options, 'options'),
    optionRows: Object.fromEntries((Array.isArray(raw.options) ? raw.options : []).filter(isObject).map(o => [o.id, o])),
    blank: raw.blank === true,
    names: lists ? lists.flatMap(l => names(l, 'nameLists')) : names(raw.names, 'names'),
    groups: (lists ?? (raw.names ? [raw.names] : [])).map(l => names(l, 'names')),
    one: typeof raw.one === 'string' ? raw.one : 'allowed',
    maxItems: whole(raw.maxItems, MAX_ITEMS, 'maxItems'),
    columns: [],
    private: raw.private === true,
    ...(raw.kept !== undefined && { kept: typeof raw.kept === 'number' ? raw.kept : String(raw.kept) }),
  }
  if (raw.kept !== undefined && type !== 'int') throw new Error(`${at}: only an int field can be kept by a Game`)
  if (raw.private !== undefined && typeof raw.private !== 'boolean') throw new Error(`${at}: private must be true or false`)
  if (type === 'ranks') {
    if (typeof raw.max !== 'string') throw new Error(`${at}: max must be a formula`)
    field.maxFormula = raw.max
  }
  if (type === 'choice' && !field.options.length) throw new Error(`${at}: needs options`)
  if ((type === 'numbers' || type === 'ranks') && !field.names.length) throw new Error(`${at}: needs names`)
  if (type === 'rows') {
    if (!Array.isArray(raw.columns) || !raw.columns.length) throw new Error(`${at}: needs columns`)
    field.columns = (raw.columns as Record<string, unknown>[]).map(c => {
      if (typeof c.id !== 'string' || (c.type !== 'text' && c.type !== 'int')) throw new Error(`${at}: a column is text or int`)
      return {
        id: c.id, label: typeof c.label === 'string' ? c.label : c.id, type: c.type, min: whole(c.min, 0, 'min'), max: whole(c.max, MAX_TEXT, 'max'),
        ...(isObject(c.legacy) && { legacy: c.legacy as unknown as Column['legacy'] }),
      }
    })
  }
  return field
}

type FindField = (id: string, what: string, types: FieldType[]) => SheetField

/** What a character can carry. Every property a row has, and every row and field named, must be there. */
function readEquipment(raw: unknown, where: string, fields: SheetField[], field: FindField): EquipmentDefinition | undefined {
  const items = fields.filter(f => f.type === 'items')
  const bad = (message: string): never => { throw new Error(`${where} equipment: ${message}`) }
  if (raw === undefined) return items.length ? bad(`${items[0].id} needs an equipment list`) : undefined
  if (!isObject(raw)) return bad('not an object')
  const e = raw as Record<string, any>
  if (field(e.field, 'equipment', ['items']) !== items[0] || items.length > 1) bad('a sheet has one items field')
  const words = (v: unknown, what: string): string => (typeof v === 'string' && v ? v : bad(`${what} must be text`))
  const list = (v: unknown, what: string): Record<string, any>[] => (Array.isArray(v) && v.every(isObject) ? v as Record<string, any>[] : bad(`${what} must be a list`))
  const once = (rows: { id: string }[], what: string) => {
    const ids = rows.map(r => words(r.id, `an id in ${what}`))
    const twice = ids.find((id, i) => ids.indexOf(id) !== i)
    if (twice) bad(`${what} lists ${twice} twice`)
  }

  const properties = list(e.properties ?? [], 'properties').map(p => ({ id: words(p.id, 'a property'), label: words(p.label, `property ${p.id}`), rule: words(p.rule, `property ${p.id}`) }))
  once(properties, 'properties')
  const checkProperties = (row: Record<string, any>, at: string) => {
    for (const p of list(row.properties ?? [], `${at} properties`)) {
      const known = properties.find(x => x.id === p.id) ?? bad(`${at} has a property ${String(p.id)}, which isn't listed`)
      const value = p.column === undefined ? p.value : row[p.column]
      const said = Array.isArray(value) ? value.length > 0 && value.every(v => typeof v === 'string') : typeof value === 'number' || (typeof value === 'string' && value !== '')
      if (`${known.label}${known.rule}`.includes('{value}') && !said) bad(`${at}'s property ${known.id} needs a value`)
    }
  }
  const tables = list(e.tables, 'tables').map((t): EquipmentTable => {
    const what = `table ${words(t.id, 'a table')}`
    const rows = list(t.rows, what) as EquipmentRow[]
    if (!rows.length) bad(`${what} has no rows`)
    once(rows, what)
    for (const row of rows) { words(row.name, `${what} row ${row.id}`); checkProperties(row, `${what} row ${row.id}`) }
    if (t.to !== undefined) {
      const to = field(t.to, `equipment ${what}`, ['choice', 'flag'])
      const fits = to.type === 'flag' ? rows.length === 1 : rows.every(r => to.options.includes(r.id)) && to.options.every(o => o === t.none || rows.some(r => r.id === o))
      if (to.type === 'choice' && !(to.blank || rows.some(r => r.id === t.none))) bad(`${what} needs a "none", the choice that means nothing is worn`)
      if (!fits) bad(`${what} doesn't match the options of ${to.id}`)
    }
    return { id: t.id, label: words(t.label, what), rows, ...(t.to !== undefined && { to: t.to }), ...(t.none !== undefined && { none: words(t.none, what) }) }
  })
  if (!tables.length) bad('needs tables')
  once(tables, 'tables')
  if (e.attacks === undefined) return { field: e.field, properties, tables }

  const a: Record<string, any> = isObject(e.attacks) ? e.attacks : bad('attacks must be an object')
  const table = tables.find(t => t.id === a.table && !t.to) ?? bad(`attacks are from ${String(a.table)}, which isn't a table of things to carry`)
  field(a.field, 'equipment attacks', ['rows'])
  const grips = list(a.grips, 'grips').map((g): Grip => ({ id: words(g.id, 'a grip'), label: words(g.label, 'a grip'), column: words(g.column, 'a grip') }))
  if (!grips.length) bad('attacks need a grip')
  once(grips, 'grips')
  const always: string[] = a.always ?? []
  for (const id of always) if (!table.rows.some(r => r.id === id)) bad(`attacks always have ${String(id)}, which isn't a row of ${table.id}`)
  let entries: NonNullable<EquipmentDefinition['attacks']>['entries']
  if (a.entries !== undefined) {
    const { field: from, rows } = isObject(a.entries) ? a.entries as Record<string, any> : bad('entries must be an object')
    if (!field(from, 'equipment entries', ['rows']).columns.some(c => c.id === 'name')) bad(`${from} needs a name column`)
    if (from === a.field) bad('an attack can\'t be made from another')
    if (!isObject(rows) || !Object.values(rows).every(isObject)) return bad('entries need rows by name')
    for (const [name, row] of Object.entries(rows)) checkProperties(row as Record<string, any>, `entry ${name}`)
    entries = { field: from, rows: rows as Record<string, Record<string, unknown>> }
  }
  if (e.field === ALWAYS || entries?.field === ALWAYS) bad(`a field attacks come from can't be called ${ALWAYS}`)
  return { field: e.field, properties, tables, attacks: { field: a.field, table: table.id, grips, always, ...(entries && { entries }) } }
}

/** The tables whose rows are carried as items. The others are worn, in a field of their own. */
export const carriable = (def: SheetDefinition): EquipmentTable[] => def.equipment?.tables.filter(t => !t.to) ?? []

/** The ways to hold a row, when there is more than one to choose from. */
export const gripsOf = (grips: Grip[], row: Record<string, unknown>): Grip[] => {
  const held = grips.filter(g => row[g.column] !== undefined && row[g.column] !== '')
  return held.length > 1 ? held : []
}

/** The table row a carried item is of. Undefined for one the player wrote in. */
export const carriedRow = (def: SheetDefinition, item: { table: string; row: string }): EquipmentRow | undefined =>
  def.equipment?.tables.find(t => t.id === item.table)?.rows.find(r => r.id === item.row)

/** Reads a GameSet's sheet file. Throws on anything shared code couldn't handle, so a bad file fails its tests. */
export function readSheetDefinition(gameSet: string, file: unknown): SheetDefinition {
  if (!isObject(file)) throw new Error(`${gameSet} sheet: not an object`)
  const raw = file as Record<string, never>
  const where = `${gameSet} sheet`
  const levels = raw.levels as SheetDefinition['levels']
  if (!Number.isInteger(levels?.min) || !Number.isInteger(levels?.max) || levels.min > levels.max) throw new Error(`${where}: needs levels`)
  if (typeof raw.rulesVersion !== 'string') throw new Error(`${where}: needs a rulesVersion`)

  const fields = ((raw.fields ?? []) as Record<string, unknown>[]).map(f => readField(f, where))
  const field = (id: string, what: string, types: FieldType[]) => {
    const f = fields.find(x => x.id === id)
    if (!f || !types.includes(f.type)) throw new Error(`${where}: ${what} names ${id}, which isn't a ${types.join(' or ')} field`)
    return f
  }
  const picks = ((raw.picks ?? []) as (Omit<Pick, 'rows'> & { rows: unknown })[]).map((p): Pick => {
    field(p.field, 'a pick', ['text'])
    // A table may be a list of rows that each carry their name.
    const rows = (Array.isArray(p.rows) ? Object.fromEntries(p.rows.map(r => [r.name, r])) : p.rows) as Record<string, unknown>
    const names = p.names ?? Object.keys(rows)
    for (const name of names) if (!Object.hasOwn(rows, name)) throw new Error(`${where}: pick ${p.field} has no row ${name}`)
    return { field: p.field, names, rows, defaults: p.defaults ?? {} }
  })
  const def: SheetDefinition = {
    gameSet, rulesVersion: raw.rulesVersion, levels, fields, picks,
    constants: raw.constants ?? {},
    maxima: raw.maxima ?? {},
    derived: raw.derived ?? {},
    summary: raw.summary ?? [],
    create: ((raw.create ?? []) as SheetDefinition['create']).map(c => ({ field: c.field, missing: c.missing, gives: c.gives ?? [] })),
  }
  const equipment = readEquipment(raw.equipment, where, fields, field)
  if (equipment) def.equipment = equipment

  // One name, one meaning: a formula reads all of these the same way.
  const numberNames = fields.filter(f => f.type === 'numbers').flatMap(f => f.names.map(n => n.toLowerCase()))
  const scope = ['level', 'self', ...Object.keys(def.constants), ...numberNames, ...fields.map(f => f.id)]
  const twice = scope.find((n, i) => scope.indexOf(n) !== i)
  if (twice) throw new Error(`${where}: ${twice} is named twice`)
  for (const [name, n] of Object.entries(def.constants)) if (typeof n !== 'number') throw new Error(`${where}: constant ${name} must be a number`)

  const readable = new Set(['level', ...Object.keys(def.constants), ...numberNames, ...fields.filter(f => f.type === 'int' || f.type === 'flag').map(f => f.id)])
  const scalar = (v: unknown) => ['number', 'string', 'boolean'].includes(typeof v)
  const known = (name: string) => {
    if (readable.has(name)) return true
    const choice = fields.find(f => f.type === 'choice' && name.startsWith(`${f.id}.`))
    if (choice) return choice.options.every(o => scalar(columnOf(choice.optionRows[o], name.slice(choice.id.length + 1))))
    const pick = picks.find(p => name.startsWith(`${p.field}.`))
    const path = pick && name.slice(pick.field.length + 1)
    if (!pick || !path) return false
    // Without a default, every row must have it, or a picked row would read as nothing picked.
    return path in pick.defaults || pick.names.every(n => scalar(columnOf(pick.rows[n], path)))
  }
  for (const f of fields) if (f.maxFormula) checkFormula(f.maxFormula, known)
  for (const f of fields) {
    if (typeof f.kept === 'number') {
      if (!Number.isInteger(f.kept) || f.kept < f.min || f.kept > f.max) throw new Error(`${where}: ${f.id} is kept at ${f.kept}, which it can't hold`)
    } else if (f.kept !== undefined && !Object.hasOwn(def.maxima, f.kept)) throw new Error(`${where}: ${f.id} is kept at ${f.kept}, which isn't a maximum`)
  }
  // A formula that read one would go round in a circle, or change with what a Game does.
  const keptFields = new Set(fields.filter(f => f.kept !== undefined).map(f => f.id))
  const steady = (name: string) => known(name) && !keptFields.has(name)
  for (const formula of Object.values(def.maxima)) checkFormula(formula, steady)
  for (const formula of Object.values(def.derived)) checkFormula(formula, known)

  for (const id of def.summary) {
    if (field(id, 'summary', ['text', 'choice']).private) throw new Error(`${where}: summary names ${id}, which is private`)
  }
  for (const c of def.create) {
    if (!picks.some(p => p.field === c.field)) throw new Error(`${where}: create asks for ${c.field}, which isn't a pick`)
    if (typeof c.missing !== 'string') throw new Error(`${where}: create ${c.field} needs a missing message`)
    for (const g of c.gives) {
      if (g.kind === 'copy') field(g.to, 'create', [...FIELD_TYPES] as FieldType[])
      else if (g.kind === 'lone') { field(g.to, 'create', ['text', 'choice']); field(g.raise, 'create', ['numbers']) }
      else throw new Error(`${where}: create ${c.field} gives an unknown kind`)
    }
  }
  return def
}

/** What a name in a formula stands for on this sheet. */
export function sheetResolver(def: SheetDefinition, sheet: Record<string, unknown>) {
  return (name: string): SheetValue => {
    if (Object.hasOwn(def.constants, name)) return def.constants[name]
    const dot = name.indexOf('.')
    if (dot > 0) {
      const field = name.slice(0, dot)
      const path = name.slice(dot + 1)
      const choice = def.fields.find(f => f.id === field && f.type === 'choice')
      if (choice) return (columnOf(choice.optionRows[String(sheet[field])], path) ?? null) as SheetValue
      const value = columnOf(pickedRow(def, field, sheet[field]), path) ?? def.picks.find(p => p.field === field)?.defaults[path]
      return (value ?? null) as SheetValue
    }
    const numbers = def.fields.find(f => f.type === 'numbers' && f.names.some(n => n.toLowerCase() === name))
    if (numbers) return (sheet[numbers.id] as Record<string, number> | undefined)?.[name] ?? 0
    const value = sheet[name]
    if (def.fields.some(f => f.id === name && f.type === 'flag')) return value === true
    return typeof value === 'number' ? value : null
  }
}

/** Works out one of the definition's formulas for a sheet: a number, or null when the sheet can't say yet. */
export function sheetNumber(def: SheetDefinition, formula: string, sheet: Record<string, unknown>): number | null {
  const value = evaluate(formula, sheetResolver(def, sheet))
  return typeof value === 'number' ? value : null
}

/** The sheet with each field a Game keeps at its own number or its maximum, or at its lowest while the sheet can't say yet (VTTER-358). */
export function withKept<T extends Record<string, unknown>>(def: SheetDefinition, sheet: T): T {
  const kept = def.fields.filter(f => f.kept !== undefined)
  if (!kept.length) return sheet
  const at = (f: SheetField) => (typeof f.kept === 'number' ? f.kept : sheetNumber(def, def.maxima[f.kept!], sheet) ?? f.min)
  return { ...sheet, ...Object.fromEntries(kept.map(f => [f.id, Math.min(f.max, Math.max(f.min, at(f)))])) }
}

/** Every shipped GameSet with a character sheet (through data/gamesets/shipped.json). */
const DEFINITIONS = new Map<string, SheetDefinition>(
  Object.entries(shipped.gameSets as Record<string, { sheet?: unknown }>)
    .filter(([, g]) => g.sheet)
    .map(([id, g]) => [id, readSheetDefinition(id, g.sheet)]),
)

export const findSheetDefinition = (gameSet: string = DEFAULT_GAMESET) => DEFINITIONS.get(gameSet)

export function sheetDefinition(gameSet: string = DEFAULT_GAMESET): SheetDefinition {
  const def = DEFINITIONS.get(gameSet)
  if (!def) throw new Error(`No character sheet for GameSet "${gameSet}"`)
  return def
}

/** Every field any GameSet's summary shows: what a list of characters reads from the table. */
export const allSummaryFields = (): string[] => [...new Set([...DEFINITIONS.values()].flatMap(d => d.summary))]

/** Adds (or replaces) a GameSet's sheet for a test, and returns the way to put things back. */
export function registerSheetDefinition(def: SheetDefinition): () => void {
  const before = DEFINITIONS.get(def.gameSet)
  DEFINITIONS.set(def.gameSet, def)
  return () => {
    if (before) DEFINITIONS.set(def.gameSet, before)
    else DEFINITIONS.delete(def.gameSet)
  }
}
