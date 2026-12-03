/**
 * Picks the rules to label. `labels/sampling.json` says where each source keeps its rules, so there is no code for any
 * one game. Candidates are put in an order set only by the seed and their locator, so nobody chooses the easy ones.
 */
import { createHash } from 'node:crypto'

export interface Candidate {
  /** Where the rule is, as committed with its record. It must hold no rule text. */
  locator: string
  text: string
  /** What the sample order is drawn from, when it isn't the locator. Never committed. */
  key?: string
}

export type From =
  /** The paragraphs, list items and table rows under the headings whose path matches `sections`. */
  | { kind: 'markdown'; files: string[]; sections: string }
  /** The entries of an array or object at `path`, as the text of the named fields. */
  | { kind: 'json'; file: string; path: string; fields: string[] }
  /**
   * Entries of a plain text file. One starts `back` lines before each line matching `anchor`. An entry ends at the next
   * one, or at a line matching `split` whose next line matches `splitNext`: the title of an entry that isn't sampled.
   */
  | { kind: 'anchored'; file: string; start: string; end: string; anchor: string; back: number; split?: string; splitNext?: string }

export interface Category {
  id: string
  quota: number
  from: From
}

export interface Sampling {
  seed: string
  sources: { sourceId: string; categories: Category[] }[]
}

export interface Skip {
  sourceId: string
  locator: string
  reason: string
}

export interface Picked extends Candidate {
  id: string
  sourceId: string
  category: string
  sha256: string
}

const MIN_TEXT = 25
const MAX_TEXT = 2500

export const sha256 = (text: string) => createHash('sha256').update(text).digest('hex')

export function markdownBlocks(file: string, markdown: string, sections: RegExp): Candidate[] {
  const found: Candidate[] = []
  const headings: string[] = []
  const counts = new Map<string, number>()
  let block: string[] = []
  let header: string | undefined
  let fenced = false
  const path = () => headings.filter(Boolean).join(' > ')
  const add = (text: string) => {
    if (!sections.test(path()) || text.length < MIN_TEXT) return
    const n = (counts.get(path()) ?? 0) + 1
    counts.set(path(), n)
    found.push({ locator: `${file}#${path()}/${n}`, text })
  }
  const flush = () => {
    if (block.length) add(block.join(' ').trim())
    block = []
  }
  for (const line of markdown.split(/\r?\n/)) {
    if (line.startsWith('```')) fenced = !fenced
    if (fenced || line.startsWith('```')) continue
    const heading = /^(#{1,6})\s+(.*)$/.exec(line)
    if (heading) {
      flush()
      headings.length = heading[1]!.length - 1
      headings.push(heading[2]!.trim())
      header = undefined
      continue
    }
    if (line.trimStart().startsWith('|')) {
      flush()
      if (/^[\s|:-]+$/.test(line)) continue
      // The first row of a table names its columns.
      if (header === undefined) header = line.trim()
      else add(`${header}\n${line.trim()}`)
      continue
    }
    header = undefined
    if (!line.trim()) flush()
    else {
      if (/^\s*([-*]|\d+\.)\s/.test(line) && !/^\s{2,}/.test(line)) flush()
      block.push(line.trim())
    }
  }
  flush()
  return found
}

export function jsonEntries(file: string, data: unknown, path: string, fields: string[]): Candidate[] {
  let at = data as Record<string, unknown>
  for (const step of path.split('.')) at = at?.[step] as Record<string, unknown>
  if (typeof at !== 'object' || at === null) throw new Error(`${file} has nothing at "${path}"`)
  return Object.entries(at).flatMap(([key, entry]) => {
    const record = entry as Record<string, unknown>
    const text = fields
      .filter((field) => record[field] !== undefined && record[field] !== '')
      .map((field) => `${field}: ${typeof record[field] === 'string' ? record[field] : JSON.stringify(record[field])}`)
      .join('\n')
    const name = typeof record.key === 'string' ? record.key : key
    return text.length < MIN_TEXT ? [] : [{ locator: `${file}#${path}.${name}`, text }]
  })
}

export function anchoredEntries(file: string, content: string, from: Extract<From, { kind: 'anchored' }>): Candidate[] {
  // Text taken from a PDF marks new pages with form feeds and may leave spaces at the ends of lines.
  const lines = content.replace(/\f/g, '').split(/\r?\n/).map((line) => line.trimEnd())
  const first = lines.findIndex((line) => new RegExp(from.start).test(line))
  if (first < 0) throw new Error(`${file}: no line matches the start "${from.start}"`)
  const last = lines.findIndex((line, index) => index > first && new RegExp(from.end).test(line))
  if (last < 0) throw new Error(`${file}: no line matches the end "${from.end}"`)
  const anchor = new RegExp(from.anchor)
  const starts: number[] = []
  for (let index = first; index < last; index++) if (anchor.test(lines[index]!)) starts.push(index - from.back)
  const ends = new Set(starts)
  if (from.split) {
    const split = new RegExp(from.split)
    const next = new RegExp(from.splitNext ?? '')
    for (let index = first; index < last; index++) {
      if (split.test(lines[index]!) && next.test(lines[index + 1] ?? '')) ends.add(index)
    }
  }
  const boundaries = [...ends].sort((a, b) => a - b)
  const counts = new Map<string, number>()
  return starts.map((start) => {
    const end = boundaries.find((b) => b > start) ?? last
    const text = lines.slice(start, end).join('\n').trim().slice(0, MAX_TEXT)
    const line = lines[start]!.trim()
    // A line such as "Ice Walk. The dragon can…" is a name and then the rule. Only the name goes in the locator.
    const title = /^(.{1,60}?)\. \S/.exec(line)?.[1] ?? line
    const n = (counts.get(title) ?? 0) + 1
    counts.set(title, n)
    // The order key stays the whole line, as it was when the sample was drawn, so the same rules are picked.
    const lineCount = (counts.get(`\n${line}`) ?? 0) + 1
    counts.set(`\n${line}`, lineCount)
    const key = `${file}#${line}${lineCount > 1 ? ` (${lineCount})` : ''}`
    const locator = `${file}#${title}${n > 1 ? ` (${n})` : ''}`
    return { locator, text, ...(key !== locator ? { key } : {}) }
  })
}

/**
 * Lines after an entry's first two that look like the title of another entry: one to five capitalized words, no closing
 * punctuation, followed by a line of 60 characters or more. A warning only: the entry may need splitting.
 */
export function strayTitles(text: string): string[] {
  const lines = text.split('\n').map((line) => line.trim())
  return lines.filter((line, i) => i >= 2 &&
    /^[A-Z][A-Za-z'’-]*( [A-Za-z'’()-]+){0,4}( \[[A-Za-z ]+\])?$/.test(line) && (lines[i + 1] ?? '').length >= 60)
}

/** The first `quota` candidates in seeded order that aren't skipped. */
export function pick(seed: string, sourceId: string, category: Category, candidates: Candidate[], skips: Skip[]): Picked[] {
  const skipped = new Set(skips.filter((s) => s.sourceId === sourceId).map((s) => s.locator))
  const order = candidates
    .map((candidate) => ({ candidate, key: sha256(`${seed}\n${sourceId}\n${candidate.key ?? candidate.locator}`) }))
    .sort((a, b) => a.key.localeCompare(b.key))
  return order
    .filter(({ candidate }) => !skipped.has(candidate.locator))
    .slice(0, category.quota)
    .map(({ candidate: { key: _order, ...candidate }, key }) => ({
      ...candidate,
      id: `${sourceId}:${category.id}:${key.slice(0, 8)}`,
      sourceId,
      category: category.id,
      sha256: sha256(candidate.text),
    }))
}
