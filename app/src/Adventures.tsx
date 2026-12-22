// Built-in adventures and the ones you wrote (VTTER-71), each with its Game buttons (VTTER-72), your Sagas (VTTER-236)
// and the Mythoi they take place in (VTTER-239).
// Home shows your most recent few with AdventureRows.
import { adventuresApi, builtInsApi, mythosApi, profileApi, sagasApi } from './api/client.ts'
import type { AdventureSummary, MythosSummary, SagaSummary } from './api/types.ts'
import type { Auth } from './auth/useAuth.ts'
import { levelRange, visibilityLabel } from './engine/adventure.ts'
import { MYTHOS_EXPLAINED } from './engine/mythos.ts'
import GameSetTag from './GameSetTag.tsx'
import Link from './Link.tsx'
import Shell, { LoadState } from './Shell.tsx'
import StartGame from './StartGame.tsx'
import { useLoad } from './useLoad.ts'

export function AdventureRows({ adventures, isGm }: { adventures: AdventureSummary[]; isGm: boolean }) {
  return (
    <ul className="rows">
      {adventures.map(a => (
        <li key={a.id} className="row">
          <Link to={{ name: 'adventure', id: a.id }}><b>{a.title}</b></Link>
          <span className="muted">{levelRange(a)}</span>
          <span className="chip-tag">{visibilityLabel(a.visibility)}</span>
          <GameSetTag id={a.gameSet} />
          <StartGame adventure={{ source: 'own', id: a.id }} gameSet={a.gameSet} title={a.title} canSolo={false} isGm={isGm} />
        </li>
      ))}
    </ul>
  )
}

/** Your Sagas (VTTER-236), each with its GameSet. */
export function SagaRows({ sagas }: { sagas: SagaSummary[] }) {
  return (
    <ul className="rows">
      {sagas.map(s => (
        <li key={s.id} className="row">
          <Link to={{ name: 'saga', id: s.id }}><b>{s.title}</b></Link>
          <span className="muted">{s.adventureCount} {s.adventureCount === 1 ? 'adventure' : 'adventures'}</span>
          <span className="chip-tag">{visibilityLabel(s.visibility)}</span>
          <GameSetTag id={s.gameSet} />
        </li>
      ))}
    </ul>
  )
}

/** Your Mythoi (VTTER-239), each with its GameSet. */
export function MythosRows({ mythos }: { mythos: MythosSummary[] }) {
  return (
    <ul className="rows">
      {mythos.map(m => (
        <li key={m.id} className="row">
          <Link to={{ name: 'mythos', id: m.id }}><b>{m.title}</b></Link>
          <span className="muted">{m.entryCount} {m.entryCount === 1 ? 'entry' : 'entries'}</span>
          <span className="chip-tag">{visibilityLabel(m.visibility)}</span>
          <GameSetTag id={m.gameSet} />
        </li>
      ))}
    </ul>
  )
}

export const NO_MYTHOS = 'No Mythos yet. Write the world once, its regions, peoples and history, and set any number of Sagas in it.'

export const NO_SAGAS = 'No Sagas yet. A Saga strings adventures into one long story, in the order they are played.'

export const NO_ADVENTURES ="You haven't written an adventure yet. Only you can see the ones you write, until you share one with friends."

export default function Adventures({ auth }: { auth: Auth }) {
  const adventures = useLoad(adventuresApi.list)
  const builtIns = useLoad(builtInsApi.list)
  const sagas = useLoad(sagasApi.list)
  const mythos = useLoad(mythosApi.list)
  const profile = useLoad(profileApi.get)
  // A Game Master sees "Create game". Until the profile loads, show the player view.
  const isGm = profile.state.status === 'ready' && profile.state.data.gameMaster

  return (
    <Shell auth={auth}>
      <header className="panel-head">
        <div>
          <p className="eyebrow">Play or write</p>
          <h1>Adventures</h1>
        </div>
        <div className="row-actions">
          <Link to={{ name: 'maps' }} className="account-btn">Maps</Link>
          <Link to={{ name: 'mythos', id: 'new' }} className="account-btn">New Mythos</Link>
          <Link to={{ name: 'saga', id: 'new' }} className="account-btn">New Saga</Link>
          <Link to={{ name: 'adventure', id: 'new' }} className="account-btn primary">New adventure</Link>
        </div>
      </header>

      <section className="panel" aria-labelledby="builtin-title">
        <h2 id="builtin-title">Built-in</h2>
        {builtIns.state.status !== 'ready'
          ? <LoadState state={builtIns.state} reload={builtIns.reload} what="the built-in adventures" />
          : (
            <ul className="rows">
              {builtIns.state.data.map(a => (
                <li key={a.id} className="row">
                  <Link to={{ name: 'builtIn', slug: a.id }}><b>{a.title}</b></Link>
                  <span className="muted">{levelRange(a)} · {a.hours} hours{a.soloPlayable && ' · solo or with a GM'}</span>
                  <GameSetTag />
                  <StartGame adventure={{ source: 'builtin', id: a.id }} gameSet={a.gameSet} title={a.title} canSolo={a.soloPlayable} isGm={isGm} />
                </li>
              ))}
            </ul>
          )}
      </section>

      <section className="panel" aria-labelledby="mythos-title">
        <h2 id="mythos-title">Mythos</h2>
        <p className="muted">{MYTHOS_EXPLAINED}</p>
        {mythos.state.status !== 'ready'
          ? <LoadState state={mythos.state} reload={mythos.reload} what="your Mythoi" />
          : mythos.state.data.length === 0
            ? <p className="muted">{NO_MYTHOS}</p>
            : <MythosRows mythos={[...mythos.state.data].sort((a, b) => a.title.localeCompare(b.title))} />}
      </section>

      <section className="panel" aria-labelledby="sagas-title">
        <h2 id="sagas-title">Sagas</h2>
        {sagas.state.status !== 'ready'
          ? <LoadState state={sagas.state} reload={sagas.reload} what="your Sagas" />
          : sagas.state.data.length === 0
            ? <p className="muted">{NO_SAGAS}</p>
            : <SagaRows sagas={[...sagas.state.data].sort((a, b) => a.title.localeCompare(b.title))} />}
      </section>

      <section className="panel" aria-labelledby="yours-title">
        <h2 id="yours-title">Yours</h2>
        {adventures.state.status !== 'ready'
          ? <LoadState state={adventures.state} reload={adventures.reload} what="your adventures" />
          : adventures.state.data.length === 0
            ? <p className="muted">{NO_ADVENTURES}</p>
            : <AdventureRows adventures={[...adventures.state.data].sort((a, b) => a.title.localeCompare(b.title))} isGm={isGm} />}
      </section>
    </Shell>
  )
}
