import { parseSheet } from '../../api/src/sheet.ts'
// The New character form (/characters/new): game, name and what the GameSet's sheet asks for, saved as a new character.
// The rest of the sheet is filled in by the guided editor (VTTER-47) once the character exists. Only
// the default GameSet has a sheet, so the game isn't saved yet: a character without one is that GameSet's (VTTER-143).
import { useState, type FormEvent } from 'react'
import { characters as heroesApi } from './characters/current.ts'
import type { HeroSummary } from './api/types.ts'
import { DEFAULT_GAME_SET, gameSetOf } from './engine/gameSets.ts'
import { emptyHero, heroChoices, heroProblems, NAME_MAX, newHeroSheet, type NewHero as Draft } from './engine/hero.ts'

export default function NewHero({ onCreated, onCancel }: { onCreated: (hero: HeroSummary) => void; onCancel: () => void }) {
  const [draft, setDraft] = useState<Draft>(emptyHero)
  const [showProblems, setShowProblems] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const issues = heroProblems(draft)
  const set = (patch: Partial<Draft>) => { setDraft(d => ({ ...d, ...patch })); setError('') }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (issues.length) return setShowProblems(true)
    setSaving(true)
    try {
      const saved = await heroesApi.save(crypto.randomUUID(), parseSheet(newHeroSheet(draft)))
      onCreated(saved)
    } catch (err) {
      setError((err as Error).message)
      setSaving(false)
    }
  }

  return (
    <form className="form" onSubmit={e => void onSubmit(e)} aria-label="New character">
      <label className="field">
        <span>Game</span>
        <select defaultValue={DEFAULT_GAME_SET}>
          <option value={DEFAULT_GAME_SET}>{gameSetOf(DEFAULT_GAME_SET).label}</option>
        </select>
      </label>
      <label className="field">
        <span>Name</span>
        <input value={draft.name} maxLength={NAME_MAX} autoFocus onChange={e => set({ name: e.target.value })} />
      </label>
      <div className="grid">
        {heroChoices().map(c => (
          <label className="field" key={c.field}>
            <span>{c.label}</span>
            <select value={draft.picks[c.field] ?? ''} onChange={e => set({ picks: { ...draft.picks, [c.field]: e.target.value } })}>
              <option value="">Choose…</option>
              {c.names.map(n => <option key={n}>{n}</option>)}
            </select>
          </label>
        ))}
      </div>
      {showProblems && issues.length > 0 && (
        <div className="notice error" role="alert"><ul>{issues.map(i => <li key={i}>{i}</li>)}</ul></div>
      )}
      {error && <p className="notice error" role="alert">{error}</p>}
      <div className="form-actions">
        <button type="submit" className="account-btn primary" disabled={saving}>{saving ? 'Saving…' : 'Create character'}</button>
        <button type="button" className="account-btn" disabled={saving} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  )
}
