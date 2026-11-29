import SheetEditor from './characters/SheetEditor.tsx'
// One character: creation, then the character sheet (View and guided Edit, VTTER-47) with durable autosave.
import { useState } from 'react'
import { characters as heroesApi } from './characters/current.ts'
import type { Hero } from './api/types.ts'
import type { Auth } from './auth/useAuth.ts'
import Link from './Link.tsx'
import { navigate } from './nav.ts'
import NewHero from './NewHero.tsx'
import Shell, { LoadState } from './Shell.tsx'
import { useLoad } from './useLoad.ts'

function HeroView({ hero, auth }: { hero: Hero; auth: Auth }) {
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
          : hero.state.data && <HeroView key={id} hero={hero.state.data} auth={auth} />}
    </Shell>
  )
}
