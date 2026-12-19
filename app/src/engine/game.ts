// Pure helpers for Games (VTTER-72). The rules live in the API (api/src/game.ts); these shape the screens.
import gameData from '../../../data/game.json'
import shipped from '../../../data/gamesets/shipped.json'
import type { AdventureRef, GameDraft, GameMember } from '../api/types.ts'
import { PLAYER_ID } from '../product.ts'
import { DEFAULT_GAME_SET } from './gameSets.ts'

export const GAME_LIMITS = gameData.limits

/** A GameSet's advice on party size (`party` in data/gamesets/<id>/hero.json). Undefined when it gives none. */
export interface PartyAdvice { recommendedMax: number; why: string }
const HERO_RULES = shipped.gameSets as Record<string, { hero?: { party?: PartyAdvice } }>
export const partyAdvice = (gameSet: string = DEFAULT_GAME_SET): PartyAdvice | undefined =>
  (Object.hasOwn(HERO_RULES, gameSet) ? HERO_RULES[gameSet].hero?.party : undefined)

/** Accepts what people paste: any case, stray spaces. Returns the clean ID, or null. */
export function cleanPlayerId(input: string): string | null {
  const id = input.trim().toUpperCase()
  return PLAYER_ID.test(id) ? id : null
}

export function newGame(name: string, adventure: AdventureRef, solo: boolean): GameDraft {
  // Private and unlisted to start with: listing a Game is always the GM's own choice (VTTER-76).
  return { name: name.trim().slice(0, GAME_LIMITS.nameMax) || 'New Game', adventure, visibility: 'private', solo, listed: false }
}

/**
 * Why a listed Game cannot be joined right now, or null when it can be (VTTER-76).
 * Being past the recommended party size is not a reason: that is advice, never a block.
 */
export function joinBlocker(game: { full: boolean; joined: boolean }): string | null {
  if (game.joined) return null
  return game.full ? `This table is full (${GAME_LIMITS.maxMembers} people).` : null
}

/** The same advice as partyWarning, for a browse row where only the hero count is known. */
export function heroCountWarning(heroes: number, gameSet?: string): string | null {
  const advice = partyAdvice(gameSet)
  return advice && heroes > advice.recommendedMax
    ? `${heroes} characters already, past the recommended ${advice.recommendedMax}.`
    : null
}

/** The link a GM shares so people can join a public Game. */
export function gameLink(origin: string, id: string): string {
  return `${origin}/games/${id}`
}

/** Players besides the GM. */
export function playerCount(members: GameMember[]): number {
  return members.filter(m => m.role === 'player').length
}

/** Heroes at the table. Each hero takes a turn, so this is what the party-size advice counts (VTTER-77). */
export function heroCount(members: GameMember[]): number {
  return members.filter(m => m.hero !== null).length
}

/**
 * Turns slow down past the GameSet's recommended party, for the reason it gives.
 * Advice only: there is no hard cap. Null while the table is comfortable, or when the GameSet gives no advice.
 */
export function partyWarning(members: GameMember[], gameSet?: string): string | null {
  const advice = partyAdvice(gameSet)
  const n = heroCount(members)
  return advice && n > advice.recommendedMax ? `${n} characters. ${advice.why}` : null
}

export function memberName(m: GameMember): string {
  return m.displayName || m.playerId || 'A player'
}
