// Which game someone is looking at (VTTER-343): the ones to pick from, what shows while one is picked, and where a page
// goes when it changes. The GameSets say who they are and whether they are ready (about.json). Names no game. Pure.
import { adventureRulesOf } from '../../../api/src/gameset.ts'
import type { HomeGame, LooseEnds } from '../api/types.ts'
import type { Route } from '../router.ts'
import { aboutOf, offeredGameSets } from './about.ts'
import { libraryPath, shelfOf } from './books.ts'
import { DEFAULT_GAME_SET } from './gameSets.ts'

/** The game to show: the one picked while it is offered, else the app's default, else the first there is. */
export function chosenGameSet(picked: string | null | undefined, offered = offeredGameSets()): string {
  if (picked && offered.includes(picked)) return picked
  return offered.includes(DEFAULT_GAME_SET) ? DEFAULT_GAME_SET : offered[0] ?? DEFAULT_GAME_SET
}

/**
 * Whether a thing of this GameSet shows while `current` is picked. One whose game can't be picked shows in every game,
 * or nothing would lead to it.
 */
export const showsIn = (current: string, gameSet: string = DEFAULT_GAME_SET, offered = offeredGameSets()): boolean =>
  gameSet === current || !offered.includes(gameSet)

/**
 * Your Games of the other games that Home still shows: one being played now, and one you were added to and haven't
 * brought a character to yet, which is what an invitation is.
 */
export const waitingElsewhere = (games: HomeGame[], shows: (gameSet?: string) => boolean): HomeGame[] =>
  games.filter(g => !shows(g.gameSet) && (g.now.status === 'running' || (g.role === 'player' && !g.solo && !g.now.characterId && g.now.status !== 'finished')))

/** What no Mythos leads to, in the games that show. An API from before VTTER-343 sends only the totals. */
export function looseIn(loose: LooseEnds, shows: (gameSet?: string) => boolean): { sagas: number; adventures: number } {
  if (!loose.byGameSet) return loose
  const here = Object.entries(loose.byGameSet).filter(([id]) => shows(id)).map(([, n]) => n)
  return { sagas: here.reduce((n, x) => n + x.sagas, 0), adventures: here.reduce((n, x) => n + x.adventures, 0) }
}

/** Can this game's adventures be written? A game played another way has no rules for them. */
export const hasAdventures = (gameSet: string): boolean => !!adventureRulesOf(gameSet)

/** Can a character be made in it? A saved character names no GameSet yet, so it is always the default one's. */
export const hasCharacters = (gameSet: string): boolean => gameSet === DEFAULT_GAME_SET

export const noAdventuresIn = (gameSet: string) => `${aboutOf(gameSet).label} isn't played from adventures.`
export const noCharactersIn = (gameSet: string) => `Characters for ${aboutOf(gameSet).label} can't be made here yet.`

/**
 * Where to go once another game is picked, or null to stay. A list stays, and shows the new game's. One thing belongs to
 * its own game, so its page gives way to the list it is in. The Library opens on the new game's books, if it has any.
 */
export function afterSwitch(route: Route, to: string): string | null {
  switch (route.name) {
    case 'character': return '/characters'
    case 'adventure': case 'builtIn': return '/adventures'
    case 'saga': return '/sagas'
    case 'mythos': case 'mythosEdit': return '/mythos'
    case 'map': case 'newMap': return '/maps'
    case 'library': return shelfOf(to) ? libraryPath(to, to) : '/'
    case 'game': case 'gameSettings': case 'slice': return '/'
    default: return null
  }
}
