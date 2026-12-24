// Your maps by the Mythos they belong to (VTTER-340), for the Maps page. Pure, and names no game.
import type { MythosSummary } from '../api/types.ts'
import type { MapSummary, MapUse } from './mapModel.ts'

/** The maps of one Mythos, or, with `mythos` null, those in none. */
export interface MapGroup { mythos: MythosSummary | null; maps: MapSummary[] }

/**
 * Every map exactly once: a group for each Mythos that has one, by title, then the rest. A map whose Mythos was deleted
 * is with the rest.
 */
export function mapGroups(maps: MapSummary[], mythoi: MythosSummary[]): MapGroup[] {
  const groups: MapGroup[] = [...mythoi]
    .sort((a, b) => a.title.localeCompare(b.title))
    .map(mythos => ({ mythos, maps: maps.filter(m => m.mythosId === mythos.id) }))
  const known = new Set(mythoi.map(m => m.id))
  groups.push({ mythos: null, maps: maps.filter(m => !m.mythosId || !known.has(m.mythosId)) })
  return groups.filter(g => g.maps.length > 0)
}

/** Where a map is used, in a few words. Null when the API didn't say. */
export function usedInLabel(usedIn: MapUse[] | undefined): string | null {
  if (!usedIn) return null
  if (usedIn.length === 0) return 'Not in an adventure yet'
  return usedIn.length === 1 ? usedIn[0].title : `Used in ${usedIn.length} adventures`
}
