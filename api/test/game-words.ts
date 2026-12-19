// Emberreach's live-table words, and a check that code names none of them (GameSet alignment, 2026-12-18). Used by the
// API's and the app's agnostic tests.
import hero from '../../data/gamesets/emberreach/hero.json'
import core from '../../data/core.json'

/** The record field for leaving play is the same for every GameSet (VTTER-159), so it isn't a game word. */
const PLATFORM = ['leftPlay']

const words = [
  ...hero.live.properties.flatMap(p => [p.id, p.label]),
  ...hero.table.properties.flatMap(p => [p.id, p.label]),
  ...core.chips.colours.map(c => c.id),
  ...hero.live.properties.flatMap(p => ('apart' in p && p.apart ? [p.apart.id, p.apart.label] : [])),
  'Heat',
].filter(w => !PLATFORM.includes(w))

export const stripComments = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')

export function gameWordsIn(src: string, list: string[] = words): string[] {
  const code = stripComments(src)
  return list.filter(w => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(code))
}
