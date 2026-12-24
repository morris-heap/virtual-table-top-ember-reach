// One Mythos you wrote (VTTER-319): the Sagas set in it, what is in it, and its maps. Its editor is one press away.
// Only its author gets here. The lists are worked out from your own Sagas and maps: a Mythos stores nothing about them.
import { mapsApi, mythosApi, sagasApi } from './api/client.ts'
import type { SagaOnShelf } from './api/types.ts'
import type { Auth } from './auth/useAuth.ts'
import { visibilityLabel } from './engine/adventure.ts'
import { usedInLabel } from './engine/mapGroups.ts'
import { groupByType } from './engine/mythos.ts'
import { levelsCovered } from './engine/sagaShelf.ts'
import GameSetTag from './GameSetTag.tsx'
import Link from './Link.tsx'
import MapThumb from './maps/MapThumb.tsx'
import SagaAdventures from './SagaAdventures.tsx'
import Shell, { LoadState } from './Shell.tsx'
import { useLoad } from './useLoad.ts'

function SagaCard({ saga: s }: { saga: SagaOnShelf }) {
  return (
    <li className="panel mythos-saga">
      <div className="mythos-saga-about">
        <h3><Link to={{ name: 'saga', id: s.id }} className="heading-link">{s.title}</Link></h3>
        {s.summary && <p>{s.summary}</p>}
        <p className="muted">{[levelsCovered(s.adventures, s.gameSet), visibilityLabel(s.visibility)].filter(Boolean).join(' · ')}</p>
      </div>
      {s.adventures.length === 0
        ? <p className="muted">No adventures yet.</p>
        : <SagaAdventures label={`Adventures in ${s.title}`} adventures={s.adventures} gameSet={s.gameSet} />}
    </li>
  )
}

export default function MythosPage({ auth, id }: { auth: Auth; id: string }) {
  const mythos = useLoad(() => mythosApi.get(id), [id])
  const shelf = useLoad(sagasApi.shelf)
  const maps = useLoad(mapsApi.listWithUses)

  if (mythos.state.status !== 'ready') {
    return (
      <Shell auth={auth} wide>
        <LoadState state={mythos.state} reload={mythos.reload} what="the Mythos" />
        <p><Link to="/mythos">All your Mythos</Link></p>
      </Shell>
    )
  }
  const m = mythos.state.data
  const sagas = shelf.state.status === 'ready' ? shelf.state.data.sagas.filter(s => s.mythosId === m.id).sort((a, b) => a.title.localeCompare(b.title)) : []
  const here = maps.state.status === 'ready' ? maps.state.data.maps.filter(x => x.mythosId === m.id) : []

  return (
    <Shell auth={auth} wide gameSet={m.gameSet}>
      <div className="shelf">
        <header className="mythos-head">
          <Link to={{ name: 'mythosList' }} className="shelf-link">All your Mythos</Link>
          <p className="home-kicker">Mythos</p>
          <div className="panel-head">
            <h1>{m.title}</h1>
            <Link to={{ name: 'mythosEdit', id: m.id }} className="account-btn">Edit</Link>
          </div>
          {m.summary && <p className="sub">{m.summary}</p>}
          <p className="muted">{m.visibility === 'friends' ? 'Friends can read this. Your GM notes stay yours.' : 'Only you can see this.'} <GameSetTag id={m.gameSet} /></p>
        </header>

        <div className="mythos-columns">
          <section aria-labelledby="mythos-sagas-title">
            <div className="panel-head">
              <h2 id="mythos-sagas-title">Sagas set here</h2>
              <Link to={{ name: 'saga', id: 'new', mythosId: m.id }} className="account-btn primary">New Saga</Link>
            </div>
            {shelf.state.status !== 'ready'
              ? <LoadState state={shelf.state} reload={shelf.reload} what="your Sagas" />
              : sagas.length === 0
                ? <p className="muted">None yet. A Saga strings adventures into one long story.</p>
                : <ul className="mythos-saga-list">{sagas.map(s => <SagaCard key={s.id} saga={s} />)}</ul>}
          </section>

          <section aria-labelledby="mythos-names-title">
            <div className="panel-head">
              <h2 id="mythos-names-title">What's in it</h2>
              <Link to={{ name: 'mythosEdit', id: m.id }} className="shelf-link">New entry</Link>
            </div>
            {m.entries.length === 0
              ? <p className="muted">No entries yet. Add the places, peoples and powers your Sagas will meet.</p>
              : (
                <div className="mythos-names">
                  {groupByType(m.entries).map(g => (
                    <div key={g.type}>
                      <h3>{g.label}</h3>
                      <ul>{g.entries.map(e => <li key={e.id}>{e.name}</li>)}</ul>
                    </div>
                  ))}
                </div>
              )}
          </section>
        </div>

        <section className="mythos-maps" aria-labelledby="mythos-maps-title">
          <div className="panel-head">
            <h2 id="mythos-maps-title">Maps in this Mythos</h2>
            <Link to={{ name: 'newMap', mythosId: m.id }} className="account-btn">New map</Link>
          </div>
          {maps.state.status !== 'ready'
            ? <LoadState state={maps.state} reload={maps.reload} what="your maps" />
            : here.length === 0
              ? <p className="muted">None yet.</p>
              : (
                <ul className="map-cards">
                  {here.map(x => (
                    <li key={x.id} className="map-card">
                      <Link to={{ name: 'map', id: x.id }} className="map-card-link"><MapThumb id={x.id} updatedAt={x.updatedAt} /><b>{x.name}</b></Link>
                      <span className="muted">{usedInLabel(x.usedIn)}</span>
                    </li>
                  ))}
                </ul>
              )}
        </section>
      </div>
    </Shell>
  )
}
