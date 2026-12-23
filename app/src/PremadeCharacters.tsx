// Start from a pre-made character (VTTER-227): the ones a GameSet offers (engine/premade.ts), on Characters, the new
// character page and a Game's character picker. Choosing one saves a copy as your own, the same way as any other
// character. Draws nothing for a GameSet that has none.
import { useMemo, useState } from 'react'
import type { CharacterSummary } from './api/types.ts'
import { characterRepository, characters as charactersApi } from './characters/current.ts'
import { portraitApi } from './characters/portrait.ts'
import { characterLine } from './engine/characterLine.ts'
import { premadeOf, type PremadeCharacter } from './engine/premade.ts'
import { portraitSrc } from './portraitSrc.ts'

/** Copies the picture that ships with the app into the player's own portrait, which needs the character saved first. */
async function copyPortrait(characterId: string, portrait: string) {
  await characterRepository().flush()
  const image = await (await fetch(portraitSrc(portrait))).blob()
  await portraitApi.upload(characterId, new File([image], 'portrait', { type: image.type }))
}

export default function PremadeCharacters({ gameSet, open = false, disabled = false, onCreated }: {
  gameSet: string
  /** Whether the list starts open. */
  open?: boolean
  disabled?: boolean
  onCreated: (character: CharacterSummary) => void
}) {
  const premade = useMemo(() => premadeOf(gameSet), [gameSet])
  const [copying, setCopying] = useState(false)
  const [error, setError] = useState('')
  if (premade.length === 0) return null

  async function choose({ sheet, portrait }: PremadeCharacter) {
    setCopying(true)
    setError('')
    try {
      const saved = await charactersApi.save(crypto.randomUUID(), sheet)
      // The character is whole without its picture, and its owner can add one later.
      if (portrait) await copyPortrait(saved.id, portrait).catch(() => {})
      onCreated(saved)
    } catch (err) {
      setError((err as Error).message)
    }
    setCopying(false)
  }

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
