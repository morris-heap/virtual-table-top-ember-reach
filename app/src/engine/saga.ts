// Pure helpers for a Saga (VTTER-236, docs/adr/0018-sagas.md): reordering, sorting by level, and the warnings the
// editor shows. Warnings never block saving. The API repeats every check (api/src/saga.ts). Numbers come from /data.
import { adventureRulesOf } from '../../../api/src/gameset.ts'
import sagaData from '../../../data/saga.json'
import type { AdventureRef, AdventureSummary, BuiltInSummary, MythosSummary, Saga, SagaDraft, SagaEntry, SagaWorld, Visibility } from '../api/types.ts'
import { DEFAULT_GAME_SET } from './gameSets.ts'

export const SAGA_LIMITS = sagaData.limits
/** The visibilities the API accepts right now: private and friends. */
export const SAGA_VISIBILITIES = sagaData.liveVisibilities as Visibility[]

/**
 * What the editor holds: the draft, with each adventure resolved to its title and level for display, and the world
 * as the API last named it (VTTER-239), so a deleted Mythos can say so until the author picks another.
 */
export type SagaEditing = Omit<SagaDraft, 'adventures'> & { adventures: SagaEntry[]; mythos: SagaWorld | null }

/** An entry that still points at an adventure, so it has a title and a level range. */
export type ResolvedEntry = Exclude<SagaEntry, { missing: true }>

export const isMissing = (e: SagaEntry): e is Extract<SagaEntry, { missing: true }> => e.missing === true
export const entryKey = (e: AdventureRef) => `${e.source}:${e.id}`

export function emptySaga(gameSet = DEFAULT_GAME_SET): SagaEditing {
  return { title: '', summary: '', gameSet, visibility: 'private', adventures: [], mythosId: null, mythos: null }
}

export function editingOf(s: Saga): SagaEditing {
  return {
    title: s.title, summary: s.summary, gameSet: s.gameSet, visibility: s.visibility, adventures: s.adventures,
    mythosId: s.mythosId ?? null, mythos: s.mythos ?? null,
  }
}

/** What is sent to the API: references only, in the author's order. */
export function draftOfSaga(s: SagaEditing): SagaDraft {
  return {
    title: s.title, summary: s.summary, gameSet: s.gameSet, visibility: s.visibility,
    adventures: s.adventures.map(e => ({ source: e.source, id: e.id })), mythosId: s.mythosId,
  }
}

/** The Saga with one of the author's own adventures added to the end (VTTER-318). One already in it stays where it is. */
export function withOwnAdventure(s: SagaEditing, id: string): SagaDraft {
  const draft = draftOfSaga(s)
  return hasOwnAdventure(s, id) ? draft : { ...draft, adventures: [...draft.adventures, { source: 'own', id }] }
}

export const hasOwnAdventure = (s: Pick<SagaEditing, 'adventures'>, id: string): boolean => s.adventures.some(e => e.source === 'own' && e.id === id)

/** A full Saga takes no more adventures. */
export const isFull = (s: Pick<SagaEditing, 'adventures'>): boolean => s.adventures.length >= SAGA_LIMITS.maxAdventures
export const FULL_SAGA = `A Saga can hold at most ${SAGA_LIMITS.maxAdventures} adventures.`

/** The Mythoi a Saga can be set in: the author's own, in the Saga's GameSet, by title. */
export function worldChoices(s: Pick<SagaEditing, 'gameSet'>, mythoi: MythosSummary[]): MythosSummary[] {
  return mythoi.filter(m => m.gameSet === s.gameSet).sort((a, b) => a.title.localeCompare(b.title))
}

/** True while the Saga still points at a Mythos that was deleted: the editor says so, and saving still works. */
export function worldMissing(s: Pick<SagaEditing, 'mythosId' | 'mythos'>): boolean {
  return s.mythosId !== null && s.mythos?.id === s.mythosId && s.mythos.missing === true
}

/** Move the entry at `from` to `to`. Out of range does nothing. */
export function moveEntry<T>(list: T[], from: number, to: number): T[] {
  if (from < 0 || from >= list.length || to < 0 || to >= list.length || from === to) return list
  const out = [...list]
  const [x] = out.splice(from, 1)
  out.splice(to, 0, x)
  return out
}

export const removeAt = <T>(list: T[], i: number): T[] => list.filter((_, j) => j !== i)

/** A range that covers every level (the default for a new adventure) says nothing about when to play it. */
export function isAnyLevel(e: { levelMin: number; levelMax: number }, gameSet = DEFAULT_GAME_SET): boolean {
  const levels = adventureRulesOf(gameSet)?.levels
  return levels !== undefined && e.levelMin <= levels.min && e.levelMax >= levels.max
}

/** An entry with a real recommended level: not deleted, not "Any level". */
const ranged = (gameSet: string) => (e: SagaEntry): e is ResolvedEntry => !isMissing(e) && !isAnyLevel(e, gameSet)

/**
 * The author's list sorted by recommended level: lowest `levelMin` first, then lowest `levelMax`. Stable, so equal
 * ranges keep the author's order. "Any level" and deleted entries go to the end, in the order they were in.
 */
export function sortByLevel(list: SagaEntry[], gameSet = DEFAULT_GAME_SET): SagaEntry[] {
  const withLevel = list.filter(ranged(gameSet))
  const rest = list.filter(e => !ranged(gameSet)(e))
  return [...withLevel.sort((a, b) => a.levelMin - b.levelMin || a.levelMax - b.levelMax), ...rest]
}

/** Indices of entries whose recommended level starts below the one before them with a level: the order goes down. */
export function levelDrops(list: SagaEntry[], gameSet = DEFAULT_GAME_SET): number[] {
  const out: number[] = []
  const hasLevel = ranged(gameSet)
  let prev: number | null = null
  list.forEach((e, i) => {
    if (!hasLevel(e)) return
    if (prev !== null && e.levelMin < prev) out.push(i)
    prev = e.levelMin
  })
  return out
}

/**
 * Sharing a Saga does not share its adventures. While the Saga is shared with friends, these are the author's own
 * adventures in it that friends can't open, so the editor can say so.
 */
export function unsharedWithFriends(s: Pick<SagaEditing, 'visibility' | 'adventures'>): ResolvedEntry[] {
  if (s.visibility !== 'friends') return []
  return s.adventures.filter((e): e is ResolvedEntry => !isMissing(e) && e.source === 'own' && e.visibility !== 'friends')
}

/**
 * Adventures that can be added: the built-ins and the author's own, in the Saga's GameSet, not already in it.
 * An adventure that names no GameSet is the default one's, as every built-in is.
 */
export function addableAdventures(s: Pick<SagaEditing, 'gameSet' | 'adventures'>, own: AdventureSummary[], builtIns: BuiltInSummary[]): ResolvedEntry[] {
  const inSaga = new Set(s.adventures.map(entryKey))
  const info = (a: { title: string; summary: string; levelMin: number; levelMax: number }) =>
    ({ title: a.title, summary: a.summary, levelMin: a.levelMin, levelMax: a.levelMax })
  const all: ResolvedEntry[] = [
    ...(s.gameSet === DEFAULT_GAME_SET ? builtIns.map(b => ({ source: 'builtin' as const, id: b.id, ...info(b) })) : []),
    ...own.filter(a => (a.gameSet ?? DEFAULT_GAME_SET) === s.gameSet)
      .map(a => ({ source: 'own' as const, id: a.id, ...info(a), visibility: a.visibility })),
  ]
  return all.filter(e => !inSaga.has(entryKey(e)))
}

/** The checks the form shows before saving (the API repeats them). Empty when it can be saved. */
export function sagaProblems(s: SagaEditing): string[] {
  const out: string[] = []
  if (!s.title.trim()) out.push('Give the Saga a title.')
  if (s.title.length > SAGA_LIMITS.titleMax) out.push(`The title can be at most ${SAGA_LIMITS.titleMax} characters.`)
  if (s.summary.length > SAGA_LIMITS.summaryMax) out.push(`The summary can be at most ${SAGA_LIMITS.summaryMax} characters.`)
  if (s.adventures.length > SAGA_LIMITS.maxAdventures) out.push(FULL_SAGA)
  return out
}
