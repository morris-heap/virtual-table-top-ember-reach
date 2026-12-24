// Pure helpers for chatting with friends (VTTER-109). The API enforces every rule; these shape what the screen shows.
import chatData from '../../../data/chat.json'
import type { ChatMessage, Friend } from '../api/types.ts'

export const CHAT_LIMITS = chatData.limits
export const POLL_SECONDS = chatData.pollSeconds

/** Add messages to a thread, dropping any already there, oldest first. Ids start with an ISO time, so text order is time order. */
export function mergeMessages(existing: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const byId = new Map(existing.map(m => [m.id, m]))
  for (const m of incoming) byId.set(m.id, m)
  return [...byId.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

/** The cursor for "what is new since I last looked", or undefined for an empty thread. */
export function newestId(messages: ChatMessage[]): string | undefined {
  return messages.at(-1)?.id
}

/** Characters left in a draft, counted the way the API counts them (trimmed). Negative means too long. */
export function charsLeft(draft: string): number {
  return CHAT_LIMITS.maxLength - draft.trim().length
}

/** Whether a draft can be sent: something to say, and not too long. */
export function canSend(draft: string): boolean {
  return draft.trim() !== '' && charsLeft(draft) >= 0
}

/** How many friends have messages waiting. */
export function unreadCount(friends: Friend[]): number {
  return friends.filter(f => f.unread).length
}

/** The player IDs of friends with messages waiting, for comparing one poll with the next. */
export function unreadIds(friends: Friend[]): Set<string> {
  return new Set(friends.filter(f => f.unread).map(f => f.playerId))
}

/**
 * Friends whose chat just went from read to unread since the last poll, so each new arrival gets one toast.
 * `previous` is null on the first poll, when anything already waiting is old news. A chat that is open
 * is skipped, because its messages are on screen.
 */
export function newlyUnread(previous: ReadonlySet<string> | null, friends: Friend[], openChat?: string): Friend[] {
  if (previous === null) return []
  return friends.filter(f => f.unread && !previous.has(f.playerId) && f.playerId !== openChat)
}

/** Whether any message in the thread came from the friend, i.e. whether opening the thread has something to mark as read. */
export function hasFromThem(messages: ChatMessage[]): boolean {
  return messages.some(m => !m.mine)
}

/**
 * A friend's row once `newest` has been on screen, so opening a chat or writing in it changes the list at once instead of
 * at its next read. A list that already knows of a later message wins.
 */
export function withSeen(f: Friend, newest: ChatMessage | undefined): Friend {
  if (!newest || (f.last && f.last.createdAt > newest.createdAt)) return f
  return { ...f, last: newest, unread: false, unreadCount: 0 }
}

/** The line under a friend's name: the last message, and who wrote it when that was you. */
export function lastLine(f: Friend): string {
  if (!f.last) return 'No messages yet'
  return f.last.mine ? `You: ${f.last.text}` : f.last.text
}

const dayOf = (at: Date) => new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime()

/** The heading over a day's messages, in the reader's own time zone. */
export function dayLabel(iso: string, now: Date): string {
  const at = new Date(iso)
  const days = Math.round((dayOf(now) - dayOf(at)) / 86_400_000)
  if (days === 0) return 'Today'
  if (days === 1) return 'Yesterday'
  return at.toLocaleDateString([], { month: 'long', day: 'numeric', ...(at.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) })
}

/** Messages this close together from one person read as one, with one time under the last. */
const RUN_MS = 5 * 60_000

/** Which messages start a day and which end a run, so the thread shows each day and time once. */
export function threadRows(messages: ChatMessage[], now: Date): { message: ChatMessage; day: string | null; endsRun: boolean }[] {
  return messages.map((message, i) => {
    const before = messages[i - 1]
    const after = messages[i + 1]
    const day = dayLabel(message.createdAt, now)
    return {
      message,
      day: before && dayLabel(before.createdAt, now) === day ? null : day,
      endsRun: !after || after.mine !== message.mine || Date.parse(after.createdAt) - Date.parse(message.createdAt) > RUN_MS,
    }
  })
}
