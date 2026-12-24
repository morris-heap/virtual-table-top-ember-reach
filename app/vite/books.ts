// Puts each GameSet's books into the app at build time (VTTER-315, VTTER-349), from the files in rules/ and docs/lore/, so
// changing a rule changes the page on the next deploy. `virtual:books` maps `<GameSet>/<book>` to a loader, and each book
// is a chunk of its own that only its pages load. A book with a problem stops the build, and so does text that was left
// out of a book and turns up in the app some other way.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'
import { booksOf, buildBooks, pathOf } from '../../tools/importer/src/gameset/books.ts'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const SHIPPED = join(ROOT, 'data/gamesets/shipped.json')
const ALL = 'virtual:books'
const ONE = 'virtual:book/'

const read = (path: string) => (existsSync(join(ROOT, path)) ? readFileSync(join(ROOT, path), 'utf8') : null)
const games = () => Object.entries((JSON.parse(readFileSync(SHIPPED, 'utf8')) as { gameSets: Record<string, object> }).gameSets)
  .map(([gameSet, sections]) => ({ gameSet, defs: booksOf(sections) }))

/** Letters and digits only, so escaping and minifying can't hide a match. */
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '')

export default function books(): Plugin {
  return {
    name: 'books',
    resolveId: id => (id === ALL || id.startsWith(ONE) ? `\0${id}` : undefined),
    load(resolved) {
      const id = resolved.slice(1)
      if (id === ALL) {
        const keys = games().flatMap(({ gameSet, defs }) => defs.map(d => `${gameSet}/${d.id}`))
        return `export default { ${keys.map(key => `${JSON.stringify(key)}: () => import(${JSON.stringify(ONE + key)})`).join(', ')} }`
      }
      if (!resolved.startsWith(`\0${ONE}`)) return
      const [gameSet, bookId] = id.slice(ONE.length).split('/')
      const defs = games().find(g => g.gameSet === gameSet)?.defs ?? []
      const built = buildBooks(defs, read).find(b => b.id === bookId)
      if (!built) throw new Error(`No book ${id}`)
      this.addWatchFile(SHIPPED)
      // A link into another book follows that one's headings too.
      for (const { file } of defs.flatMap(d => d.files)) if (pathOf(file)) this.addWatchFile(join(ROOT, pathOf(file)!))
      if (built.problems.length) throw new Error(`The book ${gameSet}/${bookId} can't be built:\n${built.problems.join('\n')}`)
      return `export default JSON.parse(${JSON.stringify(JSON.stringify(built.book))})`
    },
    generateBundle(_options, bundle) {
      const chunks = Object.values(bundle).flatMap(f => (f.type === 'chunk' ? [[f.fileName, squash(f.code)] as const] : []))
      // A foe the GameSet's own data offers is in the app anyway, whichever book leaves its block out.
      const known = squash(readFileSync(SHIPPED, 'utf8'))
      for (const { gameSet, defs } of games()) {
        for (const { id, omitted } of buildBooks(defs, read)) {
          for (const line of omitted.flatMap(text => text.split('\n')).map(squash).filter(l => l.length >= 60 && !known.includes(l))) {
            const found = chunks.find(([, code]) => code.includes(line))
            if (found) throw new Error(`Text left out of ${gameSet}/${id} is in ${found[0]}: ${line.slice(0, 80)}`)
          }
        }
      }
    },
  }
}
