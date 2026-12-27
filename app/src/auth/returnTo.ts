// Where someone goes once they have signed in (VTTER-334): the page they had open, so a link to a Game still leads there.
// Pure. An address is only ever read through the app's own routes and written out again, so no other site can be reached.
import { parseRoute, pathFor, type Route } from '../router.ts'

/** The address of the app's own screen at `path`, or Home for anything else. Safe with any stored or typed text. */
export function returnPath(path: unknown): string {
  const route = typeof path === 'string' ? parseRoute(path) : { name: 'notFound' as const }
  return route.name === 'notFound' ? '/' : pathFor(route)
}

/**
 * The address to remember when someone on `path` leaves to sign in. A signed-out visitor's character is on this device and
 * not in their account yet, so they go to the list, which offers to add it.
 */
export function pathToRemember(path: string, signedIn: boolean): string {
  const route = parseRoute(path)
  return route.name === 'character' && route.id !== 'new' && !signedIn ? '/characters' : returnPath(path)
}

/** What a signed-out visitor was on their way to: a Game, another page that needs an account, or nothing that does. */
export type SentTo = 'game' | 'page'
export function sentTo(route: Route): SentTo | undefined {
  switch (route.name) {
    case 'game': case 'gameSettings': return 'game'
    // Each of these shows something of its own to a visitor.
    case 'home': case 'roller': case 'characters': case 'character': case 'library': case 'notFound': return undefined
    default: return 'page'
  }
}

/** Where a failed sign-in goes: back to the link, so trying again still reaches it, or to the front page, which shows the error. */
export function pathAfterFailure(path: unknown): string {
  const back = returnPath(path)
  return sentTo(parseRoute(back)) ? back : '/'
}
