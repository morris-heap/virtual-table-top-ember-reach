// Writing an adventure (VTTER-71): a title, a level range, an ordered list of scenes and some follow-up hooks.
// Any signed-in player can write one. It is private to its author until a Game Master shares it with friends (VTTER-73).
import { useState, type FormEvent } from 'react'
import { adventuresApi, mapsApi, profileApi, sagasApi } from './api/client.ts'
import type { AdventureDraft, Enemy, FoeAttributes, Visibility } from './api/types.ts'
import type { Auth } from './auth/useAuth.ts'
import {
  addScene, attributeCeiling, attributeKeys, attributeWarnings, draftOf, emptyAdventure, emptyEnemy, emptyNpc, foeLines, levelsOf, LIMITS, LIVE_VISIBILITIES,
  moveScene, problems, removeEnemy, removeNpc, removeScene, rulesOf, SCENE_TYPES, sceneLabel, setSceneEnemyCount, toggleSceneEnemy,
  toggleSceneNpc, updateEnemy, updateNpc, updateScene, visibilityHelp, visibilityLabel, type AdventureRules, type FoeField,
} from './engine/adventure.ts'
import { editingOf, FULL_SAGA, hasOwnAdventure, isFull, withOwnAdventure } from './engine/saga.ts'
import { libraryOf } from './engine/library.ts'
import { hasAdventures, noAdventuresIn } from './engine/gameChoice.ts'
import { useGame } from './gameContext.ts'
import ExportStory from './ExportStory.tsx'
import GameSetTag from './GameSetTag.tsx'
import { EnemyLibrary, NpcLibrary } from './AdventureLibrary.tsx'
import AdventureImages from './AdventureImages.tsx'
import AdventureImport from './AdventureImport.tsx'
import { mapChoices, type MapChoice } from './engine/mapModel.ts'
import CastPortrait from './CastPortrait.tsx'
import { castPortraitApi } from './characters/portrait.ts'
import SceneFields from './SceneFields.tsx'
import Link from './Link.tsx'
import { navigate } from './nav.ts'
import { pathFor } from './router.ts'
import Shell, { LoadState } from './Shell.tsx'
import { useAdventureImages } from './useAdventureImages.ts'
import { useLoad } from './useLoad.ts'

/**
 * The Attributes of a foe or NPC, as the adventure's GameSet names them (GM guide §2.1). Above the tier's cap only
 * warns: the API takes any value from the lowest to the largest cap.
 */
function AttributeFields({ who, attributes, rules, warnings, onChange }: {
  who: string; attributes: FoeAttributes; rules: AdventureRules; warnings: string[]; onChange: (a: FoeAttributes) => void
}) {
  return (
    <fieldset className="field">
      <legend>Attributes {rules.foe.attributesHelp && <span className="muted">({rules.foe.attributesHelp})</span>}</legend>
      <div className="grid">
        {attributeKeys(rules).map((k, i) => (
          <label key={k} className="field">
            <span>{rules.attributes[i]}</span>
            <input
              type="number" min={rules.foe.attributeCaps.min} max={attributeCeiling(rules)} step={1} aria-label={`${who} ${rules.attributes[i]}`}
              value={attributes[k]} onChange={e => onChange({ ...attributes, [k]: Number(e.target.value) })}
            />
          </label>
        ))}
      </div>
      {warnings.length > 0 && <p className="notice" role="status">{warnings.join(' ')}</p>}
    </fieldset>
  )
}

/** One of the stat block's own fields, as the GameSet describes it: a number (optional ones may be blank) or text. */
function FoeFieldInput({ f, enemy, onChange }: { f: FoeField; enemy: Enemy; onChange: (value: number | string | null) => void }) {
  const v = enemy[f.id]
  if (f.type === 'text') {
    return <label className="field"><span>{f.label}</span><input value={typeof v === 'string' ? v : ''} maxLength={f.max ?? LIMITS.lineMax} onChange={e => onChange(e.target.value)} /></label>
  }
  return (
    <label className="field">
      <span>{f.label}{f.optional && ' (optional)'}</span>
      <input
        type="number" value={typeof v === 'number' ? v : ''}
        onChange={e => onChange(e.target.value === '' && f.optional ? null : Number(e.target.value))}
      />
    </label>
  )
}

const lines = (s: string) => s.split('\n')

/** What gets saved: surrounding spaces trimmed, blank lines and hooks dropped. */
function clean(d: AdventureDraft): AdventureDraft {
  const keep = (xs: string[]) => xs.map(x => x.trim()).filter(Boolean)
  const fields = rulesOf(d.gameSet).foe.fields
  const cleanEnemy = (e: Enemy): Enemy => {
    const out: Enemy = { ...e, name: e.name.trim() }
    for (const f of fields) {
      const v = e[f.id]
      if (f.type === 'text' && typeof v === 'string') out[f.id] = v.trim()
      if (f.type === 'lines') out[f.id] = keep(foeLines(e, f))
    }
    return out
  }
  return {
    ...d,
    title: d.title.trim(),
    summary: d.summary.trim(),
    scenes: d.scenes.map(s => ({
      ...s, title: s.title.trim(), readAloud: s.readAloud.trim(), gmNotes: s.gmNotes.trim(),
      checks: s.checks.map(c => ({ ...c, label: c.label.trim() })), rewards: s.rewards.map(r => ({ ...r, text: r.text.trim() })),
    })),
    hooks: keep(d.hooks),
    enemies: d.enemies.map(cleanEnemy),
    npcs: d.npcs.map(n => ({ ...n, name: n.name.trim(), role: n.role.trim(), description: n.description.trim(), secret: n.secret.trim() })),
  }
}

const castIds = (a: Pick<AdventureDraft, 'npcs' | 'enemies'>) => new Set([...a.npcs.map(n => `npcs/${n.id}`), ...a.enemies.map(e => `enemies/${e.id}`)])

type Status = { status: 'idle' } | { status: 'saving' } | { status: 'saved' } | { status: 'error'; message: string }

/** Adds a saved adventure to the end of a Saga, as the Saga is now: it may have changed since this page opened. */
const addToSaga = async (sagaId: string, id: string) => sagasApi.save(sagaId, withOwnAdventure(editingOf(await sagasApi.get(sagaId)), id))

/** The way back to the Saga a saved adventure was written for (VTTER-318). It says so when the adventure isn't in it. */
function SavedForSaga({ sagaId, id }: { sagaId: string; id: string }) {
  const { state } = useLoad(() => sagasApi.get(sagaId), [sagaId, id])
  if (state.status === 'loading') return null
  const back = <Link to={{ name: 'saga', id: sagaId }}>Back to the Saga</Link>
  if (state.status === 'error') return <p className="notice warn" role="alert">This adventure is saved, but its Saga couldn't be opened to check that it is there. {back}</p>
  const { data: saga } = state
  return hasOwnAdventure(saga, id)
    ? <p className="notice">In the Saga <b>{saga.title}</b>. {back}</p>
    : <p className="notice warn" role="alert">This adventure is saved, but it isn't in the Saga <b>{saga.title}</b>. You can add it from the list there. {back}</p>
}

function EditorForm({ initial, savedId, sagaId, canShare, maps }: { initial: AdventureDraft; savedId: string | null; sagaId?: string; canShare: boolean; maps: MapChoice[] | null }) {
  const [draft, setDraft] = useState(initial)
  const [status, setStatus] = useState<Status>({ status: 'idle' })
  const [showProblems, setShowProblems] = useState(false)
  // Portraits belong to the NPCs and foes of the saved adventure (VTTER-224), so one added since has none to set yet.
  const [savedCast, setSavedCast] = useState(() => castIds(initial))
  const portraits = useLoad(() => (savedId ? castPortraitApi.urls(savedId) : Promise.resolve({})), [savedId])
  const [urls, setUrls] = useState<Record<string, string>>({})
  const loadedUrls = portraits.state.status === 'ready' ? portraits.state.data : null
  if (loadedUrls && loadedUrls !== urls) setUrls(loadedUrls) // kept while they are read again, so no portrait blinks
  const images = useAdventureImages(savedId)
  const issues = problems(clean(draft))
  const rules = rulesOf(draft.gameSet)
  const library = libraryOf(draft.gameSet)
  const levels = levelsOf(rules)
  const busy = status.status === 'saving'
  const back = sagaId ? pathFor({ name: 'saga', id: sagaId }) : '/'
  const set = (patch: Partial<AdventureDraft>) => { setDraft(d => ({ ...d, ...patch })); setStatus({ status: 'idle' }) }
  const change = (next: AdventureDraft) => { setDraft(next); setStatus({ status: 'idle' }) }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (issues.length) return setShowProblems(true)
    setStatus({ status: 'saving' })
    const id = savedId ?? crypto.randomUUID()
    try {
      const saved = await adventuresApi.save(id, clean(draft))
      if (savedId === null) {
        // The adventure is safe by now. If adding it fails, the page it goes to says so (SavedForSaga).
        if (sagaId) await addToSaga(sagaId, id).catch(() => {})
        return navigate(pathFor({ name: 'adventure', id, sagaId }), { replace: true })
      }
      setDraft(draftOf(saved))
      setSavedCast(castIds(saved))
      setStatus({ status: 'saved' })
    } catch (err) {
      setStatus({ status: 'error', message: (err as Error).message })
    }
  }

  async function onDelete() {
    if (!savedId || !window.confirm(`Delete “${draft.title || 'this adventure'}”? This can't be undone.`)) return
    setStatus({ status: 'saving' })
    try {
      await adventuresApi.remove(savedId)
      navigate(back, { replace: true })
    } catch (err) {
      setStatus({ status: 'error', message: (err as Error).message })
    }
  }

  return (
    <form className="form" onSubmit={e => void onSubmit(e)}>
      <AdventureImport hasContent={Boolean(draft.title.trim() || draft.scenes.length)} gameSet={draft.gameSet} onImport={d => change({ ...d, visibility: draft.visibility })} />
      <section className="panel" aria-labelledby="about-title">
        <div className="panel-head">
          <h2 id="about-title">About</h2>
          <GameSetTag id={draft.gameSet} />
        </div>
        <label className="field">
          <span>Title</span>
          <input value={draft.title} maxLength={LIMITS.titleMax} onChange={e => set({ title: e.target.value })} />
        </label>
        <label className="field">
          <span>Summary</span>
          <textarea rows={3} value={draft.summary} maxLength={LIMITS.summaryMax} onChange={e => set({ summary: e.target.value })} />
        </label>
        <div className="grid">
          <label className="field">
            <span>Lowest level</span>
            <select value={draft.levelMin} onChange={e => set({ levelMin: Number(e.target.value) })}>
              {levels.map(l => <option key={l} value={l}>{l}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Highest level</span>
            <select value={draft.levelMax} onChange={e => set({ levelMax: Number(e.target.value) })}>
              {levels.map(l => <option key={l} value={l}>{l}</option>)}
            </select>
          </label>
        </div>
        <label className="field">
          <span>Who can read it</span>
          {/* Sharing is a Game Master feature (ADR 0005). An adventure already shared stays readable and editable. */}
          <select
            value={draft.visibility} disabled={!canShare && draft.visibility === 'private'}
            onChange={e => set({ visibility: e.target.value as Visibility })}
          >
            {LIVE_VISIBILITIES.map(v => <option key={v} value={v}>{visibilityLabel(v)}</option>)}
          </select>
          <small className="muted">
            {visibilityHelp(draft.visibility)}
            {!canShare && draft.visibility === 'private' && <> Turn on Game Master in your <Link to="/profile">Profile</Link> to share adventures with friends.</>}
          </small>
        </label>
      </section>

      <AdventureImages adventureId={savedId} images={images} draft={draft} />

      <section className="panel" aria-labelledby="scenes-title">
        <h2 id="scenes-title">Scenes</h2>
        {draft.scenes.length === 0 && <p className="muted">No scenes yet. A scene is one step of the story: a talk, a climb, a trap, a fight.</p>}
        <ol className="scenes">
          {draft.scenes.map((s, i) => (
            <li key={s.id} className="scene">
              <div className="scene-head">
                <b>Scene {i + 1}</b>
                <span className="row-actions">
                  <button type="button" className="account-btn" aria-label={`Move scene ${i + 1} up`} disabled={i === 0} onClick={() => change(moveScene(draft, s.id, -1))}>↑</button>
                  <button type="button" className="account-btn" aria-label={`Move scene ${i + 1} down`} disabled={i === draft.scenes.length - 1} onClick={() => change(moveScene(draft, s.id, 1))}>↓</button>
                  <button type="button" className="account-btn" aria-label={`Remove scene ${i + 1}`} onClick={() => change(removeScene(draft, s.id))}>Remove</button>
                </span>
              </div>
              <div className="grid">
                <label className="field">
                  <span>Title</span>
                  <input value={s.title} maxLength={LIMITS.titleMax} onChange={e => change(updateScene(draft, s.id, { title: e.target.value }))} />
                </label>
                <label className="field">
                  <span>Kind of scene</span>
                  <select value={s.type} onChange={e => change(updateScene(draft, s.id, { type: e.target.value }))}>
                    {SCENE_TYPES.map(t => <option key={t} value={t}>{sceneLabel(t)}</option>)}
                  </select>
                </label>
              </div>
              <SceneFields draft={draft} scene={s} n={i + 1} maps={maps?.filter(m => m.gameSet === draft.gameSet) ?? null} images={images} change={change} />
              {draft.enemies.length + draft.npcs.length === 0
                ? <p className="muted">Add NPCs and enemies below, then choose who is in this scene.</p>
                : (
                  <fieldset className="field">
                    <legend>Who is in this scene</legend>
                    {draft.npcs.map(n => (
                      <label key={n.id}>
                        <input type="checkbox" checked={s.npcs.includes(n.id)} onChange={() => change(toggleSceneNpc(draft, s.id, n.id))} /> {n.name || 'Unnamed NPC'} <span className="muted">(NPC)</span>
                      </label>
                    ))}
                    {draft.enemies.map(en => {
                      const here = s.enemies.find(x => x.id === en.id)
                      return (
                        <span key={en.id} className="row">
                          <label>
                            <input type="checkbox" checked={Boolean(here)} onChange={() => change(toggleSceneEnemy(draft, s.id, en.id))} /> {en.name || 'Unnamed enemy'}
                          </label>
                          {here && (
                            <label>
                              <span className="muted">How many </span>
                              <input type="number" min={1} max={LIMITS.maxCount} value={here.count} aria-label={`How many ${en.name || 'enemies'} in scene ${i + 1}`} onChange={e => change(setSceneEnemyCount(draft, s.id, en.id, Number(e.target.value)))} />
                            </label>
                          )}
                        </span>
                      )
                    })}
                  </fieldset>
                )}
            </li>
          ))}
        </ol>
        <div>
          <button type="button" className="account-btn" disabled={draft.scenes.length >= LIMITS.maxScenes} onClick={() => change(addScene(draft))}>Add scene</button>
        </div>
      </section>

      <section className="panel" aria-labelledby="npcs-title">
        <h2 id="npcs-title">NPCs</h2>
        {draft.npcs.length === 0 && <p className="muted">People the characters meet: allies, rivals, quest-givers.</p>}
        <ul className="scenes">
          {draft.npcs.map((n, i) => (
            <li key={n.id} className="scene">
              <div className="scene-head">
                <b>NPC {i + 1}</b>
                <button type="button" className="account-btn" aria-label={`Remove NPC ${i + 1}`} onClick={() => change(removeNpc(draft, n.id))}>Remove</button>
              </div>
              <CastPortrait
                adventureId={savedId} list="npcs" id={n.id} label={`NPC ${i + 1}`} name={n.name} url={urls[`npcs/${n.id}`]}
                saved={savedCast.has(`npcs/${n.id}`)} onChange={portraits.reload}
              />
              <div className="grid">
                <label className="field"><span>Name</span><input value={n.name} maxLength={LIMITS.nameMax} onChange={e => change(updateNpc(draft, n.id, { name: e.target.value }))} /></label>
                <label className="field"><span>Role</span><input value={n.role} maxLength={LIMITS.lineMax} onChange={e => change(updateNpc(draft, n.id, { role: e.target.value }))} /></label>
                {rules.attitudes && (
                  <label className="field">
                    <span>Attitude</span>
                    <select value={n.attitude} onChange={e => change(updateNpc(draft, n.id, { attitude: e.target.value }))}>
                      {rules.attitudes.options.map(a => <option key={a.id} value={a.id}>{a.label}</option>)}
                    </select>
                  </label>
                )}
              </div>
              <AttributeFields
                who={`NPC ${i + 1}`} attributes={n.attributes}
                rules={rules} warnings={attributeWarnings({ enemies: [], npcs: [n] }, rules)}
                onChange={attributes => change(updateNpc(draft, n.id, { attributes }))}
              />
              <label className="field"><span>Description</span><textarea rows={2} value={n.description} maxLength={LIMITS.textMax} onChange={e => change(updateNpc(draft, n.id, { description: e.target.value }))} /></label>
              <label className="field"><span>Secret (GM only)</span><textarea rows={2} value={n.secret} maxLength={LIMITS.textMax} onChange={e => change(updateNpc(draft, n.id, { secret: e.target.value }))} /></label>
            </li>
          ))}
        </ul>
        <div className="form-actions">
          <button type="button" className="account-btn" disabled={draft.npcs.length >= LIMITS.maxNpcs} onClick={() => change({ ...draft, npcs: [...draft.npcs, emptyNpc(draft.npcs.map(x => x.id), rules)] })}>Create NPC</button>
        </div>
        {library && <NpcLibrary library={library.npcs} added={draft.npcs} rules={rules} onAdd={n => change({ ...draft, npcs: [...draft.npcs, n] })} />}
      </section>

      <section className="panel" aria-labelledby="enemies-title">
        <h2 id="enemies-title">Enemies</h2>
        {draft.enemies.length === 0 && rules.foe.help && <p className="muted">{rules.foe.help}</p>}
        <ul className="scenes">
          {draft.enemies.map((en, i) => {
            const set = (patch: Parameters<typeof updateEnemy>[2]) => change(updateEnemy(draft, en.id, patch))
            return (
              <li key={en.id} className="scene">
                <div className="scene-head">
                  <b>Enemy {i + 1}</b>
                  <button type="button" className="account-btn" aria-label={`Remove enemy ${i + 1}`} onClick={() => change(removeEnemy(draft, en.id))}>Remove</button>
                </div>
                <CastPortrait
                  adventureId={savedId} list="enemies" id={en.id} label={`Enemy ${i + 1}`} name={en.name} url={urls[`enemies/${en.id}`]}
                  saved={savedCast.has(`enemies/${en.id}`)} onChange={portraits.reload}
                />
                <div className="grid">
                  <label className="field"><span>Name</span><input value={en.name} maxLength={LIMITS.nameMax} onChange={e => set({ name: e.target.value })} /></label>
                  <label className="field">
                    <span>Tier</span>
                    <select value={en.tier} onChange={e => set({ tier: e.target.value })}>
                      {rules.foe.tiers.map(t => <option key={t} value={t}>{sceneLabel(t)}</option>)}
                    </select>
                  </label>
                </div>
                <div className="grid">
                  {rules.foe.fields.filter(f => f.type !== 'lines').map(f => (
                    <FoeFieldInput key={f.id} f={f} enemy={en} onChange={value => set({ [f.id]: value })} />
                  ))}
                </div>
                <AttributeFields
                  who={`Enemy ${i + 1}`} attributes={en.attributes}
                  rules={rules} warnings={attributeWarnings({ enemies: [en], npcs: [] }, rules)}
                  onChange={attributes => set({ attributes })}
                />
                {rules.foe.fields.filter(f => f.type === 'lines').map(f => (
                  <label key={f.id} className="field">
                    <span>{f.label} (one per line)</span>
                    <textarea rows={2} value={foeLines(en, f).join('\n')} onChange={e => set({ [f.id]: lines(e.target.value) })} />
                  </label>
                ))}
              </li>
            )
          })}
        </ul>
        <div className="form-actions">
          <button type="button" className="account-btn" disabled={draft.enemies.length >= LIMITS.maxEnemies} onClick={() => change({ ...draft, enemies: [...draft.enemies, emptyEnemy(draft.enemies.map(x => x.id), rules)] })}>Create enemy</button>
        </div>
        {library && <EnemyLibrary library={library.enemies} added={draft.enemies} rules={rules} onAdd={e => change({ ...draft, enemies: [...draft.enemies, e] })} />}
      </section>

      <section className="panel" aria-labelledby="hooks-title">
        <h2 id="hooks-title">Follow-up hooks</h2>
        <label className="field">
          <span>Ideas for what comes next (one per line)</span>
          <textarea rows={3} value={draft.hooks.join('\n')} onChange={e => set({ hooks: lines(e.target.value) })} />
        </label>
      </section>

      {showProblems && issues.length > 0 && (
        <div className="notice error" role="alert">
          <b>Fix these first:</b>
          <ul>{issues.map(m => <li key={m}>{m}</li>)}</ul>
        </div>
      )}
      {status.status === 'error' && <p className="notice error" role="alert">{status.message}</p>}

      <div className="form-actions">
        <button type="submit" className="account-btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save adventure'}</button>
        <Link to={back} className="account-btn">Back</Link>
        {savedId && <ExportStory kind="adventure" id={savedId} />}
        {savedId && <button type="button" className="account-btn danger" disabled={busy} onClick={() => void onDelete()}>Delete</button>}
        <span role="status" className="muted">{status.status === 'saved' && 'Saved'}</span>
      </div>
    </form>
  )
}

export default function AdventureEditor({ auth, id, sagaId }: { auth: Auth; id: string; sagaId?: string }) {
  const isNew = id === 'new'
  const { current } = useGame()
  const adventure = useLoad(() => (isNew ? Promise.resolve(null) : adventuresApi.get(id)), [id])
  // A new adventure for a Saga is in that Saga's game (VTTER-318).
  const saga = useLoad(() => (isNew && sagaId ? sagasApi.get(sagaId) : Promise.resolve(null)), [id, sagaId])
  const forSaga = saga.state.status === 'ready' ? saga.state.data : null
  const gameSet = forSaga?.gameSet ?? current
  // Only a Game Master sees the (not yet working) Share control.
  const profile = useLoad(profileApi.get)
  const canShare = profile.state.status === 'ready' && profile.state.data.gameMaster
  // My maps and the built-in ones, for each scene's stage picker (VTTER-222). A failure leaves the picker with what the scenes already name.
  const maps = useLoad(mapsApi.list)
  const choices = maps.state.status === 'ready' ? mapChoices(maps.state.data) : null

  return (
    <Shell auth={auth} gameSet={adventure.state.status === 'ready' ? adventure.state.data?.gameSet ?? forSaga?.gameSet : undefined}>
      <header>
        <p className="eyebrow">{isNew ? 'New adventure' : 'Your adventure'}</p>
        <h1>{isNew ? 'Write an adventure' : 'Edit adventure'}</h1>
      </header>
      {forSaga && !isFull(forSaga) && <p className="notice">For the Saga <b>{forSaga.title}</b>. Saving adds it to the end. <Link to={{ name: 'saga', id: forSaga.id }}>Back to the Saga</Link></p>}
      {sagaId && !isNew && adventure.state.status === 'ready' && <SavedForSaga sagaId={sagaId} id={id} />}
      {adventure.state.status !== 'ready'
        ? <LoadState state={adventure.state} reload={adventure.reload} what="the adventure" />
        : saga.state.status !== 'ready'
        ? <LoadState state={saga.state} reload={saga.reload} what="the Saga" />
        : isNew && !hasAdventures(gameSet) ? <p className="muted">{noAdventuresIn(gameSet)}</p>
        : forSaga && isFull(forSaga) ? <p className="notice">{FULL_SAGA} <Link to={{ name: 'saga', id: forSaga.id }}>Back to the Saga</Link></p>
        : <EditorForm
            key={id}
            initial={adventure.state.data ? draftOf(adventure.state.data) : emptyAdventure(gameSet)}
            savedId={isNew ? null : id}
            sagaId={sagaId}
            canShare={canShare}
            maps={choices}
          />}
    </Shell>
  )
}
