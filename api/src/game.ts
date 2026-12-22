// A Game: the table people play an adventure from (data/game.json, docs/adr/0006-games.md).
// The GM owns it. Members join by player ID (invite) or, for a public Game, by its link. Every read checks membership.
import { DEFAULT_GAMESET } from './live-props.ts'
import gameData from '../../data/game.json'
import { BUILT_IN_IDS, builtInId } from './built-in.ts'
import { fail, obj, oneOf, text } from './sheet.ts'

const { limits } = gameData

/** Ids of the built-in adventures, from built-in.ts (the one list of them). */
export { BUILT_IN_IDS }

export interface AdventureRef {
  source: 'builtin' | 'own'
  /** A built-in slug, or the UUID of one of the GM's own adventures. */
  id: string
}

export interface GameDraft {
  name: string
  adventure: AdventureRef
  visibility: 'private' | 'public'
  /** One player on a built-in adventure, no GM and no invites. */
  solo: boolean
  /**
   * The GM asked for this Game to show in the public browse list (VTTER-76). Only meaningful when
   * `visibility` is public: a private Game is never listed, whatever this says.
   */
  listed: boolean
  /**
   * The GameSet the Game plays (ADR 0014 point 5; GameSet alignment, 2026-12-18). Fixed once made. A Game stored before
   * it has none and reads as the default GameSet (`gameSetOfGame`). The handler sets it from the Game's adventure
   * (VTTER-248), and a Game only ever plays adventures of its own GameSet.
   */
  gameSet?: string
  /** What the GM picked of the GameSet's settings (VTTER-220), by id. Read it through `settingValues`: a Game stored before a setting has none. */
  settings?: Record<string, string>
}

/** The GameSet a Game plays: its own, or the default for a Game stored before Games named one. */
export const gameSetOfGame = (game: Pick<GameDraft, 'gameSet'>) => game.gameSet ?? DEFAULT_GAMESET

/**
 * The key a Game's name is reserved under, unique within one GM (ADR 0008). Case and run-of-whitespace
 * differences collide, so "Friday Night" and "friday  night" are the same name. Punctuation is kept, so
 * "Ash & Ember" and "Ash and Ember" are different. The GM's own spelling is what gets stored and shown.
 */
export function nameKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ')
}

/** What the store keeps. `ownerId` is the GM. `memberIds` are Cognito ids and never leave the API. */
export interface GameRecord extends GameDraft {
  id: string
  ownerId: string
  memberIds: string[]
  createdAt: string
  updatedAt: string
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

/**
 * One reference to an adventure: a built-in by its id, or one of the caller's own by UUID. Shared by Games and
 * Sagas (VTTER-236). Only the shape is checked here: whether an own adventure exists is the caller's question.
 */
export function parseAdventureRef(v: unknown, field: string): AdventureRef {
  const a = obj(v, field)
  const source = oneOf(a.source, `${field}.source`, gameData.adventureSources, 'builtin') as AdventureRef['source']
  const given = text(a.id, `${field}.id`, { min: 1, max: 60 }).toLowerCase()
  // A tab that still runs the old app may send a built-in's old id (VTTER-199).
  const id = source === 'builtin' ? builtInId(given) : given
  if (source === 'builtin' && !BUILT_IN_IDS.includes(id)) fail(`${field}.id "${id}" is not a built-in adventure`)
  if (source === 'own' && !UUID.test(id)) fail(`${field}.id must be a UUID`)
  return { source, id }
}

export function parseGame(body: unknown): GameDraft {
  const b = obj(body, 'body')
  const { source, id } = parseAdventureRef(b.adventure, 'adventure')

  if (b.solo !== undefined && typeof b.solo !== 'boolean') fail('solo must be true or false')
  const solo = b.solo === true
  const visibility = oneOf(b.visibility, 'visibility', gameData.visibilities, 'private') as GameDraft['visibility']
  if (solo && source !== 'builtin') fail('A solo Game needs a built-in adventure')
  if (solo && visibility !== 'private') fail('A solo Game is always private')

  if (b.listed !== undefined && typeof b.listed !== 'boolean') fail('listed must be true or false')
  // Only a public Game can be listed, so a private one can never reach the browse index.
  const listed = b.listed === true && visibility === 'public'

  const name = text(b.name, 'name', { min: 1, max: limits.nameMax })
  if (!nameKey(name)) fail('name must have some text in it')
  // The adventure decides the GameSet; the handler sets it once it has read the adventure (VTTER-248).
  return { name, adventure: { source, id }, visibility, solo, listed }
}
