// The attacks written on a character's sheet (VTTER-89), each made a row of its own for the table engine. The
// player's own numbers win: a line that says more or less than the rules give is rolled as written, with a warning.
// The GameSet's combat.json (`characters.attacks`) says which columns to read and where each number goes. Pure, and
// nothing here names any one game.

import type { AttacksRule } from '../../../../tools/importer/src/gameset/combat.ts'
import { reckon } from './battle.ts'
import { declOf, type Engine, rowOf } from './load.ts'
import { openSpace } from './space.ts'
import type { BattleState, Value } from './types.ts'

/** One of them as its player sees it: what it is called, what it rolls and where the sheet and the rules differ. */
export interface AttackLine {
  /** Its row in the table of what can be held. */
  row: string
  name: string
  hit: string
  deals: string
  warnings: string[]
}

export interface Written {
  /** `d8` or `2d6`. Left out when only a number is written. */
  dice?: string
  bonus: number
  /** What follows the first comma, such as `+1d4 cold`. */
  extra: string
}

/**
 * Reads what a player wrote: `1d20 + 1`, `+6`, `d8 + 2, +1d4 cold`, `5`. Null when nothing is written, undefined when it
 * can't be read.
 */
export function readWritten(text: unknown): Written | null | undefined {
  const [first = '', ...rest] = String(text ?? '').replace(/[−–]/g, '-').split(',')
  if (!first.trim()) return null
  const m = /^\s*(?:(\d*)d(\d+)(?:\s*([+-])\s*(\d+))?|([+-]?)\s*(\d+))(?:\s+[a-z][a-z ]*)?\s*$/i.exec(first)
  if (!m) return undefined
  const extra = rest.join(',').trim()
  if (m[2] !== undefined) {
    const count = Number(m[1] || 1)
    if (count < 1 || Number(m[2]) < 1) return undefined
    return { dice: `${count > 1 ? count : ''}d${Number(m[2])}`, bonus: Number(m[4] ?? 0) * (m[3] === '-' ? -1 : 1), extra }
  }
  return { bonus: Number(m[6]) * (m[5] === '-' ? -1 : 1), extra }
}

/** `d8 + 2`, `d20 - 1`, or a plain number for a one-sided die, which always shows 1. */
export function sayWritten(dice: string, bonus: number): string {
  if (dice === 'd1') return String(1 + bonus)
  return bonus === 0 ? dice : `${dice} ${bonus < 0 ? '-' : '+'} ${Math.abs(bonus)}`
}

const words = (text: string) => text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
export const textOf = (v: unknown): string => (typeof v === 'object' && v !== null ? Object.values(v).map(textOf).join(' ') : v == null ? '' : String(v))

/** The first item that names a row: by the row's id, then by one of its examples. `skip` passes items whose text holds it. */
export function matchRow(rows: { id: string; examples?: string }[], items: unknown, skip?: string): string | undefined {
  for (const item of Array.isArray(items) ? items : [items]) {
    const text = textOf(item).toLowerCase()
    if (skip && text.includes(skip.toLowerCase())) continue
    const said = words(text)
    const byId = rows.find((w) => said.includes(w.id))
    if (byId) return byId.id
    const byExample = rows.find((w) => words(w.examples ?? '').some((e) => said.includes(e)))
    if (byExample) return byExample.id
  }
  return undefined
}

/** The table that what a character holds is a row of. */
export const armsTable = (engine: Engine, table: string, rule: AttacksRule): string => declOf(engine, table, rule.held)!.table!

/** The attacks on a sheet the app can roll, each with its place in the list. */
export function heldLines(rule: AttacksRule, sheet: Record<string, unknown>): { at: number; line: Record<string, unknown> }[] {
  const lines = sheet[rule.sheet]
  return (Array.isArray(lines) ? lines as Record<string, unknown>[] : []).map((line, at) => ({ at, line }))
    .filter(({ line }) => !rule.skip || !textOf(line).toLowerCase().includes(rule.skip.toLowerCase()))
}

/** The row one of a sheet's attacks gets: its character and its place on the sheet. */
export const lineRow = (character: string, at: number) => `${character}-${at + 1}`

/**
 * A character's attacks as rows. `state` has the character placed, so what the rules give is worked out by the
 * GameSet's own formulas with each one in hand.
 */
export function attackRows(engine: Engine, state: BattleState, entity: string, table: string, rule: AttacksRule, sheet: Record<string, unknown>):
  { rows: Record<string, Record<string, unknown>>; lines: AttackLine[] } {
  const arms = armsTable(engine, table, rule)
  const rows: Record<string, Record<string, unknown>> = {}
  const lines: AttackLine[] = []
  for (const { at, line } of heldLines(rule, sheet)) {
    const known = matchRow(rule.match.filter((w) => rowOf(engine, arms, w.id)), [line])
    const matched = known ?? rule.default
    const base = rule.swap?.find((s) => s.row === matched && reckon(engine, state, openSpace, entity, s.when) === true)?.to ?? matched
    const trial = { ...state, entities: state.entities.map((e) => (e.id === entity ? { ...e, values: { ...e.values, [rule.held]: base } } : e)) }
    const gives = (formula: string): Value => reckon(engine, trial, openSpace, entity, formula)
    const row: Record<string, unknown> = { ...rowOf(engine, arms, base) }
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
    const die = String(row[deals.dice[0]!])
    const written = readWritten(line[deals.column])
    // A plain number is a one-sided die and the rest.
    const dealt = written && { dice: written.dice ?? 'd1', bonus: written.dice === undefined ? written.bonus - 1 : written.bonus }
    if (written === undefined) unread(deals.label, line[deals.column], sayWritten(die, dealsBy))
    else if (dealt) {
      const same = deals.dice.some((column) => row[column] === dealt.dice)
      // The first die is the usual one, so writing it leaves the others, such as a grip in both hands, as the rules have them.
      if (dealt.dice !== die) for (const column of deals.dice) row[column] = dealt.dice
      if (dealt.bonus !== dealsBy) row[deals.into] = dealt.bonus - dealsBy
      if (known && (!same || dealt.bonus !== dealsBy)) differs(deals.label, sayWritten(dealt.dice, dealt.bonus), sayWritten(die, dealsBy))
      const covered = deals.extra !== undefined && gives(deals.extra) === true
      if (/\d/.test(written!.extra) && !covered) warnings.push(`${deals.label}: "${written!.extra}" isn't rolled for you. Add it by hand.`)
    }

    const id = lineRow(entity, at)
    rows[id] = row
    lines.push({
      row: id, name: String(line[rule.name] ?? ''), hit: sayWritten(hit.die, toHit?.bonus ?? hitBy),
      deals: dealt ? sayWritten(dealt.dice, dealt.bonus) : sayWritten(die, dealsBy), warnings,
    })
  }
  return { rows, lines }
}
