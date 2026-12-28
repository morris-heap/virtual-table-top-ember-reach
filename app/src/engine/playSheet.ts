// The docked character sheet at the table (VTTER-261): what the GameSet's play layout (`play` in screen.json) shows of a
// character. The API works out the numbers, so every member gets the few the layout names and never the sheet itself.
// Pure, and it names no game.
import type { LiveDefinition, LiveProp, LiveValue } from '../../../api/src/live-props.ts'
import { evaluate } from '../../../api/src/sheet-formula.ts'
import type { Attack } from './equipment.ts'
import { inShort } from './live.ts'
import { playBlocks, type Block, type SheetRules } from './sheetScreen.ts'
import { marksOf, scopeOf, type CharacterSheet, type Row } from './sheet.ts'

/** The layout's numbers for one character: each numbers field by lowercase name, and each total by its label. */
export interface PlayStats { numbers: Record<string, Record<string, number>>; totals: Record<string, number | null> }

/** Only what the layout names, taken one by one. `sheet` holds every field. */
export function playStats(sheet: CharacterSheet, rules: SheetRules): PlayStats {
  const stats: PlayStats = { numbers: {}, totals: {} }
  const scope = scopeOf(sheet, rules)
  for (const b of playBlocks(rules.play ?? [])) {
    if (b.type === 'numbers') {
      const { names } = rules.def.fields.find(f => f.id === b.field)!
      stats.numbers[b.field] = Object.fromEntries(names.map(n => n.toLowerCase()).map(n => [n, Number(sheet[b.field]?.[n] ?? 0)]))
    }
    if (b.type === 'totals') for (const t of b.items) {
      const value = evaluate(t.value, scope.value)
      stats.totals[t.label] = typeof value === 'number' ? value : null
    }
  }
  return stats
}

/** What to draw: the GameSet's play layout, or every live value in its own order. */
export const playLayout = (rules: SheetRules | undefined, live: LiveDefinition): Block[] =>
  rules?.play ?? [{ type: 'live', properties: live.character.filter(p => !p.quiet).map(p => p.id) }]

/** The live values inside a fold, and the words of those that apply now, so that folding never hides that one is on. */
export function inFold(blocks: Block[], props: LiveProp[], state: Record<string, LiveValue>): { props: LiveProp[]; on: string[] } {
  const ids = playBlocks(blocks).flatMap(b => (b.type === 'live' ? b.properties : []))
  const inside = ids.flatMap(id => props.find(p => p.id === id) ?? [])
  return { props: inside, on: inShort(inside, { state, max: {}, numbers: [] }).filter(v => v.mark).map(v => v.text) }
}

/** What the live state does to a numbers field's names, such as an injury to a stat. */
export function liveMarks(rules: SheetRules | undefined, state: Record<string, LiveValue>): ReturnType<typeof marksOf> {
  const list = rules?.marks && state[rules.marks.field]
  return Array.isArray(list) ? marksOf({ [rules!.marks!.field]: list } as CharacterSheet, rules) : {}
}

/** The sheet with the values it has at the table now, where a field and a live property are the same thing. */
export function withLive(sheet: CharacterSheet, state: Record<string, LiveValue>, rules: SheetRules): CharacterSheet {
  const now = rules.def.fields.flatMap(f => {
    if (!Object.hasOwn(state, f.id)) return []
    const v = state[f.id]
    const fits = f.type === 'int' ? typeof v === 'number' : f.type === 'flag' ? typeof v === 'boolean'
      : f.type === 'list' ? Array.isArray(v) : (f.type === 'text' || f.type === 'choice') && typeof v === 'string'
    return fits ? [[f.id, v]] : []
  })
  return { ...sheet, ...Object.fromEntries(now) }
}

/** Can this row of a table be rolled? Not one whose text holds what the block says to skip. */
export function rowRolls(b: Extract<Block, { type: 'table' }>, row: Attack, rules: SheetRules): boolean {
  // One that says what it came from rolls if it is held, whatever its words say.
  if (b.rolls && row.from) return row.from.source !== rules.def.equipment?.attacks?.entries?.field

  const skip = b.rolls?.skip?.toLowerCase()
  return !!b.rolls && !(skip && Object.values(row as Row).join(' ').toLowerCase().includes(skip))
}
