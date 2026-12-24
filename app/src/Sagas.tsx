// The Sagas tab (VTTER-319): every Saga you have, under the Mythos it is set in. Each opens to its adventures in order.
import { useState } from 'react'
import { sagasApi } from './api/client.ts'
import type { SagaOnShelf } from './api/types.ts'
import type { Auth } from './auth/useAuth.ts'
import AdventureTabs from './AdventureTabs.tsx'
import { visibilityLabel } from './engine/adventure.ts'
import { levelsCovered, sagaGroups, type SagaGroup } from './engine/sagaShelf.ts'
import { useGame } from './gameContext.ts'
import GameSetTag from './GameSetTag.tsx'
import Link from './Link.tsx'
import SagaAdventures from './SagaAdventures.tsx'
import Shell, { LoadState } from './Shell.tsx'
import { useLoad } from './useLoad.ts'

export const NO_SAGAS = 'No Sagas yet. A Saga strings adventures into one long story, in the order they are played.'

function SagaRow({ saga: s }: { saga: SagaOnShelf }) {
  const [open, setOpen] = useState(false)
  const list = `saga-${s.id}`
  return (
    <li>
      <div>
        <h3><Link to={{ name: 'saga', id: s.id }} className="heading-link">{s.title}</Link></h3>
        {s.summary && <p className="muted">{s.summary}</p>}
      </div>
      <div className="saga-facts">
        {s.adventureCount === 0
          ? <span>No adventures yet</span>
          : (
            <button type="button" className="saga-open" aria-expanded={open} aria-controls={open ? list : undefined} aria-label={`Adventures in ${s.title}: ${s.adventureCount}`} onClick={() => setOpen(!open)}>
              {s.adventureCount} {s.adventureCount === 1 ? 'adventure' : 'adventures'}
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 6l4 4 4-4" /></svg>
            </button>
          )}
        <span>{levelsCovered(s.adventures, s.gameSet)}</span>
        <span><GameSetTag listed id={s.gameSet} /></span>
        <span>{visibilityLabel(s.visibility)}</span>
      </div>
      {open && <SagaAdventures id={list} label={`Adventures in ${s.title}`} adventures={s.adventures} gameSet={s.gameSet} />}
    </li>
  )
}

function Group({ group: g }: { group: SagaGroup }) {
  const id = `sagas-${g.mythos?.id ?? g.where}`
  return (
    <section className="panel saga-group" aria-labelledby={id}>
      <div className="panel-head">
        {g.where === 'in'
          ? (
            <div>
              <p className="home-kicker">Mythos</p>
              <h2 id={id}><Link to={{ name: 'mythos', id: g.mythos.id }} className="heading-link">{g.mythos.title}</Link></h2>
              {g.mythos.summary && <p className="muted">{g.mythos.summary}</p>}
            </div>
          )
          : (
            <div>
              <h2 id={id}>{g.where === 'gone' ? 'Mythos no longer available' : 'Not in a Mythos'}</h2>
              <p className="muted">{g.where === 'gone' ? 'The Mythos was deleted. These Sagas still work: open one to set it in another.' : "These Sagas aren't set in a Mythos yet."}</p>
            </div>
          )}
        {g.where === 'in' && <Link to={{ name: 'saga', id: 'new', mythosId: g.mythos.id }} className="shelf-link" aria-label={`New Saga in ${g.mythos.title}`}>New Saga here</Link>}
      </div>
      <ul className="saga-list">{g.sagas.map(s => <SagaRow key={s.id} saga={s} />)}</ul>
    </section>
  )
}

export default function Sagas({ auth }: { auth: Auth }) {
  const shelf = useLoad(sagasApi.shelf)
  const { shows } = useGame()
  // Every Mythos stays, so a Saga whose Mythos is another game's isn't taken for one whose Mythos was deleted.
  const mine = shelf.state.status === 'ready' ? { ...shelf.state.data, sagas: shelf.state.data.sagas.filter(s => shows(s.gameSet)) } : null
  return (
    <Shell auth={auth} wide>
      <div className="shelf">
        <AdventureTabs current="sagas" />
        <header className="panel-head">
          <h1>Your Sagas</h1>
          <Link to={{ name: 'saga', id: 'new' }} className="account-btn primary">New Saga</Link>
        </header>
        {shelf.state.status !== 'ready' || !mine
          ? <LoadState state={shelf.state.status === 'ready' ? { status: 'loading' } : shelf.state} reload={shelf.reload} what="your Sagas" />
          : mine.sagas.length === 0
            ? <p className="muted">{NO_SAGAS}</p>
            : <div className="saga-groups">{sagaGroups(mine).map(g => <Group key={g.mythos?.id ?? g.where} group={g} />)}</div>}
      </div>
    </Shell>
  )
}
