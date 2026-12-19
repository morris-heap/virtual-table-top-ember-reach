// Emberreach's live-table words, and a check that code names none of them (GameSet alignment, 2026-12-18). Used by the
// API's and the app's agnostic tests. The matching is the repo-wide GameSet guard's (tools/gameset-guard, VTTER-249),
// which also checks these files for every GameSet's words; here they are held tighter on the live properties: no
// allow-list, and their plain-English names (Down, Stable, Conditions) and the chip colours count too.
import character from '../../data/gamesets/emberreach/character.json'
import core from '../../data/core.json'
import { stripComments as strip, wordsIn } from '../../tools/gameset-guard/guard.mjs'

/** The record field for leaving play is the same for every GameSet (VTTER-159), so it isn't a game word. */
const PLATFORM = ['leftPlay', 'Left play']

const words = [
  ...character.live.properties.flatMap(p => [p.id, p.label]),
  ...character.table.properties.flatMap(p => [p.id, p.label]),
  ...core.chips.colours.map(c => c.id),
  ...character.live.properties.flatMap(p => ('apart' in p && p.apart ? [p.apart.id, p.apart.label] : [])),
  'Heat',
].filter(w => !PLATFORM.includes(w))

export const stripComments = strip

export function gameWordsIn(src: string, list: string[] = words): string[] {
  return wordsIn(src, list)
}
