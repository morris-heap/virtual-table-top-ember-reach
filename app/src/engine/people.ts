// Who is at the table, as portraits along the bottom of a Game's table screen (VTTER-348). Pure. It names no game and shows
// none of a game's values: only people, their characters' names, who is here (the API says) and whose turn it is.
import type { CalledView } from '../../../api/src/table-checks.ts'
import type { Game } from '../api/types.ts'
import { memberName } from './game.ts'

export interface Person {
  key: string
  /** The character's name, or the GM's own. */
  name: string
  /** Under the name: who plays the character, or what the GM is. */
  by: string
  /** The character whose sheet it opens. The GM's portrait has none. */
  characterId?: string
  /** Do they have the Game open? Only the GM shows without. */
  here: boolean
  /** Is it this character's turn? */
  acting: boolean
  /** For the GM alone: what they rolled for the newest check, or that they were asked (VTTER-347). */
  asked?: { total?: number }
}

/**
 * The GM first, there or not, then the character of everyone who has the Game open and brought one, in the order they joined.
 * A GM who brought a character is there twice. A solo Game has no GM. `acting` holds the ids of whose turn it is, and `check`
 * is one whose rolls to show, for the GM.
 */
export function peopleAt(game: Pick<Game, 'members' | 'solo'>, acting: string[] = [], check?: Pick<CalledView, 'seats'>): Person[] {
  // This page is open, so its own member is here whatever the last heartbeat said.
  const here = (m: Game['members'][number]) => m.mine || !!m.online
  const askedOf = (id: string) => {
    const seat = check?.seats.find(s => s.characterId === id)
    return seat ? { asked: seat.result ? { total: seat.result.total } : {} } : {}
  }
  const gm = game.solo ? undefined : game.members.find(m => m.role === 'gm')
  return [
    ...(gm ? [{ key: 'gm', name: memberName(gm), by: 'Game Master', here: here(gm), acting: false }] : []),
    ...game.members.flatMap(m => (m.character && here(m)
      ? [{ key: m.character.id, name: m.character.name, by: m.mine ? 'you' : memberName(m), characterId: m.character.id, here: true, acting: acting.includes(m.character.id), ...askedOf(m.character.id) }]
      : [])),
  ]
}
