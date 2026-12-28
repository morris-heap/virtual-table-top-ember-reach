// One character's sheet: a read-only View and a guided Edit (VTTER-47, docs/mockups/), with durable autosave.
import { useState, useSyncExternalStore } from 'react'
import { gameSetOfCharacter, parseSheet } from '../../../api/src/sheet.ts'
import { withKept } from '../../../api/src/sheet-definition.ts'
import type { Character } from '../api/types.ts'
import type { Auth } from '../auth/useAuth.ts'
import { creationSteps, isGuided, openSheet, type CharacterSheet } from '../engine/sheet.ts'
import { findSheetRules, type SheetRules } from '../engine/sheetScreen.ts'
import { characterRepository } from './current.ts'
import { exportCharacter } from './repository.ts'
import LazyPractice from './LazyPractice.tsx'
import Portrait from './Portrait.tsx'
import { RulesButton } from '../RulesButton.tsx'
import SheetEdit from './SheetEdit.tsx'
import SheetView from './SheetView.tsx'

type Mode = 'view' | 'edit'

/** The sheet of a character, drawn as its GameSet says (data/gamesets/<id>/screen.json, VTTER-255). */
export default function SheetEditor({ character, auth }: { character: Character; auth: Auth }) {
  const rules = findSheetRules(gameSetOfCharacter(character))
  if (!rules) return <p className="notice" role="status">The app can't show this game's character sheets yet.</p>
  return <Editor character={character} auth={auth} rules={rules} />
}

function Editor({ character, auth, rules }: { character: Character; auth: Auth; rules: SheetRules }) {
  const { def } = rules
  const repo = characterRepository()
  const state = useSyncExternalStore(repo.subscribe, repo.snapshot)
  const [draft, setDraft] = useState<CharacterSheet>(() => openSheet(character, rules))
  // The last draft that passed validation: the View shows this, never a half-typed value.
  const [valid, setValid] = useState(draft)
  const [error, setError] = useState('')
  const [mode, setMode] = useState<Mode>(() => (isGuided(draft, rules) && creationSteps(draft, rules).some(s => !s.done) ? 'edit' : 'view'))
  const signedIn = auth.state.status === 'signedIn'
  const message = error || state.error?.message || ''

  function change(edited: CharacterSheet) {
    const next = withKept(def, edited)
    setDraft(next)
    try {
      const sheet = parseSheet(next, def.gameSet)
      setError('')
      setValid(next)
      void repo.save(character.id, sheet).catch(e => setError(e.message))
    } catch (e) { setError((e as Error).message) }
  }
  function download() {
    try {
      const url = URL.createObjectURL(new Blob([exportCharacter(valid)], { type: 'application/json' }))
      const link = document.createElement('a')
      link.href = url; link.download = `${character.id}.json`; link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (e) { setError((e as Error).message) }
  }

  return <section className="cs-page">
    <div className="cs-toolbar">
      <div className="cs-mode" role="group" aria-label="Sheet mode">
        <button type="button" aria-pressed={mode === 'view'} onClick={() => setMode('view')}>View</button>
        <button type="button" aria-pressed={mode === 'edit'} onClick={() => setMode('edit')}>Edit</button>
      </div>
      <div className="cs-toolbar-end">
        <span className="cs-saved" role="status" aria-live="polite">{error ? '' : state.error?.message ?? state.message}</span>
        {state.error && <button className="account-btn" onClick={() => void repo.flush()}>Retry save</button>}
        {state.error && 'status' in state.error && state.error.status === 401 && <button className="account-btn" onClick={auth.signIn}>Sign in again</button>}
        <RulesButton />
        <button className="account-btn" onClick={download}>Export JSON</button>
        {mode === 'edit' && <button className="account-btn primary" onClick={() => setMode('view')}>Done</button>}
      </div>
    </div>
    {error && <p className="notice error" role="alert">{error}</p>}
    {mode === 'view'
      ? <SheetView
        sheet={valid} rules={rules} portrait={<Portrait characterId={character.id} signedIn={signedIn} editable={false} />}
        practice={(row, name, close) => <LazyPractice sheet={valid} gameSet={def.gameSet} row={row} name={name} close={close} />}
      />
      : <>
        <header className="cs-header"><p className="eyebrow">Level {draft.level} · {def.summary.map(f => draft[f]).join(' ')}</p><h1>{draft.name || 'Your character'}</h1></header>
        <SheetEdit sheet={draft} rules={rules} change={change} error={message} portrait={<Portrait characterId={character.id} signedIn={signedIn} editable />} />
      </>}
  </section>
}
