// Pure helpers for the friends list (VTTER-73). The API enforces every rule; these only shape what the screens show.
import friendData from '../../../data/friends.json'
import profileData from '../../../data/profile.json'
import type { AdventureSummary, FriendLists, GameMember, MythosSummary, Person, SagaSummary } from '../api/types.ts'
import { levelRange } from './adventure.ts'
import { characterColour } from './pieces.ts'

export const FRIEND_LIMITS = friendData.limits
/** Searching by display name (VTTER-108): the result cap and per-minute allowance the API enforces. */
export const NAME_SEARCH = profileData.search
export const DISPLAY_NAME_MAX = profileData.displayNameMax

/** A person's name for a list: their display name, or their player ID if they haven't set one. */
export function personName(p: Person): string {
  return p.displayName || p.playerId
}

/** Friends the GM could still invite: everyone on the list who isn't already at the table. */
export function invitable(friends: Person[], members: GameMember[]): Person[] {
  const seated = new Set(members.map(m => m.playerId))
  return friends.filter(f => !seated.has(f.playerId))
}

/** What to send to the name search, or null if there is nothing to look for. Spaces fold on the API side too. */
export function searchName(typed: string): string | null {
  const name = typed.trim().replace(/\s+/g, ' ')
  return name === '' || name.length > DISPLAY_NAME_MAX ? null : name
}

export type FoundState = 'new' | 'friend' | 'requested' | 'asked-you'

/** Where a search result already stands with you, so the row says so instead of offering a second request. */
export function foundState(lists: FriendLists, playerId: string): FoundState {
  if (lists.friends.some(p => p.playerId === playerId)) return 'friend'
  if (lists.outgoing.some(p => p.playerId === playerId)) return 'requested'
  if (lists.incoming.some(p => p.playerId === playerId)) return 'asked-you'
  return 'new'
}

/** A friend's colour, always the same one, so two people with the same initials look different. */
export function personColour(p: Person): string {
  return characterColour([...p.playerId].reduce((sum, c) => sum * 31 + c.charCodeAt(0), 0) % 997)
}

/** One thing a friend shared with you: a Mythos, a Saga or an adventure. */
export interface SharedThing {
  kind: 'Mythos' | 'Saga' | 'Adventure'
  route: 'friendMythos' | 'friendSaga' | 'friendAdventure'
  id: string
  title: string
  about: string
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** Everything a friend shared, from the whole Mythos down to single adventures. */
export function sharedThings(mythoi: MythosSummary[], sagas: SagaSummary[], adventures: AdventureSummary[]): SharedThing[] {
  return [
    ...mythoi.map(m => ({ kind: 'Mythos', route: 'friendMythos', id: m.id, title: m.title, about: count(m.entryCount, 'entry', 'entries') }) as const),
    ...sagas.map(s => ({ kind: 'Saga', route: 'friendSaga', id: s.id, title: s.title, about: count(s.adventureCount, 'adventure') }) as const),
    ...adventures.map(a => ({ kind: 'Adventure', route: 'friendAdventure', id: a.id, title: a.title, about: levelRange(a) }) as const),
  ]
}
