// The Library (VTTER-315, VTTER-349): which books each GameSet has, and searching one. The text itself is built from the
// files in rules/ and docs/lore/ (app/vite/books.ts) and loaded only by the pages that show it. Names no game. Pure.
import shipped from '../../../data/gamesets/shipped.json'
import { booksOf, linesOf, RULEBOOK, type Book, type NamedBook } from '../../../tools/importer/src/gameset/books.ts'
import { aboutOf } from './about.ts'
import { DEFAULT_GAME_SET } from './gameSets.ts'

export interface BookEntry {
  gameSet: string
  id: string
  /** `<GameSet>/<book>`: its address after /library, and its name in `virtual:books`. */
  key: string
  title: string
  def: NamedBook
}
export interface Shelf { gameSet: string; label: string; books: BookEntry[] }

/** Every GameSet with a book, each with its books in order. A reader is shown one of them: see `shelfOf`. */
export const SHELVES: Shelf[] = Object.entries(shipped.gameSets as Record<string, { rulebook?: unknown; books?: unknown }>)
  .map(([gameSet, sections]) => {
    const { label } = aboutOf(gameSet)
    return { gameSet, label, books: booksOf(sections).map(def => ({ gameSet, id: def.id, key: `${gameSet}/${def.id}`, title: def.title ?? `The ${label} rulebook`, def })) }
  })
  .filter(s => s.books.length)

/** One GameSet's own books, and no other's. Without a GameSet, the one the app opens on. */
export const shelfOf = (gameSet: string = DEFAULT_GAME_SET): Shelf | undefined => SHELVES.find(s => s.gameSet === gameSet)

/**
 * The address of a GameSet's Library. Plain `/library` opens the game its reader picked, `current` (VTTER-343), and a
 * visitor's is the default, so the default goes without its name only for someone who is looking at it.
 */
export const libraryPath = (gameSet: string = DEFAULT_GAME_SET, current: string = DEFAULT_GAME_SET) =>
  (gameSet === DEFAULT_GAME_SET && current === DEFAULT_GAME_SET ? '/library' : `/library/${gameSet}`)

export const findBook = (gameSet: string, id: string): BookEntry | undefined =>
  shelfOf(gameSet)?.books.find(b => b.id === id)

/** The GameSet's rulebook, which its table and its sheets open over the page (VTTER-316). Undefined for one with none. */
export const rulebookOf = (gameSet: string): BookEntry | undefined => findBook(gameSet, RULEBOOK)

/**
 * The place someone is reading, for a book to open at again: `asked`, the section they went to, while its heading is still in
 * view, or else the last heading above the first quarter of it. Undefined before the first. `headings` are in order.
 */
export function readingAt(headings: { id: string; top: number }[], view: { top: number; bottom: number }, asked?: string): string | undefined {
  const at = headings.find(h => h.id === asked)
  if (at && at.top >= view.top - 1 && at.top < view.bottom) return asked
  return headings.findLast(h => h.top <= view.top + (view.bottom - view.top) / 4)?.id
}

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
export function searchBook(book: Book, query: string): Hit[] {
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
