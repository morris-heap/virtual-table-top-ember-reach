// Pure helpers for a Game's table log (VTTER-88). The API decides what each member sees; these keep the list on screen.
import type { LogEntry, LogPage } from '../api/types.ts'

export interface LogState { entries: LogEntry[]; hasOlder: boolean }

export const EMPTY_LOG: LogState = { entries: [], hasOlder: false }

const byId = (a: LogEntry, b: LogEntry) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

function merge(existing: LogEntry[], incoming: LogEntry[]): LogEntry[] {
  const all = new Map(existing.map(e => [e.id, e]))
  for (const e of incoming) all.set(e.id, e)
  return [...all.values()].sort(byId)
}

/**
 * The newest page, read again. It replaces what it repeats, so a hidden message changes on screen. If so much arrived that
 * it no longer meets what is shown, start from it, or there would be a hole in the middle.
 */
export function withNewest(state: LogState, page: LogPage): LogState {
  const known = new Set(state.entries.map(e => e.id))
  const meets = page.entries.some(e => known.has(e.id))
  if (!state.entries.length || (!meets && page.hasMore)) return { entries: [...page.entries], hasOlder: page.hasMore }
  return { entries: merge(state.entries, page.entries), hasOlder: state.hasOlder }
}

/** A page from before the oldest entry shown. */
export function withOlder(state: LogState, page: LogPage): LogState {
  return { entries: merge(state.entries, page.entries), hasOlder: page.hasMore }
}

/** One entry the API just returned: a message sent, hidden or shown. */
export function withEntry(state: LogState, entry: LogEntry): LogState {
  return { ...state, entries: merge(state.entries, [entry]) }
}
