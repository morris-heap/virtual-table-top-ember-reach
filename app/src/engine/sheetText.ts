// The texts a GameSet writes for its character sheet (VTTER-255): templates such as "{might|signed} of {max.hull}",
// with other texts to fall back on. The GameSet lists them in data/gamesets/<id>/screen.json and sheet.json; this reads
// and fills them in, and names no game's words. Pure.
import { columnOf, isObject } from '../../../api/src/sheet-definition.ts'
import { checkFormula, evaluate, type SheetValue } from '../../../api/src/sheet-formula.ts'

/** One way to say it: used when `when` is true (or left out) and everything in its braces has an answer. */
export interface Line { when?: string; text: string }
/** The first line that applies is the one shown. */
export type Text = Line[]

/** What names in a text stand for on one sheet. */
export interface Scope {
  /** For a formula: null when there is no answer yet. */
  value: (name: string) => SheetValue
  /** For a format: whatever the name holds, such as a list. */
  raw: (name: string) => unknown
}

/** "+2", "−1", "0": the sign shown on the sheet. */
export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0')

const listOf = (v: unknown, join: string) => (Array.isArray(v) && v.length ? v.join(join) : null)
const FORMATS: Record<string, (v: unknown) => string | null> = {
  signed: v => (typeof v === 'number' ? signed(v) : null),
  list: v => listOf(v, ', '),
  or: v => listOf(v, ' or '),
  names: v => listOf(Array.isArray(v) ? v.map(x => columnOf(x, 'name')) : null, ', '),
  ranks: v => (isObject(v) ? Object.entries(v).map(([name, rank]) => `${name} ${rank}`).join(', ') : null),
  first: v => (Array.isArray(v) ? (v.length ? String(v[0]) : null) : typeof v === 'string' ? v.split(',')[0] : null),
}

const HOLE = /\{([^{}|]+)(?:\|(\w+))?\}/g
const NAME = /^[A-Za-z_][\w.-]*$/

/** Reads a text: a string, one line, or a list of either. Throws on a name, formula or format nothing answers to. */
export function readText(raw: unknown, where: string, known: (name: string) => boolean): Text {
  return (Array.isArray(raw) ? raw : [raw]).map((x): Line => {
    const line = typeof x === 'string' ? { text: x } : x
    if (!isObject(line) || typeof line.text !== 'string') throw new Error(`${where}: a text is a string or { when, text }`)
    for (const [, formula, format] of line.text.matchAll(HOLE)) {
      checkFormula(formula, known)
      if (format && !Object.hasOwn(FORMATS, format)) throw new Error(`${where}: unknown format ${format}`)
    }
    if (/[{}]/.test(line.text.replace(HOLE, ''))) throw new Error(`${where}: a brace isn't closed in "${line.text}"`)
    if (line.when === undefined) return { text: line.text }
    if (typeof line.when !== 'string') throw new Error(`${where}: when must be a formula`)
    checkFormula(line.when, known)
    return { when: line.when, text: line.text }
  })
}

/** Whether a formula is true for this sheet. No answer is not true. */
export const holds = (formula: string, scope: Scope): boolean => Boolean(evaluate(formula, scope.value))

/** The text for this sheet, or null when none of its lines applies. */
export function say(text: Text | undefined, scope: Scope): string | null {
  for (const line of text ?? []) {
    if (line.when !== undefined && !holds(line.when, scope)) continue
    let whole = true
    const out = line.text.replace(HOLE, (_, formula: string, format?: string) => {
      const raw = format && NAME.test(formula) ? scope.raw(formula) : evaluate(formula, scope.value)
      const said = format ? FORMATS[format](raw) : raw === null || raw === undefined ? null : String(raw)
      if (said === null) whole = false
      return said ?? ''
    })
    if (whole) return out
  }
  return null
}

/** Fills "{column}" from one row alone. Null when the row leaves a column out. */
export function sayRow(template: string | undefined, row: unknown): string | null {
  let whole = template !== undefined
  const out = (template ?? '').replace(/\{([\w.]+)\}/g, (_, path: string) => {
    const value = columnOf(row, path)
    if (value === undefined || value === null) whole = false
    return String(value)
  })
  return whole ? out : null
}
