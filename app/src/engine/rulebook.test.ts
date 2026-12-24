import { describe, expect, it } from 'vitest'
import books from 'virtual:rulebooks'
import { linesOf, type Rulebook } from '../../../tools/importer/src/gameset/rulebook.ts'
import { parseRoute, pathFor } from '../router.ts'
import { DEFAULT_GAME_SET } from './gameSets.ts'
import { RULEBOOKS, searchBook } from './rulebook.ts'

const RULES = import.meta.glob('../../../rules/*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const rules = (file: string) => RULES[`../../../rules/${file}`]!
const ADVENTURES = Object.values(import.meta.glob('../../../data/adventures/*.json', { eager: true, import: 'default' })) as { title: string }[]
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '')

const loaded = await Promise.all(RULEBOOKS.map(async b => [b.gameSet, (await books[b.gameSet]!()).default] as const))

it('offers every GameSet that has a rulebook, the default one first', () => {
  expect(RULEBOOKS[0]!.gameSet).toBe(DEFAULT_GAME_SET)
  expect(RULEBOOKS.length).toBeGreaterThan(1)
  expect(Object.keys(books).sort()).toEqual(RULEBOOKS.map(b => b.gameSet).sort())
})

describe.each(loaded)('the %s rulebook', (gameSet, book: Rulebook) => {
  const lines = book.chapters.flatMap(c => [c.title, ...c.blocks.flatMap(linesOf), ...c.sections.flatMap(s => [s.title, ...s.blocks.flatMap(linesOf)])])
  const all = squash(lines.join('\n'))
  const { def } = RULEBOOKS.find(b => b.gameSet === gameSet)!

  it('says its version, and gives every part an address the router reads', () => {
    expect(book.sources[0]!.version).toMatch(/^v\d/)
    for (const c of book.chapters) {
      for (const section of [undefined, ...c.sections.map(s => s.id)]) {
        const route = { name: 'rules' as const, gameSet, chapter: c.id, ...(section && { section }) }
        expect(parseRoute(pathFor(route))).toEqual(route)
      }
    }
  })

  it('shows no Markdown', () => {
    expect(lines.filter(l => /\*\*|\]\(|^#|^\||(^|\s)\*\S/.test(l))).toEqual([])
  })

  it('holds no open question, writer\'s note or design math', () => {
    for (const { file } of def.files) {
      const [, questions = ''] = rules(file).split(/^## Open questions$/m)
      for (const line of questions.split('\n').map(squash).filter(l => l.length > 30)) expect(all).not.toContain(line)
    }
    expect(lines.filter(l => /playtest|simulat|to be written|provisional|open question|VTTER-/i.test(l))).toEqual([])
  })

  it('holds nothing from the GM guide or a built-in adventure', () => {
    const guide = rules('gm-guide.md').split('\n').map(squash).filter(l => l.length > 45)
    expect(guide.length).toBeGreaterThan(100)
    expect(guide.filter(l => all.includes(l))).toEqual([])
    const words: string[] = []
    const collect = (v: unknown) => { if (typeof v === 'string') words.push(v); else if (v && typeof v === 'object') Object.values(v).forEach(collect) }
    expect(ADVENTURES.length).toBeGreaterThan(0)
    for (const adventure of ADVENTURES) {
      collect(adventure)
      expect(all).not.toContain(squash(adventure.title.replace(/^the /i, '')))
    }
    expect(words.map(squash).filter(w => w.length > 45 && all.includes(w))).toEqual([])
  })

  it('finds each part by the words of its title', () => {
    for (const c of book.chapters) {
      for (const s of c.sections) expect(searchBook(book, s.title.replace(/\([^)]*\)/g, '')).map(h => h.to), s.title).toContain(`${c.id}/${s.id}`)
    }
  })
})

describe('searching', () => {
  const p = (t: string) => ({ t: 'p' as const, text: [t] })
  const book: Rulebook = {
    sources: [],
    chapters: [
      { id: 'a', number: '1', title: 'Stones', blocks: [p('A bruise heals slowly.')], sections: [{ id: 'b', title: 'Bruises', blocks: [p('Grey ones.'), p('They last.')] }] },
      { id: 'c', number: '2', title: 'Rest', blocks: [p('Unbruised stones rest.')], sections: [] },
    ],
  }
  it('puts a title first, matches the start of a word, and marks what it found', () => {
    expect(searchBook(book, 'BRUISE')).toEqual([
      { to: 'a/b', title: 'Bruises', chapter: 'Stones', line: ['Grey ones.'] },
      { to: 'a', title: 'Stones', chapter: '', line: ['A ', 'bruise', ' heals slowly.'] },
    ])
  })
  it('wants every word, in any order', () => {
    expect(searchBook(book, 'slowly bruise').map(h => h.to)).toEqual(['a'])
    expect(searchBook(book, 'bruise zebra')).toEqual([])
  })
  it('finds nothing for nothing, and takes any signs', () => {
    expect(searchBook(book, '  ')).toEqual([])
    expect(searchBook(book, '(*[')).toEqual([])
  })
  it('cuts a long line around what it found', () => {
    const long = { ...book, chapters: [{ ...book.chapters[0]!, blocks: [p(`${'word '.repeat(80)}needle ${'word '.repeat(80)}`)] }] }
    const [hit] = searchBook(long, 'needle')
    expect(hit!.line.join('').length).toBeLessThan(200)
    expect(hit!.line[1]).toBe('needle')
  })
})
