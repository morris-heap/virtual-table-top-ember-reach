// Pure helpers for a Mythos (VTTER-239, docs/adr/0019-mythos.md): the world a Saga takes place in. Entries, their
// ids, grouping by type and the checks the editor shows. The API repeats every check (api/src/mythos.ts), and it alone
// keeps GM notes from anyone but the author. Numbers come from /data.
import mythosData from '../../../data/mythos.json'
import type { Mythos, MythosDraft, MythosEntry, MythosShelf, ShelfSaga, Visibility } from '../api/types.ts'
import { levelRange } from './adventure.ts'
import { DEFAULT_GAME_SET } from './gameSets.ts'
import { isAnyLevel } from './saga.ts'

export const MYTHOS_LIMITS = mythosData.limits
/** The visibilities the API accepts right now: private and friends. */
export const MYTHOS_VISIBILITIES = mythosData.liveVisibilities as Visibility[]
/** In the order the editor groups them. */
export const ENTRY_TYPES = mythosData.entryTypes

/** What explains the word, shown where the list of Mythoi is. */
export const MYTHOS_EXPLAINED = 'A Mythos is your world or universe: its places, people and secrets. Sagas and their adventures happen in it.'

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** How much a Mythos holds, in one line. A friend's says nothing of maps, which are never shared. */
export const mythosCounts = (m: MythosShelf & { mapCount?: number }) => [
  count(m.sagas.length, 'Saga'), count(m.adventureCount, 'adventure'),
  ...(m.mapCount === undefined ? [] : [count(m.mapCount, 'map')]), count(m.entryCount, 'entry', 'entries'),
].join(' · ')

/** The levels a Saga covers from first to last, leaving out adventures for any level. */
export function sagaLevels(s: Pick<ShelfSaga, 'levels'>, gameSet: string): string {
  if (s.levels.length === 0) return 'No adventures yet'
  const real = s.levels.filter(l => !isAnyLevel(l, gameSet))
  if (real.length === 0) return 'Any level'
  return levelRange({ levelMin: Math.min(...real.map(l => l.levelMin)), levelMax: Math.max(...real.map(l => l.levelMax)) })
}

export const entryTypeLabel = (type: string) => ENTRY_TYPES.find(t => t.id === type)?.label ?? type

export function emptyMythos(gameSet = DEFAULT_GAME_SET): MythosDraft {
  return { title: '', summary: '', gameSet, visibility: 'private', entries: [] }
}

export function editingOf(m: Mythos): MythosDraft {
  return {
    title: m.title, summary: m.summary, gameSet: m.gameSet, visibility: m.visibility,
    entries: m.entries.map(e => ({ id: e.id, type: e.type, name: e.name, text: e.text, gmNotes: e.gmNotes })),
  }
}

/** What is sent to the API, trimmed as the API would trim it. */
export function draftOfMythos(m: MythosDraft): MythosDraft {
  return {
    title: m.title.trim(), summary: m.summary.trim(), gameSet: m.gameSet, visibility: m.visibility,
    entries: m.entries.map(e => ({ id: e.id, type: e.type, name: e.name.trim(), text: e.text.trim(), gmNotes: e.gmNotes.trim() })),
  }
}

/** Lowercase letters, digits and dashes, as the API takes an entry id. Never empty. */
export function slugify(s: string): string {
  // Decompose first and drop the accents, so é becomes e rather than a dash.
  const slug = s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, MYTHOS_LIMITS.entryIdMax)
  return slug.replace(/-+$/, '') || 'entry'
}

/** `base` as a slug, with -2, -3… added until it is not in `taken`. */
export function uniqueEntryId(base: string, taken: Iterable<string>): string {
  const used = new Set(taken)
  const root = slugify(base)
  if (!used.has(root)) return root
  for (let n = 2; ; n++) {
    const tail = `-${n}`
    const id = root.slice(0, MYTHOS_LIMITS.entryIdMax - tail.length).replace(/-+$/, '') + tail
    if (!used.has(id)) return id
  }
}

/**
 * A new blank entry of this type, at the end. Its id is made once, from the type, and never follows the name, so
 * anything that later points at an entry keeps working after a rename.
 */
export function addEntry(m: MythosDraft, type: string): MythosDraft {
  const id = uniqueEntryId(type, m.entries.map(e => e.id))
  return { ...m, entries: [...m.entries, { id, type, name: '', text: '', gmNotes: '' }] }
}

export function updateEntry(m: MythosDraft, id: string, patch: Partial<Omit<MythosEntry, 'id'>>): MythosDraft {
  return { ...m, entries: m.entries.map(e => (e.id === id ? { ...e, ...patch } : e)) }
}

export function removeEntry(m: MythosDraft, id: string): MythosDraft {
  return { ...m, entries: m.entries.filter(e => e.id !== id) }
}

export interface EntryGroup<E> {
  type: string
  label: string
  entries: E[]
}

/**
 * Entries grouped by type, in the order of `data/mythos.json`, each group in the author's order. Only the groups that
 * have entries. `only` keeps one type (the editor's filter); null keeps all. A type the app doesn't know goes last.
 */
export function groupByType<E extends { type: string }>(entries: E[], only: string | null = null): EntryGroup<E>[] {
  const known = ENTRY_TYPES.map(t => t.id)
  const types = [...known, ...new Set(entries.map(e => e.type).filter(t => !known.includes(t)))]
  return types
    .filter(t => only === null || t === only)
    .map(t => ({ type: t, label: entryTypeLabel(t), entries: entries.filter(e => e.type === t) }))
    .filter(g => g.entries.length > 0)
}

/** How many entries of each type, for the filter's labels. */
export function countByType(entries: { type: string }[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const e of entries) out[e.type] = (out[e.type] ?? 0) + 1
  return out
}

/** The checks the form shows before saving (the API repeats them). Empty when it can be saved. */
export function mythosProblems(m: MythosDraft): string[] {
  const L = MYTHOS_LIMITS
  const out: string[] = []
  if (!m.title.trim()) out.push('Give the Mythos a title.')
  if (m.title.length > L.titleMax) out.push(`The title can be at most ${L.titleMax} characters.`)
  if (m.summary.length > L.summaryMax) out.push(`The summary can be at most ${L.summaryMax} characters.`)
  if (m.entries.length > L.maxEntries) out.push(`A Mythos can hold at most ${L.maxEntries} entries.`)
  m.entries.forEach((e, i) => {
    const label = e.name.trim() || `Entry ${i + 1}`
    if (!e.name.trim()) out.push(`Entry ${i + 1} needs a name.`)
    if (e.name.length > L.entryNameMax) out.push(`${label}: the name can be at most ${L.entryNameMax} characters.`)
    if (e.text.length > L.textMax) out.push(`${label}: the text can be at most ${L.textMax} characters.`)
    if (e.gmNotes.length > L.gmNotesMax) out.push(`${label}: the GM notes can be at most ${L.gmNotesMax} characters.`)
  })
  return out
}
