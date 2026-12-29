// The attacks written on a character's sheet (VTTER-89), each made a row of its own for the table engine. The
// player's own numbers win: a line that says more or less than the rules give is rolled as written, with a warning.
// The GameSet's combat.json (`characters.attacks`) says which columns to read and where each number goes. Pure, and
// nothing here names any one game.

import type { AttacksRule } from '../../../../tools/importer/src/gameset/combat.ts'
import { ALWAYS } from '../../../../api/src/sheet-definition.ts'
import { lineRow } from './attackRow.ts'
import { reckon } from './battle.ts'
import { declOf, type Engine, rowOf } from './load.ts'
import { openSpace } from './space.ts'
import type { BattleState, Value } from './types.ts'
import { readWritten, sayWritten } from '../written.ts'

export { readWritten, sayWritten, type Written } from '../written.ts'

/** One of them as its player sees it: what it is called, what it rolls and where the sheet and the rules differ. */
export interface AttackLine {
  /** Its row in the table of what can be held. */
  row: string
  name: string
  hit: string
  deals: string
  warnings: string[]
}

const words = (text: string) => text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
export const textOf = (v: unknown): string => (typeof v === 'object' && v !== null ? Object.values(v).map(textOf).join(' ') : v == null ? '' : String(v))

type Named = { id: string; examples?: string }

/** The row with the longest example an item gives, so a "short sword" is never taken for a sword. Examples are split at commas. */
function byExample(rows: Named[], gives: (example: string[]) => boolean): Named | undefined {
  const all = rows.flatMap((row) => (row.examples ?? '').split(',').map(words).filter((e) => e.length).map((example) => ({ row, example })))
  return all.filter(({ example }) => gives(example)).sort((a, b) => b.example.join('').length - a.example.join('').length)[0]?.row
}

/**
 * The first item that names a row: by the row's id, then by a whole example, as two words or run together, then by a word of one, and
 * last by a word that ends in one, as "longsword" ends in "sword". `skip` passes items whose text holds it.
 */
export function matchRow(rows: Named[], items: unknown, skip?: string): string | undefined {
  for (const item of Array.isArray(items) ? items : [items]) {
    const text = textOf(item).toLowerCase()
    if (skip && text.includes(skip.toLowerCase())) continue
    const said = words(text)
    const spaced = ` ${said.join(' ')} `
    const found = rows.find((w) => said.includes(w.id))
      ?? byExample(rows, (e) => spaced.includes(` ${e.join(' ')} `) || said.includes(e.join('')))
      ?? rows.find((w) => words(w.examples ?? '').some((e) => said.includes(e)))
      ?? byExample(rows, (e) => e.length === 1 && said.some((w) => w.endsWith(e[0]!)))
    if (found) return found.id
  }
  return undefined
}

/** The table that what a character holds is a row of. */
export const armsTable = (engine: Engine, table: string, rule: AttacksRule): string => declOf(engine, table, rule.held)!.table!

/** What a line says it came from (VTTER-357). */
interface From { source: string; id: string; grip?: string }
interface Held {
  at: number
  line: Record<string, unknown>
  /** The row it is of and the column of the die it is held for, when the line says what it came from. */
  known?: { row: string; die?: string }
}

/** What a line came from: a thing carried, by its own row, or a row nobody has to carry. Null when it isn't held at all. */
function knownRow(rule: AttacksRule, sheet: Record<string, unknown>, from: From): Held['known'] | null {
  const { linked } = rule
  if (!linked) return null
  const items = sheet[linked.items] as { id: string; table: string; row: string }[] | undefined
  const row = from.source === ALWAYS ? from.id : from.source === linked.items ? items?.find((i) => i.id === from.id && i.table === linked.table)?.row : undefined
  return row === undefined ? null : { row, die: linked.grips.find((g) => g.id === from.grip)?.column }
}

/** The attacks on a sheet the app can roll, each with its place in the list. */
export function heldLines(rule: AttacksRule, sheet: Record<string, unknown>): Held[] {
  const lines = sheet[rule.sheet]
  return (Array.isArray(lines) ? lines as Record<string, unknown>[] : []).flatMap((line, at): Held[] => {
    if (line.from) {
      const known = knownRow(rule, sheet, line.from as From)
      return known ? [{ at, line, known }] : []
    }
    return rule.skip && textOf(line).toLowerCase().includes(rule.skip.toLowerCase()) ? [] : [{ at, line }]
  })
}

/**
 * A character's attacks as rows. `state` has the character placed, so what the rules give is worked out by the
 * GameSet's own formulas with each one in hand.
 */
export function attackRows(engine: Engine, state: BattleState, entity: string, table: string, rule: AttacksRule, sheet: Record<string, unknown>):
  { rows: Record<string, Record<string, unknown>>; lines: AttackLine[] } {
  const arms = armsTable(engine, table, rule)
  const rows: Record<string, Record<string, unknown>> = {}
  const lines: AttackLine[] = []
  for (const { at, line, known: held } of heldLines(rule, sheet)) {
    // One that says what it came from is never read by its words.
    const known = held ? (rowOf(engine, arms, held.row) ? held.row : undefined) : matchRow(rule.match.filter((w) => rowOf(engine, arms, w.id)), [line])
    const matched = known ?? rule.default
    const base = rule.swap?.find((s) => s.row === matched && reckon(engine, state, openSpace, entity, s.when) === true)?.to ?? matched
    const trial = { ...state, entities: state.entities.map((e) => (e.id === entity ? { ...e, values: { ...e.values, [rule.held]: base } } : e)) }
    const gives = (formula: string): Value => reckon(engine, trial, openSpace, entity, formula)
    const row: Record<string, unknown> = { ...rowOf(engine, arms, base), ...(known === undefined ? rule.unmatched : {}) }
    const warnings: string[] = []
    const differs = (label: string, says: string, rules: string) => warnings.push(`${label}: the sheet says ${says} and the rules give ${rules}. The sheet's is rolled.`)
    const unread = (label: string, says: unknown, rules: string) => warnings.push(`${label}: "${String(says)}" can't be read, so ${rules} is rolled, as the rules give.`)

    const { hit, deals } = rule
    const hitBy = Number(gives(hit.rules))
    let toHit = readWritten(line[hit.column])
    if (toHit?.dice !== undefined && toHit.dice !== hit.die) toHit = undefined
    if (toHit === undefined) unread(hit.label, line[hit.column], sayWritten(hit.die, hitBy))
    else if (toHit && toHit.bonus !== hitBy) {
      row[hit.into] = toHit.bonus - hitBy
      if (known) differs(hit.label, sayWritten(hit.die, toHit.bonus), sayWritten(hit.die, hitBy))
    }

    const dealsBy = Number(gives(deals.rules))
    const die = String(row[held?.die ?? deals.dice[0]!] ?? row[deals.dice[0]!])
    const written = readWritten(line[deals.column])
    // A plain number is a one-sided die and the rest.
    const dealt = written && { dice: written.dice ?? 'd1', bonus: written.dice === undefined ? written.bonus - 1 : written.bonus }
    if (written === undefined) unread(deals.label, line[deals.column], sayWritten(die, dealsBy))
    else if (dealt) {
      const same = held ? dealt.dice === die : deals.dice.some((column) => row[column] === dealt.dice)
      if (dealt.bonus !== dealsBy) row[deals.into] = dealt.bonus - dealsBy
      if (known && (!same || dealt.bonus !== dealsBy)) differs(deals.label, sayWritten(dealt.dice, dealt.bonus), sayWritten(die, dealsBy))
      const covered = deals.extra !== undefined && gives(deals.extra) === true
      if (/\d/.test(written!.extra) && !covered) warnings.push(`${deals.label}: "${written!.extra}" isn't rolled for you. Add it by hand.`)
    }

    // The die shown is the one rolled, whatever else the character holds.
    for (const column of deals.dice) row[column] = dealt?.dice ?? die

    const id = lineRow(entity, at)
    rows[id] = row
    lines.push({
      row: id, name: String(line[rule.name] ?? ''), hit: sayWritten(hit.die, toHit?.bonus ?? hitBy),
      deals: dealt ? sayWritten(dealt.dice, dealt.bonus) : sayWritten(die, dealsBy), warnings,
    })
  }
  return { rows, lines }
}
