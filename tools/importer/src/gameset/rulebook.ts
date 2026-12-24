/**
 * A GameSet's rulebook for players (VTTER-315). The rules files in rules/ stay the only copy: `rulebook.json` says which
 * of them make the book, in what order and what to leave out, and this turns them into chapters and sections of plain
 * data. The app builds it with every deploy (app/build/rulebooks.ts), and `npm run gameset -- check` refuses a book that
 * points at something that isn't there or that would show players a note meant for whoever writes the game.
 *
 * It reads the Markdown the rules are written in: headings, paragraphs, lists, tables, quotes, bold, italic and links.
 * Names no game. Pure: the caller reads the files.
 */

/** The `rulebook` section of a version. An address is `<chapter>` or `<chapter>/<section>`, made from the headings. */
export interface RulebookDef {
  /** A line under the title, such as that the numbers can still change. */
  note?: string
  /** The rules files, in order. Each `##` heading is a chapter, unless `title` makes the whole file one. */
  files: { file: string; title?: string }[]
  /** Addresses that aren't for players: design notes, and what only the GM reads. */
  omit?: string[]
  /** Where someone new begins, drawn as cards. `corner` is what is printed in the card's corner. */
  start?: { corner?: string; red?: boolean; title: string; body: string; anchor: string }[]
  /** What people look up most. */
  lookups?: { label: string; anchor: string }[]
}

/** Words in a line. A plain string, bold, italic, code, or a link to another part of the book. */
export type Inline = string | { b: Inline[] } | { i: Inline[] } | { code: string } | { to: string; label: string; text: string }
export type Block =
  | { t: 'p'; text: Inline[] }
  | { t: 'h'; id: string; level: number; text: Inline[] }
  | { t: 'list'; ordered: boolean; items: Block[][] }
  | { t: 'table'; head: Inline[][]; rows: Inline[][][] }
  | { t: 'quote'; blocks: Block[] }
export interface BookSection { id: string; number?: string; title: string; blocks: Block[] }
export interface BookChapter { id: string; number: string; title: string; blocks: Block[]; sections: BookSection[] }
export interface Rulebook {
  /** The files' own titles and versions, such as Core Rules v1.2. */
  sources: { title: string; version?: string }[]
  chapters: BookChapter[]
}

export interface BuiltRulebook {
  book: Rulebook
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
    const words = inline(found.map((l) => l.trim()).join(' '))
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
    case 'p': case 'h': return [wordsOf(block.text)]
    case 'quote': return block.blocks.flatMap(linesOf)
    case 'list': return block.items.flatMap((item) => item.flatMap(linesOf))
    case 'table': return [block.head, ...block.rows].map((row) => row.map(wordsOf).filter(Boolean).join(' · '))
  }
}

/** Builds the book. `read` gives a file of rules/ by its name, or null when there is none. */
export function buildRulebook(def: RulebookDef, read: (file: string) => string | null): BuiltRulebook {
  const problems: string[] = []
  const omitted: string[] = []
  const book: Rulebook = { sources: [], chapters: [] }

  // First the headings, so a reference can point forwards. `refs` is every numbered heading: its address, or null where
  // players don't get it.
  interface Place { chapter: Part; id: string; number: string; file: string }
  const places: Place[] = []
  const refs = new Map<string, { to: string; label: string } | null>()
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
    const text = /^[\w-]+\.md$/.test(file) ? read(file) : null
    if (text === null) { problems.push(`there is no rules/${file}`); continue }
    const top = outline(text).parts[0]
    if (!top || top.level !== 1) { problems.push(`rules/${file} doesn't start with a title`); continue }
    const version = /^#\s.*\((v\d+(?:\.\d+)*)/m.exec(text)?.[1]
    book.sources.push({ title: top.title.split(' — ').at(-1)!.trim(), ...(version && { version }) })
    // What comes before the first chapter is about the document, not the game.
    omitted.push(top.lines.join('\n'))
    const chapters = title ? [{ ...top, title, number: undefined, lines: [] }] : top.parts
    for (const chapter of chapters) {
      const id = slugOf(chapter.title)
      if (skip(id, chapter)) { number(chapter, null); continue }
      claim(id, chapter)
      const n = chapter.number ?? String(1 + Math.max(0, ...places.map((p) => Number.parseInt(p.number, 10))))
      number(chapter, id)
      places.push({ chapter, id, number: n, file })
      if (!files.has(file)) files.set(file, title ? id : '')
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

  // Then the text.
  const inlineAt = (where: string): InlineReader => (raw) => {
    const say = (message: string) => problems.push(`${where}: ${message}`)
    let text = dropNotes(raw)
    // A reference to a part players don't get, or to a file that isn't in the book, goes when it is all its brackets hold.
    text = text.replace(/\s*\((?:see )?§(\d+(?:\.\d+)*)\)/gi, (all, n: string) => (refs.get(n) === null ? '' : all))
    text = text.replace(/\s*\(\[[^\]]*\]\(([^)]*)\)\)/g, (all, href: string) => (/^https?:/.test(href) || files.has(href.split(/[#/]/).findLast((p) => p.endsWith('.md')) ?? '') ? all : ''))
    const parse = (s: string): Inline[] => {
      const out: Inline[] = []
      const token = /\*\*((?:(?!\*\*)[\s\S])+)\*\*|\*((?:[^*]|\*\*[^*]+\*\*)+)\*|`([^`]+)`|\[([^\]]*)\]\(([^)]*)\)|(?:core rules )?§(\d+(?:\.\d+)*)/gi
      let from = 0
      for (const m of s.matchAll(token)) {
        if (m.index > from) out.push(s.slice(from, m.index))
        from = m.index + m[0].length
        if (m[1] !== undefined) out.push({ b: parse(m[1]) })
        else if (m[2] !== undefined) out.push({ i: parse(m[2]) })
        else if (m[3] !== undefined) out.push({ code: m[3] })
        else if (m[4] !== undefined) {
          const to = files.get(m[5]!.split('#')[0]!)
          if (to) out.push({ to, label: places.find((p) => p.id === to)!.chapter.title, text: m[4] })
          else out.push(...parse(m[4]))
        } else {
          const ref = refs.get(m[6]!)
          if (ref) out.push({ ...ref, text: `§${m[6]}` })
          else {
            say(ref === null ? `points at §${m[6]}, which players don't get` : `points at §${m[6]}, which isn't there`)
            out.push(m[0])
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
    const at = (title: string) => `rules/${file}, "${title}"`
    book.chapters.push({
      id, number: n, title: chapter.title,
      blocks: blocksOf(chapter.lines, inlineAt(at(chapter.title))),
      sections: chapter.parts.map((p) => ({
        id: slugOf(p.title), ...(p.number && { number: p.number }), title: p.title, blocks: body(p, at(p.title), taken),
      })),
    })
  }
  for (const { anchor, title } of def.start ?? []) if (!addresses.has(anchor)) problems.push(`start "${title}": there is no "${anchor}"`)
  for (const { anchor, label } of def.lookups ?? []) if (!addresses.has(anchor)) problems.push(`lookups "${label}": there is no "${anchor}"`)
  return { book, problems, omitted }
}
