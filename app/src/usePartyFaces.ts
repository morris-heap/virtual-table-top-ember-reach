// The portraits of the characters at a Game's table (VTTER-233), by character id. The API sends the image itself to the
// members of the Game, so there is no link that runs out: each is read once, and again when who is at the table changes.
import { useEffect, useState } from 'react'
import { gamesApi } from './api/client.ts'
import type { LiveView } from './api/types.ts'

export type PartyFaces = Record<string, string>

export function usePartyFaces(gameId: string, live: LiveView | null): PartyFaces {
  const [faces, setFaces] = useState<PartyFaces>({})
  const who = (live?.characters ?? []).map(c => c.characterId).sort().join(' ')
  useEffect(() => {
    if (!who) return
    let on = true
    for (const id of who.split(' ')) {
      // The table is playable without them, so one that fails only leaves the initials.
      gamesApi.characterPortrait(gameId, id).then(image => {
        if (on) setFaces(({ [id]: _old, ...rest }) => (image ? { ...rest, [id]: image } : rest))
      }, () => {})
    }
    return () => { on = false }
  }, [gameId, who])
  return faces
}
