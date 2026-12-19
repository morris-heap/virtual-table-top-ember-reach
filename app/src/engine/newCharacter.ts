// Starting a new character from Home: a name, and what the GameSet's sheet asks for (`create` in
// data/gamesets/<id>/sheet.json, VTTER-250). The rest of creation is the guided sheet editor, VTTER-47. Pure.
import { columnOf, pickedRow, sheetDefinition, type SheetDefinition } from '../../../api/src/sheet-definition.ts'
import { DEFAULT_GAME_SET } from './gameSets.ts'

export const NAME_MAX = 80

export interface NewCharacter {
  name: string
  /** The row picked for each field the GameSet asks for, by field id. Missing or '' is not picked yet. */
  picks: Record<string, string>
}

/** One choice on the form: the field, its label and the names to pick from. */
export interface CharacterChoice { field: string; label: string; names: readonly string[]; missing: string }

/** What the form asks for besides a name. */
export function characterChoices(def: SheetDefinition = sheetDefinition(DEFAULT_GAME_SET)): CharacterChoice[] {
  return def.create.map(c => ({
    field: c.field,
    label: def.fields.find(f => f.id === c.field)!.label,
    names: def.picks.find(p => p.field === c.field)!.names,
    missing: c.missing,
  }))
}

export const emptyCharacter = (): NewCharacter => ({ name: '', picks: {} })

/** What's missing or wrong, as messages for the player. Empty means it can be saved. */
export function characterProblems(h: NewCharacter, def?: SheetDefinition): string[] {
  const out: string[] = []
  const name = h.name.trim()
  if (!name) out.push('Give your character a name.')
  else if (name.length > NAME_MAX) out.push(`Keep the name to ${NAME_MAX} characters.`)
  for (const c of characterChoices(def)) if (!c.names.includes(h.picks[c.field])) out.push(c.missing)
  return out
}

/**
 * The sheet the API saves for a new character: the lowest level, the picks and what each one puts on the sheet (a Calling's
 * skill ranks, the bonus of an Ancestry that offers only one). Everything else is at its default.
 */
export function newCharacterSheet(h: NewCharacter, def: SheetDefinition = sheetDefinition(DEFAULT_GAME_SET)): { name: string; [field: string]: unknown } {
  const sheet: { name: string; [field: string]: unknown } = { rulesVersion: def.rulesVersion, name: h.name.trim(), level: def.levels.min }
  for (const c of def.create) sheet[c.field] = h.picks[c.field]
  for (const c of def.create) {
    const row = pickedRow(def, c.field, h.picks[c.field])
    for (const g of c.gives) {
      const value = columnOf(row, g.column)
      if (g.kind === 'copy') {
        if (value !== undefined) sheet[g.to] = structuredClone(value)
      } else if (Array.isArray(value) && value.length === 1) {
        const numbers = (sheet[g.raise] ?? {}) as Record<string, number>
        const key = String(value[0]).toLowerCase()
        sheet[g.to] = value[0]
        sheet[g.raise] = { ...numbers, [key]: (numbers[key] ?? 0) + g.by }
      }
    }
  }
  return sheet
}
