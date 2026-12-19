import HeroTools from './characters/HeroTools.tsx'
// All your characters, and the way to make a new one. Home shows the most recent few with HeroRows.
import { characters as heroesApi } from './characters/current.ts'
import type { HeroSummary } from './api/types.ts'
import type { Auth } from './auth/useAuth.ts'
import GameSetTag from './GameSetTag.tsx'
import { heroLine } from './engine/heroLine.ts'
import { leftPlayLabel, splitInPlay } from './engine/leftPlay.ts'
import { portraitApi } from './characters/portrait.ts'
import Link from './Link.tsx'
import Shell, { LoadState } from './Shell.tsx'
import { useLoad } from './useLoad.ts'

/** Your portraits keyed by hero id, in one request. Empty when signed out or if it fails: a list never needs them. */
function usePortraits(): Record<string, string> {
  const loaded = useLoad(() => portraitApi.urls().catch(() => ({}) as Record<string, string>))
  return loaded.state.status === 'ready' ? loaded.state.data : {}
}

export function HeroRows({ heroes }: { heroes: HeroSummary[] }) {
  const portraits = usePortraits()
  return (
    <ul className="rows">
      {heroes.map(h => (
        <li key={h.id} className={portraits[h.id] ? 'row has-portrait' : 'row'}>
          {portraits[h.id] && <img className="row-portrait" src={portraits[h.id]} alt="" />}
          <Link to={{ name: 'hero', id: h.id }}><b>{h.name}</b></Link>
          <span className="muted">Level {h.level}{heroLine(h) && ` · ${heroLine(h)}`}</span>
          <GameSetTag id={h.gameSet} />
          {h.leftPlay && <span className="chip-tag left-play">{leftPlayLabel(h.leftPlay, h.gameSet)}</span>}
        </li>
      ))}
    </ul>
  )
}

export const NO_HEROES = 'No characters yet. Choose New character to make your first.'

export default function Heroes({ auth }: { auth: Auth }) {
  const heroes = useLoad(heroesApi.list)
  const sorted = heroes.state.status === 'ready' ? [...heroes.state.data].sort((a, b) => a.name.localeCompare(b.name)) : []
  // Characters who died or were lost stay, in their own group below, and can still be opened (VTTER-159).
  const { active, gone } = splitInPlay(sorted)

  return (
    <Shell auth={auth}>
      <header className="panel-head">
        <div>
          <p className="eyebrow">Your characters</p>
          <h1>Characters</h1>
        </div>
        <Link to={{ name: 'hero', id: 'new' }} className="account-btn primary">New character</Link>
      </header>
      <section className="panel" aria-label="Characters">
        {heroes.state.status !== 'ready'
          ? <LoadState state={heroes.state} reload={heroes.reload} what="your characters" />
          : sorted.length === 0
            ? <p className="muted">{NO_HEROES}</p>
            : <HeroRows heroes={active} />}
      </section>
      {gone.length > 0 && (
        <section className="panel" aria-labelledby="left-play-title">
          <h2 id="left-play-title">No longer in play</h2>
          <HeroRows heroes={gone} />
        </section>
      )}
      <HeroTools auth={auth} reload={heroes.reload} />
    </Shell>
  )
}
