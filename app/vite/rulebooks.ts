// Puts each GameSet's rulebook into the app at build time (VTTER-315), from the rules files themselves, so changing a rule
// changes the page on the next deploy. `virtual:rulebooks` maps a GameSet's id to a loader, and each book is a chunk of
// its own that only its pages load. A book with a problem stops the build, and so does text that was left out of a book
// for players and turns up in the app some other way.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'
import { buildRulebook, type RulebookDef } from '../../tools/importer/src/gameset/rulebook.ts'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const SHIPPED = join(ROOT, 'data/gamesets/shipped.json')
const ALL = 'virtual:rulebooks'
const ONE = 'virtual:rulebook/'

const defs = () => Object.entries((JSON.parse(readFileSync(SHIPPED, 'utf8')) as { gameSets: Record<string, { rulebook?: RulebookDef }> }).gameSets)
  .flatMap(([id, { rulebook }]) => (rulebook ? [[id, rulebook] as const] : []))
const fileOf = (file: string) => join(ROOT, 'rules', file)
const build = (def: RulebookDef) => buildRulebook(def, file => (existsSync(fileOf(file)) ? readFileSync(fileOf(file), 'utf8') : null))

/** Letters and digits only, so escaping and minifying can't hide a match. */
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '')

export default function rulebooks(): Plugin {
  return {
    name: 'rulebooks',
    resolveId: id => (id === ALL || id.startsWith(ONE) ? `\0${id}` : undefined),
    load(resolved) {
      const id = resolved.slice(1)
      if (id === ALL) return `export default { ${defs().map(([g]) => `${JSON.stringify(g)}: () => import(${JSON.stringify(ONE + g)})`).join(', ')} }`
      if (!resolved.startsWith(`\0${ONE}`)) return
      const def = defs().find(([g]) => g === id.slice(ONE.length))?.[1]
      if (!def) throw new Error(`No rulebook ${id}`)
      this.addWatchFile(SHIPPED)
      for (const { file } of def.files) this.addWatchFile(fileOf(file))
      const { book, problems } = build(def)
      if (problems.length) throw new Error(`The rulebook of ${id.slice(ONE.length)} can't be built:\n${problems.join('\n')}`)
      return `export default JSON.parse(${JSON.stringify(JSON.stringify(book))})`
    },
    generateBundle(_options, bundle) {
      const chunks = Object.values(bundle).flatMap(f => (f.type === 'chunk' ? [[f.fileName, squash(f.code)] as const] : []))
      for (const [id, def] of defs()) {
        const lines = build(def).omitted.flatMap(text => text.split('\n')).map(squash).filter(line => line.length >= 60)
        for (const line of lines) {
          const found = chunks.find(([, code]) => code.includes(line))
          if (found) throw new Error(`Text left out of ${id}'s rulebook is in ${found[0]}: ${line.slice(0, 80)}`)
        }
      }
    },
  }
}
