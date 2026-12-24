// One friend, open on the Friends page (VTTER-342): where they are, the way to a table you share, what they shared with
// you, and your chat (Chat.tsx).
import { useCallback, useRef, useState } from 'react'
import { friendsApi } from './api/client.ts'
import type { ChatMessage, Friend, Person } from './api/types.ts'
import { ChatView } from './Chat.tsx'
import { personColour, personName, sharedThings } from './engine/friends.ts'
import { initials } from './engine/pieces.ts'
import { presenceText } from './engine/presence.ts'
import Link from './Link.tsx'
import PresenceDot from './PresenceDot.tsx'
import { LoadState } from './Shell.tsx'
import { useDismiss } from './useDismiss.ts'
import { useLoad } from './useLoad.ts'

/** A friend's initials on their colour, with the dot that says whether they are here. */
export function FriendFace({ friend: f }: { friend: Friend }) {
  return (
    <span className="friend-face">
      <span aria-hidden="true" style={{ background: personColour(f) }}>{initials(personName(f))}</span>
      <PresenceDot online={!!f.online} />
    </span>
  )
}

/** How many shared things show before "See all". */
const FEW = 4

function Shared({ person }: { person: Person }) {
  const id = person.playerId
  const [all, setAll] = useState(false)
  const shared = useLoad(async () => sharedThings(...await Promise.all([friendsApi.mythosList(id), friendsApi.sagas(id), friendsApi.adventures(id)])), [id])
  if (shared.state.status !== 'ready') return <div className="friend-shared"><LoadState state={shared.state} reload={shared.reload} what="what they shared" /></div>
  const things = shared.state.data
  if (things.length === 0) return <div className="friend-shared"><p className="muted">{personName(person)} hasn't shared anything with friends yet.</p></div>
  return (
    <section className="friend-shared" aria-labelledby="shared-title">
      <h3 id="shared-title" className="muted">Shared with you</h3>
      <ul>
        {(all ? things : things.slice(0, FEW)).map(t => (
          <li key={`${t.kind}-${t.id}`}>
            <Link to={{ name: t.route, playerId: id, id: t.id }}><small>{t.kind}</small> <b>{t.title}</b> <span className="muted">{t.about}</span></Link>
          </li>
        ))}
      </ul>
      {things.length > FEW && <button type="button" className="link-btn" aria-expanded={all} onClick={() => setAll(a => !a)}>{all ? 'Show fewer' : `See all ${things.length}`}</button>}
    </section>
  )
}

function More({ person, busy, onRemove }: { person: Person; busy: boolean; onRemove: () => void }) {
  const [open, setOpen] = useState(false)
  const wrap = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const onKeyDown = useDismiss(wrap, open, () => { setOpen(false); if (wrap.current?.contains(document.activeElement)) button.current?.focus() })
  return (
    <div className="menu-wrap" ref={wrap} onKeyDown={onKeyDown}>
      <button ref={button} type="button" className="friend-more" aria-label={`More for ${personName(person)}`} aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <svg width="22" height="22" viewBox="0 0 22 22" fill="currentColor" aria-hidden="true"><circle cx="4" cy="11" r="2" /><circle cx="11" cy="11" r="2" /><circle cx="18" cy="11" r="2" /></svg>
      </button>
      {open && (
        <div className="menu">
          <p className="muted">Player ID {person.playerId}</p>
          <button type="button" disabled={busy} onClick={() => { setOpen(false); onRemove() }}>Remove from friends</button>
        </div>
      )}
    </div>
  )
}

export default function FriendChat({ friend: f, narrow, busy, drafts, onNewest, onRemove }: {
  friend: Friend; narrow: boolean; busy: boolean; drafts: Map<string, string>
  onNewest: (playerId: string, m: ChatMessage) => void; onRemove: () => void
}) {
  const name = personName(f)
  // On a phone the chat is its own page, so the name is that page's title.
  const Title = narrow ? 'h1' : 'h2'
  const newest = useCallback((m: ChatMessage) => onNewest(f.playerId, m), [f.playerId, onNewest])
  return (
    <section className={narrow ? 'friend-chat narrow' : 'friend-chat'} aria-labelledby="friend-chat-title">
      <header>
        {narrow && (
          <Link to="/friends" className="friend-back" aria-label="All friends">
            <svg width="22" height="22" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 3L5 8l5 5" /></svg>
          </Link>
        )}
        <FriendFace friend={f} />
        <div className="friend-words">
          <Title id="friend-chat-title">{name}</Title>
          <span className={f.online ? 'friend-online' : 'muted'}>{presenceText(f)}</span>
        </div>
        {f.online && f.game && <Link to={{ name: 'game', id: f.game.id }} className="account-btn primary">Go to the table</Link>}
        <More person={f} busy={busy} onRemove={onRemove} />
      </header>
      <Shared person={f} />
      {/* Not on a phone, where it would open the keyboard over the chat. */}
      <ChatView person={f} drafts={drafts} onNewest={newest} focus={!narrow} />
    </section>
  )
}
