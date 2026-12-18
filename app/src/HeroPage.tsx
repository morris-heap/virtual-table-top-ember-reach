import SheetEditor from './characters/SheetEditor.tsx'
// One character: creation, then the character sheet (View and guided Edit, VTTER-47) with durable autosave.
import { useState } from 'react'
import { characters as heroesApi } from './characters/current.ts'
import type { Hero } from './api/types.ts'
import type { Auth } from './auth/useAuth.ts'
import { leftPlayLabel } from './engine/leftPlay.ts'
import { describeWriteBack } from './engine/writeBack.ts'
import Link from './Link.tsx'
import { navigate } from './nav.ts'
import NewHero from './NewHero.tsx'
import Shell, { LoadState } from './Shell.tsx'
import { useLoad } from './useLoad.ts'

/**
 * A character who died or was lost to the story (VTTER-159). It can still be read; it can't be brought to a Game. The owner
 * may bring it back by story, which makes it playable again (decision 2026-12-18, a stopgap until sealing, VTTER-244).
 */
function LeftPlayBanner({ hero, onReturned }: { hero: Hero; onReturned: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (!hero.leftPlay) return null
  const { leftPlay } = hero

  async function onReturn() {
    if (!window.confirm(`Bring “${hero.name}” back into play? They can be brought to a Game again.`)) return
    setBusy(true)
    try {
      await heroesApi.save(hero.id, { ...hero, leftPlay: null })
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

function HeroView({ hero, auth, reload }: { hero: Hero; auth: Auth; reload: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function onDelete() {
    if (!window.confirm(`Delete “${hero.name}”? This can't be undone.`)) return
    setBusy(true)
    try {
      await heroesApi.remove(hero.id)
      navigate('/characters', { replace: true })
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <>
      <LeftPlayBanner hero={hero} onReturned={reload} />
      {hero.lastWriteBack && (
        <p className="notice" role="status">
          After <b>{hero.lastWriteBack.game}</b> ({new Date(hero.lastWriteBack.at).toLocaleDateString()}):{' '}
          {describeWriteBack(hero.lastWriteBack.changes)}.
        </p>
      )}
      <SheetEditor hero={hero} auth={auth} />
      {error && <p className="notice error" role="alert">{error}</p>}
      <div className="form-actions">
        <Link to="/characters" className="account-btn">All characters</Link>
        <button type="button" className="account-btn danger" disabled={busy} onClick={() => void onDelete()}>Delete character</button>
      </div>
    </>
  )
}

export default function HeroPage({ auth, id }: { auth: Auth; id: string }) {
  const isNew = id === 'new'
  const hero = useLoad(() => (isNew ? Promise.resolve(null) : heroesApi.get(id)), [id])

  return (
    <Shell auth={auth} wide={!isNew}>
      {isNew
        ? (
          <>
            <header>
              <p className="eyebrow">New character</p>
              <h1>Make a character</h1>
            </header>
            <section className="panel">
              <NewHero onCreated={h => navigate(`/characters/${h.id}`, { replace: true })} onCancel={() => navigate('/characters')} />
            </section>
          </>
        )
        : hero.state.status !== 'ready'
          ? <LoadState state={hero.state} reload={hero.reload} what="the character" />
          : hero.state.data && <HeroView key={`${id}:${hero.state.data.leftPlay?.at ?? ''}`} hero={hero.state.data} auth={auth} reload={hero.reload} />}
    </Shell>
  )
}
