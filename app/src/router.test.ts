import { describe, expect, it } from 'vitest'
import { parseRoute, pathFor } from './router.ts'

const ID = '44444444-4444-4444-8444-444444444444'

describe('parseRoute', () => {
  it.each([
    ['/', { name: 'home' }],
    ['', { name: 'home' }],
    ['/profile', { name: 'profile' }],
    ['/profile/', { name: 'profile' }],
    ['/roller', { name: 'roller' }],
    ['/slice/fissionbreak', { name: 'slice', gameSet: 'fissionbreak' }],
    ['/characters', { name: 'characters' }],
    ['/characters/new', { name: 'character', id: 'new' }],
    ['/maps/new', { name: 'newMap' }],
    // The old addresses still work.
    ['/heroes', { name: 'characters' }],
    ['/heroes/new', { name: 'character', id: 'new' }],
    [`/heroes/${ID}`, { name: 'character', id: ID }],
    [`/heroes/${ID.toUpperCase()}`, { name: 'character', id: ID }],
    ['/adventures', { name: 'adventures' }],
    ['/adventures/', { name: 'adventures' }],
    ['/adventures/new', { name: 'adventure', id: 'new' }],
    [`/adventures/${ID}`, { name: 'adventure', id: ID }],
    [`/adventures/${ID.toUpperCase()}`, { name: 'adventure', id: ID }],
    ['/adventures/built-in/pocketwarden', { name: 'builtIn', slug: 'pocketwarden' }],
    ['/maps', { name: 'maps' }],
    [`/maps/${ID}`, { name: 'map', id: ID }],
    [`/maps/${ID.toUpperCase()}`, { name: 'map', id: ID }],
    ['/games', { name: 'games' }],
    [`/games/${ID}`, { name: 'game', id: ID }],
    [`/games/${ID}/settings`, { name: 'gameSettings', id: ID }],
    [`/games/${ID.toUpperCase()}`, { name: 'game', id: ID }],
    ['/friends', { name: 'friends' }],
    ['/friends/', { name: 'friends' }],
    [`/friends/EMBER-7K2Q9F/adventures/${ID}`, { name: 'friendAdventure', playerId: 'EMBER-7K2Q9F', id: ID }],
    [`/friends/ember-7k2q9/adventures/${ID.toUpperCase()}`, { name: 'friendAdventure', playerId: 'EMBER-7K2Q9', id: ID }],
    ['/sagas/new', { name: 'saga', id: 'new' }],
    [`/sagas/${ID}`, { name: 'saga', id: ID }],
    [`/sagas/${ID}/adventures/new`, { name: 'adventure', id: 'new', sagaId: ID }],
    [`/sagas/${ID.toUpperCase()}/adventures/${ID}`, { name: 'adventure', id: ID, sagaId: ID }],
    [`/sagas/${ID.toUpperCase()}`, { name: 'saga', id: ID }],
    [`/friends/EMBER-7K2Q9F/sagas/${ID}`, { name: 'friendSaga', playerId: 'EMBER-7K2Q9F', id: ID }],
    [`/friends/ember-7k2q9/sagas/${ID.toUpperCase()}`, { name: 'friendSaga', playerId: 'EMBER-7K2Q9', id: ID }],
    ['/sagas', { name: 'sagas' }],
    ['/mythos', { name: 'mythosList' }],
    [`/mythos/${ID.toUpperCase()}/edit`, { name: 'mythosEdit', id: ID }],
    [`/mythos/${ID.toUpperCase()}/maps/new`, { name: 'newMap', mythosId: ID }],
    [`/mythos/${ID.toUpperCase()}/sagas/new`, { name: 'saga', id: 'new', mythosId: ID }],
    ['/mythos/new', { name: 'mythos', id: 'new' }],
    [`/mythos/${ID.toUpperCase()}`, { name: 'mythos', id: ID }],
    [`/friends/ember-7k2q9f/mythos/${ID}`, { name: 'friendMythos', playerId: 'EMBER-7K2Q9F', id: ID }],
    ['/friends/EMBER-7K2Q9F/chat', { name: 'chat', playerId: 'EMBER-7K2Q9F' }],
    ['/friends/ember-7k2q9/chat', { name: 'chat', playerId: 'EMBER-7K2Q9' }],
  ])('%s', (path, route) => {
    expect(parseRoute(path)).toEqual(route)
  })

  it.each([
    '/nope', '/profile/extra', '/heroes/123', `/heroes/${ID}/sheet`, '/adventures/123', `/adventures/${ID}/scenes`,
    '/adventures/built-in', '/adventures/built-in/Bad Slug', '/adventures/built-in/-x',
    '/games/new', `/games/${ID}/members`, '/games/123/settings', '/maps/123', `/maps/${ID}/edit`,
    '/friends/extra', '/friends/EMBER-7K2Q9F', `/friends/EMBER-7K2Q9F/adventures`, `/friends/EMBER-7K2Q9F/heroes/${ID}`,
    `/friends/EMBER-0O1IL/adventures/${ID}`, '/friends/EMBER-7K2Q9F/adventures/123',
    '/sagas/123', `/sagas/${ID}/edit`, `/sagas/${ID}/adventures`, '/sagas/new/adventures/new', `/friends/EMBER-7K2Q9F/sagas`, '/friends/EMBER-7K2Q9F/sagas/123',
    '/mythos/123', `/mythos/${ID}/sagas`, `/mythos/${ID}/sagas/${ID}`, '/mythos/new/sagas/new', '/mythos/new/edit', `/mythos/${ID}/maps`, `/friends/EMBER-7K2Q9F/mythos`, '/friends/EMBER-7K2Q9F/mythos/123',
    '/friends/EMBER-0O1IL/chat', '/friends/EMBER-7K2Q9F/chat/extra', '/friends/EMBER-7K2Q9F/messages',
  ])('%s is not found', path => {
    expect(parseRoute(path)).toEqual({ name: 'notFound' })
  })

  it('pathFor is the inverse of parseRoute', () => {
    for (const path of ['/', '/profile', '/roller', '/characters', '/characters/new', `/characters/${ID}`, '/adventures', '/adventures/new', `/adventures/${ID}`, '/adventures/built-in/pocketwarden', '/maps', '/maps/new', `/maps/${ID}`, '/games', `/games/${ID}`, `/games/${ID}/settings`, '/friends', `/friends/EMBER-7K2Q9F/adventures/${ID}`, '/sagas', '/sagas/new', `/sagas/${ID}`, `/sagas/${ID}/adventures/new`, `/sagas/${ID}/adventures/${ID}`, `/friends/EMBER-7K2Q9F/sagas/${ID}`, `/mythos/${ID}/edit`, `/mythos/${ID}/maps/new`, '/mythos', `/mythos/${ID}/sagas/new`, '/mythos/new', `/mythos/${ID}`, `/friends/EMBER-7K2Q9F/mythos/${ID}`, '/friends/EMBER-7K2Q9F/chat', '/slice/fissionbreak']) {
      const route = parseRoute(path)
      if (route.name === 'notFound') throw new Error(path)
      expect(pathFor(route)).toBe(path)
    }
  })
})
