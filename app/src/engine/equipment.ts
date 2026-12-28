// What a character carries, and the attacks made from it (VTTER-357): items added from the GameSet's tables, their
// properties as short labels, and attacks whose numbers are worked out by the GameSet's formulas each time they are read, so
// they never fall behind the character. A number the player typed over wins, with a warning. Every table, property and formula
// is the GameSet's (`equipment` in data/gamesets/<id>/sheet.json), so this file names none. Pure.
import {
  ALWAYS, carriedRow, gripsOf, type AttackFrom, type CarriedItem, type EquipmentRow, type EquipmentTable, type Grip,
} from '../../../api/src/sheet-definition.ts'
import type { CharacterSheet } from '../../../api/src/sheet.ts'
import { blankRow, rowScope, scopeOf, type Row } from './sheet.ts'
import { fieldOf, sheetRules, type AttackMath, type KitThing, type SheetRules } from './sheetScreen.ts'
import { holds, say } from './sheetText.ts'
import { readWritten } from './written.ts'

/** One property as the sheet shows it. One the player wrote has no rule. */
export interface Tag { id: string; label: string; rule?: string }
/** One entry of the attacks field: its columns, and what it came from unless it was written by hand. */
export interface Attack { from?: AttackFrom; [column: string]: string | number | AttackFrom | undefined }

export const attacksOn = (sheet: CharacterSheet, rules: SheetRules): Attack[] => {
  const field = rules.def.equipment?.attacks?.field
  return field ? sheet[field] : []
}
export const itemsOn = (sheet: CharacterSheet, rules: SheetRules): CarriedItem[] => (rules.def.equipment ? sheet[rules.def.equipment.field] : [])

/** What an item is called: the player's own name for it, else its row's. */
export const itemName = (rules: SheetRules, item: CarriedItem): string => item.name.trim() || carriedRow(rules.def, item)?.name || ''

/** A row's properties, each with its value in the label and the rule. */
export function rowTags(rules: SheetRules, row: Pick<EquipmentRow, 'properties'> & Record<string, unknown> | undefined): Tag[] {
  return (row?.properties ?? []).flatMap(p => {
    const known = rules.def.equipment!.properties.find(x => x.id === p.id)
    if (!known) return []
    const value = p.column === undefined ? p.value : row![p.column]
    const fill = (text: string) => text.replaceAll('{value}', Array.isArray(value) ? value.join(' and ') : String(value ?? ''))
    return [{ id: p.id, label: fill(known.label), rule: fill(known.rule) }]
  })
}

/** What an item can be or do: its row's properties, or the words the player wrote. */
export const itemTags = (rules: SheetRules, item: CarriedItem): Tag[] =>
  item.table ? rowTags(rules, carriedRow(rules.def, item)) : item.properties.map((label, i) => ({ id: `own-${i}`, label }))

/** What the character wears, from the fields that say so. */
export const wornOn = (sheet: CharacterSheet, rules: SheetRules): { table: EquipmentTable; row: EquipmentRow }[] =>
  (rules.def.equipment?.tables ?? []).flatMap(table => {
    if (!table.to) return []
    const value = sheet[table.to]
    const row = typeof value === 'boolean' ? (value ? table.rows[0] : undefined) : table.rows.find(r => r.id === value && r.id !== table.none)
    return row ? [{ table, row }] : []
  })

/** What can be added, by table. A row nobody has to carry, and the one that means nothing is worn, are left out. */
export function equipmentOptions(sheet: CharacterSheet, rules: SheetRules = sheetRules()): { table: EquipmentTable; rows: { id: string; label: string }[] }[] {
  const { equipment } = rules.def
  return (equipment?.tables ?? []).map(table => ({
    table,
    rows: table.rows
      .filter(r => r.id !== table.none && !(equipment!.attacks?.table === table.id && equipment!.attacks.always.includes(r.id)))
      .map(r => ({ id: r.id, label: say(rules.equipment!.options[table.id], rowScope(sheet, { numbers: [] }, r, rules)) ?? r.name })),
  }))
}

/** The smallest id no item has. */
function freeId(items: CarriedItem[]): string {
  let n = 1
  while (items.some(i => i.id === `i${n}`)) n++
  return `i${n}`
}
const withThing = (sheet: CharacterSheet, thing: KitThing, rules: SheetRules): CharacterSheet => {
  const items = itemsOn(sheet, rules)
  return { ...sheet, [rules.def.equipment!.field]: [...items, { id: freeId(items), ...thing, properties: [] } satisfies CarriedItem] }
}

/** The sheet with one more thing from a table: worn when the table says where, else carried. */
export function withEquipment(sheet: CharacterSheet, tableId: string, rowId: string, rules: SheetRules = sheetRules()): CharacterSheet {
  const table = rules.def.equipment!.tables.find(t => t.id === tableId)!
  if (table.to) return { ...sheet, [table.to]: fieldOf(rules, table.to).type === 'flag' ? true : rowId }
  return withThing(sheet, { table: tableId, row: rowId, name: '', count: 1 }, rules)
}
/** The sheet with nothing worn from this table. */
export const withoutWorn = (sheet: CharacterSheet, table: EquipmentTable, rules: SheetRules = sheetRules()): CharacterSheet =>
  ({ ...sheet, [table.to!]: fieldOf(rules, table.to!).type === 'flag' ? false : table.none ?? '' })
/** The sheet with something the player will write in themselves. */
export const withWrittenItem = (sheet: CharacterSheet, rules: SheetRules = sheetRules()): CharacterSheet =>
  withThing(sheet, { table: '', row: '', name: '', count: 1 }, rules)

/** The sheet with what a kit gives. Something already carried under the same name isn't added again. */
export function withKit(sheet: CharacterSheet, id: string, choices: number[], rules: SheetRules = sheetRules()): CharacterSheet {
  let n = 0
  const things = kitOf(sheet, id, rules).flatMap(slot => ('choose' in slot ? slot.from[choices[n++] ?? 0]?.things ?? [] : [slot]))
  const before = itemsOn(sheet, rules)
  return things.filter(t => !before.some(i => i.table === t.table && i.row === t.row && i.name === t.name))
    .reduce((next, thing) => withThing(next, thing, rules), sheet)
}
/** What pressing a button would add, with the choices still to make. */
export function kitOf(sheet: CharacterSheet, id: string, rules: SheetRules = sheetRules()) {
  const { kit } = rules.actions[id]
  return kit && Object.hasOwn(kit.slots, sheet[kit.pick]) ? kit.slots[sheet[kit.pick]] : []
}

// --- Attacks. ---

/** What an attack came from, found on the sheet. */
interface Source { name: string; row: Record<string, unknown>; grips: Grip[]; math: AttackMath; entry: boolean }

function sourceOf(sheet: CharacterSheet, from: AttackFrom, rules: SheetRules): Source | undefined {
  const { def } = rules
  const attacks = def.equipment?.attacks
  const math = rules.equipment?.attacks
  if (!attacks || !math) return undefined
  if (from.source === attacks.entries?.field) {
    const { rows, field } = attacks.entries
    if (!math.entries || !Object.hasOwn(rows, from.id) || !(sheet[field] as Row[]).some(e => e.name === from.id)) return undefined
    return { name: from.id, row: rows[from.id], grips: [], math: math.entries, entry: true }
  }
  const item = from.source === def.equipment!.field ? itemsOn(sheet, rules).find(i => i.id === from.id) : undefined
  const row = from.source === ALWAYS ? carriedRow(def, { table: attacks.table, row: from.id }) : item?.table === attacks.table ? carriedRow(def, item) : undefined
  return row && { name: item ? itemName(rules, item) : row.name, row, grips: gripsOf(attacks.grips, row), math, entry: false }
}

/** What an attack is called until the player says otherwise. Held any way but the first, it says how. */
function nameOf(source: Source, from: AttackFrom): string {
  const at = source.grips.findIndex(g => g.id === from.grip)
  return at > 0 ? `${source.name}, ${source.grips[at].label}` : source.name
}

/** Everything the character can attack with now: what they carry, then what nobody has to carry, then what they know. */
export function attackSources(sheet: CharacterSheet, rules: SheetRules = sheetRules()): { from: AttackFrom; name: string; added: boolean }[] {
  const attacks = rules.def.equipment?.attacks
  if (!attacks) return []
  const { entries } = attacks
  const all: AttackFrom[] = [
    ...itemsOn(sheet, rules).filter(i => i.table === attacks.table).map(i => ({ source: rules.def.equipment!.field, id: i.id })),
    ...attacks.always.map(id => ({ source: ALWAYS, id })),
    ...(entries ? (sheet[entries.field] as Row[]).filter(e => Object.hasOwn(entries.rows, e.name)).map(e => ({ source: entries.field, id: String(e.name) })) : []),
  ]
  const on = attacksOn(sheet, rules).flatMap(a => a.from ?? [])
  return all.flatMap(one => {
    const source = sourceOf(sheet, one, rules)
    if (!source) return []
    const ways: AttackFrom[] = source.grips.length ? source.grips.map(g => ({ ...one, grip: g.id })) : [one]
    return ways.map(from => ({ from, name: nameOf(source, from), added: on.some(a => sameFrom(a, from)) }))
  })
}
export const sameFrom = (a: AttackFrom, b: AttackFrom): boolean => a.source === b.source && a.id === b.id && a.grip === b.grip

/** The sheet with an attack made from something. Its numbers are left blank, so they are worked out. */
export function withAttack(sheet: CharacterSheet, from: AttackFrom, rules: SheetRules = sheetRules()): CharacterSheet {
  const { field } = rules.def.equipment!.attacks!
  const { columns } = fieldOf(rules, field)
  const source = sourceOf(sheet, from, rules)
  if (!source) return sheet
  return { ...sheet, [field]: [...attacksOn(sheet, rules), { ...blankRow(columns), [columns[0].id]: nameOf(source, from).slice(0, columns[0].max), from }] }
}

export interface WorkedAttack {
  /** What each worked-out column says by the rules, by column. */
  worked: Record<string, string>
  /** What to show in every column: what the player typed, else what the rules say. */
  shown: Row
  tags: Tag[]
  /** How it can be held, when there is a choice. */
  grips: Grip[]
  warnings: string[]
}

/** Two ways of writing the same number, such as `d8+2` and `1d8 + 2`, or only the bonus: `+5` for `1d20 + 5`. */
export function sameNumber(a: string, b: string): boolean {
  const [x, y] = [readWritten(a), readWritten(b)]
  if (!x || !y) return a.trim().toLowerCase() === b.trim().toLowerCase()
  const onlyBonus = /^\s*[+−–-]/.test(a) || /^\s*[+−–-]/.test(b)
  return (onlyBonus || x.dice === y.dice) && x.bonus === y.bonus && x.extra === y.extra
}

/** An attack with its numbers worked out now. One written by hand is as it was written. */
export function workedAttack(sheet: CharacterSheet, attack: Attack, rules: SheetRules = sheetRules()): WorkedAttack {
  const { from, ...columns } = attack
  const shown = columns as Row
  const source = from && sourceOf(sheet, from, rules)
  if (!source) return { worked: {}, shown, tags: [], grips: [], warnings: [] }
  const { attacks } = rules.def.equipment!
  const base = source.row
  const swap = source.entry ? undefined : rules.equipment!.attacks!.swap.find(s => s.row === base.id && holds(s.when, scopeOf(sheet, rules)))
  const row: Record<string, unknown> = { ...base, ...swap?.with }
  const grip = source.grips.find(g => g.id === from.grip)
  if (!source.entry) row.held = row[grip?.column ?? attacks!.grips.find(g => row[g.column])?.column ?? ''] ?? ''
  const scope = rowScope(sheet, source.math, row, rules)
  const worked: Record<string, string> = {}
  const warnings: string[] = []
  for (const c of fieldOf(rules, attacks!.field).columns) {
    const text = source.math.set[c.id] && say(source.math.set[c.id], scope)
    if (!text) continue
    worked[c.id] = text
    const typed = String(shown[c.id] ?? '').trim()
    if (!typed) shown[c.id] = text
    else if (!sameNumber(typed, text)) warnings.push(`${c.label}: you typed ${typed} and the rules give ${text}. Yours is used.`)
  }
  const tags = rowTags(rules, row)
  return { worked, shown, tags: grip ? [{ id: 'grip', label: `Held ${grip.label}` }, ...tags] : tags, grips: source.grips, warnings }
}

/** An attack written out by hand as it reads now, for when what it came from is gone or the player wants it their own way. */
function writtenOut(sheet: CharacterSheet, attack: Attack, rules: SheetRules): Attack {
  const { shown, tags } = workedAttack(sheet, attack, rules)
  const column = rules.equipment?.attacks?.tags
  const source = attack.from && sourceOf(sheet, attack.from, rules)
  if (!column || !source) return shown
  const { columns } = fieldOf(rules, rules.def.equipment!.attacks!.field)
  const kind = source.row.name
  const parts = [
    // What it is, so that a fight can still tell once it goes by its words.
    ...(typeof kind === 'string' && kind !== shown[columns[0].id] ? [kind] : []),
    ...tags.map(t => t.label), ...(shown[column] ? [String(shown[column])] : []),
  ]
  return { ...shown, [column]: parts.join(', ').slice(0, columns.find(c => c.id === column)!.max) }
}

/** The sheet with one attack made from something else, or (with null) written out by hand. */
export function withFrom(sheet: CharacterSheet, index: number, from: AttackFrom | null, rules: SheetRules = sheetRules()): CharacterSheet {
  const { field } = rules.def.equipment!.attacks!
  const { columns } = fieldOf(rules, field)
  const name = columns[0].id
  return {
    ...sheet, [field]: attacksOn(sheet, rules).map((a, i) => {
      if (i !== index) return a
      if (!from) return a.from ? writtenOut(sheet, a, rules) : a
      const next: Attack = { ...a, from }
      const [was, is] = [a.from && sourceOf(sheet, a.from, rules), sourceOf(sheet, from, rules)]
      // A name the player gave it stays. One the app gave follows.
      if (is && (!a[name] || (was && a[name] === nameOf(was, a.from!)))) next[name] = nameOf(is, from).slice(0, columns[0].max)
      // Numbers that only repeat the rules are the rules' from now on.
      const { worked } = workedAttack(sheet, next, rules)
      for (const [column, text] of Object.entries(worked)) if (sameNumber(String(next[column]), text)) next[column] = ''
      return next
    }),
  }
}

/**
 * After any change to the sheet, the attacks still say what they came from: one follows its item's new name, and one whose
 * item or entry is gone is written out by hand as it last read, never lost.
 */
export function keepAttacks(before: CharacterSheet, next: CharacterSheet, rules: SheetRules = sheetRules()): CharacterSheet {
  const attacks = rules.def.equipment?.attacks
  if (!attacks || !attacksOn(next, rules).some(a => a.from)) return next
  const { columns: [name] } = fieldOf(rules, attacks.field)
  let changed = false
  const kept = attacksOn(next, rules).map(a => {
    if (!a.from) return a
    const [was, is] = [sourceOf(before, a.from, rules), sourceOf(next, a.from, rules)]
    if (!was || (is && nameOf(is, a.from) === nameOf(was, a.from))) return a
    if (is && a[name.id] !== nameOf(was, a.from).slice(0, name.max)) return a
    changed = true
    return is ? { ...a, [name.id]: nameOf(is, a.from).slice(0, name.max) } : writtenOut(before, a, rules)
  })
  return changed ? { ...next, [attacks.field]: kept } : next
}
