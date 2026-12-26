// Writing a Saga (VTTER-236): a title, a summary and an ordered list of adventures that tells one long story. Each
// adventure shows its recommended level, so a GM can see which one fits the party next. Warnings never block saving.
import { useState, type FormEvent, type ReactNode } from 'react'
import { adventuresApi, builtInsApi, mythosApi, profileApi, sagasApi } from './api/client.ts'
import type { Visibility } from './api/types.ts'
import type { Auth } from './auth/useAuth.ts'
import { levelRange, visibilityLabel } from './engine/adventure.ts'
import {
  addableAdventures, draftOfSaga, editingOf, emptySaga, entryKey, FULL_SAGA, isAnyLevel, isFull, isMissing, levelDrops, moveEntry, removeAt,
  SAGA_LIMITS, SAGA_VISIBILITIES, sagaProblems, sortByLevel, unsharedWithFriends, worldChoices, worldMissing,
  type ResolvedEntry, type SagaEditing,
} from './engine/saga.ts'
import { hasAdventures } from './engine/gameChoice.ts'
import { useGame } from './gameContext.ts'
import ExportStory from './ExportStory.tsx'
import GameSetTag from './GameSetTag.tsx'
import Link from './Link.tsx'
import { navigate } from './nav.ts'
import { pathFor } from './router.ts'
import Shell, { LoadState } from './Shell.tsx'
import { useLoad } from './useLoad.ts'

type Status = { status: 'idle' } | { status: 'saving' } | { status: 'saved' } | { status: 'error'; message: string }

const sagaVisibilityHelp = (v: Visibility) =>
  v === 'friends' ? 'You and your friends can read this Saga. Friends see it read-only, and only the adventures you share with them.' : 'Only you can see this Saga.'

/** The list to add from: built-ins and your own adventures in the Saga's GameSet, not already in it. `children` go beside it. */
function AddAdventure({ saga, onAdd, children }: { saga: SagaEditing; onAdd: (entry: ResolvedEntry) => void; children: ReactNode }) {
  const own = useLoad(adventuresApi.list)
  const builtIns = useLoad(builtInsApi.list)
  const [pick, setPick] = useState('')
  const failed = own.state.status === 'error' || builtIns.state.status === 'error'
  const loading = own.state.status !== 'ready' || builtIns.state.status !== 'ready'
  const options = own.state.status === 'ready' && builtIns.state.status === 'ready' ? addableAdventures(saga, own.state.data, builtIns.state.data) : []
  const full = isFull(saga)
  // The picker keeps its place while its list loads or fails, so what is beside it can be used all along.
  return (
    <>
      {own.state.status === 'error' ? <LoadState state={own.state} reload={own.reload} what="your adventures" />
        : builtIns.state.status === 'error' && <LoadState state={builtIns.state} reload={builtIns.reload} what="the built-in adventures" />}
      <div className="form-actions saga-add">
        <label className="field">
          <span>Add an adventure</span>
          <select value={pick} onChange={e => setPick(e.target.value)} disabled={full || options.length === 0}>
            <option value="">{failed ? 'Not loaded' : loading ? 'Loading adventures…' : options.length === 0 ? 'No more adventures to add' : 'Choose…'}</option>
            {options.map(o => (
              <option key={entryKey(o)} value={entryKey(o)}>
                {o.title} · {isAnyLevel(o, saga.gameSet) ? 'Any level' : levelRange(o)}{o.source === 'builtin' ? ' · built-in' : ''}
              </option>
            ))}
          </select>
          {full && <small className="muted">{FULL_SAGA}</small>}
        </label>
        <div className="form-actions">
          <button
            type="button" className="account-btn" disabled={!pick || full}
            onClick={() => {
              const found = options.find(o => entryKey(o) === pick)
              if (found) onAdd(found)
              setPick('')
            }}
          >Add</button>
          {children}
        </div>
      </div>
    </>
  )
}

/**
 * The world a Saga takes place in (VTTER-239): none, or one of your Mythoi in the Saga's GameSet. One deleted since it
 * was picked says so, and the Saga still saves with it until you pick another or clear it.
 */
function WorldPicker({ saga, onPick }: { saga: SagaEditing; onPick: (mythosId: string | null) => void }) {
  const mythoi = useLoad(mythosApi.list)
  if (mythoi.state.status === 'error') return <LoadState state={mythoi.state} reload={mythoi.reload} what="your Mythoi" />
  const choices = mythoi.state.status === 'ready' ? worldChoices(saga, mythoi.state.data) : []
  const missing = worldMissing(saga)
  const listed = choices.some(m => m.id === saga.mythosId)
  return (
    <label className="field">
      <span>Mythos</span>
      <select aria-label="Mythos" value={saga.mythosId ?? ''} disabled={mythoi.state.status !== 'ready'} onChange={e => onPick(e.target.value || null)}>
        <option value="">None</option>
        {saga.mythosId && !listed && (
          <option value={saga.mythosId}>{missing ? 'Mythos no longer available' : saga.mythos && !saga.mythos.missing ? saga.mythos.title : 'Loading…'}</option>
        )}
        {choices.map(m => <option key={m.id} value={m.id}>{m.title}</option>)}
      </select>
      {missing
        ? <small className="warn-text">This Mythos was deleted. Pick another or choose None.</small>
        : <small className="muted">
            The world or universe this Saga takes place in. {saga.mythosId && <Link to={{ name: 'mythos', id: saga.mythosId }}>Open it</Link>}
            {mythoi.state.status === 'ready' && choices.length === 0 && <> You have no Mythos for this game yet: <Link to={{ name: 'mythos', id: 'new' }}>start one</Link>.</>}
          </small>}
    </label>
  )
}

export function SagaForm({ initial, savedId, canShare, back = '/sagas' }: { initial: SagaEditing; savedId: string | null; canShare: boolean; back?: string }) {
  const [saga, setSaga] = useState(initial)
  const [stored, setStored] = useState(savedId ? initial : null) // as last saved, to know if anything changed since
  const [status, setStatus] = useState<Status>({ status: 'idle' })
  const [showProblems, setShowProblems] = useState(false)
  const issues = sagaProblems(saga)
  const busy = status.status === 'saving'
  const set = (patch: Partial<SagaEditing>) => { setSaga(s => ({ ...s, ...patch })); setStatus({ status: 'idle' }) }
  const drops = new Set(levelDrops(saga.adventures, saga.gameSet))
  const unshared = unsharedWithFriends(saga)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (issues.length) return setShowProblems(true)
    await store()
  }

  /** Saves the Saga and gives its id, or null when it couldn't, which the form then says. A new one gets its own address. */
  async function store(): Promise<string | null> {
    setStatus({ status: 'saving' })
    const id = savedId ?? crypto.randomUUID()
    try {
      const saved = await sagasApi.save(id, draftOfSaga({ ...saga, title: saga.title.trim(), summary: saga.summary.trim() }))
      if (savedId === null) {
        navigate(`/sagas/${id}`, { replace: true })
        return id
      }
      const next = editingOf(saved)
      setSaga(next)
      setStored(next)
      setStatus({ status: 'saved' })
      return id
    } catch (err) {
      setStatus({ status: 'error', message: (err as Error).message })
      return null
    }
  }

  /** Write a new adventure for this Saga (VTTER-318). What changed here is saved first, so nothing is lost by leaving. */
  async function onWrite() {
    if (issues.length) return setShowProblems(true)
    const id = savedId !== null && saga === stored ? savedId : await store()
    if (id) navigate(pathFor({ name: 'adventure', id: 'new', sagaId: id }))
  }

  async function onDelete() {
    if (!savedId || !window.confirm(`Delete “${saga.title || 'this Saga'}”? Its adventures are kept. This can't be undone.`)) return
    setStatus({ status: 'saving' })
    try {
      await sagasApi.remove(savedId)
      navigate('/sagas', { replace: true })
    } catch (err) {
      setStatus({ status: 'error', message: (err as Error).message })
    }
  }

  return (
    <form className="form" onSubmit={e => void onSubmit(e)}>
      <section className="panel" aria-labelledby="saga-about-title">
        <div className="panel-head">
          <h2 id="saga-about-title">About</h2>
          <GameSetTag id={saga.gameSet} />
        </div>
        <label className="field">
          <span>Title</span>
          <input value={saga.title} maxLength={SAGA_LIMITS.titleMax} onChange={e => set({ title: e.target.value })} />
        </label>
        <label className="field">
          <span>Summary</span>
          <textarea rows={3} value={saga.summary} maxLength={SAGA_LIMITS.summaryMax} onChange={e => set({ summary: e.target.value })} />
        </label>
        <WorldPicker saga={saga} onPick={mythosId => set({ mythosId, mythos: mythosId === saga.mythos?.id ? saga.mythos : null })} />
        <label className="field">
          <span>Who can read it</span>
          {/* Sharing is a Game Master feature, as for adventures. A Saga already shared stays readable and editable. */}
          <select value={saga.visibility} disabled={!canShare && saga.visibility === 'private'} onChange={e => set({ visibility: e.target.value as Visibility })}>
            {SAGA_VISIBILITIES.map(v => <option key={v} value={v}>{visibilityLabel(v)}</option>)}
          </select>
          <small className="muted">
            {sagaVisibilityHelp(saga.visibility)}
            {!canShare && saga.visibility === 'private' && <> Turn on Game Master in your <Link to="/profile">Profile</Link> to share with friends.</>}
          </small>
        </label>
      </section>

      <section className="panel" aria-labelledby="saga-adventures-title">
        <div className="panel-head">
          <h2 id="saga-adventures-title">Adventures</h2>
          <button type="button" className="account-btn" disabled={saga.adventures.length < 2} onClick={() => set({ adventures: sortByLevel(saga.adventures, saga.gameSet) })}>
            Sort by level
          </button>
        </div>
        {saga.adventures.length === 0 && <p className="muted">No adventures yet. Add them in the order the story is played.</p>}
        <ol className="rows saga-entries">
          {saga.adventures.map((e, i) => {
            const n = i + 1
            const name = isMissing(e) ? `adventure ${n}` : e.title
            return (
              <li key={entryKey(e)} className="row">
                <span className="muted">{n}.</span>
                {isMissing(e)
                  ? <span className="warn-text">Adventure no longer available</span>
                  : (
                    <>
                      {e.source === 'own'
                        ? <Link to={{ name: 'adventure', id: e.id }}><b>{e.title}</b></Link>
                        : <Link to={{ name: 'builtIn', slug: e.id }}><b>{e.title}</b></Link>}
                      {isAnyLevel(e, saga.gameSet)
                        ? <span className="warn-text" title="This adventure covers every level. Set its levels to show where it fits.">Any level</span>
                        : <span className="muted">{levelRange(e)}</span>}
                      {drops.has(i) && <span className="warn-text">Lower level than the one before</span>}
                      {e.source === 'builtin' && <span className="chip-tag">Built-in</span>}
                    </>
                  )}
                <span className="row-actions">
                  <button type="button" className="account-btn" aria-label={`Move ${name} up`} disabled={i === 0}
                    onClick={() => set({ adventures: moveEntry(saga.adventures, i, i - 1) })}>↑</button>
                  <button type="button" className="account-btn" aria-label={`Move ${name} down`} disabled={i === saga.adventures.length - 1}
                    onClick={() => set({ adventures: moveEntry(saga.adventures, i, i + 1) })}>↓</button>
                  <button type="button" className="account-btn" aria-label={`Remove ${name}`}
                    onClick={() => set({ adventures: removeAt(saga.adventures, i) })}>Remove</button>
                </span>
              </li>
            )
          })}
        </ol>
        <AddAdventure saga={saga} onAdd={entry => set({ adventures: [...saga.adventures, entry] })}>
          {hasAdventures(saga.gameSet) && !isFull(saga) && (
            <button type="button" className="account-btn" disabled={busy} onClick={() => void onWrite()}>New adventure</button>
          )}
        </AddAdventure>
        {unshared.length > 0 && (
          <div className="notice warn" role="note">
            <b>Friends can't open {unshared.length === 1 ? 'this adventure' : 'these adventures'}:</b>
            <ul>{unshared.map(e => <li key={e.id}>{e.title}</li>)}</ul>
            Sharing a Saga doesn't share its adventures. Share each one with friends from its own page.
          </div>
        )}
      </section>

      {showProblems && issues.length > 0 && (
        <div className="notice error" role="alert">
          <b>Fix these first:</b>
          <ul>{issues.map(m => <li key={m}>{m}</li>)}</ul>
        </div>
      )}
      {status.status === 'error' && <p className="notice error" role="alert">{status.message}</p>}

      <div className="form-actions">
        <button type="submit" className="account-btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save Saga'}</button>
        <Link to={back} className="account-btn">Back</Link>
        {savedId && <ExportStory kind="saga" id={savedId} />}
        {savedId && <button type="button" className="account-btn danger" disabled={busy} onClick={() => void onDelete()}>Delete</button>}
        <span role="status" className="muted">{status.status === 'saved' && 'Saved'}</span>
      </div>
    </form>
  )
}

/** A blank Saga, in the Mythos it was started from and so in that one's game (VTTER-341). */
async function newSaga(current: string, mythosId?: string): Promise<SagaEditing> {
  if (!mythosId) return emptySaga(current)
  const { id, title, gameSet } = await mythosApi.get(mythosId)
  return { ...emptySaga(gameSet), mythosId: id, mythos: { id, title } }
}

export default function SagaEditor({ auth, id, mythosId }: { auth: Auth; id: string; mythosId?: string }) {
  const isNew = id === 'new'
  const { current } = useGame()
  const saga = useLoad(async () => (isNew ? newSaga(current, mythosId) : editingOf(await sagasApi.get(id))), [id, mythosId])
  const profile = useLoad(profileApi.get)
  const canShare = profile.state.status === 'ready' && profile.state.data.gameMaster

  return (
    <Shell auth={auth} gameSet={saga.state.status === 'ready' ? saga.state.data.gameSet : undefined}>
      <header>
        <p className="eyebrow">{isNew ? 'New Saga' : 'Your Saga'}</p>
        <h1>{isNew ? 'Start a Saga' : 'Edit Saga'}</h1>
        <p className="sub">A series of adventures that tells one long story, in the order it is played.</p>
      </header>
      {saga.state.status !== 'ready'
        ? <LoadState state={saga.state} reload={saga.reload} what="the Saga" />
        : <SagaForm key={`${id}-${mythosId ?? ''}`} initial={saga.state.data} savedId={isNew ? null : id} canShare={canShare} back={mythosId ? `/mythos/${mythosId}` : undefined} />}
    </Shell>
  )
}
