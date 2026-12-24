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
import type { MythosRef } from './mythos.ts'
import { fail, list, obj, oneOf, text } from './sheet.ts'

/** The same shape the handler takes for an id in a path. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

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
  /** The world it takes place in (VTTER-239): one of the author's Mythoi, or null. A Saga saved before reads null. */
  mythosId: string | null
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

/** A Saga with its adventure references: to find what comes next in a Game (VTTER-230), and for the Mythos (VTTER-341) and Sagas (VTTER-319) pages. */
export type SagaOrder = Pick<SagaRecord, 'id' | 'title' | 'summary' | 'gameSet' | 'visibility' | 'adventures' | 'mythosId' | 'updatedAt'>

/** The adventures after this one in each Saga that has it, in the author's order. */
export const afterInSagas = (sagas: Pick<SagaOrder, 'title' | 'gameSet' | 'adventures'>[], now: AdventureRef, gameSet: string) => sagas
  .filter(s => s.gameSet === gameSet)
  .flatMap(s => {
    const at = s.adventures.findIndex(a => a.source === now.source && a.id === now.id)
    return at < 0 ? [] : [{ saga: s.title, after: s.adventures.slice(at + 1) }]
  })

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

  let mythosId: string | null = null
  if (b.mythosId !== undefined && b.mythosId !== null) {
    if (typeof b.mythosId !== 'string' || !UUID.test(b.mythosId.toLowerCase())) fail('mythosId must be a UUID or null')
    mythosId = b.mythosId.toLowerCase()
  }

  return {
    title: text(b.title, 'title', { min: 1, max: limits.titleMax }),
    summary: text(b.summary, 'summary', { max: limits.summaryMax }),
    gameSet,
    visibility,
    adventures,
    mythosId,
  }
}

/** The GameSet an adventure belongs to. One saved before adventures named theirs is the default one's. */
/** The GameSet of an adventure: absent on one saved before VTTER-248, which is the default one. */
export { gameSetOfAdventure } from './adventure.ts'

/** Field by field, so `ownerId`, `kind` and anything stored later never leave the API. */
export function sagaSummary(r: Pick<SagaRecord, 'id' | 'title' | 'summary' | 'gameSet' | 'visibility' | 'adventures' | 'updatedAt'>): SagaSummary {
  return {
    id: r.id, title: r.title, summary: r.summary, gameSet: r.gameSet, visibility: r.visibility,
    adventureCount: r.adventures?.length ?? 0, updatedAt: r.updatedAt,
  }
}

const info = (a: EntryInfo): EntryInfo => ({ title: a.title, summary: a.summary, levelMin: a.levelMin, levelMax: a.levelMax })

/**
 * A Saga's adventures for its author, each resolved to its title and level. `own` holds the author's adventures by id,
 * read in one batch; an id not in it was deleted, and the row says so instead of breaking the Saga.
 */
function authorEntries(adventures: AdventureRef[], own: Map<string, OwnAdventure>): SagaEntry[] {
  return adventures.map(ref => {
    if (ref.source === 'builtin') {
      const b = findBuiltIn(ref.id)
      return b ? { source: ref.source, id: ref.id, ...info(builtInSummary(b)) } : { source: ref.source, id: ref.id, missing: true }
    }
    const a = own.get(ref.id)
    return a ? { source: ref.source, id: ref.id, ...info(a), visibility: a.visibility } : { source: ref.source, id: ref.id, missing: true }
  })
}

/**
 * One Saga on its author's Sagas page (VTTER-319), with the id of the Mythos it names even when that one was deleted.
 * For the author alone: a friend's list never says which Mythos a Saga is in.
 */
export const sagaOnShelf = (r: SagaOrder, own: Map<string, OwnAdventure>) =>
  ({ ...sagaSummary(r), adventures: authorEntries(r.adventures, own), mythosId: r.mythosId })

/** The author's Saga, with its adventures and its world named. */
export function sagaView(r: SagaRecord, own: Map<string, OwnAdventure>, mythos: Map<string, MythosRef> = new Map()) {
  const adventures = authorEntries(r.adventures, own)
  // A Mythos deleted after it was picked stays named, so the app can say the world is gone and the Saga still saves.
  const mythosId = r.mythosId ?? null
  const m = mythosId ? mythos.get(mythosId) : undefined
  const world = mythosId === null ? null : m ? { id: m.id, title: m.title } : { id: mythosId, missing: true as const }
  return { ...sagaSummary(r), createdAt: r.createdAt, adventures, mythosId, mythos: world }
}

/**
 * A friend's view of a shared Saga. Sharing a Saga does not share its adventures: an own adventure appears only when
 * it is itself shared with friends. Anything else, deleted ones included, is `{ hidden: true }`, with no id or title.
 */
export function friendSagaView(r: SagaRecord, own: Map<string, OwnAdventure>, mythos: Map<string, MythosRef> = new Map()) {
  const adventures: FriendSagaEntry[] = r.adventures.map(ref => {
    if (ref.source === 'builtin') {
      const b = findBuiltIn(ref.id)
      return b ? { source: ref.source, id: ref.id, ...info(builtInSummary(b)) } : { hidden: true }
    }
    const a = own.get(ref.id)
    return a && a.visibility === 'friends' ? { source: ref.source, id: ref.id, ...info(a) } : { hidden: true }
  })
  const { id, title, summary, gameSet, visibility, updatedAt } = r
  // Sharing a Saga doesn't share its world either: a Mythos the friend can't read (or that is gone) is null.
  const m = r.mythosId ? mythos.get(r.mythosId) : undefined
  const world = m && m.visibility === 'friends' ? { id: m.id, title: m.title } : null
  return { id, title, summary, gameSet, visibility, updatedAt, adventures, mythosId: world?.id ?? null, mythos: world }
}
