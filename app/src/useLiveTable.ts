// The live shared table on a Game page (VTTER-87, docs/adr/0017-live-shared-table.md). Reads the Game's live state over
// REST and keeps a socket open so a change anyone makes shows here within a second. The socket only says "something
// changed": the page then reads its own view again, so everything it shows comes through the API's checks.
//
// Without a socket (the local dev server, or while reconnecting) the page re-reads every heartbeat, so it still catches up.
import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, gamesApi } from './api/client.ts'
import type { AdventureRef, EndResult, LiveChange, LiveView, TableStep } from './api/types.ts'
import { HEARTBEAT_MS } from './engine/presence.ts'
import { PING_MS, reconnectDelay, socketAction, socketAddress, withChanges } from './engine/live.ts'

export interface LiveTable {
  live: LiveView | null
  error: string | null
  /** True while the socket is open, so changes arrive at once rather than at the next heartbeat. */
  connected: boolean
  /** True while this page's changes are still on their way. They already show; the controls stay usable. */
  busy: boolean
  /** Goes up whenever the table log may have something new, so it is read again (VTTER-88). */
  logTick: number
  /** Says whether the API took it. */
  change(change: LiveChange): Promise<boolean>
  /** GM only: end the adventure and write each character back (VTTER-229). Null when it was refused; `error` says why. */
  end(): Promise<EndResult | null>
  /** GM only: start the adventure, end or start a session, or choose the next adventure (VTTER-230). Says whether the API took it. */
  step(step: TableStep, adventure?: AdventureRef): Promise<boolean>
}

/** Throws of dice go again when someone else changed the table first: they name no value that could be out of date. So does a
 * check's change, which names its check and is refused if that was already done, and taking a rest, which names its rest, and how your own
 * dice roll, which nobody else sets. */
const again = (c: LiveChange) => 'dice' in c || 'rolling' in c || ('check' in c && c.check.do !== 'call') || ('rest' in c && c.rest.do !== 'offer' && c.rest.do !== 'close') || ('fight' in c && (c.fight.do === 'throw' || c.fight.do === 'roll'))
const TRIES = 4

/** `onRoster` runs when the Game itself changed (someone joined, left or picked a character), so the page reloads it. */
export function useLiveTable(gameId: string, onRoster: () => void): LiveTable {
  const [live, setLive] = useState<LiveView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [connected, setConnected] = useState(false)
  const [busy, setBusy] = useState(false)
  const [logTick, setLogTick] = useState(0)
  const rev = useRef<number | null>(null)
  const roster = useRef(onRoster)
  useEffect(() => { roster.current = onRoster })
  // The last table the API sent, and this page's changes it hasn't confirmed yet (the first one is on its way). The page
  // shows the one with the others applied, so a click shows at once rather than after the round trip.
  const base = useRef<LiveView | null>(null)
  const pending = useRef<LiveChange[]>([])
  const sending = useRef<Promise<void> | null>(null)
  const refused = useRef(new WeakSet<LiveChange>())

  const render = useCallback(() => {
    setLive(base.current && withChanges(base.current, pending.current))
  }, [])

  const show = useCallback((view: LiveView) => {
    // Never step backwards: a slow read can land after a newer change.
    if (rev.current !== null && view.rev < rev.current) return render()
    rev.current = view.rev
    base.current = view
    render()
  }, [render])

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
        setLogTick(n => n + 1)
        ping = setInterval(() => { if (ws.readyState === WebSocket.OPEN) ws.send('ping') }, PING_MS)
      }
      ws.onmessage = event => {
        const action = socketAction(event.data, rev.current)
        if (action === 'fetch-live') void refresh()
        if (action === 'fetch-log') setLogTick(n => n + 1)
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
    const poll = setInterval(() => {
      if (socket || document.visibilityState !== 'visible') return
      void refresh()
      setLogTick(n => n + 1)
    }, HEARTBEAT_MS)
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      void refresh()
      setLogTick(n => n + 1)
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

  // Sends the waiting changes one at a time, each from the number the last one came back with, so quick clicks never
  // race each other into a 409.
  const send = useCallback(async () => {
    setBusy(true)
    let tries = 0
    try {
      while (pending.current.length > 0 && rev.current !== null) {
        try {
          const sent = pending.current[0]
          const answer = await gamesApi.changeLive(gameId, rev.current, sent)
          // Confirmed first, then shown: applying it again would hide what only the API could add, such as a scene's image.
          pending.current = pending.current.slice(1)
          show(answer)
          // Your own throw is in the log by now: read it without waiting to be told, which needs the socket.
          if ('dice' in sent || 'check' in sent || 'rest' in sent || 'undo' in sent) setLogTick(n => n + 1)
          tries = 0
          setError(null)
        } catch (e) {
          if (e instanceof ApiError && e.status === 409 && again(pending.current[0]) && ++tries < TRIES) {
            await refresh()
            continue
          }
          // Refused: drop what this page hasn't saved and show the table as the API holds it.
          for (const c of pending.current) refused.current.add(c)
          pending.current = []
          if (e instanceof ApiError && e.status === 409) {
            // Someone else changed it first: let them try again on fresh numbers.
            await refresh()
            setError('Someone changed the table at the same moment. Here it is now; try again if you still need to.')
          } else {
            render()
            setError((e as Error).message)
          }
        }
      }
    } finally {
      sending.current = null
      setBusy(false)
    }
  }, [gameId, refresh, render, show])

  const change = useCallback((c: LiveChange) => {
    if (rev.current === null) return Promise.resolve(false)
    pending.current = [...pending.current, c]
    render()
    sending.current ??= send()
    return sending.current.then(() => !refused.current.has(c))
  }, [render, send])

  /** A step of the adventure, sent from the newest number. Null when it was refused. */
  const take = useCallback(async <T,>(ask: (rev: number) => Promise<T>, viewOf: (answer: T) => LiveView, retry: string): Promise<T | null> => {
    // Wait for this page's own changes first, so it is sent from the number they came back with.
    if (sending.current) await sending.current
    if (rev.current === null) return null
    setBusy(true)
    try {
      const answer = await ask(rev.current)
      show(viewOf(answer))
      setError(null)
      // It is in the log by now: read it without waiting to be told, which needs the socket.
      setLogTick(n => n + 1)
      return answer
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        await refresh()
        setError(`Someone changed the table at the same moment. Here it is now; ${retry} if you still mean to.`)
      } else {
        setError((e as Error).message)
      }
      return null
    } finally {
      setBusy(false)
    }
  }, [refresh, show])

  const end = useCallback(() => take(n => gamesApi.endAdventure(gameId, n), r => r.live, 'end the adventure again'), [gameId, take])

  const step = useCallback(async (which: TableStep, adventure?: AdventureRef) => {
    const took = await take(n => gamesApi.play(gameId, which, n, adventure), v => v, 'try again')
    // The Game names its adventure, so it is read again with it.
    if (took && which === 'next') roster.current()
    return took !== null
  }, [gameId, take])

  return { live, error, connected, busy, logTick, change, end, step }
}
