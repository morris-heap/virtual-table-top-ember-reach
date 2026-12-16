// The live shared table on a Game page (VTTER-87, docs/adr/0017-live-shared-table.md). Reads the Game's live state over
// REST and keeps a socket open so a change anyone makes shows here within a second. The socket only says "something
// changed": the page then reads its own view again, so everything it shows comes through the API's checks.
//
// Without a socket (the local dev server, or while reconnecting) the page re-reads every heartbeat, so it still catches up.
import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, gamesApi } from './api/client.ts'
import type { LiveChange, LiveView } from './api/types.ts'
import { HEARTBEAT_MS } from './engine/presence.ts'
import { PING_MS, reconnectDelay, socketAction, socketAddress } from './engine/live.ts'

export interface LiveTable {
  live: LiveView | null
  error: string | null
  /** True while the socket is open, so changes arrive at once rather than at the next heartbeat. */
  connected: boolean
  busy: boolean
  change(change: LiveChange): Promise<void>
}

/** `onRoster` runs when the Game itself changed (someone joined, left or picked a hero), so the page reloads it. */
export function useLiveTable(gameId: string, onRoster: () => void): LiveTable {
  const [live, setLive] = useState<LiveView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [connected, setConnected] = useState(false)
  const [busy, setBusy] = useState(false)
  const rev = useRef<number | null>(null)
  const roster = useRef(onRoster)
  useEffect(() => { roster.current = onRoster })

  const show = useCallback((view: LiveView) => {
    // Never step backwards: a slow read can land after a newer change.
    if (rev.current !== null && view.rev < rev.current) return
    rev.current = view.rev
    setLive(view)
  }, [])

  const refresh = useCallback(async () => {
    try {
      show(await gamesApi.live(gameId))
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [gameId, show])

  useEffect(() => {
    let stopped = false
    let socket: WebSocket | null = null
    let retry: ReturnType<typeof setTimeout> | undefined
    let ping: ReturnType<typeof setInterval> | undefined
    let attempt = 0
    // No socket here at all (the API says live updates aren't set up): stop trying and rely on the heartbeat read.
    let unavailable = false

    async function open() {
      if (stopped || unavailable || socket || document.visibilityState === 'hidden') return
      let ticket: { ticket: string; url: string }
      try {
        ticket = await gamesApi.liveTicket(gameId)
      } catch (e) {
        if (e instanceof ApiError && e.status === 503) unavailable = true
        else schedule()
        return
      }
      if (stopped) return
      const ws = new WebSocket(socketAddress(ticket.url, ticket.ticket))
      socket = ws
      ws.onopen = () => {
        attempt = 0
        setConnected(true)
        // Anything that changed while the socket was closed.
        void refresh()
        ping = setInterval(() => { if (ws.readyState === WebSocket.OPEN) ws.send('ping') }, PING_MS)
      }
      ws.onmessage = event => {
        const action = socketAction(event.data, rev.current)
        if (action === 'fetch-live') void refresh()
        if (action === 'reload-game') { roster.current(); void refresh() }
      }
      ws.onclose = () => {
        if (socket === ws) socket = null
        clearInterval(ping)
        setConnected(false)
        schedule()
      }
    }

    function schedule() {
      if (stopped || unavailable) return
      clearTimeout(retry)
      retry = setTimeout(() => void open(), reconnectDelay(attempt++))
    }

    // Open the socket at once, alongside the first read, rather than after it.
    async function start() {
      await Promise.all([refresh(), open()])
    }
    void start()
    // The fallback: while there is no socket, re-read every heartbeat.
    const poll = setInterval(() => { if (!socket && document.visibilityState === 'visible') void refresh() }, HEARTBEAT_MS)
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      void refresh()
      attempt = 0
      void open()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      stopped = true
      clearTimeout(retry)
      clearInterval(ping)
      clearInterval(poll)
      document.removeEventListener('visibilitychange', onVisible)
      socket?.close()
    }
  }, [gameId, refresh])

  const change = useCallback(async (c: LiveChange) => {
    if (rev.current === null) return
    setBusy(true)
    try {
      show(await gamesApi.changeLive(gameId, rev.current, c))
      setError(null)
    } catch (e) {
      // Someone else changed it first: show the table as it is now, and let them try again on fresh numbers.
      if (e instanceof ApiError && e.status === 409) {
        await refresh()
        setError('Someone changed the table at the same moment. Here it is now; try again if you still need to.')
      } else {
        setError((e as Error).message)
      }
    } finally {
      setBusy(false)
    }
  }, [gameId, refresh, show])

  return { live, error, connected, busy, change }
}
