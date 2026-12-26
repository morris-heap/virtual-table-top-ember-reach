import { describe, expect, it } from 'vitest'
import books from 'virtual:books'
import { linesOf, pathOf, type Book } from '../../../tools/importer/src/gameset/books.ts'
import { parseRoute, pathFor } from '../router.ts'
import { DEFAULT_GAME_SET } from './gameSets.ts'
import { readingAt, rulebookOf, searchBook, SHELVES, shelfOf } from './books.ts'

const FILES = import.meta.glob(['../../../rules/*.md', '../../../docs/lore/*.md'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const textOf = (file: string) => FILES[`../../../${pathOf(file)}`]!
const ADVENTURES = Object.values(import.meta.glob('../../../data/adventures/*.json', { eager: true, import: 'default' })) as { title: string; enemies?: unknown }[]
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '')

const ALL = SHELVES.flatMap(s => s.books)
const loaded = await Promise.all(ALL.map(async b => [b.key, (await books[b.key]!()).default] as const))

it('offers every GameSet\'s books, its rulebook before the others', () => {
  expect(shelfOf()!.gameSet).toBe(DEFAULT_GAME_SET)
  expect(shelfOf('no-such-game')).toBeUndefined()
  expect(SHELVES.length).toBeGreaterThan(1)
  expect(shelfOf()!.books.length).toBeGreaterThan(1)
  for (const s of SHELVES) expect(s.books[0]!.id).toBe('rulebook')
  expect(Object.keys(books).sort()).toEqual(ALL.map(b => b.key).sort())
})

it('finds a GameSet\'s rulebook, and none for a GameSet without one', () => {
  for (const s of SHELVES) expect(rulebookOf(s.gameSet)).toBe(s.books[0])
  expect(rulebookOf('no-such-game')).toBeUndefined()
})

describe('where someone is reading', () => {
  const view = { top: 100, bottom: 500 }
  const at = (...tops: number[]) => tops.map((top, i) => ({ id: 'abcd'[i]!, top }))

  it('is the last heading that has come to the top', () => {
    expect(readingAt(at(-300, 90, 400), view)).toBe('b')
    expect(readingAt(at(-300, 90, 180), view)).toBe('c')
  })
  it('is no section before the first', () => {
    expect(readingAt(at(300, 900), view)).toBeUndefined()
    expect(readingAt([], view)).toBeUndefined()
  })
  it('stays at the section asked for while its heading is in view, such as the last one, which can\'t reach the top', () => {
    expect(readingAt(at(-300, 90, 400), view, 'c')).toBe('c')
    expect(readingAt(at(-300, 90, 600), view, 'c')).toBe('b')
    expect(readingAt(at(-300, 90, 400), view, 'a')).toBe('b')
  })
})

describe.each(loaded)('the book %s', (key, book: Book) => {
  const lines = book.chapters.flatMap(c => [c.title, ...c.blocks.flatMap(linesOf), ...c.sections.flatMap(s => [s.title, ...s.blocks.flatMap(linesOf)])])
  const all = squash(lines.join('\n'))
  const { gameSet, id, def } = ALL.find(b => b.key === key)!

  it('says its version if it has rules, and gives every part an address the router reads', () => {
    if (!pathOf(def.files[0]!.file)!.startsWith('docs/')) expect(book.sources[0]!.version).toMatch(/^v\d/)
    for (const c of book.chapters) {
      for (const section of [undefined, ...c.sections.map(s => s.id)]) {
        const route = { name: 'library' as const, gameSet, book: id, chapter: c.id, ...(section && { section }) }
        expect(parseRoute(pathFor(route))).toEqual(route)
      }
    }
  })

  it('shows no Markdown', () => {
    expect(lines.filter(l => /\*\*|\]\(|^#|^\||(^|\s)\*\S/.test(l))).toEqual([])
  })

  it('holds no open question, writer\'s note or design math', () => {
    for (const { file } of def.files) {
      const [, questions = ''] = textOf(file).split(/^## Open questions$/im)
      for (const line of questions.split('\n').map(squash).filter(l => l.length > 30)) expect(all).not.toContain(line)
    }
    expect(lines.filter(l => /playtest|simulat|to be written|provisional|open question|VTTER-/i.test(l))).toEqual([])
  })

  it.skipIf(def.warning)('holds nothing from the GM guide', () => {
    const guide = textOf('gm-guide.md').split('\n').map(squash).filter(l => l.length > 45)
    expect(guide.length).toBeGreaterThan(100)
    expect(guide.filter(l => all.includes(l))).toEqual([])
  })

  it('holds nothing from a built-in adventure', () => {
    const words: string[] = []
    const collect = (v: unknown) => { if (typeof v === 'string') words.push(v); else if (v && typeof v === 'object') Object.values(v).forEach(collect) }
    expect(ADVENTURES.length).toBeGreaterThan(0)
    for (const { enemies, ...adventure } of ADVENTURES) {
      // A foe's stat block is the GM's, and a book with a warning may have its own copy.
      collect(def.warning ? adventure : { enemies, ...adventure })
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
  const book: Book = {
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
