// Writing a Mythos (VTTER-239): the world or universe Sagas take place in, as entries grouped by type. Each entry has text that
// is safe for players and GM notes only the author ever receives: the API strips them for anyone else.
import { useState, type FormEvent } from 'react'
import { mythosApi, profileApi } from './api/client.ts'
import type { MythosDraft, MythosEntry, Visibility } from './api/types.ts'
import type { Auth } from './auth/useAuth.ts'
import { visibilityLabel } from './engine/adventure.ts'
import {
  addEntry, countByType, draftOfMythos, editingOf, emptyMythos, ENTRY_TYPES, entryTypeLabel, groupByType,
  MYTHOS_LIMITS, MYTHOS_VISIBILITIES, mythosProblems, removeEntry, updateEntry,
} from './engine/mythos.ts'
import { useGame } from './gameContext.ts'
import ExportStory from './ExportStory.tsx'
import GameSetTag from './GameSetTag.tsx'
import Link from './Link.tsx'
import { navigate } from './nav.ts'
import Shell, { LoadState } from './Shell.tsx'
import { useLoad } from './useLoad.ts'

type Status = { status: 'idle' } | { status: 'saving' } | { status: 'saved' } | { status: 'error'; message: string }

const mythosVisibilityHelp = (v: Visibility) =>
  v === 'friends' ? 'You and your friends can read this Mythos. Friends see it read-only, and never your GM notes.' : 'Only you can see this Mythos.'

function EntryEditor({ entry, onChange, onRemove }: {
  entry: MythosEntry
  onChange: (patch: Partial<Omit<MythosEntry, 'id'>>) => void
  onRemove: () => void
}) {
  const L = MYTHOS_LIMITS
  const name = entry.name.trim() || 'this entry'
  return (
    <li className="panel mythos-entry">
      <div className="grid">
        <label className="field">
          <span>Name</span>
          <input value={entry.name} maxLength={L.entryNameMax} onChange={e => onChange({ name: e.target.value })} />
        </label>
        <label className="field">
          <span>Type</span>
          <select value={entry.type} onChange={e => onChange({ type: e.target.value })}>
            {ENTRY_TYPES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </label>
      </div>
      <label className="field">
        <span>Description</span>
        <textarea rows={4} value={entry.text} maxLength={L.textMax} onChange={e => onChange({ text: e.target.value })} />
        <small className="muted">What players may read.</small>
      </label>
      <label className="field">
        <span>GM notes</span>
        <textarea rows={2} value={entry.gmNotes} maxLength={L.gmNotesMax} onChange={e => onChange({ gmNotes: e.target.value })} />
        <small className="muted">Only you see these, even when the Mythos is shared.</small>
      </label>
      <div className="row-actions">
        <button type="button" className="account-btn danger" aria-label={`Remove ${name}`} onClick={onRemove}>Remove</button>
      </div>
    </li>
  )
}

export function MythosForm({ initial, savedId, canShare }: { initial: MythosDraft; savedId: string | null; canShare: boolean }) {
  const [mythos, setMythos] = useState(initial)
  const [status, setStatus] = useState<Status>({ status: 'idle' })
  const [showProblems, setShowProblems] = useState(false)
  const [filter, setFilter] = useState<string | null>(null)
  const [newType, setNewType] = useState(ENTRY_TYPES[0].id)
  const issues = mythosProblems(mythos)
  const busy = status.status === 'saving'
  const change = (next: MythosDraft) => { setMythos(next); setStatus({ status: 'idle' }) }
  const set = (patch: Partial<MythosDraft>) => change({ ...mythos, ...patch })
  const counts = countByType(mythos.entries)
  const groups = groupByType(mythos.entries, filter)
  const full = mythos.entries.length >= MYTHOS_LIMITS.maxEntries

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (issues.length) return setShowProblems(true)
    setStatus({ status: 'saving' })
    const id = savedId ?? crypto.randomUUID()
    try {
      const saved = await mythosApi.save(id, draftOfMythos(mythos))
      if (savedId === null) return navigate(`/mythos/${id}`, { replace: true })
      setMythos(editingOf(saved))
      setStatus({ status: 'saved' })
    } catch (err) {
      setStatus({ status: 'error', message: (err as Error).message })
    }
  }

  async function onDelete() {
    if (!savedId || !window.confirm(`Delete “${mythos.title || 'this Mythos'}”? Sagas set in it are kept. This can't be undone.`)) return
    setStatus({ status: 'saving' })
    try {
      await mythosApi.remove(savedId)
      navigate('/mythos', { replace: true })
    } catch (err) {
      setStatus({ status: 'error', message: (err as Error).message })
    }
  }

  return (
    <form className="form" onSubmit={e => void onSubmit(e)}>
      <section className="panel" aria-labelledby="mythos-about-title">
        <div className="panel-head">
          <h2 id="mythos-about-title">About</h2>
          <GameSetTag id={mythos.gameSet} />
        </div>
        <label className="field">
          <span>Title</span>
          <input value={mythos.title} maxLength={MYTHOS_LIMITS.titleMax} onChange={e => set({ title: e.target.value })} />
        </label>
        <label className="field">
          <span>Summary</span>
          <textarea rows={3} value={mythos.summary} maxLength={MYTHOS_LIMITS.summaryMax} onChange={e => set({ summary: e.target.value })} />
        </label>
        <label className="field">
          <span>Who can read it</span>
          {/* Sharing is a Game Master feature, as for adventures and Sagas. One already shared stays readable and editable. */}
          <select value={mythos.visibility} disabled={!canShare && mythos.visibility === 'private'} onChange={e => set({ visibility: e.target.value as Visibility })}>
            {MYTHOS_VISIBILITIES.map(v => <option key={v} value={v}>{visibilityLabel(v)}</option>)}
          </select>
          <small className="muted">
            {mythosVisibilityHelp(mythos.visibility)}
            {!canShare && mythos.visibility === 'private' && <> Turn on Game Master in your <Link to="/profile">Profile</Link> to share with friends.</>}
          </small>
        </label>
      </section>

      <section className="panel" aria-labelledby="mythos-entries-title">
        <div className="panel-head">
          <h2 id="mythos-entries-title">What's in it</h2>
          <label className="field inline">
            <span>Show</span>
            <select value={filter ?? ''} onChange={e => setFilter(e.target.value || null)} aria-label="Show entries of type">
              <option value="">Everything ({mythos.entries.length})</option>
              {ENTRY_TYPES.map(t => <option key={t.id} value={t.id}>{t.label} ({counts[t.id] ?? 0})</option>)}
            </select>
          </label>
        </div>
        {mythos.entries.length === 0 && <p className="muted">No entries yet. Add the places, peoples and powers your Sagas will meet.</p>}
        {mythos.entries.length > 0 && groups.length === 0 && filter && <p className="muted">No {entryTypeLabel(filter)} entries yet.</p>}
        {groups.map(g => (
          <div key={g.type}>
            <h3 className="group-title">{g.label}</h3>
            <ul className="rows mythos-entries">
              {g.entries.map(entry => (
                <EntryEditor
                  key={entry.id}
                  entry={entry}
                  onChange={patch => change(updateEntry(mythos, entry.id, patch))}
                  onRemove={() => change(removeEntry(mythos, entry.id))}
                />
              ))}
            </ul>
          </div>
        ))}
        <div className="grid">
          <label className="field">
            <span>Add an entry</span>
            <select value={newType} onChange={e => setNewType(e.target.value)} disabled={full}>
              {ENTRY_TYPES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
            {full && <small className="muted">A Mythos can hold at most {MYTHOS_LIMITS.maxEntries} entries.</small>}
          </label>
          <div className="field">
            <span aria-hidden="true">&nbsp;</span>
            <button type="button" className="account-btn" disabled={full} onClick={() => {
              change(addEntry(mythos, newType))
              // Show the new entry even when the list is filtered to another type.
              if (filter !== null && filter !== newType) setFilter(newType)
            }}>Add</button>
          </div>
        </div>
      </section>

      {showProblems && issues.length > 0 && (
        <div className="notice error" role="alert">
          <b>Fix these first:</b>
          <ul>{issues.map(m => <li key={m}>{m}</li>)}</ul>
        </div>
      )}
      {status.status === 'error' && <p className="notice error" role="alert">{status.message}</p>}

      <div className="form-actions">
        <button type="submit" className="account-btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save Mythos'}</button>
        <Link to={savedId ? { name: 'mythos', id: savedId } : { name: 'mythosList' }} className="account-btn">Back</Link>
        {savedId && <ExportStory kind="mythos" id={savedId} />}
        {savedId && <button type="button" className="account-btn danger" disabled={busy} onClick={() => void onDelete()}>Delete</button>}
        <span role="status" className="muted">{status.status === 'saved' && 'Saved'}</span>
      </div>
    </form>
  )
}

export default function MythosEditor({ auth, id }: { auth: Auth; id: string }) {
  const isNew = id === 'new'
  const { current } = useGame()
  const mythos = useLoad(() => (isNew ? Promise.resolve(null) : mythosApi.get(id)), [id])
  const profile = useLoad(profileApi.get)
  const canShare = profile.state.status === 'ready' && profile.state.data.gameMaster

  return (
    <Shell auth={auth} gameSet={mythos.state.status === 'ready' ? mythos.state.data?.gameSet : undefined}>
      <header>
        <p className="eyebrow">{isNew ? 'New Mythos' : 'Your Mythos'}</p>
        <h1>{isNew ? 'Start a Mythos' : 'Edit Mythos'}</h1>
        <p className="sub">Write your world or universe once, and set any number of Sagas in it.</p>
      </header>
      {mythos.state.status !== 'ready'
        ? <LoadState state={mythos.state} reload={mythos.reload} what="the Mythos" />
        : <MythosForm key={id} initial={mythos.state.data ? editingOf(mythos.state.data) : emptyMythos(current)} savedId={isNew ? null : id} canShare={canShare} />}
    </Shell>
  )
}
