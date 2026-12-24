// Choosing a pre-made character (VTTER-227), from the list on Characters or the pictures on Home (VTTER-320).
import { useState } from 'react'
import type { CharacterSummary } from './api/types.ts'
import { characterRepository, characters as charactersApi } from './characters/current.ts'
import { portraitApi } from './characters/portrait.ts'
import type { PremadeCharacter } from './engine/premade.ts'
import { portraitSrc } from './portraitSrc.ts'

/** Copies the picture that ships with the app into the player's own portrait, which needs the character saved first. */
async function copyPortrait(characterId: string, portrait: string) {
  await characterRepository().flush()
  const image = await (await fetch(portraitSrc(portrait))).blob()
  await portraitApi.upload(characterId, new File([image], 'portrait', { type: image.type }))
}

/** Saves a copy of a pre-made character as your own, its picture included. */
export function useChoosePremade(onCreated: (character: CharacterSummary) => void) {
  const [copying, setCopying] = useState(false)
  const [error, setError] = useState('')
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
  return { choose, copying, error }
}
