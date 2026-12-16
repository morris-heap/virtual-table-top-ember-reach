// The live shared table (VTTER-87, docs/adr/0017-live-shared-table.md): pure helpers for the Game page. The API holds the
// state, checks every change and decides who may make it; these only shape what the page shows and when it re-reads.
// Numbers come from /data, so the app and the API agree.
import core from '../../../data/core.json'
import gameData from '../../../data/game.json'
import type { Chips, LiveHero } from '../api/types.ts'

export const LIVE = gameData.live
export const CHIPS = core.chips
export type ChipColour = 'white' | 'red' | 'blue'
export const CHIP_COLOURS: { id: ChipColour; worth: number }[] = CHIPS.colours as { id: ChipColour; worth: number }[]

/** The page pings its socket this often, inside API Gateway's 10-minute idle timeout. */
export const PING_MS = LIVE.pingSeconds * 1000

/** Chips that count toward the cap. Mythic chips sit outside it (§6.7). */
export const chipCount = (c: Chips) => CHIP_COLOURS.reduce((n, { id }) => n + c[id], 0)
/** What the chips are worth in Heat. */
export const chipWorth = (c: Chips) => CHIP_COLOURS.reduce((n, { id, worth }) => n + c[id] * worth, 0)

/** Mythic chips held across the table, so a page can grey out "+" once both are out. */
export const mythicHeld = (heroes: LiveHero[]) => heroes.reduce((n, h) => n + h.state.chips.mythic, 0)

/** Can this hero take one more chip of a colour? Mythic chips are limited by how many exist, not by the cap. */
export function canTakeChip(hero: LiveHero, colour: ChipColour | 'mythic', heroes: LiveHero[]): boolean {
  if (colour === 'mythic') return mythicHeld(heroes) < CHIPS.mythicTotal
  return chipCount(hero.state.chips) < hero.max.chipCap
}

/** The hero's chips with one more (or one fewer) of a colour, never below zero. */
export function stepChips(c: Chips, colour: ChipColour | 'mythic', by: 1 | -1): Chips {
  return { ...c, [colour]: Math.max(0, c[colour] + by) }
}

/** What the page does about a message on its socket. A message carries no state, only that something changed. */
export type SocketAction = 'fetch-live' | 'reload-game' | 'none'

export function socketAction(data: unknown, rev: number | null): SocketAction {
  if (typeof data !== 'string') return 'none'
  let msg: unknown
  try {
    msg = JSON.parse(data)
  } catch {
    return 'none'
  }
  if (!msg || typeof msg !== 'object') return 'none'
  const m = msg as { type?: unknown; rev?: unknown }
  if (m.type === 'roster') return 'reload-game'
  // A change this page already has (its own, echoed back) needs no second read.
  if (m.type === 'changed') return typeof m.rev === 'number' && rev !== null && m.rev <= rev ? 'none' : 'fetch-live'
  return 'none'
}

/** How long to wait before reconnecting: 1 s, 2 s, 4 s … up to 30 s. */
export const reconnectDelay = (attempt: number) => Math.min(1000 * 2 ** attempt, 30_000)

/** The socket address with its ticket. The ticket works once and only for a few seconds. */
export const socketAddress = (url: string, ticket: string) => `${url}${url.includes('?') ? '&' : '?'}ticket=${encodeURIComponent(ticket)}`
