// A GameSet's pre-made characters (data/gamesets/<id>/premade.json, through data/gamesets/shipped.json, VTTER-227): what
// the list shows, and the sheet a player gets a copy of. The copy is saved like any other sheet, so it is theirs to
// change. Names no game. Pure.
import shipped from '../../../data/gamesets/shipped.json'
import { findSheetDefinition, isObject, type SheetDefinition } from '../../../api/src/sheet-definition.ts'
import { buildSheet, type CharacterSheet } from '../../../api/src/sheet.ts'

export interface PremadeCharacter {
  id: string
  /** One line on who they are. */
  pitch: string
  /** What sets them apart from the others, in the game's words. */
  tag?: string
  /** A picture that ships with the app, as a path in app/public. */
  portrait?: string
  sheet: CharacterSheet
}
/** As the file has it: `adds` puts lines at the end of the sheet's text fields. */
type Entry = Omit<PremadeCharacter, 'sheet'> & { sheet: Record<string, unknown>; adds?: Record<string, string[]> }

/** The first thing in a sheet as written that isn't in the sheet as built, or null when all of it is. */
function lost(written: unknown, built: unknown, at: string): string | null {
  if (typeof written !== 'object' || written === null) return written === built ? null : at
  for (const [key, value] of Object.entries(written)) {
    const found = lost(value, (built as Record<string, unknown> | undefined)?.[key], at ? `${at}.${key}` : key)
    if (found) return found
  }
  return null
}

/** The characters of a `premade` section. Throws at a sheet that wouldn't be saved exactly as it is written. */
export function readPremade(section: unknown, def: SheetDefinition): PremadeCharacter[] {
  return (section as { characters: Entry[] }).characters.map(({ adds = {}, sheet, ...rest }) => {
    try {
      const written = { ...sheet }
      for (const [id, lines] of Object.entries(adds)) {
        if (def.fields.find(f => f.id === id)?.type !== 'text') throw new Error(`adds to ${id}, which isn't a text field of the sheet`)
        written[id] = [written[id], lines.join('\n')].filter(Boolean).join('\n\n')
      }
      const built = buildSheet(written, def)
      const gone = lost(written, built, '')
      if (gone) throw new Error(`the sheet wouldn't keep ${gone} as it is written`)
      return { ...rest, sheet: built }
    } catch (error) {
      throw new Error(`${rest.id}: ${(error as Error).message}`, { cause: error })
    }
  })
}

const SECTIONS = new Map<string, unknown>(
  (Object.entries(shipped.gameSets) as [string, { premade?: unknown }][]).filter(([, g]) => isObject(g.premade)).map(([id, g]) => [id, g.premade]),
)

/** Adds (or replaces) a GameSet's pre-made characters for a test, and returns the way to put things back. */
export function registerPremade(gameSet: string, section: unknown): () => void {
  const before = SECTIONS.get(gameSet)
  SECTIONS.set(gameSet, section)
  return () => { if (before) SECTIONS.set(gameSet, before); else SECTIONS.delete(gameSet) }
}

/** The pre-made characters a GameSet offers. Empty when it has none. */
export function premadeOf(gameSet: string): PremadeCharacter[] {
  const def = findSheetDefinition(gameSet)
  return def && SECTIONS.has(gameSet) ? readPremade(SECTIONS.get(gameSet), def) : []
}
