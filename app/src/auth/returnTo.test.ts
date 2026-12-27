import { describe, expect, it } from 'vitest'
import { parseRoute } from '../router.ts'
import { pathAfterFailure, pathToRemember, returnPath, sentTo } from './returnTo.ts'

const ID = '44444444-4444-4444-8444-444444444444'

describe('returnPath', () => {
  it.each([
    `/games/${ID}`, `/games/${ID}/settings`, '/games', '/friends', '/maps/new', `/mythos/${ID}/edit`, '/',
    `/friends/EMBER-7K2Q9F/adventures/${ID}`, `/friends/EMBER-7K2Q9F/sagas/${ID}`, '/library/emberreach/rulebook',
  ])('keeps the app address %s', path => expect(returnPath(path)).toBe(path))

  it.each([
    `https://evil.test/games/${ID}`, `//evil.test/games/${ID}`, `/\\evil.test/games/${ID}`, `\\\\evil.test`, 'javascript:alert(1)',
    `/https://evil.test`, `/games/${ID}/../../evil`, '/nowhere', '', undefined, null, 7, {},
  ])('goes Home for %s', path => expect(returnPath(path)).toBe('/'))

  it('never gives an address that leaves the site', () => {
    for (const path of ['//games', '///friends', `/games//${ID}`, `//games/${ID}?next=//evil.test`, '/games/\t//evil.test']) {
      expect(new URL(returnPath(path), 'https://app.example.test/').origin).toBe('https://app.example.test')
    }
  })
})

describe('pathToRemember', () => {
  it("sends a visitor's own character to the list, which can add it to the account", () => {
    expect(pathToRemember(`/characters/${ID}`, false)).toBe('/characters')
    expect(pathToRemember('/characters/new', false)).toBe('/characters/new')
  })
  it('keeps the character of someone signing in again', () => {
    expect(pathToRemember(`/characters/${ID}`, true)).toBe(`/characters/${ID}`)
  })
})

describe('sentTo', () => {
  it.each([
    [`/games/${ID}`, 'game'], [`/games/${ID}/settings`, 'game'], [`/friends/EMBER-7K2Q9F/adventures/${ID}`, 'page'], ['/profile', 'page'],
    ['/', undefined], ['/roller', undefined], ['/characters', undefined], ['/library', undefined], ['/nowhere', undefined],
  ])('%s is %s', (path, sent) => expect(sentTo(parseRoute(path))).toBe(sent))
})

describe('pathAfterFailure', () => {
  it('goes back to a link that needs an account', () => expect(pathAfterFailure(`/games/${ID}`)).toBe(`/games/${ID}`))
  it('goes to the front page where the page itself would not show the error', () => {
    for (const path of ['/characters', '/library', '/', '//evil.test', undefined]) expect(pathAfterFailure(path)).toBe('/')
  })
})
