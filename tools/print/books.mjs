// The books there are to print: what the app's Library shows (app/vite/books.ts), read the same way. Names no game.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { RULEBOOK, booksOf, buildBooks } from '../importer/src/gameset/books.ts'

export const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const json = (path) => JSON.parse(readFileSync(join(ROOT, path), 'utf8'))
const read = (path) => (existsSync(join(ROOT, path)) ? readFileSync(join(ROOT, path), 'utf8') : null)

const DEFAULT = `${json('data/map.json').defaultGameSet}/${RULEBOOK}`

/** Every book of every GameSet: its address in the Library, its cover and its text. */
export function allBooks() {
  return Object.entries(json('data/gamesets/shipped.json').gameSets).flatMap(([gameSet, sections]) => {
    const { label, tagline, icon } = sections.about
    const defs = booksOf(sections)
    return buildBooks(defs, read).map(({ id, book, problems }, i) => ({
      key: `${gameSet}/${id}`,
      game: label,
      tagline,
      // A picture in app/public, drawn on the cover.
      icon: icon && read(`app/public/${icon}`),
      title: defs[i].title ?? `The ${label} rulebook`,
      def: defs[i],
      book,
      problems,
    }))
  })
}

/** The books asked for on the command line. Throws on one there isn't, and on one that can't be printed. */
export function pick(books, args) {
  const keys = args.length ? args : [DEFAULT]
  const picked = keys.includes('--all') ? books : keys.map((key) => {
    const found = books.find((b) => b.key === key)
    if (!found) throw new Error(`There is no book "${key}". There are:\n${books.map((b) => `  ${b.key}`).join('\n')}`)
    return found
  })
  for (const { key, problems } of picked) if (problems.length) throw new Error(`${key} can't be printed:\n${problems.join('\n')}`)
  return picked
}
