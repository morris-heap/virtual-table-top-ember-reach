import CharacterTools from './characters/CharacterTools.tsx'
// All your characters, and the way to make a new one. Home shows the most recent few with CharacterRows.
import { characters as charactersApi } from './characters/current.ts'
import type { CharacterSummary } from './api/types.ts'
import type { Auth } from './auth/useAuth.ts'
import GameSetTag from './GameSetTag.tsx'
import { characterLine } from './engine/characterLine.ts'
import { DEFAULT_GAME_SET } from './engine/gameSets.ts'
import { leftPlayLabel, splitInPlay } from './engine/leftPlay.ts'
import { portraitApi } from './characters/portrait.ts'
import Link from './Link.tsx'
import { navigate } from './nav.ts'
import PremadeCharacters from './PremadeCharacters.tsx'
import Shell, { LoadState } from './Shell.tsx'
import { useLoad } from './useLoad.ts'

/** Your portraits keyed by character id, in one request. Empty when signed out or if it fails: a list never needs them. */
function usePortraits(): Record<string, string> {
  const loaded = useLoad(() => portraitApi.urls().catch(() => ({}) as Record<string, string>))
  return loaded.state.status === 'ready' ? loaded.state.data : {}
}

export function CharacterRows({ characters }: { characters: CharacterSummary[] }) {
  const portraits = usePortraits()
  return (
    <ul className="rows">
      {characters.map(h => (
        <li key={h.id} className={portraits[h.id] ? 'row has-portrait' : 'row'}>
          {portraits[h.id] && <img className="row-portrait" src={portraits[h.id]} alt="" />}
          <Link to={{ name: 'character', id: h.id }}><b>{h.name}</b></Link>
          <span className="muted">Level {h.level}{characterLine(h) && ` · ${characterLine(h)}`}</span>
          <GameSetTag id={h.gameSet} />
          {h.leftPlay && <span className="chip-tag left-play">{leftPlayLabel(h.leftPlay, h.gameSet)}</span>}
        </li>
      ))}
    </ul>
  )
}

export const NO_CHARACTERS = 'No characters yet. Choose New character to make your first.'

export default function Characters({ auth }: { auth: Auth }) {
  const characters = useLoad(charactersApi.list)
  const sorted = characters.state.status === 'ready' ? [...characters.state.data].sort((a, b) => a.name.localeCompare(b.name)) : []
  // Characters who died or were lost stay, in their own group below, and can still be opened (VTTER-159).
  const { active, gone } = splitInPlay(sorted)

  return (
    <Shell auth={auth}>
      <header className="panel-head">
        <div>
          <p className="eyebrow">Your characters</p>
          <h1>Characters</h1>
        </div>
        <Link to={{ name: 'character', id: 'new' }} className="account-btn primary">New character</Link>
      </header>
      <section className="panel" aria-label="Characters">
        {characters.state.status !== 'ready'
          ? <LoadState state={characters.state} reload={characters.reload} what="your characters" />
          : sorted.length === 0
            ? <p className="muted">{NO_CHARACTERS}</p>
            : <CharacterRows characters={active} />}
        {characters.state.status === 'ready' && (
          <PremadeCharacters gameSet={DEFAULT_GAME_SET} open={sorted.length === 0} onCreated={h => navigate(`/characters/${h.id}`)} />
        )}
      </section>
      {gone.length > 0 && (
        <section className="panel" aria-labelledby="left-play-title">
          <h2 id="left-play-title">No longer in play</h2>
          <CharacterRows characters={gone} />
        </section>
      )}
      <CharacterTools auth={auth} reload={characters.reload} />
    </Shell>
  )
}
