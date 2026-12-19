// The maximums a character's live values are held to, worked out from the character sheet (VTTER-87, VTTER-229). Pure.
//
// Each is a formula in the GameSet's sheet definition (`maxima` in data/gamesets/<id>/sheet.json, VTTER-250). A GameSet's
// live properties name these (`max` in its character.json); shared code reads them only by those names.
import { DEFAULT_GAMESET } from './live-props.ts'
import { findSheetDefinition, sheetNumber } from './sheet-definition.ts'

export type Maxima = Record<string, number | null>

/** A character's maximums in its GameSet. A GameSet with no sheet has none: nothing is capped but the request limits. */
export function sheetMaxima(sheet: object, gameSet: string = DEFAULT_GAMESET): Maxima {
  const def = findSheetDefinition(gameSet)
  if (!def) return {}
  return Object.fromEntries(Object.entries(def.maxima).map(([name, formula]) => [name, sheetNumber(def, formula, sheet as Record<string, unknown>)]))
}
