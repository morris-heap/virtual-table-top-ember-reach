// Built-in adventures and the ones you wrote (VTTER-71), each with its Game buttons (VTTER-72).
import { adventuresApi, builtInsApi, profileApi } from './api/client.ts'
import type { AdventureSummary } from './api/types.ts'
import type { Auth } from './auth/useAuth.ts'
import AdventureTabs from './AdventureTabs.tsx'
import { aboutOf } from './engine/about.ts'
import { levelRange, visibilityLabel } from './engine/adventure.ts'
import { hasAdventures, noAdventuresIn } from './engine/gameChoice.ts'
import { useGame } from './gameContext.ts'
import GameSetTag from './GameSetTag.tsx'
import Link from './Link.tsx'
import Shell, { LoadState } from './Shell.tsx'
import StartGame from './StartGame.tsx'
import { useLoad } from './useLoad.ts'

function AdventureRows({ adventures, isGm }: { adventures: AdventureSummary[]; isGm: boolean }) {
  return (
    <ul className="rows">
      {adventures.map(a => (
        <li key={a.id} className="row">
          <Link to={{ name: 'adventure', id: a.id }}><b>{a.title}</b></Link>
          <span className="muted">{levelRange(a)}</span>
          <span className="chip-tag">{visibilityLabel(a.visibility)}</span>
          <GameSetTag listed id={a.gameSet} />
          <StartGame adventure={{ source: 'own', id: a.id }} gameSet={a.gameSet} title={a.title} canSolo={false} isGm={isGm} />
        </li>
      ))}
    </ul>
  )
}

const NO_ADVENTURES = "You haven't written an adventure yet. Only you can see the ones you write, until you share one with friends."

export default function Adventures({ auth }: { auth: Auth }) {
  const adventures = useLoad(adventuresApi.list)
  const builtIns = useLoad(builtInsApi.list)
  const profile = useLoad(profileApi.get)
  const { current, shows } = useGame()
  const canWrite = hasAdventures(current)
  const mine = adventures.state.status === 'ready' ? adventures.state.data.filter(a => shows(a.gameSet)) : []
  const ready = builtIns.state.status === 'ready' ? builtIns.state.data.filter(a => shows(a.gameSet)) : []
  // A Game Master sees "Create game". Until the profile loads, show the player view.
  const isGm = profile.state.status === 'ready' && profile.state.data.gameMaster

  return (
    <Shell auth={auth}>
      <AdventureTabs current="adventures" />
      <header className="panel-head">
        <div>
          <p className="eyebrow">Play or write</p>
          <h1>Adventures</h1>
        </div>
        {canWrite && <Link to={{ name: 'adventure', id: 'new' }} className="account-btn primary">New adventure</Link>}
      </header>

      <section className="panel" aria-labelledby="builtin-title">
        <h2 id="builtin-title">Built-in</h2>
        {builtIns.state.status !== 'ready'
          ? <LoadState state={builtIns.state} reload={builtIns.reload} what="the built-in adventures" />
          : ready.length === 0 ? <p className="muted">None for {aboutOf(current).label}.</p> : (
            <ul className="rows">
              {ready.map(a => (
                <li key={a.id} className="row">
                  <Link to={{ name: 'builtIn', slug: a.id }}><b>{a.title}</b></Link>
                  <span className="muted">{levelRange(a)} · {a.hours} hours{a.soloPlayable && ' · solo or with a GM'}</span>
                  <GameSetTag listed id={a.gameSet} />
                  <StartGame adventure={{ source: 'builtin', id: a.id }} gameSet={a.gameSet} title={a.title} canSolo={a.soloPlayable} isGm={isGm} />
                </li>
              ))}
            </ul>
          )}
      </section>

      <section className="panel" aria-labelledby="yours-title">
        <h2 id="yours-title">Yours</h2>
        {adventures.state.status !== 'ready'
          ? <LoadState state={adventures.state} reload={adventures.reload} what="your adventures" />
          : mine.length === 0
            ? <p className="muted">{canWrite ? NO_ADVENTURES : noAdventuresIn(current)}</p>
            : <AdventureRows adventures={mine.sort((a, b) => a.title.localeCompare(b.title))} isGm={isGm} />}
      </section>
    </Shell>
  )
}
