// A character's one-line summary ("Emberkin Rifter"): the fields its GameSet's sheet names (`summary` in
// data/gamesets/<id>/sheet.json, VTTER-250), so this file names none of them. Pure.
import { findSheetDefinition } from '../../../api/src/sheet-definition.ts'
import { DEFAULT_GAME_SET } from './gameSets.ts'

/** What the GameSet says about this character after its level, or '' when nothing is chosen yet. */
export function characterLine(character: { [field: string]: unknown }): string {
  const gameSet = typeof character.gameSet === 'string' ? character.gameSet : DEFAULT_GAME_SET
  return (findSheetDefinition(gameSet)?.summary ?? [])
    .map(f => character[f]).filter(v => typeof v === 'string' && v !== '').join(' ')
}
