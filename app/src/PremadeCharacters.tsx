// Start from a pre-made character (VTTER-227): the ones a GameSet offers (engine/premade.ts), on Characters, the new
// character page and a Game's character picker. Choosing one saves a copy as your own, the same way as any other
// character. Draws nothing for a GameSet that has none.
import { useMemo } from 'react'
import type { CharacterSummary } from './api/types.ts'
import { characterLine } from './engine/characterLine.ts'
import { premadeOf } from './engine/premade.ts'
import { useChoosePremade } from './useChoosePremade.ts'

export default function PremadeCharacters({ gameSet, open = false, disabled = false, onCreated }: {
  gameSet: string
  /** Whether the list starts open. */
  open?: boolean
  disabled?: boolean
  onCreated: (character: CharacterSummary) => void
}) {
  const premade = useMemo(() => premadeOf(gameSet), [gameSet])
  const { choose, copying, error } = useChoosePremade(onCreated)
  if (premade.length === 0) return null

  return (
    <details className="premade" open={open}>
      <summary>Start from a pre-made character</summary>
      <p className="muted">Choose one to add a copy to your characters. It's yours to change.</p>
      {error && <p className="notice error" role="alert">{error}</p>}
      <ul className="rows">
        {premade.map(p => (
          <li key={p.id} className="row premade-row">
            <div>
              <b>{p.sheet.name}</b>
              <span className="muted">Level {p.sheet.level} · {characterLine({ ...p.sheet, gameSet })}</span>
              <span>{p.pitch}</span>
              {p.tag && <span className="chip-tag">{p.tag}</span>}
            </div>
            <button type="button" className="account-btn" disabled={disabled || copying} aria-label={`Choose ${p.sheet.name}`} onClick={() => void choose(p)}>Choose</button>
          </li>
        ))}
      </ul>
    </details>
  )
}
