// What Home says about your Games, characters and Mythoi (VTTER-320). Names no game. Pure.
import type { HomeGame, OwnMythosShelf, Person } from '../api/types.ts'
import { personName } from './friends.ts'

const ORDER = { running: 0, paused: 1, new: 2, finished: 3 }

/** The Game to put first, which is one being played now, and the rest: playing, then paused, new and finished. */
export function gamesInOrder(games: HomeGame[]): { playing: HomeGame | null; rest: HomeGame[] } {
  // Already newest first from the API, and sorting keeps that within each group. Someone at the table wins over nobody.
  const sorted = [...games].sort((a, b) => ORDER[a.now.status] - ORDER[b.now.status] || Number(b.now.online.length > 0) - Number(a.now.online.length > 0))
  return sorted[0]?.now.status === 'running' ? { playing: sorted[0], rest: sorted.slice(1) } : { playing: null, rest: sorted }
}

const DAY = 86_400_000
const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

/** A day as people say it: today, yesterday, a weekday this week, else the date. */
export function dayName(iso: string, now = new Date()): string {
  const at = new Date(iso)
  const days = Math.round((midnight(now) - midnight(at)) / DAY)
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 7) return at.toLocaleDateString('en-US', { weekday: 'long' })
  return at.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(at.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) })
}

/** Where a Game stands, in a few words. */
export function standing({ status, pausedAt }: HomeGame['now'], now = new Date()): string {
  switch (status) {
    case 'running': return 'Playing now'
    case 'paused': return pausedAt ? `Paused ${dayName(pausedAt, now)}` : 'Paused'
    case 'finished': return 'Adventure finished'
    default: return 'Not started yet'
  }
}

/** Your part in a Game. `character` is the name of the one you brought, when it is known. */
export function yourPart(g: HomeGame, character?: string): string {
  if (g.solo) return character ? `Playing alone as ${character}` : 'Playing alone'
  if (g.role === 'gm') return "You're the GM"
  return character ? `You play ${character}` : 'You play in it'
}

/** "Robin", "Robin and Sam", "Robin, Sam and 3 others". */
export function namesOf(people: Person[]): string {
  const names = people.map(personName)
  const shown = names.length > 3 ? [...names.slice(0, 2), `${names.length - 2} others`] : names
  return shown.length < 2 ? shown.join('') : `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}`
}

/** Who is there already. Empty when nobody is. */
export const atTheTable = (people: Person[]) =>
  people.length === 0 ? '' : `${namesOf(people)} ${people.length === 1 ? 'is' : 'are'} already at the table.`

/** The Mythos changed last, and the next ones after it. */
export function mythosFirst(mythoi: OwnMythosShelf[], others: number): { newest: OwnMythosShelf | null; next: OwnMythosShelf[] } {
  const [newest = null, ...rest] = [...mythoi].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  return { newest, next: rest.slice(0, others) }
}
