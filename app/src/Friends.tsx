// Your friends and your chats with them, on one page (VTTER-73, VTTER-342). On a wide screen the list stays beside the open
// chat; on a phone the list comes first and a friend opens their chat. A friendship is mutual: it starts as a request the
// other player accepts.
import { useCallback, useEffect, useState } from 'react'
import AddFriend from './AddFriend.tsx'
import { friendsApi } from './api/client.ts'
import type { ChatMessage, Friend, FriendLists, Person } from './api/types.ts'
import type { Auth } from './auth/useAuth.ts'
import { lastLine, withSeen } from './engine/chat.ts'
import { personName } from './engine/friends.ts'
import { HEARTBEAT_MS, onlineFirst, presenceText } from './engine/presence.ts'
import FriendChat, { FriendFace } from './FriendChat.tsx'
import Section, { Face } from './home/Section.tsx'
import Link from './Link.tsx'
import { navigate } from './nav.ts'
import Shell, { LoadState } from './Shell.tsx'
import { useLoad } from './useLoad.ts'
import { useMedia } from './useMedia.ts'

/** Below this the list and the chat are two screens. Keep it in step with the same width in index.css. */
const NARROW = '(max-width: 800px)'

function FriendRow({ friend: f, open }: { friend: Friend; open: boolean }) {
  const waiting = f.unread ? f.unreadCount ?? 1 : 0
  return (
    <li>
      <Link to={{ name: 'chat', playerId: f.playerId }} className="friend-row" aria-current={open ? 'true' : undefined}>
        <FriendFace friend={f} />
        <span className="friend-words">
          <b>{personName(f)}</b>
          <span className={f.online ? 'friend-online' : 'muted'}>{presenceText(f)}</span>
          <span className={waiting ? 'friend-last new' : 'friend-last'}>{lastLine(f)}</span>
        </span>
        {waiting > 0 && <span className="friend-count" role="img" aria-label={waiting === 1 ? '1 new message' : `${waiting} new messages`}>{waiting > 99 ? '99+' : waiting}</span>}
      </Link>
    </li>
  )
}

/** The whole screen, given the lists, so a test can render it without the network. `playerId` is whose chat is open. */
export function FriendsView({ lists, onChange, playerId }: { lists: FriendLists; onChange: (l: FriendLists) => void; playerId?: string }) {
  const narrow = useMedia(NARROW)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // The newest message seen in each chat opened here, so its row is right before the list is read again.
  const [seen, setSeen] = useState<Record<string, ChatMessage>>({})
  // What you typed in each chat and haven't sent. A Map that is only written to, so it never draws anything again.
  const [drafts] = useState(() => new Map<string, string>())
  const onNewest = useCallback((id: string, m: ChatMessage) => setSeen(s => ({ ...s, [id]: m })), [])

  async function run(work: () => Promise<void>): Promise<boolean> {
    setBusy(true)
    setError(null)
    try {
      await work()
      return true
    } catch (e) {
      setError((e as Error).message)
      return false
    } finally {
      setBusy(false)
    }
  }

  const ask = (id: string) => run(async () => onChange(await friendsApi.request(id)))
  const drop = (id: string) => run(async () => {
    await friendsApi.remove(id)
    onChange(await friendsApi.list())
  })
  async function unfriend(p: Person) {
    if (!window.confirm(`Remove ${personName(p)} from your friends? They stop seeing what you share with friends, and you can't write to each other.`)) return
    if (await drop(p.playerId)) navigate('/friends', { replace: true })
  }

  const friends = onlineFirst(lists.friends.map(f => withSeen(f, seen[f.playerId])))
  const open = friends.find(f => f.playerId === playerId)
  const problem = error && <p className="notice error" role="alert">{error}</p>
  const chat = open
    ? <FriendChat key={open.playerId} friend={open} narrow={narrow} busy={busy} drafts={drafts} onNewest={onNewest} onRemove={() => void unfriend(open)} />
    : playerId && <p className="notice error" role="alert">{playerId} is not one of your friends. <Link to="/friends">Back to friends</Link></p>

  if (narrow && playerId) return <div className="friends">{problem}{chat}</div>

  return (
    <div className="friends">
      <h1>Friends</h1>
      {problem}
      <div className="friends-columns">
        <div className="friends-side">
          {lists.incoming.length > 0 && (
            <section aria-label="Requests for you">
              <ul className="friend-asks">
                {lists.incoming.map(p => (
                  <li key={p.playerId} className="panel">
                    <p><b>{personName(p)}</b> wants to be friends{p.displayName && <span className="muted"> · {p.playerId}</span>}</p>
                    <div className="form-actions">
                      <button type="button" className="account-btn primary" disabled={busy} aria-label={`Accept ${personName(p)}`} onClick={() => void ask(p.playerId)}>Accept</button>
                      <button type="button" className="account-btn" disabled={busy} aria-label={`Decline ${personName(p)}`} onClick={() => void drop(p.playerId)}>Decline</button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section aria-label="Your friends">
            {friends.length === 0
              ? <p className="muted">No friends yet. Add one below, or give them your player ID.</p>
              : <ul className="friend-list">{friends.map(f => <FriendRow key={f.playerId} friend={f} open={f === open} />)}</ul>}
          </section>

          {lists.outgoing.length > 0 && (
            <section className="friends-part" aria-labelledby="outgoing-title">
              <h2 id="outgoing-title">Waiting for an answer</h2>
              <ul className="friend-waiting">
                {lists.outgoing.map(p => (
                  <li key={p.playerId}>
                    <span><b>{personName(p)}</b>{p.displayName && <span className="muted"> {p.playerId}</span>}</span>
                    <button type="button" className="account-btn" disabled={busy} aria-label={`Cancel request to ${personName(p)}`} onClick={() => void drop(p.playerId)}>Cancel</button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <AddFriend lists={lists} busy={busy} onAsk={ask} />
        </div>

        {!narrow && (chat || (
          <div className="friend-chat empty">
            <p className="muted">{friends.length ? 'Pick a friend to read your chat.' : 'Your chats with friends show here.'}</p>
          </div>
        ))}
      </div>
    </div>
  )
}

/**
 * Re-reads the friends list every heartbeat while the tab is visible, so the dots stay honest. `onList` gets
 * each fresh list. A failed read keeps the last list on screen and the next tick tries again.
 */
function useFriendsRefresh(enabled: boolean, onList: (l: FriendLists) => void) {
  useEffect(() => {
    if (!enabled) return
    let live = true
    const timer = setInterval(() => {
      if (document.visibilityState === 'hidden') return
      Promise.resolve().then(() => friendsApi.list()).then(l => { if (live) onList(l) }, () => {})
    }, HEARTBEAT_MS)
    return () => { live = false; clearInterval(timer) }
    // oxlint-disable-next-line react/exhaustive-deps
  }, [enabled])
}

/** Home: friends who are online right now, with a way in. Hidden when nobody is, so it never adds empty noise. */
export function FriendsOnline() {
  const [online, setOnline] = useState<Friend[]>([])
  const keep = (l: FriendLists) => setOnline(onlineFirst(l.friends).filter(f => f.online))
  useEffect(() => {
    let live = true
    Promise.resolve().then(() => friendsApi.list()).then(l => { if (live) keep(l) }, () => {})
    return () => { live = false }
    // oxlint-disable-next-line react/exhaustive-deps
  }, [])
  useFriendsRefresh(true, keep)
  if (online.length === 0) return null
  return (
    <Section small id="online-title" title="Friends online" links={<Link to="/friends">All friends</Link>}>
      <ul className="home-rows">
        {online.map(f => (
          <li key={f.playerId}>
            <Face name={personName(f)} />
            <div className="home-row-words">
              <b>{personName(f)}</b>
              {f.game ? <Link to={{ name: 'game', id: f.game.id }} className="home-where">{presenceText(f)}</Link> : <span className="muted">{presenceText(f)}</span>}
            </div>
            <Link to={{ name: 'chat', playerId: f.playerId }} className="account-btn" aria-label={`Chat with ${personName(f)}`}>Chat</Link>
          </li>
        ))}
      </ul>
    </Section>
  )
}

export default function Friends({ auth, playerId }: { auth: Auth; playerId?: string }) {
  const lists = useLoad(friendsApi.list)
  useFriendsRefresh(lists.state.status === 'ready', lists.set)
  return (
    <Shell auth={auth} wide>
      {lists.state.status !== 'ready'
        ? <div className="friends"><h1>Friends</h1><LoadState state={lists.state} reload={lists.reload} what="your friends" /></div>
        : <FriendsView lists={lists.state.data} onChange={lists.set} playerId={playerId} />}
    </Shell>
  )
}
