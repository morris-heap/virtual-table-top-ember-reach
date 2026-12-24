// The Mythos page's list (VTTER-341, docs/adr/0019-mythos.md): each Mythos with the Sagas set in it and how much it holds.
// Worked out on every read from the links that point up to the Mythos, and never stored on it. Built field by field.
import { gameSetOfAdventure, type AdventureSummary } from './adventure.ts'
import { builtInSummary, findBuiltIn } from './built-in.ts'
import type { MapSummary } from './map.ts'
import type { MythosSummary } from './mythos.ts'
import type { OwnAdventure, SagaOrder } from './saga.ts'

type Levels = Pick<AdventureSummary, 'levelMin' | 'levelMax'>

/** One Saga under its Mythos. `levels` has one entry for each adventure the reader may see, in the Saga's order. */
export interface ShelfSaga { id: string; title: string; levels: Levels[] }

export interface MythosShelf extends MythosSummary {
  sagas: ShelfSaga[]
  /** Different adventures in those Sagas that the reader may see. One that is in two Sagas counts once. */
  adventureCount: number
}

/** One of the author's own, with its adventures in order, for the list on Home (VTTER-320). */
export interface OwnShelfSaga extends ShelfSaga { adventures: ({ source: 'own' | 'builtin'; id: string; title: string } & Levels)[] }

export interface OwnMythosShelf extends MythosShelf {
  sagas: OwnShelfSaga[]
  mapCount: number
  /** The map changed last, for the picture. */
  mapId: string | null
}

export interface FriendMythosShelf extends MythosShelf { by: { playerId: string; displayName: string } }

/** The own adventures these Sagas hold, to read in one batch. */
export const adventureIds = (sagas: SagaOrder[]) => sagas.flatMap(s => s.adventures.filter(a => a.source === 'own').map(a => a.id))

function shelve(m: MythosSummary, sagas: SagaOrder[], own: Map<string, OwnAdventure>) {
  const seen = new Set<string>()
  const here = sagas.filter(s => s.mythosId === m.id).sort((a, b) => a.title.localeCompare(b.title)).map(s => ({
    id: s.id, title: s.title,
    adventures: s.adventures.flatMap(ref => {
      const builtIn = ref.source === 'builtin' ? findBuiltIn(ref.id) : undefined
      const a = builtIn ? builtInSummary(builtIn) : ref.source === 'own' ? own.get(ref.id) : undefined
      if (!a) return []
      seen.add(`${ref.source}:${ref.id}`)
      return [{ source: ref.source, id: ref.id, title: a.title, levelMin: a.levelMin, levelMax: a.levelMax }]
    }),
  }))
  return {
    id: m.id, title: m.title, summary: m.summary, gameSet: m.gameSet, visibility: m.visibility, entryCount: m.entryCount, updatedAt: m.updatedAt,
    sagas: here, adventureCount: seen.size,
  }
}

const levelsOf = (adventures: Levels[]) => adventures.map(a => ({ levelMin: a.levelMin, levelMax: a.levelMax }))

/** The author's own. `maps` is newest first, as the store lists them. */
export function ownShelf(mythoi: MythosSummary[], sagas: SagaOrder[], adventures: OwnAdventure[], maps: Pick<MapSummary, 'id' | 'mythosId'>[]): OwnMythosShelf[] {
  const own = new Map(adventures.map(a => [a.id, a]))
  return mythoi.map(m => {
    const here = maps.filter(x => x.mythosId === m.id)
    const shelf = shelve(m, sagas, own)
    return { ...shelf, sagas: shelf.sagas.map(s => ({ ...s, levels: levelsOf(s.adventures) })), mapCount: here.length, mapId: here[0]?.id ?? null }
  })
}

/** What the author has that no Mythos leads to (VTTER-320): Sagas in none of them, and adventures in no Saga. In all, and by GameSet (VTTER-343). */
export function looseEnds(mythoi: MythosSummary[], sagas: SagaOrder[], adventures: OwnAdventure[]) {
  const worlds = new Set(mythoi.map(m => m.id))
  const told = new Set(adventureIds(sagas))
  const loose = { sagas: sagas.filter(s => !s.mythosId || !worlds.has(s.mythosId)), adventures: adventures.filter(a => !told.has(a.id)) }
  const byGameSet: Record<string, { sagas: number; adventures: number }> = {}
  const of = (gameSet: string) => (byGameSet[gameSet] ??= { sagas: 0, adventures: 0 })
  for (const s of loose.sagas) of(s.gameSet).sagas++
  for (const a of loose.adventures) of(gameSetOfAdventure(a)).adventures++
  return { sagas: loose.sagas.length, adventures: loose.adventures.length, byGameSet }
}

/**
 * What a friend is sent: only shared Mythoi, only shared Sagas in them, and only shared (or built-in) adventures counted.
 * Nothing says that anything was left out, and maps are never shared, so they aren't mentioned.
 */
export function friendShelf(mythoi: MythosSummary[], sagas: SagaOrder[], own: Map<string, OwnAdventure>, by: { playerId: string; displayName: string }): FriendMythosShelf[] {
  const shared = new Map([...own].filter(([, a]) => a.visibility === 'friends'))
  return mythoi.filter(m => m.visibility === 'friends')
    .map(m => {
      const shelf = shelve(m, sagas.filter(s => s.visibility === 'friends'), shared)
      return { ...shelf, sagas: shelf.sagas.map(s => ({ id: s.id, title: s.title, levels: levelsOf(s.adventures) })), by: { playerId: by.playerId, displayName: by.displayName } }
    })
}
