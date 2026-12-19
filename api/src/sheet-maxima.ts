// The maximums a hero's live values are held to, worked out from the hero sheet (VTTER-87, VTTER-229). Pure.
//
// The sheet is still Emberreach's fixed fields (ADR 0014: moving heroes to PropertyTables is its own piece of work), so
// each GameSet registers here how its maximums come from its sheet, by name. A GameSet's live properties name these
// (`max` in data/gamesets/<id>/hero.json); shared code reads them only by those names.
import character from '../../data/character.json'
import core from '../../data/core.json'
import creation from '../../data/creation.json'
import { DEFAULT_GAMESET } from './live-props.ts'
import type { CharacterSheet } from './sheet.ts'

export type Maxima = Record<string, number | null>
type SheetPart = Pick<CharacterSheet, 'calling' | 'ancestry' | 'level' | 'attributes'>

interface CallingNumbers { grit: { base: number; perLevel: number }; ember: { base: number; attribute: string } }

const attr = (sheet: Pick<CharacterSheet, 'attributes'>, name: string) =>
  sheet.attributes[name.toLowerCase() as keyof CharacterSheet['attributes']] ?? 0

/** Emberreach's: the same formulas as the app's `derive()` (app/src/engine/sheet.ts), from the same /data. A test pins the two. */
function emberreach(sheet: SheetPart): Maxima {
  const calling = (creation.callings as Record<string, CallingNumbers>)[sheet.calling]
  const ancestry = (creation.ancestries as Record<string, { extraWoundSlots?: number }>)[sheet.ancestry]
  return {
    grit: calling ? calling.grit.base + attr(sheet, 'Might') + sheet.level * calling.grit.perLevel : null,
    ember: calling ? calling.ember.base + attr(sheet, calling.ember.attribute) : null,
    woundSlots: character.woundSlots.base + (ancestry?.extraWoundSlots ?? 0),
    chipCap: core.chips.capBase + sheet.level * core.chips.capPerLevel,
  }
}

const MAXIMA = new Map<string, (sheet: SheetPart) => Maxima>([['emberreach', emberreach]])

/** A hero's maximums in its GameSet. A GameSet with none registered has none: nothing is capped but the request limits. */
export function sheetMaxima(sheet: SheetPart, gameSet: string = DEFAULT_GAMESET): Maxima {
  return MAXIMA.get(gameSet)?.(sheet) ?? {}
}

/** Adds a GameSet's maximums for a test, and returns the way to take them out again. */
export function registerSheetMaxima(gameSet: string, fn: (sheet: SheetPart) => Maxima): () => void {
  MAXIMA.set(gameSet, fn)
  return () => { MAXIMA.delete(gameSet) }
}
