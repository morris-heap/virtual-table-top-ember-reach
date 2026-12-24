// Adding a friend, from one box that takes a player ID or a whole display name (VTTER-342), beside your own player ID.
// Names are not unique, so every match is listed with its player ID and you pick one. Only players who allow it can be
// found, and only by their whole name (VTTER-108).
import { useState, type FormEvent } from 'react'
import { playersApi, profileApi } from './api/client.ts'
import type { FriendLists, Person } from './api/types.ts'
import { DISPLAY_NAME_MAX, foundState, NAME_SEARCH, personName, searchName } from './engine/friends.ts'
import { cleanPlayerId } from './engine/game.ts'
import Link from './Link.tsx'
import PlayerId from './PlayerId.tsx'
import { PLAYER_ID_EXAMPLE } from './product.ts'
import { useLoad } from './useLoad.ts'

const FOUND_TEXT = { friend: 'Already friends', requested: 'Request sent' } as const

/** `onAsk` sends a request, or accepts theirs, and says whether it worked. */
export default function AddFriend({ lists, busy, onAsk }: { lists: FriendLists; busy: boolean; onAsk: (playerId: string) => Promise<boolean> }) {
  const me = useLoad(profileApi.get)
  const [typed, setTyped] = useState('')
  const [status, setStatus] = useState('')
  const [error, setError] = useState<string | null>(null)
  // null until a search has run, so "no one found" is not shown before the first search.
  const [found, setFound] = useState<{ searched: string; players: Person[] } | null>(null)
  const playerId = cleanPlayerId(typed)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setFound(null)
    setStatus('')
    if (playerId) {
      const theyAsked = foundState(lists, playerId) === 'asked-you'
      if (await onAsk(playerId)) {
        setTyped('')
        setStatus(theyAsked ? 'You are friends now.' : 'Request sent.')
      }
      return
    }
    const name = searchName(typed)
    if (!name) return setError('Type a player ID or a whole display name.')
    setStatus('Searching…')
    try {
      setFound({ searched: name, players: await playersApi.find(name) })
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setStatus('')
    }
  }

  return (
    <section className="friends-part" aria-labelledby="add-title">
      <h2 id="add-title">Add a friend</h2>
      <form className="form" onSubmit={e => void onSubmit(e)}>
        <label className="field">
          <span>Their player ID or whole display name</span>
          <input value={typed} maxLength={DISPLAY_NAME_MAX * 2} placeholder={PLAYER_ID_EXAMPLE} autoComplete="off" onChange={e => { setTyped(e.target.value); setStatus('') }} />
          <small className="muted">
            They have to accept. A name finds only players who allow it on their <Link to="/profile">Profile</Link>, up to {NAME_SEARCH.maxResults} matches.
          </small>
        </label>
        <div className="form-actions">
          <button type="submit" className="account-btn" disabled={busy || status === 'Searching…' || typed.trim() === ''}>{playerId ? 'Send request' : 'Find them'}</button>
          <span role="status" className="muted">{status}</span>
        </div>
        {error && <p className="notice error" role="alert">{error}</p>}
      </form>
      {found && found.players.length === 0 && (
        <p className="muted" role="status">No one found called “{found.searched}”. They may not allow it, or you can ask for their player ID.</p>
      )}
      {found && found.players.length > 0 && (
        <ul className="friend-waiting" aria-label="Search results">
          {found.players.map(p => {
            const state = foundState(lists, p.playerId)
            return (
              <li key={p.playerId}>
                <span><b>{personName(p)}</b> <span className="muted">{p.playerId}</span></span>
                {state === 'new' || state === 'asked-you'
                  ? (
                    <button
                      type="button" className="account-btn primary" disabled={busy}
                      aria-label={`${state === 'new' ? 'Send request to' : 'Accept'} ${personName(p)} (${p.playerId})`}
                      onClick={() => void onAsk(p.playerId)}
                    >
                      {state === 'new' ? 'Send request' : 'Accept'}
                    </button>
                  )
                  : <span className="muted">{FOUND_TEXT[state]}</span>}
              </li>
            )
          })}
        </ul>
      )}
      {me.state.status === 'ready' && (
        <div className="friends-mine">
          <span className="muted">Your player ID</span>
          <PlayerId playerId={me.state.data.playerId} />
        </div>
      )}
      {me.state.status === 'error' && <p className="muted">Your own player ID is on your <Link to="/profile">Profile</Link>.</p>}
    </section>
  )
}
