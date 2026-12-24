// The rulebooks (VTTER-315): which GameSets have one, what their covers offer, and searching one. The text itself is built
// from the rules files (app/build/rulebooks.ts) and loaded only by the pages that show it. Names no game. Pure.
import shipped from '../../../data/gamesets/shipped.json'
import { linesOf, type Rulebook, type RulebookDef } from '../../../tools/importer/src/gameset/rulebook.ts'
import { aboutOf } from './about.ts'
import { DEFAULT_GAME_SET } from './gameSets.ts'

export interface BookEntry { gameSet: string; label: string; def: RulebookDef }

/** Every GameSet with a rulebook, the default one first. */
export const RULEBOOKS: BookEntry[] = Object.entries(shipped.gameSets as Record<string, { rulebook?: unknown }>)
  .filter(([, g]) => g.rulebook)
  .map(([gameSet, g]) => ({ gameSet, label: aboutOf(gameSet).label, def: g.rulebook as RulebookDef }))
  .sort((a, b) => Number(b.gameSet === DEFAULT_GAME_SET) - Number(a.gameSet === DEFAULT_GAME_SET))

export interface Hit {
  /** The address in the book: `<chapter>` or `<chapter>/<section>`. */
  to: string
  title: string
  chapter: string
  /** The line that matched, in pieces: every second one is a match. */
  line: string[]
}

/** A long line cut to what is around its first match. */
function cut(line: string, at: number, most = 180): string {
  if (line.length <= most) return line
  const from = at < most / 2 ? 0 : line.lastIndexOf(' ', at - most / 3) + 1
  const end = from + most >= line.length ? line.length : line.lastIndexOf(' ', from + most)
  return `${from ? '…' : ''}${line.slice(from, end)}${end < line.length ? '…' : ''}`
}

/**
 * The parts of a book that hold every word asked for, best first: words in a title, then words together in one line, then
 * anywhere in the part. A word matches the start of a longer one, so "wound" finds Wounds.
 */
export function searchBook(book: Rulebook, query: string): Hit[] {
  const words = query.toLowerCase().match(/[\p{L}\p{N}+−-]+/gu) ?? []
  if (!words.length) return []
  const starts = words.map(w => new RegExp(`(?<![\\p{L}\\p{N}])${w.replaceAll('+', '\\+')}`, 'iu'))
  const marks = new RegExp(`((?<![\\p{L}\\p{N}])(?:${words.map(w => w.replaceAll('+', '\\+')).join('|')}))`, 'giu')
  const parts = book.chapters.flatMap(c => [
    { to: c.id, title: c.title, chapter: '', blocks: c.blocks },
    ...c.sections.map(s => ({ to: `${c.id}/${s.id}`, title: s.title, chapter: c.title, blocks: s.blocks })),
  ])
  return parts.flatMap(({ blocks, ...part }) => {
    const lines = blocks.flatMap(linesOf)
    const whole = [part.title, ...lines].join('\n')
    if (!starts.every(s => s.test(whole))) return []
    const found = (text: string) => starts.filter(s => s.test(text)).length
    const best = lines.reduce((a, b) => (found(b) > found(a) ? b : a), lines[0] ?? '')
    const inTitle = found(part.title)
    const score = inTitle * 100 + found(best) * 10 + Math.min(9, whole.match(marks)?.length ?? 0)
    const line = cut(best, Math.max(0, best.search(marks))).split(marks)
    return [{ ...part, line, score }]
  }).sort((a, b) => b.score - a.score).map(({ score: _score, ...hit }) => hit)
}
