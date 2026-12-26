import { describe, expect, it } from 'vitest'
import type { GameSetDefinition } from '../src/gameset/schema.ts'
import { bookProblems } from '../src/gameset/sections.ts'
import { buildBooks, linesOf, type Block, type BookDef } from '../src/gameset/books.ts'

const RULES = `# Pebblefall — Rules (v1.2)

> First pass. All numbers are placeholders.

## 1. Stacking

Take a stone (§2.1). A tall stack (§3) falls. See the core rules §2.1.

- **One:** pick it
  up and hold it
  - a nested point

- Two *(draft: 3 white, 2 grey)*, and more *(to be written for v2)*.

| Stone | Weight |
|---|---|
| Flint | **2** \\| 3 |

1. First
2. Second

> **d6 + Nerve** vs the stack

### 1.1 Balance (v0.1)

#### Leaning

Lean it ([more](more.md)). The list ([secret](../secret.md)) and [plain](../plain.md).

## 2. Falling

### 2.1 Noise (§1)

Loud.

---

## 3. For the keeper

The troll has 40 stones.

## Open questions

- Is it fun?
`
const MORE = '# Pebblefall — More Stones (v0.3)\n\n## Granite\n\nHeavy.\n\n### Cost\n\nTwo.\n\n### Cost\n\nThree.\n'
const WORLD = `# Pebblefall — The World

Dec 1

## Hills

Steep\\
and grey. Loud ones (core rules §2.1, §1), and a troll (core rules §3).
`
const read = (path: string) => ({ 'rules/rules.md': RULES, 'rules/more.md': MORE, 'docs/lore/world.md': WORLD })[path] ?? null
const buildOne = (def: BookDef, from = read) => buildBooks([{ id: 'rulebook', ...def }], from)[0]!
const DEF: BookDef = { called: ['core rules'], files: [{ file: 'rules.md' }, { file: 'more.md', title: 'The stones' }], omit: ['for-the-keeper', 'open-questions'] }
const change = (from: string, to: string) => buildOne(DEF, (f) => read(f)?.replace(from, to) ?? null).problems

describe('building a rulebook (VTTER-315)', () => {
  const { book, problems, omitted } = buildOne(DEF, read)
  const all = book.chapters.flatMap((c) => [...c.blocks, ...c.sections.flatMap((s) => s.blocks)]).flatMap(linesOf).join('\n')

  it('makes chapters and sections with addresses, and says each file\'s version', () => {
    expect(problems).toEqual([])
    expect(book.sources).toEqual([{ title: 'Rules', version: 'v1.2' }, { title: 'More Stones', version: 'v0.3' }])
    expect(book.chapters.map((c) => [c.number, c.id, c.sections.map((s) => `${s.number} ${s.id} ${s.title}`)])).toEqual([
      ['1', 'stacking', ['1.1 balance Balance']], ['2', 'falling', ['2.1 noise Noise']], ['3', 'the-stones', ['undefined granite Granite']],
    ])
  })

  it('leaves out what isn\'t for players, and gives it back so a build can look for it', () => {
    expect(all).not.toMatch(/troll|fun|First pass|to be written|secret/)
    expect(omitted.join('\n')).toMatch(/First pass[\s\S]*troll[\s\S]*Is it fun/)
  })

  it('drops a reference to a part players don\'t get, and links the others by their number', () => {
    const [p] = book.chapters[0]!.blocks as Extract<Block, { t: 'p' }>[]
    const link = { to: 'falling/noise', label: '2.1 Noise', text: '§2.1' }
    expect(p!.text).toEqual(['Take a stone (', link, '). A tall stack falls. See the ', link, '.'])
  })

  it('keeps what a draft note says, and drops a note that says nothing to a player', () => {
    expect(all).toContain('Two (3 white, 2 grey), and more.')
  })

  it('reads nested lists, tables, numbered lists and quotes', () => {
    const [, list, table, numbered, quote] = book.chapters[0]!.blocks
    expect(list).toMatchObject({ t: 'list', ordered: false, items: [[{ t: 'p' }, { t: 'list' }], [{ t: 'p' }]] })
    expect(linesOf(list!)[0]).toBe('One: pick it up and hold it')
    expect(linesOf(table!)).toEqual(['Stone · Weight', 'Flint · 2 | 3'])
    expect(numbered).toMatchObject({ t: 'list', ordered: true, items: [[{}], [{}]] })
    expect(quote).toMatchObject({ t: 'quote', blocks: [{ t: 'p', text: [{ b: ['d6 + Nerve'] }, ' vs the stack'] }] })
  })

  it('links another file of the book, and no file that isn\'t in it', () => {
    expect(book.chapters[0]!.sections[0]!.blocks).toEqual([
      { t: 'h', id: 'leaning', level: 4, text: ['Leaning'] },
      { t: 'p', text: ['Lean it (', { to: 'the-stones', label: 'The stones', text: 'more' }, '). The list and ', 'plain', '.'] },
    ])
  })

  it('gives two headings with one name their own ids', () => {
    expect(book.chapters[2]!.sections[0]!.blocks.filter((b) => b.t === 'h').map((b) => b.id)).toEqual(['cost', 'cost-2'])
  })

  it.each([
    ['an open question among the rules', 'Loud.', 'Loud (open question 3).', /"open question" is a note/],
    ['a ticket number', 'Loud.', 'Loud, see ABCD-12.', /"ABCD-12" is a note/],
    ['a reference to nothing', 'Loud.', 'Loud (§9).', /points at §9, which isn't there/],
    ['a sentence that leans on a part left out', 'Loud.', 'As §3 says.', /§3, which players don't get/],
    ['two sections with one name', '#### Leaning', '### 1.2 Balance', /two headings have the address "stacking\/balance"/],
  ])('refuses %s', (_what, from, to, says) => expect(change(from, to).join('\n')).toMatch(says))

  it.each([
    ['a missing file', { files: [{ file: 'gone.md' }] }, /there is no rules\/gone\.md/],
    ['a file outside rules/', { files: [{ file: '../package.md' }] }, /there is no rules/],
    ['something left out that isn\'t there', { ...DEF, omit: [...DEF.omit!, 'stacking/gone'] }, /omit: there is no heading "stacking\/gone"/],
    ['a card to nowhere', { ...DEF, start: [{ title: 'Go', body: 'x', anchor: 'gone' }] }, /start "Go": there is no "gone"/],
    ['a lookup of a part players don\'t get', { ...DEF, lookups: [{ label: 'Trolls', anchor: 'for-the-keeper' }] }, /lookups "Trolls": there is no/],
  ])('refuses %s', (_what, def, says) => expect(buildOne(def as BookDef, read).problems.join('\n')).toMatch(says))
})

describe('a game with several books (VTTER-349)', () => {
  const lore = { id: 'lore', title: 'Lore', files: [{ file: 'docs/lore/world.md' }] }
  const build = (from = read) => buildBooks([{ id: 'rulebook', ...DEF }, lore], from)

  it('links a section number to the book it is said to be in, and keeps a line that ends in a backslash apart', () => {
    const [, world] = build()
    expect(world!.problems).toEqual([])
    expect(world!.book.sources).toEqual([{ title: 'The World' }])
    expect(world!.book.chapters[0]!.blocks).toEqual([{ t: 'p', text: [
      'Steep\nand grey. Loud ones (core rules ', { to: 'falling/noise', label: '2.1 Noise', text: '§2.1', book: 'rulebook' }, ', ',
      { to: 'stacking', label: '1 Stacking', text: '§1', book: 'rulebook' }, '), and a troll.',
    ] }])
  })
  it('refuses a number that is in no book, or that its own readers don\'t get', () => {
    const says = (to: string) => build((path) => read(path)?.replace('and a troll (core rules §3)', to) ?? null)[1]!.problems.join()
    expect(says('as core rules §9 says')).toMatch(/points at §9 of the rulebook, which isn't there/)
    expect(says('as core rules §3 says')).toMatch(/points at §3 of the rulebook, which players don't get/)
    expect(says('as §2.1 says')).toMatch(/points at §2\.1, which isn't there/)
  })
})

describe('the links in a sheet\'s help (VTTER-316)', () => {
  const RULEBOOK = { files: [{ file: 'more.md' }] }
  const problems = (anchor: unknown, more: object = {}) => bookProblems({
    rulebook: RULEBOOK, screen: { columns: { kind: { page: { Flint: 'granite', Chalk: 'chalk' } } }, help: { topics: { stone: { rule: { label: 'Stones', anchor } }, plain: {} } } }, ...more,
  } as unknown as GameSetDefinition, () => '# Pebblefall — Stones\n\n## Granite\n\nHeavy.\n\n### Cost\n\nTwo.\n')

  it('name a chapter or a section of the rulebook', () => {
    expect(problems('granite')).toEqual([])
    expect(problems('granite/cost')).toEqual([])
    expect(problems([{ when: 'x', text: 'granite' }, 'granite'])).toEqual([])
    expect(problems('granite/polish')).toEqual(['screen: help.topics.stone.rule: the rulebook has no "granite/polish"'])
    expect(problems('https://example.com/rules#granite')).toHaveLength(1)
  })

  it('are read for every row of a pick, and must be an address on their own', () => {
    expect(problems(['{kind.page}', 'granite'])).toEqual(['screen: help.topics.stone.rule: the rulebook has no "chalk"'])
    expect(problems('{kind.colour}')).toHaveLength(1)
    expect(problems('granite/{kind.page}')).toHaveLength(1)
  })

  it('need a rulebook', () => {
    expect(problems('granite', { rulebook: undefined })).toEqual(['screen: help.topics.stone.rule: there is no rulebook to link to'])
    expect(bookProblems({ screen: { help: { topics: { stone: {} } } } } as unknown as GameSetDefinition, read)).toEqual([])
  })
})
