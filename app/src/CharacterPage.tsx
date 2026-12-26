import SheetEditor from './characters/SheetEditor.tsx'
// One character: creation, then the character sheet (View and guided Edit, VTTER-47) with durable autosave.
import { useState } from 'react'
import { characters as charactersApi } from './characters/current.ts'
import type { Character } from './api/types.ts'
import type { Auth } from './auth/useAuth.ts'
import { gameSetOfCharacter } from '../../api/src/sheet.ts'
import { hasCharacters, noCharactersIn } from './engine/gameChoice.ts'
import { useGame } from './gameContext.ts'
import { leftPlayLabel } from './engine/leftPlay.ts'
import { premadeOf } from './engine/premade.ts'
import { describeWriteBack } from './engine/writeBack.ts'
import Link from './Link.tsx'
import { navigate } from './nav.ts'
import NewCharacter from './NewCharacter.tsx'
import PremadeCharacters from './PremadeCharacters.tsx'
import { RulesButton } from './RulesButton.tsx'
import Shell, { LoadState } from './Shell.tsx'
import { useLoad } from './useLoad.ts'

/**
 * A character who died or was lost to the story (VTTER-159). It can still be read; it can't be brought to a Game. The owner
 * may bring it back by story, which makes it playable again (decision 2026-12-18, a stopgap until sealing, VTTER-244).
 */
function LeftPlayBanner({ character, onReturned }: { character: Character; onReturned: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (!character.leftPlay) return null
  const { leftPlay } = character

  async function onReturn() {
    if (!window.confirm(`Bring “${character.name}” back into play? They can be brought to a Game again.`)) return
    setBusy(true)
    try {
      await charactersApi.save(character.id, { ...character, leftPlay: null })
      onReturned()
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="notice" role="status">
      <b>{leftPlayLabel(leftPlay)}</b> · {new Date(leftPlay.at).toLocaleDateString()}.{' '}
      This character is no longer in play and can't be brought to a Game.{' '}
      <button type="button" className="account-btn" disabled={busy} onClick={() => void onReturn()}>Return to play</button>
      {error && <p className="notice error" role="alert">{error}</p>}
    </div>
  )
}

function CharacterView({ character, auth, reload }: { character: Character; auth: Auth; reload: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function onDelete() {
    if (!window.confirm(`Delete “${character.name}”? This can't be undone.`)) return
    setBusy(true)
    try {
      await charactersApi.remove(character.id)
      navigate('/characters', { replace: true })
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <>
      <LeftPlayBanner character={character} onReturned={reload} />
      {character.lastWriteBack && (
        <p className="notice" role="status">
          After <b>{character.lastWriteBack.game}</b> ({new Date(character.lastWriteBack.at).toLocaleDateString()}):{' '}
          {describeWriteBack(character.lastWriteBack.changes)}.
        </p>
      )}
      <SheetEditor character={character} auth={auth} />
      {error && <p className="notice error" role="alert">{error}</p>}
      <div className="form-actions">
        <Link to="/characters" className="account-btn">All characters</Link>
        <button type="button" className="account-btn danger" disabled={busy} onClick={() => void onDelete()}>Delete character</button>
      </div>
    </>
  )
}

export default function CharacterPage({ auth, id }: { auth: Auth; id: string }) {
  const isNew = id === 'new'
  const { current } = useGame()
  const canMake = hasCharacters(current)
  const hasPremade = isNew && canMake && premadeOf(current).length > 0
  const character = useLoad(() => (isNew ? Promise.resolve(null) : charactersApi.get(id)), [id])

  return (
    <Shell auth={auth} wide={!isNew} gameSet={character.state.status === 'ready' && character.state.data ? gameSetOfCharacter(character.state.data) : undefined}>
      {isNew
        ? (
          <>
            <header>
              <p className="eyebrow">New character</p>
              <div className="title-line"><h1>Make a character</h1>{canMake && <RulesButton />}</div>
            </header>
            <section className="panel">
              {canMake
                ? <NewCharacter onCreated={h => navigate(`/characters/${h.id}`, { replace: true })} onCancel={() => navigate('/characters')} />
                : <p className="muted">{noCharactersIn(current)} <Link to="/characters">All characters</Link></p>}
            </section>
            {hasPremade && (
              <section className="panel" aria-label="Pre-made characters">
                <PremadeCharacters gameSet={current} open onCreated={h => navigate(`/characters/${h.id}`, { replace: true })} />
              </section>
            )}
          </>
        )
        : character.state.status !== 'ready'
          ? <LoadState state={character.state} reload={character.reload} what="the character" />
          : character.state.data && <CharacterView key={`${id}:${character.state.data.leftPlay?.at ?? ''}`} character={character.state.data} auth={auth} reload={character.reload} />}
    </Shell>
  )
}
