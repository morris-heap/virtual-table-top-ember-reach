// A character who has left play (VTTER-159, decision 2026-12-18). The causes and their labels are each GameSet's own
// (data/gamesets/<id>/character.json), so this file names none of them. Pure.
import shipped from '../../../data/gamesets/shipped.json'
import type { LeftPlay } from '../../../api/src/left-play.ts'
import { DEFAULT_GAME_SET } from './gameSets.ts'

export type { LeftPlay }

type CharacterRules = { leftPlay?: { causes: { id: string; label: string }[] } }

/** Each shipped GameSet's left-play causes (data/gamesets/<id>/character.json, through data/gamesets/shipped.json). */
const CAUSES = new Map<string, { id: string; label: string }[]>(
  Object.entries(shipped.gameSets as Record<string, { character?: CharacterRules }>)
    .filter(([, g]) => g.character?.leftPlay)
    .map(([id, g]) => [id, g.character!.leftPlay!.causes]),
)

/** What the player reads for a cause ("Died"), from the character's GameSet. An unknown cause shows as stored. */
export function leftPlayLabel(leftPlay: LeftPlay, gameSet: string = DEFAULT_GAME_SET): string {
  return CAUSES.get(gameSet)?.find(c => c.id === leftPlay.cause)?.label ?? leftPlay.cause
}

export const inPlay = (character: { leftPlay?: LeftPlay | null }) => !character.leftPlay

/** Characters still in play, then those who have left it, each keeping the order given. */
export function splitInPlay<T extends { leftPlay?: LeftPlay | null }>(characters: T[]): { active: T[]; gone: T[] } {
  return { active: characters.filter(inPlay), gone: characters.filter(h => !inPlay(h)) }
}
