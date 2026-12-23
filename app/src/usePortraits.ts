// The portraits of the NPCs and foes this member can see at the table (VTTER-224, docs/adr/0022-npc-and-foe-portraits.md). The
// API decides who that is and hands out links that work for a few minutes; the page reads them again when who is in view
// changes, or when a link it already has stops working.
import { useCallback, useEffect, useRef, useState } from 'react'
import { gamesApi } from './api/client.ts'
import type { LiveView, TablePortraits } from './api/types.ts'
import { inView } from './engine/live.ts'

export interface Portraits extends Omit<TablePortraits, 'expiresIn'> {
  /** An image didn't load: its link may have run out, so ask for new ones. Not more than once a minute. */
  stale(): void
}

const NOBODY = { pieces: {}, fighters: {}, people: {} }
export const NO_PORTRAITS: Portraits = { ...NOBODY, stale: () => {} }
const RETRY_MS = 60_000

export function usePortraits(gameId: string, live: LiveView | null, asPlayer = false): Portraits {
  const [found, setFound] = useState<Omit<TablePortraits, 'expiresIn'>>(NOBODY)
  const [attempt, setAttempt] = useState(0)
  const readAt = useRef(0)
  const who = live ? inView(live) : ''

  useEffect(() => {
    if (!who) return
    let on = true
    readAt.current = Date.now()
    // A table is playable without its portraits, so a failure only leaves the initials.
    gamesApi.portraits(gameId, asPlayer).then(p => { if (on) setFound(p) }, () => {})
    return () => { on = false }
  }, [gameId, who, attempt, asPlayer])

  const stale = useCallback(() => {
    if (Date.now() - readAt.current < RETRY_MS) return
    readAt.current = Date.now()
    setAttempt(n => n + 1)
  }, [])
  return { ...found, stale }
}
