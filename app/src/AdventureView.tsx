// A built-in adventure, read-only (VTTER-71). Start a Game from it to play solo or with a GM (VTTER-72).
// The page shows the summary only. The scenes, foes and NPCs are fetched when someone presses the spoiler button
// (VTTER-237), so they never reach a player who only wanted to see what the adventure is.
import { useState } from 'react'
import { ApiError, builtInsApi, profileApi } from './api/client.ts'
import type { BuiltInAdventure } from './api/types.ts'
import type { Auth } from './auth/useAuth.ts'
import { levelRange, rulesOf, sceneLabel } from './engine/adventure.ts'
import AdventureCast, { SceneWho } from './AdventureCast.tsx'
import SceneBody from './SceneBody.tsx'
import Link from './Link.tsx'
import Shell, { LoadState } from './Shell.tsx'
import StartGame from './StartGame.tsx'
import { useLoad } from './useLoad.ts'

/** A 404 means no such adventure, which is a page of its own rather than an error to retry. */
async function loadSummary(slug: string) {
  try {
    return await builtInsApi.get(slug)
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null
    throw e
  }
}

function Spoilers({ a }: { a: BuiltInAdventure }) {
  return (
    <>
      <section className="panel" aria-labelledby="scenes-title">
        <h2 id="scenes-title">Scenes</h2>
        <ol className="scenes">
          {a.scenes.map(s => (
            <li key={s.id} className="scene">
              <div className="scene-head"><b>{s.title}</b> <span className="chip-tag">{sceneLabel(s.type)}</span></div>
              <SceneBody scene={s} rules={rulesOf(a.gameSet)} />
              <SceneWho scene={s} enemies={a.enemies} npcs={a.npcs} />
            </li>
          ))}
        </ol>
      </section>

      <AdventureCast enemies={a.enemies} npcs={a.npcs} rules={rulesOf(a.gameSet)} />

      {a.hooks.length > 0 && (
        <section className="panel" aria-labelledby="hooks-title">
          <h2 id="hooks-title">Follow-up hooks</h2>
          <ul>{a.hooks.map(h => <li key={h}>{h}</li>)}</ul>
        </section>
      )}
    </>
  )
}

export default function AdventureView({ auth, slug }: { auth: Auth; slug: string }) {
  const summary = useLoad(() => loadSummary(slug), [slug])
  const profile = useLoad(profileApi.get)
  const isGm = profile.state.status === 'ready' && profile.state.data.gameMaster
  const [full, setFull] = useState<BuiltInAdventure | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (summary.state.status !== 'ready') {
    return <Shell auth={auth}><LoadState state={summary.state} reload={summary.reload} what="this adventure" /></Shell>
  }
  const a = summary.state.data
  if (!a) {
    return (
      <Shell auth={auth}>
        <p className="notice error" role="alert">We couldn't find that adventure. <Link to="/">Back to Home</Link></p>
      </Shell>
    )
  }

  function showFull() {
    setBusy(true)
    setError(null)
    builtInsApi.full(slug).then(setFull, (e: Error) => setError(e.message)).finally(() => setBusy(false))
  }

  return (
    <Shell auth={auth} gameSet={a.gameSet}>
      <header>
        <p className="eyebrow">Built-in adventure</p>
        <h1>{a.title}</h1>
        <p className="sub">{levelRange(a)} · {a.hours} hours{a.soloPlayable && ' · can be played solo, no Game Master needed'}</p>
      </header>

      <section className="panel" aria-label="Summary">
        <p>{a.summary}</p>
        <p><StartGame adventure={{ source: 'builtin', id: a.id }} gameSet={a.gameSet} title={a.title} canSolo={a.soloPlayable} isGm={isGm} /></p>
        {!full && (
          <>
            <p><button type="button" className="account-btn" onClick={showFull} disabled={busy}>Show the full adventure (spoilers)</button></p>
            <p className="muted">For anyone planning to run it. If you are going to play it, leave the scenes as a surprise.</p>
          </>
        )}
        {error && <p className="notice error" role="alert">Couldn't load the adventure. {error}</p>}
      </section>

      {full && <Spoilers a={full} />}

      <p><Link to="/" className="account-btn">Back</Link></p>
    </Shell>
  )
}
