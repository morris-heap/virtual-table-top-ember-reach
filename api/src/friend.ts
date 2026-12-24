// Friends (VTTER-73, docs/adr/0009-friends.md). A friendship is mutual and starts as a request that the
// other player accepts. Each side holds its own item, so each player's view is one Query on their partition.
import friendData from '../../data/friends.json'
import { toPreview, unreadMessages, type ChatMessageRecord, type ChatPreview } from './chat.ts'

export const FRIEND_LIMITS = friendData.limits

export type FriendStatus = 'incoming' | 'outgoing' | 'accepted'

/**
 * One side of a friendship, as the store holds it. `userId` is the OTHER player's Cognito id: it stays
 * inside the API and is turned into a player ID and display name before anything leaves (never returned).
 */
export interface FriendEdge {
  userId: string
  status: FriendStatus
  /** Chat markers (VTTER-109): when a message last reached me, and when I last opened the thread. ISO times. */
  lastMessageAt?: string
  lastReadAt?: string
  /** How many messages have reached me since I last opened the thread (VTTER-342). */
  unreadCount?: number
  /** The thread's newest message, '' for a thread known to be empty. Absent until a list first looks. */
  lastMessageId?: string
}

/** What a player may see of someone else: the public player ID and display name, never a Cognito id. */
export interface FriendIdentity {
  playerId: string
  displayName: string
}

/** Where an online friend is, as much as the viewer may know: a Game is named only if the viewer is at that table too. */
export interface FriendPresence {
  game: { id: string; name: string } | null
}

/** A friend row also says how many messages you haven't opened, the last one in the chat (VTTER-342), and whether they are online (VTTER-73). */
export interface FriendRow extends FriendIdentity {
  unread: boolean
  unreadCount: number
  last: ChatPreview | null
  online: boolean
  game: { id: string; name: string } | null
}

export interface FriendLists {
  friends: FriendRow[]
  incoming: FriendIdentity[]
  outgoing: FriendIdentity[]
}

const byName = (a: FriendIdentity, b: FriendIdentity) =>
  (a.displayName || a.playerId).localeCompare(b.displayName || b.playerId) || a.playerId.localeCompare(b.playerId)

/**
 * Group edges by status. An edge whose profile can't be read is dropped rather than shown as a blank row.
 * Built field by field on purpose, so a Cognito id can't ride along. `me` tells whose the last messages are.
 */
export function toFriendLists(
  me: string, edges: FriendEdge[], who: Record<string, FriendIdentity>,
  presence: Record<string, FriendPresence> = {}, latest: Record<string, ChatMessageRecord> = {},
): FriendLists {
  const pick = (status: FriendStatus) => edges
    .filter(e => e.status === status && who[e.userId])
    .map((e): FriendRow => {
      const waiting = unreadMessages(e)
      const last = latest[e.userId]
      return {
        playerId: who[e.userId].playerId, displayName: who[e.userId].displayName,
        unread: waiting > 0, unreadCount: waiting, last: last ? toPreview(last, me) : null,
        online: !!presence[e.userId], game: presence[e.userId]?.game ?? null,
      }
    })
    .sort(byName)
  const plain = ({ playerId, displayName }: FriendRow): FriendIdentity => ({ playerId, displayName })
  return { friends: pick('accepted'), incoming: pick('incoming').map(plain), outgoing: pick('outgoing').map(plain) }
}
