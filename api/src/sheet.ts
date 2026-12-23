// The character sheet the API sends and receives, and its validation. What a sheet holds is its GameSet's
// (data/gamesets/<id>/sheet.json, read by sheet-definition.ts, VTTER-250); this file names none of its fields.
import { parseLeftPlay, type LeftPlay } from './left-play.ts'
import { DEFAULT_GAMESET } from './live-props.ts'
import { migrateSheet } from './migrate.ts'
import { sheetDefinition, sheetNumber, type Column, type SheetDefinition, type SheetField } from './sheet-definition.ts'
import type { LastWriteBack } from './write-back.ts'

/** The header every sheet has, then the GameSet's own fields by id. Only `parseSheet` knows those are the right shape. */
export interface CharacterSheet {
  rulesVersion: string
  name: string
  level: number
  /**
   * Set when the character has left play, and why (VTTER-159). Absent or null: in play. In a parsed request or a save,
   * absent means "leave what's stored" and null means "clear it"; the handler applies `leftPlayOnSave`.
   */
  leftPlay?: LeftPlay | null
  // A GameSet's fields are data, so shared code can't type them.
  [field: string]: any
}

export interface CharacterRecord extends CharacterSheet {
  /** What the end of the latest adventure changed, written by the write-back (VTTER-229) for the owner to see. */
  lastWriteBack?: LastWriteBack
  /** What the last adventure left a character holding, by live property id (VTTER-217). Only a write-back sets it. */
  carried?: Record<string, unknown>
  id: string
  ownerId: string
  createdAt: string
  updatedAt: string
}

/** A row of a character list: the header, and the fields its GameSet's summary names. */
export interface CharacterSummary {
  id: string
  name: string
  level: number
  updatedAt: string
  leftPlay?: LeftPlay | null
  [field: string]: unknown
}

export class ValidationError extends Error {}

const MAX_TEXT = 2000
const MAX_LIST = 50

export function fail(msg: string): never {
  throw new ValidationError(msg)
}
export function obj(v: unknown, field: string): Record<string, unknown> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) fail(`${field} must be an object`)
  return v as Record<string, unknown>
}
export function text(v: unknown, field: string, { min = 0, max = MAX_TEXT, def = '' } = {}): string {
  if (v === undefined || v === null) v = def
  if (typeof v !== 'string') fail(`${field} must be a string`)
  const s = v.trim()
  if (s.length < min || s.length > max) fail(`${field} must be ${min}-${max} characters`)
  return s
}
export function int(v: unknown, field: string, min: number, max: number, def?: number): number {
  if ((v === undefined || v === null) && def !== undefined) return def
  if (!Number.isInteger(v) || (v as number) < min || (v as number) > max) fail(`${field} must be a whole number from ${min} to ${max}`)
  return v as number
}
export function list(v: unknown, field: string, max = MAX_LIST): unknown[] {
  if (v === undefined || v === null) return []
  if (!Array.isArray(v)) fail(`${field} must be a list`)
  if (v.length > max) fail(`${field} can have at most ${max} entries`)
  return v
}
export function oneOf(v: unknown, field: string, allowed: string[], def: string): string {
  if (v === undefined || v === null) return def
  if (typeof v !== 'string' || !allowed.includes(v)) fail(`${field} must be one of: ${allowed.join(', ')}`)
  return v
}

/** A number an older sheet stored where text goes now: 5 becomes "+5", -1 becomes "-1", 0 stays blank. */
function legacyText(v: unknown, field: string, min: number, max: number): string {
  const n = int(v, field, min, max, 0)
  return n > 0 ? `+${n}` : n < 0 ? String(n) : ''
}

function parseColumn(c: Column, row: Record<string, unknown>, at: string): string | number {
  if (c.type === 'int') return int(row[c.id], `${at}.${c.id}`, c.min, c.max, c.min)
  const own = row[c.id] ?? (c.legacy && legacyText(row[c.legacy.id], `${at}.${c.legacy.id}`, c.legacy.min, c.legacy.max))
  return text(own, `${at}.${c.id}`, { min: c.min, max: c.max })
}

/** One field of a request, rebuilt by its type. `sheet` holds what is parsed so far, for a formula to read. */
function parseField(def: SheetDefinition, f: SheetField, v: unknown, sheet: Record<string, unknown>): unknown {
  switch (f.type) {
    case 'text': return text(v, f.id, { min: f.min, max: f.max })
    case 'int': return int(v, f.id, f.min, f.max, f.min)
    case 'choice': return f.blank ? oneOf(v, f.id, [...f.options, ''], '') : oneOf(v, f.id, f.options, f.options[0])
    case 'flag': return v === undefined ? false : typeof v === 'boolean' ? v : fail(`${f.id} must be true or false`)
    case 'numbers': {
      const given = obj(v ?? {}, f.id)
      return Object.fromEntries(f.names.map(n => n.toLowerCase()).map(n => [n, int(given[n], `${f.id}.${n}`, f.min, f.max, Math.max(f.min, 0))]))
    }
    case 'ranks': {
      const max = sheetNumber(def, f.maxFormula!, sheet) ?? f.min
      return Object.fromEntries(Object.entries(obj(v ?? {}, f.id)).map(([name, rank]) => {
        if (!f.names.includes(name)) fail(`${f.id}.${name} is not ${f.one} (allowed: ${f.names.join(', ')})`)
        return [name, int(rank, `${f.id}.${name}`, f.min, max)]
      }))
    }
    case 'list':
      return list(v, f.id, f.maxItems).map((x, i) =>
        f.options.length ? oneOf(x, `${f.id}[${i}]`, f.options, '') : text(x, `${f.id}[${i}]`, { min: f.min, max: f.max }))
    case 'rows':
      return list(v, f.id, f.maxItems).map((x, i) => {
        const at = `${f.id}[${i}]`
        const row = obj(x, at)
        return Object.fromEntries(f.columns.map(c => [c.id, parseColumn(c, row, at)]))
      })
  }
}

/** Rebuilds a sheet field by field from a definition: its header and the GameSet's own fields. Anything else is dropped. */
export function buildSheet(body: unknown, def: SheetDefinition): CharacterSheet {
  const b = obj(body, 'body')
  const sheet: CharacterSheet = {
    rulesVersion: text(b.rulesVersion, 'rulesVersion', { min: 1, max: 10, def: def.rulesVersion }),
    name: text(b.name, 'name', { min: 1, max: 80 }),
    level: int(b.level, 'level', def.levels.min, def.levels.max, def.levels.min),
  }
  for (const f of def.fields) sheet[f.id] = parseField(def, f, b[f.id], sheet)
  return sheet
}

/** A sheet from a request, rebuilt from its GameSet's definition. */
export function parseSheet(body: unknown, gameSet: string = DEFAULT_GAMESET): CharacterSheet {
  const sheet = buildSheet(body, sheetDefinition(gameSet))
  sheet.leftPlay = parseLeftPlay((body as Record<string, unknown>).leftPlay, gameSet)
  return migrateSheet(sheet, gameSet)
}

/** The GameSet a character belongs to. None is stored yet, so today every character is the default one's (VTTER-143). */
export const gameSetOfCharacter = (character: CharacterSheet): string => (typeof character.gameSet === 'string' ? character.gameSet : DEFAULT_GAMESET)

/**
 * A character as the whole table sees it (VTTER-77): the header and the fields its GameSet's summary names, taken one by
 * one. Never a spread: the record holds the owner's `sub` and their private notes.
 */
export function tableCharacter(character: CharacterRecord): { id: string; name: string; level: number; [field: string]: unknown } {
  const { summary } = sheetDefinition(gameSetOfCharacter(character))
  return { id: character.id, name: character.name, level: character.level, ...Object.fromEntries(summary.map(f => [f, character[f]])) }
}

/**
 * A whole character sheet as someone else at the table reads it (VTTER-233): the header and each field the GameSet's sheet
 * lists, one by one. A field the GameSet marks private goes only to the character's owner; everyone else gets its label in
 * `keptBack`. Never a spread, for the same reason as above.
 */
export function sharedSheet(character: CharacterRecord, mine: boolean) {
  const gameSet = gameSetOfCharacter(character)
  const { fields } = sheetDefinition(gameSet)
  const sent = fields.filter(f => mine || !f.private)
  return {
    character: {
      id: character.id, name: character.name, level: character.level, gameSet, rulesVersion: character.rulesVersion,
      ...Object.fromEntries(sent.filter(f => character[f.id] !== undefined).map(f => [f.id, structuredClone(character[f.id])])),
    },
    mine,
    keptBack: fields.filter(f => !sent.includes(f)).map(f => f.label),
  }
}
