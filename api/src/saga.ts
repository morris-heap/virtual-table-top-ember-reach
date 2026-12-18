// A Saga (VTTER-236, docs/adr/0018-sagas.md): an ordered series of adventures that tells one long story.
// It holds references, never copies, so one adventure can be in several Sagas and editing it changes every one.
// Nothing that happens in play is written here: a group's playthrough is a Game.
import mapData from '../../data/map.json'
import sagaData from '../../data/saga.json'
import type { AdventureSummary } from './adventure.ts'

/** An own adventure as a Saga reads it. `gameSet` is absent on every adventure saved so far: the default one. */
export type OwnAdventure = AdventureSummary & { gameSet?: string }
import { builtInSummary, findBuiltIn } from './built-in.ts'
import { parseAdventureRef, type AdventureRef } from './game.ts'
import { findGameSet } from './gameset.ts'
import { fail, list, obj, oneOf, text } from './sheet.ts'

const { limits } = sagaData

export const SAGA = { limits, defaultGameSet: mapData.defaultGameSet }

export interface SagaDraft {
  title: string
  summary: string
  /** Never changes after the Saga is created. */
  gameSet: string
  visibility: string
  /** In the author's order, no duplicates. */
  adventures: AdventureRef[]
}

export interface SagaRecord extends SagaDraft {
  id: string
  ownerId: string
  createdAt: string
  updatedAt: string
}

export interface SagaSummary {
  id: string
  title: string
  summary: string
  gameSet: string
  visibility: string
  adventureCount: number
  updatedAt: string
}

/** What an adventure in a Saga shows: its title and recommended level. */
export interface EntryInfo {
  title: string
  summary: string
  levelMin: number
  levelMax: number
}

/** The author's view of one entry. `missing` when an own adventure was deleted after it was added. */
export type SagaEntry =
  | (AdventureRef & EntryInfo & { visibility?: string })
  | (AdventureRef & { missing: true })

/** A friend's view of one entry. An own adventure that isn't shared with friends (or is gone) is a bare placeholder. */
export type FriendSagaEntry = (AdventureRef & EntryInfo) | { hidden: true }

export function parseSaga(body: unknown): SagaDraft {
  const b = obj(body, 'body')
  const visibility = oneOf(b.visibility, 'visibility', sagaData.visibilities, 'private')
  if (!sagaData.liveVisibilities.includes(visibility)) fail(`visibility "${visibility}" is not available yet`)

  const gameSet = text(b.gameSet ?? SAGA.defaultGameSet, 'gameSet', { min: 1, max: 40 })
  if (!findGameSet(gameSet)) fail(`gameSet "${gameSet}" is not a game we run`)

  const seen = new Set<string>()
  const adventures = list(b.adventures, 'adventures', limits.maxAdventures).map((v, i) => {
    const ref = parseAdventureRef(v, `adventures[${i}]`)
    const key = `${ref.source}:${ref.id}`
    if (seen.has(key)) fail(`adventures[${i}] is already in this Saga`)
    seen.add(key)
    return ref
  })

  return {
    title: text(b.title, 'title', { min: 1, max: limits.titleMax }),
    summary: text(b.summary, 'summary', { max: limits.summaryMax }),
    gameSet,
    visibility,
    adventures,
  }
}

/** The GameSet an adventure belongs to. One saved before adventures named theirs is the default one's. */
export const gameSetOfAdventure = (a: { gameSet?: string }) => a.gameSet ?? SAGA.defaultGameSet

/** Field by field, so `ownerId`, `kind` and anything stored later never leave the API. */
export function sagaSummary(r: Pick<SagaRecord, 'id' | 'title' | 'summary' | 'gameSet' | 'visibility' | 'adventures' | 'updatedAt'>): SagaSummary {
  return {
    id: r.id, title: r.title, summary: r.summary, gameSet: r.gameSet, visibility: r.visibility,
    adventureCount: r.adventures?.length ?? 0, updatedAt: r.updatedAt,
  }
}

const info = (a: EntryInfo): EntryInfo => ({ title: a.title, summary: a.summary, levelMin: a.levelMin, levelMax: a.levelMax })

/**
 * The author's Saga, each adventure resolved to its title and level. `own` holds the author's adventures by id,
 * read in one batch; an id not in it was deleted, and the row says so instead of breaking the Saga.
 */
export function sagaView(r: SagaRecord, own: Map<string, OwnAdventure>) {
  const adventures: SagaEntry[] = r.adventures.map(ref => {
    if (ref.source === 'builtin') {
      const b = findBuiltIn(ref.id)
      return b ? { source: ref.source, id: ref.id, ...info(builtInSummary(b)) } : { source: ref.source, id: ref.id, missing: true }
    }
    const a = own.get(ref.id)
    return a ? { source: ref.source, id: ref.id, ...info(a), visibility: a.visibility } : { source: ref.source, id: ref.id, missing: true }
  })
  return { ...sagaSummary(r), createdAt: r.createdAt, adventures }
}

/**
 * A friend's view of a shared Saga. Sharing a Saga does not share its adventures: an own adventure appears only when
 * it is itself shared with friends. Anything else, deleted ones included, is `{ hidden: true }`, with no id or title.
 */
export function friendSagaView(r: SagaRecord, own: Map<string, OwnAdventure>) {
  const adventures: FriendSagaEntry[] = r.adventures.map(ref => {
    if (ref.source === 'builtin') {
      const b = findBuiltIn(ref.id)
      return b ? { source: ref.source, id: ref.id, ...info(builtInSummary(b)) } : { hidden: true }
    }
    const a = own.get(ref.id)
    return a && a.visibility === 'friends' ? { source: ref.source, id: ref.id, ...info(a) } : { hidden: true }
  })
  const { id, title, summary, gameSet, visibility, updatedAt } = r
  return { id, title, summary, gameSet, visibility, updatedAt, adventures }
}
