// The log at a Game's table (VTTER-88): members' messages and what happened, in one list. It is read again whenever the
// live table says there is something new. Text is only ever rendered as text.
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { gamesApi } from './api/client.ts'
import type { LogEntry } from './api/types.ts'
import { canSend, charsLeft, CHAT_LIMITS } from './engine/chat.ts'
import RollCardBody from './RollCardBody.tsx'
import { EMPTY_LOG, withEntry, withNewest, withOlder } from './engine/tableLog.ts'

const messageOf = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.')
/** Show the character counter only when the limit is getting close. */
const COUNTER_FROM = 100

const when = (iso: string) =>
  new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

interface Props {
  gameId: string
  isGm: boolean
  /** Goes up when the log may have changed (see useLiveTable). */
  tick: number
  /** False while the log is mounted but not on screen. */
  open?: boolean
  /** Told whether someone else's message came in while the log was closed. */
  onUnread?: (unread: boolean) => void
}

export default function TableLog({ gameId, isGm, tick, open = true, onUnread }: Props) {
  const [log, setLog] = useState(EMPTY_LOG)
  const [loaded, setLoaded] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const list = useRef<HTMLDivElement>(null)
  const stickToBottom = useRef(true)

  useEffect(() => {
    let live = true
    gamesApi.log(gameId).then(
      page => {
        if (!live) return
        setLog(current => withNewest(current, page))
        setLoaded(true)
        setLoadError(null)
      },
      e => { if (live) setLoadError(messageOf(e)) },
    )
    return () => { live = false }
  }, [gameId, tick])

  // New entries scroll into view when you were already at the bottom.
  useLayoutEffect(() => {
    const el = list.current
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight
  }, [log, open])

  // The newest message from someone else. What was there on the first read counts as seen.
  const newest = log.entries.findLast(e => e.type === 'message' && !e.mine)?.id ?? ''
  const seen = useRef<string | null>(null)
  useEffect(() => {
    if (!loaded) return
    if (open || seen.current === null) seen.current = newest
    onUnread?.(newest > seen.current)
  }, [loaded, newest, open, onUnread])

  function onScroll() {
    const el = list.current
    if (el) stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
  }

  async function run(work: () => Promise<void>) {
    setError(null)
    try {
      await work()
    } catch (e) {
      setError(messageOf(e))
    }
  }

  const loadOlder = () => run(async () => {
    const page = await gamesApi.log(gameId, log.entries[0]?.id)
    stickToBottom.current = false
    setLog(current => withOlder(current, page))
  })

  const setHidden = (entry: LogEntry, hidden: boolean) => run(async () => {
    const changed = await gamesApi.setHidden(gameId, entry.id, hidden)
    setLog(current => withEntry(current, changed))
  })

  async function send(e?: FormEvent) {
    e?.preventDefault()
    if (!canSend(draft) || sending) return
    setSending(true)
    // The draft stays if this fails, so nothing you typed is lost.
    await run(async () => {
      const sent = await gamesApi.say(gameId, draft.trim())
      stickToBottom.current = true
      setLog(current => withEntry(current, sent))
      setDraft('')
    })
    setSending(false)
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      void send()
    }
  }

  const left = charsLeft(draft)
  return (
    <section className="panel chat" aria-labelledby="log-title">
      <h2 id="log-title">Table log</h2>
      <div className="chat-log" ref={list} role="log" aria-live="polite" onScroll={onScroll}>
        {log.hasOlder && <button type="button" className="link-btn" onClick={() => void loadOlder()}>Show older entries</button>}
        {loaded && log.entries.length === 0 && <p className="muted">Nothing yet. Say hello to the table.</p>}
        <ul className="chat-messages">
          {log.entries.map(m => (
            <li
              key={m.id}
              className={`chat-msg ${m.type === 'event' ? 'event' : m.roll ? 'roll-card' : m.mine ? 'mine' : 'theirs'}${m.hidden ? ' hidden-msg' : ''}`}
            >
              {m.type === 'message' && <span className="chat-who">{m.mine ? 'You' : m.author}</span>}
              {m.roll ? <RollCardBody roll={m.roll} /> : <p className="chat-text">{m.hidden && !m.text ? 'Hidden by the Game Master' : m.text}</p>}
              {m.gmOnly && <span className="muted">Only you see this </span>}
              <time dateTime={m.createdAt}>{when(m.createdAt)}</time>
              {isGm && m.type === 'message' && (
                <span>
                  {m.hidden && <span className="muted">Hidden from players </span>}
                  <button type="button" className="link-btn" onClick={() => void setHidden(m, !m.hidden)}>
                    {m.hidden ? 'Show' : 'Hide'}
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
      </div>
      {loadError && <p className="notice" role="status">Can't read the table log. {loadError}</p>}
      <form className="chat-form" onSubmit={e => void send(e)}>
        <textarea
          value={draft} rows={2} placeholder="Message the table" aria-label="Message to the table"
          maxLength={CHAT_LIMITS.maxLength * 2} onChange={e => setDraft(e.target.value)} onKeyDown={onKeyDown}
        />
        <button type="submit" className="account-btn primary" disabled={sending || !canSend(draft)}>Send</button>
      </form>
      <p className="chat-foot muted">
        Enter sends, Shift+Enter adds a line.
        {left <= COUNTER_FROM && (
          <span className={left < 0 ? 'chat-over' : undefined}> {left < 0 ? `${-left} characters too many` : `${left} characters left`}.</span>
        )}
      </p>
      {error && <p className="notice error" role="alert">{error}</p>}
    </section>
  )
}
