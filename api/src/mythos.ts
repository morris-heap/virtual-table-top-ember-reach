// A Mythos (VTTER-239, docs/adr/0019-mythos.md): the world a Saga takes place in. The place, not what happens there:
// it never lists its Sagas (a Saga names its Mythos), and nothing that happens in play is written to it. Prose only.
// An entry's `text` is safe for players; its `gmNotes` are the author's and never leave the API for anyone else.
import mapData from '../../data/map.json'
import mythosData from '../../data/mythos.json'
import { findGameSet } from './gameset.ts'
import { fail, list, obj, oneOf, text } from './sheet.ts'

const { limits } = mythosData

export const MYTHOS = { limits, defaultGameSet: mapData.defaultGameSet }
const ENTRY_TYPES = mythosData.entryTypes.map(t => t.id)
/** A stable slug, unique in its Mythos, so a later link to an entry survives a rename. */
const ENTRY_ID = new RegExp(`^[a-z0-9][a-z0-9-]{0,${limits.entryIdMax - 1}}$`)

export interface MythosEntry {
  id: string
  type: string
  name: string
  /** Safe for players. */
  text: string
  /** The author's only. */
  gmNotes: string
}

export interface MythosDraft {
  title: string
  summary: string
  /** Never changes after the Mythos is created. */
  gameSet: string
  visibility: string
  entries: MythosEntry[]
}

export interface MythosRecord extends MythosDraft {
  id: string
  ownerId: string
  createdAt: string
  updatedAt: string
}

export interface MythosSummary {
  id: string
  title: string
  summary: string
  gameSet: string
  visibility: string
  entryCount: number
  updatedAt: string
}

/** What a Saga reads of a Mythos: enough to name it, check its GameSet and know whether friends may see it. */
export interface MythosRef {
  id: string
  title: string
  gameSet: string
  visibility: string
}

export function parseMythos(body: unknown): MythosDraft {
  const b = obj(body, 'body')
  const visibility = oneOf(b.visibility, 'visibility', mythosData.visibilities, 'private')
  if (!mythosData.liveVisibilities.includes(visibility)) fail(`visibility "${visibility}" is not available yet`)

  const gameSet = text(b.gameSet ?? MYTHOS.defaultGameSet, 'gameSet', { min: 1, max: 40 })
  if (!findGameSet(gameSet)) fail(`gameSet "${gameSet}" is not a game we run`)

  const seen = new Set<string>()
  const entries = list(b.entries, 'entries', limits.maxEntries).map((v, i): MythosEntry => {
    const f = `entries[${i}]`
    const e = obj(v, f)
    const id = text(e.id, `${f}.id`, { min: 1, max: limits.entryIdMax })
    if (!ENTRY_ID.test(id)) fail(`${f}.id must be lowercase letters, digits and dashes`)
    if (seen.has(id)) fail(`${f}.id "${id}" is already used in this Mythos`)
    seen.add(id)
    return {
      id,
      type: oneOf(e.type, `${f}.type`, ENTRY_TYPES, 'other'),
      name: text(e.name, `${f}.name`, { min: 1, max: limits.entryNameMax }),
      text: text(e.text, `${f}.text`, { max: limits.textMax }),
      gmNotes: text(e.gmNotes, `${f}.gmNotes`, { max: limits.gmNotesMax }),
    }
  })

  return {
    title: text(b.title, 'title', { min: 1, max: limits.titleMax }),
    summary: text(b.summary, 'summary', { max: limits.summaryMax }),
    gameSet,
    visibility,
    entries,
  }
}

/** Field by field, so `ownerId`, `kind` and anything stored later never leave the API. */
export function mythosSummary(r: Pick<MythosRecord, 'id' | 'title' | 'summary' | 'gameSet' | 'visibility' | 'entries' | 'updatedAt'>): MythosSummary {
  return {
    id: r.id, title: r.title, summary: r.summary, gameSet: r.gameSet, visibility: r.visibility,
    entryCount: r.entries?.length ?? 0, updatedAt: r.updatedAt,
  }
}

/** The author's Mythos: everything, GM notes included. */
export function mythosView(r: MythosRecord) {
  return {
    ...mythosSummary(r), createdAt: r.createdAt,
    entries: r.entries.map(e => ({ id: e.id, type: e.type, name: e.name, text: e.text, gmNotes: e.gmNotes })),
  }
}

/** A friend's view of a shared Mythos. Built field by field, and **never** with `gmNotes`. */
export function friendMythosView(r: MythosRecord) {
  const { id, title, summary, gameSet, visibility, updatedAt } = r
  return {
    id, title, summary, gameSet, visibility, updatedAt,
    entries: r.entries.map(e => ({ id: e.id, type: e.type, name: e.name, text: e.text })),
  }
}
