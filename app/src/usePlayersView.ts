// What a player at this table is sent (VTTER-233), for the GM to check. The API builds it through the same filters as any
// player's, as for one with no character here. Read again after every change to the table; null while it isn't asked for.
import { useEffect, useState } from 'react'
import { gamesApi } from './api/client.ts'
import type { Game, LiveView } from './api/types.ts'
import type { LiveTable } from './useLiveTable.ts'

export function usePlayersView(gameId: string, table: LiveTable, on: boolean): LiveTable {
  const [live, setLive] = useState<LiveView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const rev = table.live?.rev
  // Put away when it is closed, so opening it again never shows an old one first.
  if (!on && (live || error)) { setLive(null); setError(null) }
  useEffect(() => {
    if (!on) return
    let here = true
    gamesApi.live(gameId, true).then(
      view => { if (here) { setLive(view); setError(null) } },
      (e: Error) => { if (here) setError(e.message) },
    )
    return () => { here = false }
  }, [gameId, on, rev])
  // Only for looking at: nothing here changes the table.
  return { ...table, live, error, busy: true, change: () => Promise.resolve(false), end: () => Promise.resolve(null), step: () => Promise.resolve(false) }
}

/** The Game as a player is sent it: nothing of the adventure but its summary, and no character of their own. */
export const asPlayerSees = (game: Game): Game =>
  ({ ...game, role: 'player', adventureContent: null, members: game.members.map(m => ({ ...m, mine: false })) })
