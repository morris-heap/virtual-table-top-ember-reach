// The app's few screens, as pure functions so they are unit-testable. The browser side is in nav.tsx.
// The Cognito sign-in returns to the site root, so `/` must stay the home screen (auth/session.ts).
import { PLAYER_ID as PLAYER_ID_UPPER, SLICE_GAMESETS } from './product.ts'

export type Route =
  | { name: 'home' }
  | { name: 'profile' }
  | { name: 'roller' }
  /** All your characters. */
  | { name: 'characters' }
  /** One of your characters, or `new` to make one. */
  | { name: 'character'; id: string }
  /** Built-in adventures and the ones you wrote. */
  | { name: 'adventures' }
  /** A user-written adventure, or `new` for the blank editor, written for one of your Sagas with `sagaId` (VTTER-318). */
  | { name: 'adventure'; id: string; sagaId?: string }
  /** A Saga you wrote, or `new` for a blank one (VTTER-236), started in one of your Mythoi with `mythosId` (VTTER-341). */
  | { name: 'saga'; id: string; mythosId?: string }
  /** All your Sagas, by Mythos (VTTER-319). */
  | { name: 'sagas' }
  /** Your Mythoi, and the ones friends shared (VTTER-341). */
  | { name: 'mythosList' }
  /** A Mythos you wrote with its Sagas, entries and maps (VTTER-319), or `new` to start one (VTTER-239). */
  | { name: 'mythos'; id: string }
  /** The editor of a Mythos you wrote. */
  | { name: 'mythosEdit'; id: string }
  /** A built-in adventure, read-only. */
  | { name: 'builtIn'; slug: string }
  /** Your maps (VTTER-74). */
  | { name: 'maps' }
  /** Your maps, opened to make a new one (VTTER-144), in one of your Mythoi with `mythosId` (VTTER-319). */
  | { name: 'newMap'; mythosId?: string }
  /** One of your maps, in the editor. */
  | { name: 'map'; id: string }
  /** Public Games anyone can browse and join (VTTER-76). */
  | { name: 'games' }
  /** A Game you are in, or one you were sent the link to (VTTER-72). */
  | { name: 'game'; id: string }
  /** That Game's members, invites and settings, off its table (VTTER-259). */
  | { name: 'gameSettings'; id: string }
  /** Your friends and their requests (VTTER-73). */
  | { name: 'friends' }
  /** An adventure a friend shared with you, read-only (VTTER-73). `playerId` is theirs, upper-case. */
  | { name: 'friendAdventure'; playerId: string; id: string }
  /** A Saga a friend shared with you, read-only (VTTER-236). `playerId` is theirs, upper-case. */
  | { name: 'friendSaga'; playerId: string; id: string }
  /** A Mythos a friend shared with you, read-only and without GM notes (VTTER-239). */
  | { name: 'friendMythos'; playerId: string; id: string }
  /** Chat with a friend (VTTER-109). `playerId` is theirs, upper-case. */
  | { name: 'chat'; playerId: string }
  /** A slice: a GameSet's battle run from its tables, on one device (VTTER-133, `SLICE_GAMESETS`). */
  | { name: 'slice'; gameSet: string }
  /** The Library (VTTER-349), for anyone, signed in or not: every book, or one of a GameSet's, open at a chapter. */
  | { name: 'library'; gameSet?: string; book?: string; chapter?: string; section?: string }
  | { name: 'notFound' }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const SLUG = /^[a-z0-9][a-z0-9-]*$/
// A player ID as the API accepts it (api/src/profile.ts), in any case: an address may be typed in lower case.
const PLAYER_ID = new RegExp(PLAYER_ID_UPPER.source, 'i')

export function parseRoute(pathname: string): Route {
  const parts = pathname.split('/').filter(Boolean)
  // `/heroes` is the old address of `/characters` (VTTER-144), kept so saved links work.
  if (parts[0] === 'heroes') parts[0] = 'characters'
  // `/rules/<GameSet>` is the old address of its rulebook (VTTER-315), and `/rules` of the Library.
  if (parts[0] === 'rules') parts.splice(0, 2, 'library', ...(parts[1] ? [parts[1], 'rulebook'] : []))
  if (parts.length === 0) return { name: 'home' }
  const [first, second, third] = parts
  if (parts.length === 1 && first === 'profile') return { name: 'profile' }
  if (parts.length === 1 && first === 'roller') return { name: 'roller' }
  if (parts.length === 1 && first === 'characters') return { name: 'characters' }
  if (first === 'characters' && parts.length === 2 && (second === 'new' || UUID.test(second))) return { name: 'character', id: second.toLowerCase() }
  if (parts.length === 1 && first === 'maps') return { name: 'maps' }
  if (first === 'maps' && parts.length === 2 && second === 'new') return { name: 'newMap' }
  if (first === 'maps' && parts.length === 2 && UUID.test(second)) return { name: 'map', id: second.toLowerCase() }
  if (parts.length === 1 && first === 'games') return { name: 'games' }
  if (first === 'games' && parts.length === 2 && UUID.test(second)) return { name: 'game', id: second.toLowerCase() }
  if (first === 'games' && parts.length === 3 && UUID.test(second) && third === 'settings') return { name: 'gameSettings', id: second.toLowerCase() }
  if (first === 'library' && parts.length <= 5 && parts.slice(1).every(p => SLUG.test(p))) {
    const [, gameSet, book, chapter, section] = parts
    return { name: 'library', ...(gameSet && { gameSet }), ...(book && { book }), ...(chapter && { chapter }), ...(section && { section }) }
  }
  if (parts.length === 1 && first === 'friends') return { name: 'friends' }
  if (parts.length === 2 && first === 'slice' && SLICE_GAMESETS.includes(second!)) return { name: 'slice', gameSet: second! }
  if (first === 'friends' && parts.length === 3 && PLAYER_ID.test(second) && third === 'chat') {
    return { name: 'chat', playerId: second.toUpperCase() }
  }
  if (first === 'friends' && parts.length === 4 && PLAYER_ID.test(second) && third === 'adventures' && UUID.test(parts[3])) {
    return { name: 'friendAdventure', playerId: second.toUpperCase(), id: parts[3].toLowerCase() }
  }
  if (first === 'friends' && parts.length === 4 && PLAYER_ID.test(second) && third === 'sagas' && UUID.test(parts[3])) {
    return { name: 'friendSaga', playerId: second.toUpperCase(), id: parts[3].toLowerCase() }
  }
  if (first === 'friends' && parts.length === 4 && PLAYER_ID.test(second) && third === 'mythos' && UUID.test(parts[3])) {
    return { name: 'friendMythos', playerId: second.toUpperCase(), id: parts[3].toLowerCase() }
  }
  if (parts.length === 1 && first === 'mythos') return { name: 'mythosList' }
  if (first === 'mythos' && parts.length === 4 && UUID.test(second) && third === 'sagas' && parts[3] === 'new') {
    return { name: 'saga', id: 'new', mythosId: second.toLowerCase() }
  }
  if (first === 'mythos' && parts.length === 4 && UUID.test(second) && third === 'maps' && parts[3] === 'new') {
    return { name: 'newMap', mythosId: second.toLowerCase() }
  }
  if (first === 'mythos' && parts.length === 3 && UUID.test(second) && third === 'edit') return { name: 'mythosEdit', id: second.toLowerCase() }
  if (first === 'mythos' && parts.length === 2 && (second === 'new' || UUID.test(second))) return { name: 'mythos', id: second.toLowerCase() }
  if (parts.length === 1 && first === 'sagas') return { name: 'sagas' }
  if (first === 'sagas' && parts.length === 2 && (second === 'new' || UUID.test(second))) return { name: 'saga', id: second.toLowerCase() }
  if (first === 'sagas' && parts.length === 4 && UUID.test(second) && third === 'adventures' && (parts[3] === 'new' || UUID.test(parts[3]))) {
    return { name: 'adventure', id: parts[3].toLowerCase(), sagaId: second.toLowerCase() }
  }
  if (first === 'adventures') {
    if (parts.length === 1) return { name: 'adventures' }
    if (parts.length === 2 && (second === 'new' || UUID.test(second))) return { name: 'adventure', id: second.toLowerCase() }
    if (parts.length === 3 && second === 'built-in' && SLUG.test(third)) return { name: 'builtIn', slug: third }
  }
  return { name: 'notFound' }
}

export function pathFor(route: Exclude<Route, { name: 'notFound' }>): string {
  switch (route.name) {
    case 'home': return '/'
    case 'profile': return '/profile'
    case 'roller': return '/roller'
    case 'characters': return '/characters'
    case 'character': return `/characters/${route.id}`
    case 'adventures': return '/adventures'
    case 'adventure': return route.sagaId ? `/sagas/${route.sagaId}/adventures/${route.id}` : `/adventures/${route.id}`
    case 'saga': return route.id === 'new' && route.mythosId ? `/mythos/${route.mythosId}/sagas/new` : `/sagas/${route.id}`
    case 'sagas': return '/sagas'
    case 'mythosList': return '/mythos'
    case 'mythos': return `/mythos/${route.id}`
    case 'mythosEdit': return `/mythos/${route.id}/edit`
    case 'builtIn': return `/adventures/built-in/${route.slug}`
    case 'maps': return '/maps'
    case 'newMap': return route.mythosId ? `/mythos/${route.mythosId}/maps/new` : '/maps/new'
    case 'map': return `/maps/${route.id}`
    case 'games': return '/games'
    case 'game': return `/games/${route.id}`
    case 'gameSettings': return `/games/${route.id}/settings`
    case 'friends': return '/friends'
    case 'chat': return `/friends/${route.playerId}/chat`
    case 'friendAdventure': return `/friends/${route.playerId}/adventures/${route.id}`
    case 'friendSaga': return `/friends/${route.playerId}/sagas/${route.id}`
    case 'friendMythos': return `/friends/${route.playerId}/mythos/${route.id}`
    case 'library': return ['/library', route.gameSet, route.book, route.chapter, route.section].filter(Boolean).join('/')
    case 'slice': return `/slice/${route.gameSet}`
  }
}
