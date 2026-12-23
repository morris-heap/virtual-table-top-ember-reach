// The scene the GM is running (VTTER-156): its read-aloud text and notes, its foes, its end, and where to go next: the next
// scene, any other, or one made up on the spot. The written order is the GM's prep, so nothing here stops a move. The API
// sends all of it to the GM alone, and players see only the stage change. What lasts a scene is the GameSet's.
import { useState } from 'react'
import { EndAdventure } from './AdventurePlay.tsx'
import type { Game, LiveView } from './api/types.ts'
import { emptyScene, LIMITS, rulesOf, sceneLabel } from './engine/adventure.ts'
import { sceneRun } from './engine/sceneRun.ts'
import SceneBody from './SceneBody.tsx'
import { SlideControls } from './StageImage.tsx'
import { besidesMap, firstChoices, startOf, tickedAtFirst } from './engine/fightStart.ts'
import type { LiveTable as Live } from './useLiveTable.ts'

type Words = { title: string; readAloud: string; gmNotes: string }
const BLANK: Words = { title: 'Improvised scene', readAloud: '', gmNotes: '' }

export default function ScenePanel({ game, table, mapName, endFirst, onEndFirst, onMove }: {
  game: Game; table: Live; mapName: (id: string) => string | undefined
  /** Moving on ends this scene first. */
  endFirst: boolean; onEndFirst: (on: boolean) => void
  onMove: (sceneId: string) => void
}) {
  const [form, setForm] = useState<'open' | 'edit' | null>(null)
  const [asking, setAsking] = useState(false)
  // Which adventure was ended from here, so what was written back stays readable after it.
  const [ending, setEnding] = useState<number | null>(null)
  const { live, busy, change } = table
  if (game.role !== 'gm' || !live) return null
  const status = live.play?.status ?? 'running'
  const under = status === 'running' || status === 'paused'
  const played = live.play?.played.length ?? 0
  if (!under && !(status === 'finished' && ending === played)) return null

  const scenes = game.adventureContent?.scenes ?? []
  const improvised = live.improvised ?? []
  const { sceneId = null } = live.stage
  const run = sceneRun(scenes, improvised, sceneId)
  const here = run.written ?? run.improvised
  const ended = live.sceneEnded === true
  const rules = rulesOf(live.gameSet)
  const others = [...scenes, ...improvised].filter(s => s.id !== sceneId)
  const endScene = () => { setAsking(false); void change({ scene: { do: 'end' } }) }
  const save = async (words: Words) => {
    const took = await change({ scene: form === 'edit' && run.improvised ? { do: 'edit', id: run.improvised.id, ...words } : { do: 'open', end: endFirst, ...words } })
    if (!took) return
    if (form === 'open') onEndFirst(true)
    setForm(null)
  }
  return (
    <section className="panel" aria-labelledby="scene-title">
      <h2 id="scene-title">Scene</h2>
      {under && (
        <>
          {here
            ? (
              <div className="scene">
                <div className="scene-head">
                  <b>{here.title}</b> <span className="chip-tag">{run.written ? sceneLabel(run.written.type) : 'Improvised'}</span>
                  {ended && <span className="chip-tag">Ended</span>}
                  {run.improvised && form === null && <button type="button" className="account-btn" disabled={busy} onClick={() => setForm('edit')}>Edit</button>}
                </div>
                {form !== 'edit' && <SceneBody scene={run.written ?? { ...emptyScene(here.id), ...run.improvised }} rules={rules} mapName={mapName} />}
              </div>
            )
            : <p className="muted">The table is in no scene.</p>}
          {live.stage.slides && !game.solo && (
            <div className="scene-slides" role="group" aria-label="This scene's images">
              <span>{live.stage.slides.count > 1 ? 'Images' : 'Image'}</span>
              <SlideControls slides={live.stage.slides} solo={game.solo} change={change} busy={busy} />
            </div>
          )}
          {form === 'edit' && run.improvised && <SceneForm key={run.improvised.id} start={run.improvised} verb="Save" busy={busy} onSave={save} onCancel={() => setForm(null)} />}

          {status === 'running' && !ended && <SceneFoes live={live} busy={busy} change={change} />}

          {here && !ended && (asking
            ? (
              <p className="notice">
                A fight is under way. Ending the scene ends it too.{' '}
                <button type="button" disabled={busy} onClick={endScene}>End both</button>{' '}
                <button type="button" onClick={() => setAsking(false)}>Cancel</button>
              </p>
            )
            : <p><button type="button" className="account-btn" disabled={busy} onClick={() => (live.fight && !live.fight.over ? setAsking(true) : endScene())}>End the scene</button></p>)}
          {here && ended && <Ended live={live} busy={busy} running={status === 'running'} change={change} />}

          {run.last && <p className="muted">This is the last scene as written.</p>}
          {form !== 'open' && (
            <div className="scene-go" role="group" aria-label="Move on">
              {here && !ended && (
                <label className="check">
                  <input type="checkbox" checked={endFirst} onChange={e => onEndFirst(e.target.checked)} />
                  <span>End this scene as you move on{endFirst && live.fight ? ', and its fight' : ''}</span>
                </label>
              )}
              <div className="form-actions">
                {run.next && <button type="button" className="account-btn primary" disabled={busy} onClick={() => onMove(run.next!.id)}>Next: {run.next.title}</button>}
                {run.back && <button type="button" className="account-btn" disabled={busy} onClick={() => onMove(run.back!.id)}>Back to {run.back.title}</button>}
                <button type="button" className="account-btn" disabled={busy || improvised.length >= LIMITS.maxImprovisedScenes} onClick={() => setForm('open')}>Improvise a scene…</button>
              </div>
              {others.length > 0 && (
                <label className="field">
                  <span>Go to any scene</span>
                  <select value="" disabled={busy} onChange={e => onMove(e.target.value)}>
                    <option value="" disabled>Pick a scene…</option>
                    {scenes.filter(s => s.id !== sceneId).map(s => <option key={s.id} value={s.id}>{s.title}</option>)}
                    {improvised.some(s => s.id !== sceneId) && (
                      <optgroup label="Improvised">{improvised.filter(s => s.id !== sceneId).map(s => <option key={s.id} value={s.id}>{s.title}</option>)}</optgroup>
                    )}
                  </select>
                </label>
              )}
              {improvised.length >= LIMITS.maxImprovisedScenes && <Forget scenes={improvised.filter(s => s.id !== sceneId)} busy={busy} onForget={id => void change({ scene: { do: 'remove', id } })} />}
            </div>
          )}
          {form === 'open' && <SceneForm start={BLANK} verb="Open it" busy={busy} onSave={save} onCancel={() => setForm(null)} />}
        </>
      )}
      {(run.last || !under) && <EndAdventure table={table} under={under} onEnding={() => setEnding(played + 1)} />}
    </section>
  )
}

/** The scene's own foes, into a fight in one step. The Fight panel below starts any other. */
function SceneFoes({ live, busy, change }: { live: LiveView; busy: boolean; change: Live['change'] }) {
  const setup = live.fightSetup
  if (!setup?.scene.length) return null
  const line = setup.scene.map(f => `${f.count > 1 ? `${f.count} ` : ''}${setup.foes.find(x => x.id === f.id)?.name ?? f.id}`).join(', ')
  // Those standing on the map are its tokens; only the rest are counted (VTTER-306).
  const fight = startOf(setup, besidesMap(setup), t => tickedAtFirst(t) && setup.scene.some(f => f.id === t.entry), firstChoices(setup))
  const start = () => void change({ fight })
  return (
    <p>
      Foes: {line}{' '}
      <button type="button" className="account-btn" disabled={busy || !(fight.foes.length || fight.tokens?.length)} onClick={start}>Start the fight</button>
    </p>
  )
}

/** After a scene: what is over with it, and the rests the GM may offer before the next. */
function Ended({ live, busy, running, change }: { live: LiveView; busy: boolean; running: boolean; change: Live['change'] }) {
  const { rests = [], sceneEnd } = rulesOf(live.gameSet)
  return (
    <div className="notice" role="status">
      <p>The scene has ended.{sceneEnd?.help && ` ${sceneEnd.help}`}</p>
      {running && !live.rest && !live.fight && rests.length > 0 && live.characters.length > 0 && (
        <div className="form-actions" role="group" aria-label="Offer a rest">
          {rests.map(r => (
            <button key={r.id} type="button" className="account-btn" disabled={busy} onClick={() => void change({ rest: { do: 'offer', id: r.id } })}>Offer a {r.label.toLowerCase()}</button>
          ))}
        </div>
      )}
    </div>
  )
}

/** A Game keeps only so many improvised scenes, so an old one makes room for a new one. */
function Forget({ scenes, busy, onForget }: { scenes: { id: string; title: string }[]; busy: boolean; onForget: (id: string) => void }) {
  return (
    <>
      <p className="fine">This Game keeps {LIMITS.maxImprovisedScenes} improvised scenes. Delete one to open another.</p>
      <ul className="rows">
        {scenes.map(s => (
          <li key={s.id} className="row rest-row"><b>{s.title}</b><button type="button" className="account-btn" disabled={busy} aria-label={`Delete ${s.title}`} onClick={() => onForget(s.id)}>Delete</button></li>
        ))}
      </ul>
    </>
  )
}

function SceneForm({ start, verb, busy, onSave, onCancel }: { start: Words; verb: string; busy: boolean; onSave: (w: Words) => Promise<void>; onCancel: () => void }) {
  const [title, setTitle] = useState(start.title)
  const [readAloud, setReadAloud] = useState(start.readAloud)
  const [gmNotes, setGmNotes] = useState(start.gmNotes)
  return (
    <form className="form" aria-label="Improvised scene" onSubmit={e => { e.preventDefault(); void onSave({ title: title.trim(), readAloud: readAloud.trim(), gmNotes: gmNotes.trim() }) }}>
      <label className="field"><span>Title (only you see this)</span><input value={title} maxLength={LIMITS.titleMax} onChange={e => setTitle(e.target.value)} /></label>
      <label className="field"><span>Read aloud</span><textarea rows={3} value={readAloud} maxLength={LIMITS.readAloudMax} onChange={e => setReadAloud(e.target.value)} /></label>
      <label className="field"><span>GM notes</span><textarea rows={3} value={gmNotes} maxLength={LIMITS.gmNotesMax} onChange={e => setGmNotes(e.target.value)} /></label>
      <div className="form-actions">
        <button type="submit" className="account-btn primary" disabled={busy || !title.trim()}>{verb}</button>
        <button type="button" className="account-btn" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  )
}
