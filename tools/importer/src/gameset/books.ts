/**
 * A GameSet's books (VTTER-315, VTTER-349): its rulebook (`rulebook.json`), and any others (`books.json`), such as a guide
 * for the GM. The files in rules/ and docs/lore/ stay the only copy: a book says which of them it is made of, in what order
 * and what to leave out, and this turns them into chapters and sections of plain data. The app builds them with every
 * deploy (app/vite/books.ts), and `npm run gameset -- check` refuses a book that points at something that isn't there or
 * that would show readers a note meant for whoever writes the game.
 *
 * It reads the Markdown the rules are written in: headings, paragraphs, lists, tables, quotes, bold, italic and links.
 * Names no game. Pure: the caller reads the files.
 */

/** The `rulebook` section of a version, and each other book. An address is `<chapter>` or `<chapter>/<section>`, made from the headings. */
export interface BookDef {
  /** The name on the cover. A rulebook with none is called after its game. */
  title?: string
  /** One line about it, for the shelf. */
  blurb?: string
  /** The colour of its cover, as #rrggbb, dark enough for pale words. */
  colour?: string
  /** What someone reads before it opens, for a book that would spoil things for some readers. `tag` is the short word for it on the shelf. */
  warning?: { tag: string; title: string; body: string }
  /** What the game's books call this one before a section number: "core rules" makes "core rules §2" a link into it. */
  called?: string[]
  /** A line under the title, such as that the numbers can still change. */
  note?: string
  /**
   * The files, in order: a name in rules/, or a path in docs/lore/. Each `##` heading is a chapter, unless `title` makes
   * the whole file one.
   */
  files: { file: string; title?: string }[]
  /** Addresses that aren't for this book's readers: design notes, and what would spoil something. */
  omit?: string[]
  /** Where someone new begins, drawn as cards. `corner` is what is printed in the card's corner. */
  start?: { corner?: string; red?: boolean; title: string; body: string; anchor: string }[]
  /** What people look up most. */
  lookups?: { label: string; anchor: string }[]
}

/** The rulebook's id among a GameSet's books. */
export const RULEBOOK = 'rulebook'
/** A GameSet's books in order, its rulebook first. Each has an id that is its address. */
export type NamedBook = BookDef & { id: string }
export const booksOf = (sections: { rulebook?: unknown; books?: unknown }): NamedBook[] => [
  ...(sections.rulebook ? [{ ...(sections.rulebook as BookDef), id: RULEBOOK }] : []),
  ...((sections.books as { books: NamedBook[] } | undefined)?.books ?? []),
]

/** Where a book's file is in the repo, or null for a name no book may use. */
export const pathOf = (file: string): string | null =>
  /^[\w-]+\.md$/.test(file) ? `rules/${file}` : /^docs\/lore\/[\w-]+\.md$/.test(file) ? file : null

/** Words in a line. A plain string, bold, italic, code, or a link to another part of the book, or of the game's book `book`. */
export type Inline = string | { b: Inline[] } | { i: Inline[] } | { code: string } | { to: string; label: string; text: string; book?: string }
export type Block =
  | { t: 'p'; text: Inline[] }
  | { t: 'h'; id: string; level: number; text: Inline[] }
  | { t: 'list'; ordered: boolean; items: Block[][] }
  | { t: 'table'; head: Inline[][]; rows: Inline[][][] }
  | { t: 'quote'; blocks: Block[] }
export interface BookSection { id: string; number?: string; title: string; blocks: Block[] }
export interface BookChapter { id: string; number: string; title: string; blocks: Block[]; sections: BookSection[] }
export interface Book {
  /** The files' own titles and versions, such as Core Rules v1.2. */
  sources: { title: string; version?: string }[]
  chapters: BookChapter[]
}

export interface BuiltBook {
  id: string
  book: Book
  /** What is wrong, in words. A book with any isn't shipped. */
  problems: string[]
  /** The text that was left out, so a build can prove none of it reached the app. */
  omitted: string[]
}

/** Words that only belong in a note to whoever writes the game. Text that reaches a player holds none of them. */
const WRITERS_WORDS = /open questions?\b|\bplaytest|\bto be (written|decided|playtested)|\bprovisional|\bplaceholder|\bsimulat|\bdesign note|\b[A-Z]{3,}-\d+\b|\bv\d+\.\d+/i

/** `*(draft: 25 white)*`: a note in italics and brackets. One that only marks what follows as a draft keeps the rest. */
const NOTE = /\s*\*\((?=[^*]*\b(?:draft|provisional|placeholder|to be (?:written|decided|playtested)|simulat|design note|open question)|design note)((?:(?!\)\*)[\s\S])*)\)\*/gi
const dropNotes = (text: string): string => text.replace(NOTE, (_, note: string) => {
  const kept = /^draft(?:: | (?=[a-z]))([\s\S]+)$/i.exec(note)?.[1]
  return kept && !WRITERS_WORDS.test(kept) ? ` (${kept})` : ''
})

export const slugOf = (title: string): string =>
  title.toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/['’*]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

interface Heading { level: number; number?: string; title: string }
/** `### 5.3 Spells (v0.1)` is 5.3, Spells. Brackets that only hold a version or a reference go. */
function heading(line: string): Heading | null {
  const m = /^(#{1,6})\s+(?:(\d+(?:\.\d+)*)\.?\s+)?(.+?)\s*$/.exec(line)
  if (!m) return null
  return { level: m[1]!.length, number: m[2], title: dropNotes(m[3]!).replace(/\s*\((?:v\d[^)]*|[^)]*§[^)]*)\)/g, '').trim() }
}

interface Part extends Heading { lines: string[]; parts: Part[] }
/** A file as a tree of its headings. */
function outline(text: string): Part {
  const root: Part = { level: 0, title: '', lines: [], parts: [] }
  const open = [root]
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const h = heading(line)
    if (!h) { open.at(-1)!.lines.push(line); continue }
    while (open.at(-1)!.level >= h.level) open.pop()
    const part: Part = { ...h, lines: [], parts: [] }
    open.at(-1)!.parts.push(part)
    open.push(part)
  }
  return root
}
const allText = (part: Part): string => [part.title, ...part.lines, ...part.parts.map(allText)].join('\n')

type InlineReader = (text: string) => Inline[]

const LIST = /^(\s*)([-*]|\d+\.)\s+(.*)$/
const cells = (row: string) => row.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'))

function blocksOf(lines: string[], inline: InlineReader): Block[] {
  const out: Block[] = []
  let i = 0
  const text = (found: string[]) => {
    // A backslash at the end of a line keeps the next one on a line of its own.
    const words = inline(found.map((l) => l.trim()).join(' ').replace(/\s*\\\s+/g, '\n'))
    if (words.length) out.push({ t: 'p', text: words })
  }
  while (i < lines.length) {
    const line = lines[i]!
    if (!line.trim() || /^\s*(-{3,}|\*{3,})\s*$/.test(line)) { i++; continue }
    if (line.trimStart().startsWith('|')) {
      const rows: string[] = []
      while (i < lines.length && lines[i]!.trimStart().startsWith('|')) rows.push(lines[i++]!)
      const [head, , ...body] = rows
      out.push({ t: 'table', head: cells(head!).map(inline), rows: body.map((r) => cells(r).map(inline)) })
      continue
    }
    if (line.trimStart().startsWith('>')) {
      const quoted: string[] = []
      while (i < lines.length && lines[i]!.trimStart().startsWith('>')) quoted.push(lines[i++]!.replace(/^\s*>\s?/, ''))
      const blocks = blocksOf(quoted, inline)
      if (blocks.length) out.push({ t: 'quote', blocks })
      continue
    }
    const item = LIST.exec(line)
    if (item) {
      const indent = item[1]!.length
      const ordered = /\d/.test(item[2]!)
      const items: string[][] = []
      while (i < lines.length) {
        const next = LIST.exec(lines[i]!)
        if (next && next[1]!.length <= indent) {
          if (next[1]!.length < indent || /\d/.test(next[2]!) !== ordered) break
          items.push([next[3]!])
        } else if (!lines[i]!.trim()) {
          // A blank line ends the list, unless what follows still belongs to it.
          const after = lines.slice(i).find((l) => l.trim())
          if (!after || !(LIST.test(after) ? LIST.exec(after)![1]!.length >= indent : /^\s/.test(after) && after.search(/\S/) > indent)) break
          items.at(-1)!.push('')
        } else if (next || /^\s/.test(lines[i]!)) items.at(-1)!.push(lines[i]!)
        else break
        i++
      }
      out.push({ t: 'list', ordered, items: items.map((l) => blocksOf(l, inline)).filter((b) => b.length) })
      continue
    }
    const found: string[] = []
    while (i < lines.length && lines[i]!.trim() && !/^\s*[>|]/.test(lines[i]!) && !(found.length && LIST.test(lines[i]!))) found.push(lines[i++]!)
    text(found)
  }
  return out
}

/** Every string of text in a block, for checks and for searching. */
export function wordsOf(text: Inline[]): string {
  return text.map((w) => (typeof w === 'string' ? w : 'b' in w ? wordsOf(w.b) : 'i' in w ? wordsOf(w.i) : 'code' in w ? w.code : w.text)).join('')
}
/** A block as the lines someone reads: a paragraph, a list's items, a table's rows. */
export function linesOf(block: Block): string[] {
  switch (block.t) {
    case 'p': case 'h': return wordsOf(block.text).split('\n')
    case 'quote': return block.blocks.flatMap(linesOf)
    case 'list': return block.items.flatMap((item) => item.flatMap(linesOf))
    case 'table': return [block.head, ...block.rows].map((row) => row.map(wordsOf).filter(Boolean).join(' · '))
  }
}

type Ref = { to: string; label: string }
interface Place { chapter: Part; id: string; number: string; file: string }
interface Outlined extends BuiltBook {
  def: NamedBook
  places: Place[]
  /** Every numbered heading: its address, or null where this book's readers don't get it. */
  refs: Map<string, Ref | null>
  /** The files in it by name, each with the address of its chapter where the whole file is one. */
  files: Map<string, string>
  addresses: Set<string>
}

/** A book's headings. They come first, for every book, so a reference can point forwards and into another book. */
function outlineBook(def: NamedBook, read: (path: string) => string | null): Outlined {
  const problems: string[] = []
  const omitted: string[] = []
  const book: Book = { sources: [], chapters: [] }
  const places: Place[] = []
  const refs = new Map<string, Ref | null>()
  const files = new Map<string, string>()
  const addresses = new Set<string>()
  const leaveOut = new Set(def.omit ?? [])
  const unused = new Set(leaveOut)
  const skip = (address: string, part: Part) => {
    if (!leaveOut.has(address)) return false
    unused.delete(address)
    omitted.push(allText(part))
    return true
  }
  const number = (part: Part, to: string | null) => {
    if (part.number && !refs.has(part.number)) refs.set(part.number, to === null ? null : { to, label: `${part.number} ${part.title}` })
    if (to === null) part.parts.forEach((p) => number(p, null))
  }
  const claim = (address: string, part: Part) => {
    if (addresses.has(address)) problems.push(`two headings have the address "${address}"`)
    if (!address || address.endsWith('/')) problems.push(`the heading "${part.title}" makes no address`)
    addresses.add(address)
  }

  for (const { file, title } of def.files) {
    const path = pathOf(file)
    const text = path && read(path)
    if (!path || text === null) { problems.push(`there is no ${path ?? `rules/${file}`}`); continue }
    const top = outline(text).parts[0]
    if (!top || top.level !== 1) { problems.push(`${path} doesn't start with a title`); continue }
    const version = /^#\s.*\((v\d+(?:\.\d+)*)/m.exec(text)?.[1]
    book.sources.push({ title: top.title.split(' — ').at(-1)!.trim(), ...(version && { version }) })
    // What comes before the first chapter is about the document, not the game.
    omitted.push(top.lines.join('\n'))
    const name = path.split('/').at(-1)!
    const chapters = title ? [{ ...top, title, number: undefined, lines: [] }] : top.parts
    for (const chapter of chapters) {
      const id = slugOf(chapter.title)
      if (skip(id, chapter)) { number(chapter, null); continue }
      claim(id, chapter)
      const n = chapter.number ?? String(1 + Math.max(0, ...places.map((p) => Number.parseInt(p.number, 10))))
      number(chapter, id)
      places.push({ chapter, id, number: n, file: path })
      if (!files.has(name)) files.set(name, title ? id : '')
      chapter.parts = chapter.parts.filter((section) => {
        const address = `${id}/${slugOf(section.title)}`
        if (skip(address, section)) { number(section, null); return false }
        claim(address, section)
        number(section, address)
        return true
      })
    }
  }
  for (const address of unused) problems.push(`omit: there is no heading "${address}"`)
  for (const { anchor, title } of def.start ?? []) if (!addresses.has(anchor)) problems.push(`start "${title}": there is no "${anchor}"`)
  for (const { anchor, label } of def.lookups ?? []) if (!addresses.has(anchor)) problems.push(`lookups "${label}": there is no "${anchor}"`)
  return { id: def.id, def, book, problems, omitted, places, refs, files, addresses }
}

const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const NUMBER = '\\d+(?:\\.\\d+)*'

/** The text of a book, into its chapters. */
function writeBook(own: Outlined, all: Outlined[]) {
  const { book, problems, places, files } = own
  const named = all.flatMap((other) => (other.def.called ?? []).map((name) => ({ other, name })))
  const anyName = named.map(({ name }) => `${escaped(name).replaceAll(' ', '\\s+')}\\s+`).join('|')
  const refOf = (id: string | undefined, n: string) => (id ? all.find((b) => b.id === id)! : own).refs.get(n)

  /** "core rules §2.1, §3" as §<book>:2.1, §<book>:3, for the book that is called so. In that book itself, only the numbers stay. */
  const toBooks = (text: string) => named.reduce((t, { other, name }) =>
    t.replace(new RegExp(`\\b(${escaped(name).replaceAll(' ', '\\s+')}\\s+)(§${NUMBER}(?:(?:,| and| or|,? to|–|-)\\s*§${NUMBER})*)`, 'gi'), (_, words: string, numbers: string) =>
      (other === own ? numbers : words + numbers.replaceAll('§', `§${other.id}:`))), text)

  const inlineAt = (where: string): InlineReader => (raw) => {
    const say = (message: string) => problems.push(`${where}: ${message}`)
    let text = toBooks(dropNotes(raw))
    // A reference to a part readers don't get, or to a file that isn't in the book, goes when it is all its brackets hold.
    text = text.replace(new RegExp(`\\s*\\((?:see )?(?:${anyName})?§(?:([\\w-]+):)?(${NUMBER})\\)`, 'gi'), (all, id: string | undefined, n: string) => (refOf(id, n) === null ? '' : all))
    text = text.replace(/\s*\(\[[^\]]*\]\(([^)]*)\)\)/g, (all, href: string) => (/^https?:/.test(href) || files.has(href.split(/[#/]/).findLast((p) => p.endsWith('.md')) ?? '') ? all : ''))
    const parse = (s: string): Inline[] => {
      const out: Inline[] = []
      const token = /\*\*((?:(?!\*\*)[\s\S])+)\*\*|\*((?:[^*]|\*\*[^*]+\*\*)+)\*|`([^`]+)`|\[([^\]]*)\]\(([^)]*)\)|§(?:([\w-]+):)?(\d+(?:\.\d+)*)/gi
      let from = 0
      for (const m of s.matchAll(token)) {
        if (m.index > from) out.push(s.slice(from, m.index))
        from = m.index + m[0].length
        if (m[1] !== undefined) out.push({ b: parse(m[1]) })
        else if (m[2] !== undefined) out.push({ i: parse(m[2]) })
        else if (m[3] !== undefined) out.push({ code: m[3] })
        else if (m[4] !== undefined) {
          const to = files.get(m[5]!.split('#')[0]!.split('/').at(-1)!)
          if (to) out.push({ to, label: places.find((p) => p.id === to)!.chapter.title, text: m[4] })
          else out.push(...parse(m[4]))
        } else {
          const [, , , , , , id, n] = m
          const ref = refOf(id, n!)
          const at = `§${n}${id ? ` of the ${id}` : ''}`
          if (ref) out.push({ ...ref, text: `§${n}`, ...(id && { book: id }) })
          else {
            say(ref === null ? `points at ${at}, which players don't get` : `points at ${at}, which isn't there`)
            out.push(`§${n}`)
          }
        }
      }
      if (from < s.length) out.push(s.slice(from))
      return out
    }
    const words = parse(text.trim())
    const leak = WRITERS_WORDS.exec(wordsOf(words))
    if (leak) say(`"${leak[0]}" is a note for whoever writes the rules, not for players`)
    return words
  }
  /** What is under a heading, deeper headings included. */
  const body = (part: Part, where: string, taken: Set<string>): Block[] => [
    ...blocksOf(part.lines, inlineAt(where)),
    ...part.parts.flatMap((p): Block[] => {
      const base = slugOf(p.title)
      let id = base
      for (let n = 2; taken.has(id); n++) id = `${base}-${n}`
      taken.add(id)
      return [{ t: 'h', id, level: p.level, text: inlineAt(where)(p.title) }, ...body(p, where, taken)]
    }),
  ]
  for (const { chapter, id, number: n, file } of places) {
    const taken = new Set(chapter.parts.map((p) => slugOf(p.title)))
    const at = (title: string) => `${file}, "${title}"`
    book.chapters.push({
      id, number: n, title: chapter.title,
      blocks: blocksOf(chapter.lines, inlineAt(at(chapter.title))),
      sections: chapter.parts.map((p) => ({
        id: slugOf(p.title), ...(p.number && { number: p.number }), title: p.title, blocks: body(p, at(p.title), taken),
      })),
    })
  }
}

/** Builds a GameSet's books. `read` gives a file of the repo by its path, or null when there is none. */
export function buildBooks(defs: NamedBook[], read: (path: string) => string | null): BuiltBook[] {
  const all = defs.map((def) => outlineBook(def, read))
  for (const one of all) writeBook(one, all)
  return all.map(({ id, book, problems, omitted }) => ({ id, book, problems, omitted }))
}
