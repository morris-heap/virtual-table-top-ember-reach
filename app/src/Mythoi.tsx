// The Mythos tab (VTTER-341): every Mythos you have, with the Sagas set in each, then the ones friends shared with you.
// The API decides what a friend's shows: only the Sagas and adventures that friend shared too.
import type { ReactNode } from 'react'
import { mythosApi } from './api/client.ts'
import type { FriendMythosShelf, MythosShelf, OwnMythosShelf, ShelfSaga } from './api/types.ts'
import type { Auth } from './auth/useAuth.ts'
import AdventureTabs from './AdventureTabs.tsx'
import { personName } from './engine/friends.ts'
import { MYTHOS_EXPLAINED, mythosCounts, sagaLevels } from './engine/mythos.ts'
import { useGame } from './gameContext.ts'
import GameSetTag from './GameSetTag.tsx'
import { Logo } from './Landing.tsx'
import Link from './Link.tsx'
import MapThumb from './maps/MapThumb.tsx'
import type { Route } from './router.ts'
import Shell, { LoadState } from './Shell.tsx'
import { useLoad } from './useLoad.ts'

type To = Exclude<Route, { name: 'notFound' }>

export const NO_MYTHOS = "You haven't made a Mythos yet. Start with a name and a place or two, then set your first Saga in it."

function MythosCard({ mythos: m, to, sagaTo, mapId = null, facts, access, children }: {
  mythos: MythosShelf; to: To; sagaTo: (s: ShelfSaga) => To; mapId?: string | null; facts: string; access: string; children?: ReactNode
}) {
  return (
    <li className="panel mythos-card">
      {mapId
        ? <MapThumb id={mapId} />
        : <span className="map-card-picture mythos-no-picture" aria-hidden="true"><Logo size={48} /></span>}
      <div className="mythos-card-about">
        <h2><Link to={to} className="heading-link">{m.title}</Link></h2>
        {m.summary && <p>{m.summary}</p>}
        <p className="muted">{facts}</p>
        <p className="muted">{access}</p>
        <GameSetTag listed id={m.gameSet} />
        <Link to={to} className="account-btn" aria-label={`Open ${m.title}`}>Open</Link>
      </div>
      <div className="mythos-card-sagas">
        <h3 className="group-title">Sagas</h3>
        {m.sagas.length === 0
          ? <p className="muted">None yet.</p>
          : (
            <ul>
              {m.sagas.map(s => (
                <li key={s.id}>
                  <Link to={sagaTo(s)}>{s.title}</Link>
                  <span className="muted">{sagaLevels(s, m.gameSet)}</span>
                </li>
              ))}
            </ul>
          )}
        {children}
      </div>
    </li>
  )
}

function OwnCard({ mythos: m }: { mythos: OwnMythosShelf }) {
  return (
    <MythosCard
      mythos={m} to={{ name: 'mythos', id: m.id }} sagaTo={s => ({ name: 'saga', id: s.id })} mapId={m.mapId}
      facts={mythosCounts(m)} access={m.visibility === 'friends' ? 'Friends can read this' : 'Private'}
    >
      <Link to={{ name: 'saga', id: 'new', mythosId: m.id }} className="mythos-new-saga" aria-label={`New Saga in ${m.title}`}>New Saga here</Link>
    </MythosCard>
  )
}

function FriendCard({ mythos: m }: { mythos: FriendMythosShelf }) {
  const { playerId } = m.by
  return (
    <MythosCard
      mythos={m} to={{ name: 'friendMythos', playerId, id: m.id }} sagaTo={s => ({ name: 'friendSaga', playerId, id: s.id })}
      facts={`By ${personName(m.by)} · ${mythosCounts(m)}`} access="Shared with you, to read"
    />
  )
}

export default function Mythoi({ auth }: { auth: Auth }) {
  const mine = useLoad(mythosApi.shelf)
  const friends = useLoad(mythosApi.friendsShelf)
  const { shows } = useGame()
  const own = mine.state.status === 'ready' ? mine.state.data.filter(m => shows(m.gameSet)) : []
  const shared = friends.state.status === 'ready' ? friends.state.data.filter(m => shows(m.gameSet)) : []
  return (
    <Shell auth={auth} wide>
      <AdventureTabs current="mythos" />
      <header>
        <div className="panel-head">
          <h1>Your Mythos</h1>
          <Link to={{ name: 'mythos', id: 'new' }} className="account-btn primary">New Mythos</Link>
        </div>
        <p className="sub">{MYTHOS_EXPLAINED}</p>
      </header>

      {mine.state.status !== 'ready'
        ? <LoadState state={mine.state} reload={mine.reload} what="your Mythoi" />
        : own.length === 0
          ? <p className="muted">{NO_MYTHOS}</p>
          : <ul className="mythos-cards" aria-label="Your Mythos">{own.sort((a, b) => a.title.localeCompare(b.title)).map(m => <OwnCard key={m.id} mythos={m} />)}</ul>}

      {friends.state.status === 'error' && <LoadState state={friends.state} reload={friends.reload} what="your friends' Mythoi" />}
      {shared.length > 0 && (
        <section className="mythos-friends" aria-labelledby="friends-mythos-title">
          <h2 id="friends-mythos-title">From your friends</h2>
          <ul className="mythos-cards">{shared.map(m => <FriendCard key={`${m.by.playerId}-${m.id}`} mythos={m} />)}</ul>
        </section>
      )}
    </Shell>
  )
}
