// What a character sheet means: its derived numbers, guided creation, and what changes when the player picks something.
// Pure functions over the sheet, used by the sheet view, the editor and the help (VTTER-47). Every field, number and
// formula is the GameSet's (data/gamesets/<id>/sheet.json and screen.json, read by sheetScreen.ts, VTTER-255), so this
// file names none of them.
import { columnOf, isObject, pickedRow, sheetNumber, sheetResolver, type Column } from '../../../api/src/sheet-definition.ts'
import { evaluate, type SheetValue } from '../../../api/src/sheet-formula.ts'
import { parseSheet, type CharacterSheet } from '../../../api/src/sheet.ts'
import { roll, type Rng } from './dice.ts'
import { withKit } from './equipment.ts'
import { fieldOf, sheetRules, type Action, type AddFrom, type Item, type Offer, type SheetRules } from './sheetScreen.ts'
import { holds, say, signed, type Scope } from './sheetText.ts'

export { signed }
export type { CharacterSheet }

type Numbers = Record<string, number>
const key = (name: string) => name.toLowerCase()
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)

/** A saved character as its GameSet's sheet. Every rank is listed (0 included), so each always has a value. */
export function openSheet(character: CharacterSheet, { def }: SheetRules): CharacterSheet {
  const sheet = parseSheet(character, def.gameSet)
  for (const f of def.fields) if (f.type === 'ranks') sheet[f.id] = Object.fromEntries(f.names.map(name => [name, sheet[f.id][name] ?? 0]))
  return sheet
}

/** Guided creation is for a character still at the lowest level. */
export const isGuided = (sheet: CharacterSheet, rules: SheetRules = sheetRules()) => sheet.level === rules.def.levels.min

/** A column of the row a pick names on this sheet. Undefined when nothing known is picked. */
const pickColumn = (sheet: CharacterSheet, rules: SheetRules, pick: string, column: string): unknown =>
  columnOf(pickedRow(rules.def, pick, sheet[pick]), column)

/** The highest rank a ranks field allows now. */
export const topRank = (sheet: CharacterSheet, field: string, rules: SheetRules = sheetRules()): number => {
  const f = fieldOf(rules, field)
  return sheetNumber(rules.def, f.maxFormula!, sheet) ?? f.min
}

/** What every name in the GameSet's texts and formulas stands for on this sheet. */
export function scopeOf(sheet: CharacterSheet, rules: SheetRules = sheetRules()): Scope {
  const { def } = rules
  const base = sheetResolver(def, sheet)
  const raw = (name: string): unknown => {
    if (name === 'guided') return isGuided(sheet, rules)
    const own = def.fields.find(f => f.id === name)
    if (own?.type === 'text' || own?.type === 'choice') return String(sheet[name] ?? '').trim() || null
    const dot = name.indexOf('.')
    if (dot < 0) return base(name)
    const [head, rest] = [name.slice(0, dot), name.slice(dot + 1)]
    switch (head) {
      case 'max': return sheetNumber(def, def.maxima[rest], sheet)
      case 'derived': return sheetNumber(def, def.derived[rest], sheet)
      case 'levels': return def.levels[rest as 'min' | 'max']
      case 'top': return topRank(sheet, rest, rules)
      case 'count': return sheet[rest].length
      case 'allowed': return allowed(sheet, rest, rules)
      case 'points': return columnOf(pointBuy(sheet, rules), rest)
      case 'ranks': return rest === 'locked' ? ranksLocked(sheet, rules) : columnOf(rankBudget(sheet, rules), rest)
      case 'values': return columnOf(rules.values, rest)
    }
    const column = rules.columns[head]?.[rest]
    if (column) return Object.hasOwn(column, sheet[head]) ? column[sheet[head]] : null
    return pickColumn(sheet, rules, head, rest) ?? base(name)
  }
  return {
    raw,
    value: name => {
      const value = raw(name) ?? null
      return typeof value === 'object' ? null : (value as SheetValue)
    },
  }
}

/** The sheet's derived numbers and maximums by name. Null when the sheet can't say yet. */
export function derive(sheet: CharacterSheet, rules: SheetRules = sheetRules()) {
  const all = (formulas: Record<string, string>) =>
    Object.fromEntries(Object.entries(formulas).map(([name, f]) => [name, sheetNumber(rules.def, f, sheet)]))
  return { max: all(rules.def.maxima), derived: all(rules.def.derived) }
}

/** The step each name carries from the marks field: the first time it is in the list, then the next for each repeat. */
export function marksOf(sheet: CharacterSheet, rules: SheetRules = sheetRules()): Record<string, { text: string; title: string }> {
  const { marks } = rules
  if (!marks) return {}
  const count: Numbers = {}
  for (const name of sheet[marks.field] as string[]) if (name) count[name] = (count[name] ?? 0) + 1
  return Object.fromEntries(Object.entries(count).map(([name, n]) => {
    const step = String(marks.steps[Math.min(n, marks.steps.length) - 1])
    return [name, { text: marks.text.replace('{step}', step), title: marks.title.replace('{step}', step) }]
  }))
}

// --- Points: a numbers field bought at the lowest level, and the pick whose bonus goes on one of its names. ---

const pointNames = (rules: SheetRules) => fieldOf(rules, rules.points!.field).names
const numberOn = (sheet: CharacterSheet, rules: SheetRules, name: string): number => sheet[rules.points!.field][key(name)] ?? 0

/** The names the bonus of this pick can go on. Empty when the pick is unknown or gives none. */
export function bonusOptions(picked: string, rules: SheetRules = sheetRules()): readonly string[] {
  const bonus = rules.points?.bonus
  if (!bonus) return []
  const row = pickedRow(rules.def, bonus.pick, picked)
  if (columnOf(row, bonus.any)) return pointNames(rules)
  return (columnOf(row, bonus.names) as string[] | undefined) ?? []
}

/** The bought values (before the bonus) if the bonus sits on `bonus`. */
function basesWith(sheet: CharacterSheet, rules: SheetRules, bonus: string | null): Numbers {
  const by = rules.points!.bonus?.by ?? 0
  return Object.fromEntries(pointNames(rules).map(n => [n, numberOn(sheet, rules, n) - (n === bonus ? by : 0)]))
}

/** How a set of bought values sits against the point-buy: points left, and whether each limit holds. */
function spend(base: Numbers, { buy }: NonNullable<SheetRules['points']>) {
  const values = Object.values(base)
  const left = buy.points - sum(values)
  const atMax = values.filter(v => v === buy.max).length
  const atLow = values.filter(v => v === buy.low).length
  const withinLimits = values.every(v => v >= buy.low && v <= buy.max) && atMax <= buy.atMax && atLow <= buy.atLow
  return { left, atMax, atLow, withinLimits }
}

/**
 * Which name holds the bonus: the stored choice, else the only option, else, for characters saved before the choice was
 * stored, the option that reads their numbers as a legal, full buy. Null when the player hasn't chosen yet.
 */
export function bonusOn(sheet: CharacterSheet, rules: SheetRules = sheetRules()): string | null {
  const bonus = rules.points?.bonus
  if (!bonus) return null
  const options = bonusOptions(sheet[bonus.pick], rules)
  if (sheet[bonus.field] && options.includes(sheet[bonus.field])) return sheet[bonus.field]
  if (options.length === 1) return options[0]
  const plain = spend(basesWith(sheet, rules, null), rules.points!)
  if (plain.withinLimits && plain.left >= 0) return null
  return options.find(o => { const s = spend(basesWith(sheet, rules, o), rules.points!); return s.withinLimits && s.left === 0 }) ?? null
}

/** The point-buy: what each name was bought at, the points left, and whether it is done. Undefined with no point-buy. */
export function pointBuy(sheet: CharacterSheet, rules: SheetRules = sheetRules()) {
  const { points } = rules
  if (!points) return undefined
  const options = points.bonus ? bonusOptions(sheet[points.bonus.pick], rules) : []
  const bonus = bonusOn(sheet, rules)
  const base = basesWith(sheet, rules, bonus)
  const { left, withinLimits } = spend(base, points)
  const bonusChosen = options.length === 0 || bonus !== null
  const tooHigh = isGuided(sheet, rules) && pointNames(rules).some(n => numberOn(sheet, rules, n) > points.cap)
  return { bonus, options, base, left, bonusChosen, complete: left === 0 && withinLimits && bonusChosen && !tooHigh, tooHigh }
}

/** Whether guided creation lets this go up one: a point to spend, below the most, and the most not already taken. */
export function canRaise(sheet: CharacterSheet, name: string, rules: SheetRules = sheetRules()): boolean {
  const { buy } = rules.points!
  const { base, left } = pointBuy(sheet, rules)!
  const next = base[name] + 1
  if (left < 1 || next > buy.max) return false
  return next < buy.max || spend(base, rules.points!).atMax < buy.atMax
}

/** Whether guided creation lets this go down one: not below the lowest, and the lowest not already taken. */
export function canLower(sheet: CharacterSheet, name: string, rules: SheetRules = sheetRules()): boolean {
  const { buy } = rules.points!
  const { base } = pointBuy(sheet, rules)!
  const next = base[name] - 1
  if (next < buy.low) return false
  return next > buy.low || spend(base, rules.points!).atLow < buy.atLow
}

/** The sheet with its bonus moved from one name to another (null: on none), keeping every bought value. */
function moveBonus(sheet: CharacterSheet, rules: SheetRules, from: string | null, to: string | null): CharacterSheet {
  const { field, bonus } = rules.points!
  const numbers = { ...sheet[field] } as Numbers
  if (from) numbers[key(from)] -= bonus!.by
  if (to) numbers[key(to)] += bonus!.by
  return { ...sheet, [field]: numbers, [bonus!.field]: to ?? '' }
}

/** Put the bonus on `name` (or take it off, with null). */
export const withBonus = (sheet: CharacterSheet, name: string | null, rules: SheetRules = sheetRules()): CharacterSheet =>
  moveBonus(sheet, rules, bonusOn(sheet, rules), name)

// --- Ranks: a ranks field with a budget at the lowest level. ---

/** One source of ranks: who gives them, and how many to each name. */
export interface Grant { from: string; name: string; ranks: number }

/** The ranks this sheet's picks give: a column that lists names shares its total between them. */
export function rankGrants(sheet: CharacterSheet, rules: SheetRules = sheetRules()): Grant[] {
  return (rules.ranks?.given ?? []).flatMap(g => {
    const column = pickColumn(sheet, rules, g.pick, g.column)
    const each = Array.isArray(column) ? column.map(name => [name, (g.total ?? 0) / column.length] as const)
      : isObject(column) ? Object.entries(column as Numbers) : []
    return each.map(([name, ranks]) => ({ from: sheet[g.pick], name, ranks }))
  })
}

/** The ranks this sheet's picks give, added up per name. */
export function grantedRanks(sheet: CharacterSheet, rules: SheetRules = sheetRules()): Numbers {
  const out: Numbers = {}
  for (const g of rankGrants(sheet, rules)) out[g.name] = (out[g.name] ?? 0) + g.ranks
  return out
}

/** Ranks to spend at the lowest level: what each pick gives (or will give) and the free ones. Undefined with no budget. */
export function rankBudget(sheet: CharacterSheet, rules: SheetRules = sheetRules()) {
  const { ranks } = rules
  if (!ranks) return undefined
  const given = sum(ranks.given.map(g => {
    const column = pickColumn(sheet, rules, g.pick, g.column)
    return g.total ?? (isObject(column) ? sum(Object.values(column as Numbers)) : 0)
  }))
  const total = given + (Number(evaluate(ranks.free, sheetResolver(rules.def, sheet))) || 0)
  const used = sum(Object.values(sheet[ranks.field] as Numbers))
  return { used, total, left: total - used }
}

/** Guided creation keeps the ranks locked until the field they need is filled in, since it decides where some go. */
export const ranksLocked = (sheet: CharacterSheet, rules: SheetRules = sheetRules()): boolean =>
  Boolean(rules.ranks?.needs) && !sheet[rules.ranks!.needs!].trim()

/** Whether guided creation lets this rank go up one: unlocked, a rank left to spend, and below the highest. */
export const canRaiseRank = (sheet: CharacterSheet, name: string, rules: SheetRules = sheetRules()): boolean =>
  !ranksLocked(sheet, rules) && rankBudget(sheet, rules)!.left > 0 && (sheet[rules.ranks!.field][name] ?? 0) < topRank(sheet, rules.ranks!.field, rules)

/** Whether guided creation lets this rank go down one: unlocked, and not below the ranks you were given. */
export const canLowerRank = (sheet: CharacterSheet, name: string, rules: SheetRules = sheetRules()): boolean =>
  !ranksLocked(sheet, rules) && (sheet[rules.ranks!.field][name] ?? 0) > (grantedRanks(sheet, rules)[name] ?? 0)

/** Take the old given ranks off and put the new ones on, keeping every rank the player spent. */
function regrant(ranks: Numbers, before: Numbers, after: Numbers): Numbers {
  const out = { ...ranks }
  for (const [name, n] of Object.entries(before)) out[name] = Math.max(0, (out[name] ?? 0) - n)
  for (const [name, n] of Object.entries(after)) out[name] = (out[name] ?? 0) + n
  return Object.fromEntries(Object.entries(out).filter(([, n]) => n > 0))
}

// --- Offers: what a pick lets the player choose for a list or rows field. ---

const offerFor = (rules: SheetRules, field: string) => rules.offers.find(o => o.field === field)
const nameOf = (entry: unknown) => (typeof entry === 'string' ? entry : (entry as Item).name)

function itemsOf(sheet: CharacterSheet, rules: SheetRules, o: Offer): readonly Item[] {
  const column = pickColumn(sheet, rules, o.pick, o.column)
  if (o.items) return column ? o.items : []
  if (o.lists) return typeof column === 'string' && Object.hasOwn(o.lists, column) ? o.lists[column] : []
  return (column as Item[] | undefined) ?? []
}

/** What this sheet's picks offer for a field. */
export const offeredItems = (sheet: CharacterSheet, field: string, rules: SheetRules = sheetRules()): readonly Item[] => {
  const o = offerFor(rules, field)
  return o ? itemsOf(sheet, rules, o) : []
}

/** What the GameSet says about one entry of a field, offered now or from a list that is the same for every pick. */
export const itemNamed = (sheet: CharacterSheet, field: string, name: string, rules: SheetRules = sheetRules()): Item | undefined =>
  (offerFor(rules, field)?.items ?? offeredItems(sheet, field, rules)).find(i => i.name === name)

/** How many entries of a field this character should have at this level. */
export function allowed(sheet: CharacterSheet, field: string, rules: SheetRules = sheetRules()): number {
  const o = offerFor(rules, field)
  if (!o) return 0
  const extra = o.extra && sheet[o.extra.has].includes(pickColumn(sheet, rules, o.pick, o.extra.item)) ? o.extra.add : '0'
  const scope = scopeOf(sheet, rules)
  return (Number(evaluate(o.allowed, scope.value)) || 0) + (Number(evaluate(extra, scope.value)) || 0)
}

/** One entry of a rows field. */
export type Row = Record<string, string | number>
/** A new row: every column at its lowest, or empty. */
export const blankRow = (columns: Column[]): Row => Object.fromEntries(columns.map(c => [c.id, c.type === 'int' ? c.min : '']))

/** The entry a sheet stores for an offered item: its name, or a row with the field's columns. */
export function entryFor(field: string, item: Item, rules: SheetRules = sheetRules()): unknown {
  const f = fieldOf(rules, field)
  if (f.type === 'list') return item.name
  const blank = blankRow(f.columns)
  return Object.fromEntries(f.columns.map(c => [c.id, item[c.id] ?? blank[c.id]]))
}

/** The sheet's scope with one row of a table in it: `row.column`, the table's own numbers, and a rank by its name. */
export function rowScope(sheet: CharacterSheet, add: { numbers: [string, string][] }, row: Record<string, unknown>, rules: SheetRules): Scope {
  const base = scopeOf(sheet, rules)
  const worked: Record<string, SheetValue> = {}
  const rankNames = rules.def.fields.filter(f => f.type === 'ranks').flatMap(f => f.names.map(name => ({ field: f.id, name })))
  const raw = (name: string): unknown => {
    if (Object.hasOwn(worked, name)) return worked[name]
    if (name.startsWith('row.')) return columnOf(row, name.slice(4))
    // lookup(self, name) asks in lowercase.
    const rank = rankNames.find(r => key(r.name) === name)
    return base.raw(name) ?? (rank ? sheet[rank.field][rank.name] ?? 0 : null)
  }
  const scope: Scope = {
    raw,
    value: name => {
      const value = raw(name) ?? null
      return typeof value === 'object' ? null : (value as SheetValue)
    },
  }
  for (const [name, formula] of add.numbers) worked[name] = evaluate(formula, scope.value)
  return scope
}

/** How each row of a table reads in the list to pick from. */
export const tableOptions = (sheet: CharacterSheet, add: AddFrom, rules: SheetRules = sheetRules()): string[] =>
  add.rows.map(row => say(add.option, rowScope(sheet, add, row, rules)) ?? String(row.name ?? ''))

/** The sheet with one more entry in a rows field, filled in from a row of a table. The player can then edit it. */
export function withTableRow(sheet: CharacterSheet, field: string, add: AddFrom, index: number, rules: SheetRules = sheetRules()): CharacterSheet {
  const { columns } = fieldOf(rules, field)
  const scope = rowScope(sheet, add, add.rows[index], rules)
  const entry = blankRow(columns)
  for (const c of columns) {
    const text = say(add.set[c.id], scope)
    if (text !== null) entry[c.id] = c.type === 'int' ? Number(text) : text
  }
  return { ...sheet, [field]: [...(sheet[field] as Row[]), entry] }
}

/** Tick or untick an offered item. */
export function withItem(sheet: CharacterSheet, field: string, item: Item, on: boolean, rules: SheetRules = sheetRules()): CharacterSheet {
  const entries = sheet[field] as unknown[]
  return { ...sheet, [field]: on ? [...entries, entryFor(field, item, rules)] : entries.filter(e => nameOf(e) !== item.name) }
}

// --- Picking and filling in. ---

/**
 * Picking a row for a field, and everything that follows from it: a bonus moves with it, its ranks go on (only at the lowest
 * level), text it wrote is replaced, and what only the old pick offered is dropped. Nothing the player wrote is touched.
 */
export function withPick(sheet: CharacterSheet, field: string, name: string, rules: SheetRules = sheetRules()): CharacterSheet {
  const guided = isGuided(sheet, rules)
  let next: CharacterSheet = { ...sheet, [field]: name }

  const bonus = rules.points?.bonus
  if (bonus?.pick === field) {
    // Read the old bonus under the old pick: under the new one a single option always reads as already on.
    const options = bonusOptions(name, rules)
    next = guided ? moveBonus(next, rules, bonusOn(sheet, rules), options.length === 1 ? options[0] : null) : { ...next, [bonus.field]: '' }
  }
  if (guided && rules.ranks?.given.some(g => g.pick === field)) {
    next[rules.ranks.field] = regrant(sheet[rules.ranks.field], grantedRanks(sheet, rules), grantedRanks(next, rules))
  }
  for (const f of rules.follows.filter(x => x.pick === field)) {
    const own = sheet[f.to].trim()
    if (!own || own === say(f.text, scopeOf(sheet, rules))) next[f.to] = say(f.text, scopeOf(next, rules)) ?? ''
  }
  for (const o of rules.offers.filter(x => x.pick === field)) {
    const now = itemsOf(next, rules, o)
    const kept = new Set(now.map(i => i.name))
    const dropped = new Set(itemsOf(sheet, rules, o).map(i => i.name).filter(n => !kept.has(n)))
    const entries = (sheet[o.field] as unknown[]).filter(e => !dropped.has(nameOf(e)))
    const always = (o.always ? pickColumn(next, rules, o.pick, o.always) : undefined) as string[] | undefined
    for (const item of now) if (always?.includes(item.name) && !entries.some(e => nameOf(e) === item.name)) entries.push(entryFor(o.field, item, rules))
    next[o.field] = entries
  }
  return next
}

const actionOf = (rules: SheetRules, id: string): Action => rules.actions[id]

/** Whether a button that fills fields in has what it needs. */
export const canAct = (sheet: CharacterSheet, id: string, rules: SheetRules = sheetRules()): boolean => {
  const needed = evaluate(actionOf(rules, id).needs, scopeOf(sheet, rules).value)
  return needed !== null && needed !== false
}

/** The sheet after pressing a button that fills fields in. A field with no answer is left alone. `choices` are the options picked where its kit has some. */
export function withAction(sheet: CharacterSheet, id: string, rules: SheetRules = sheetRules(), choices: number[] = []): CharacterSheet {
  if (!canAct(sheet, id, rules)) return sheet
  const scope = scopeOf(sheet, rules)
  const set = actionOf(rules, id).set.map(s => [s.to, s.formula ? evaluate(s.formula, scope.value) : say(s.text, scope)] as const)
  return withKit({ ...sheet, ...Object.fromEntries(set.filter(([, value]) => value !== null)) }, id, choices, rules)
}

/** What a rolled pick came to: the die, the value its band stands for, and the row chosen from those that have it. */
export interface Picked { die: number; value: string; name: string }

/** Rolls for a pick, as the button's `roll` says. The sheet follows as if the player had picked the row. */
export function withRoll(sheet: CharacterSheet, id: string, rules: SheetRules = sheetRules(), rng?: Rng, choices: number[] = []): { sheet: CharacterSheet; picked?: Picked } {
  const r = actionOf(rules, id).roll
  if (!r || !canAct(sheet, id, rules)) return { sheet: withAction(sheet, id, rules, choices) }
  const die = roll(r.die, rng)
  const { value } = r.bands.find(b => die <= b.to)!
  const { names, rows } = rules.def.picks.find(p => p.field === r.pick)!
  const among = names.filter(n => columnOf(rows[n], r.column) === value)
  const name = among[roll(among.length, rng) - 1]
  return { sheet: withAction(withPick(sheet, r.pick, name, rules), id, rules), picked: { die, value, name } }
}

/** The things the picked row holds in one column: a list of them, or one. None until something known is picked. */
export const pickEntries = (sheet: CharacterSheet, pick: string, column: string, rules: SheetRules = sheetRules()): Item[] =>
  [pickColumn(sheet, rules, pick, column) ?? []].flat() as Item[]

/** The creation guide: the GameSet's steps, each with what the character has so far. */
export interface Step { id: string; title: string; summary: string; done: boolean }
export function creationSteps(sheet: CharacterSheet, rules: SheetRules = sheetRules()): Step[] {
  const scope = scopeOf(sheet, rules)
  return rules.steps.map(s => ({ id: s.id, title: s.title, summary: say(s.summary, scope) ?? '', done: holds(s.done, scope) }))
}
