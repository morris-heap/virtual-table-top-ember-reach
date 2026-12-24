// Your Sagas by the Mythos they are set in (VTTER-319), for the Sagas tab. Pure, and names no game.
import type { MythosSummary, SagaEntry, SagaOnShelf, SagaShelf } from '../api/types.ts'
import { sagaLevels } from './mythos.ts'
import { isMissing } from './saga.ts'

/** Sagas under one Mythos (`in`), under none (`none`), or under one that was deleted since (`gone`). */
export type SagaGroup = { sagas: SagaOnShelf[] } & ({ where: 'in'; mythos: MythosSummary } | { where: 'none' | 'gone'; mythos?: undefined })

const byTitle = (a: { title: string }, b: { title: string }) => a.title.localeCompare(b.title)

/** Every Saga exactly once: a group for each Mythos that has one, by title, then those in none, then those whose Mythos was deleted. */
export function sagaGroups({ sagas, mythos }: SagaShelf): SagaGroup[] {
  const known = new Set(mythos.map(m => m.id))
  const sorted = [...sagas].sort(byTitle)
  const groups: SagaGroup[] = [
    ...[...mythos].sort(byTitle).map(m => ({ where: 'in' as const, mythos: m, sagas: sorted.filter(s => s.mythosId === m.id) })),
    { where: 'none', sagas: sorted.filter(s => !s.mythosId) },
    { where: 'gone', sagas: sorted.filter(s => s.mythosId && !known.has(s.mythosId)) },
  ]
  return groups.filter(g => g.sagas.length > 0)
}

/** The levels its adventures cover, first to last. Null when none of them says: there are none, or all were deleted. */
export function levelsCovered(adventures: SagaEntry[], gameSet: string): string | null {
  const levels = adventures.filter(a => !isMissing(a))
  return levels.length === 0 ? null : sagaLevels({ levels }, gameSet)
}
