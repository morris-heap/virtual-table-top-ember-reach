import { afterEach, describe, expect, it } from 'vitest'
import type { HomeGame } from '../api/types.ts'
import { parseRoute } from '../router.ts'
import { aboutOf, lookCss, offeredGameSets, offerProblems, registerAbout } from './about.ts'
import { libraryPath, SHELVES } from './books.ts'
import { afterSwitch, chosenGameSet, looseIn, showsIn, waitingElsewhere } from './gameChoice.ts'
import { DEFAULT_GAME_SET, gameSets } from './gameSets.ts'

const OTHER = 'second-game'
let undo = () => {}
const offerSecond = () => { undo = registerAbout(OTHER, { label: 'Second', tagline: 'Another one', icon: 'x.svg', offered: true }) }
afterEach(() => { undo(); undo = () => {} })

describe('the games to pick from', () => {
  it('are the GameSets that say they are ready, the default among them, with nothing missing', () => {
    expect(offeredGameSets()).toContain(DEFAULT_GAME_SET)
    for (const { id } of gameSets()) expect(offerProblems(aboutOf(id))).toEqual([])
    offerSecond()
    expect(offeredGameSets()).toContain(OTHER)
  })

  it('need a line and a picture, and colours the app has', () => {
    expect(offerProblems({ label: 'X', offered: true })).toHaveLength(2)
    expect(offerProblems({ label: 'X' })).toEqual([])
    expect(offerProblems({ label: 'X', look: { dark: { accent: 'red;}' }, light: { sky: '#ffffff' } as never } })).toHaveLength(2)
  })

  it('open on the one picked while it is offered, else the default', () => {
    expect(chosenGameSet(OTHER)).toBe(DEFAULT_GAME_SET)
    offerSecond()
    expect(chosenGameSet(OTHER)).toBe(OTHER)
    expect(chosenGameSet(undefined)).toBe(DEFAULT_GAME_SET)
    expect(chosenGameSet(null, [OTHER])).toBe(OTHER)
  })
})

describe('what shows while one is picked', () => {
  it('is its own things, with no GameSet meaning the default, and whatever no pick would lead to', () => {
    offerSecond()
    expect([showsIn(OTHER, OTHER), showsIn(OTHER), showsIn(DEFAULT_GAME_SET), showsIn(DEFAULT_GAME_SET, OTHER)]).toEqual([true, false, true, false])
    expect(showsIn(OTHER, 'not-offered')).toBe(true)
  })

  it('is everything while there is one game', () => {
    for (const { id } of gameSets()) expect(showsIn(DEFAULT_GAME_SET, id, [DEFAULT_GAME_SET])).toBe(true)
  })

  it('keeps an invitation to another game’s Game, and one being played, on Home', () => {
    const game = (id: string, extra: Partial<HomeGame>, now: Partial<HomeGame['now']> = {}) =>
      ({ id, role: 'player', solo: false, gameSet: OTHER, ...extra, now: { status: 'new', characterId: null, online: [], ...now } }) as unknown as HomeGame
    const games = [
      game('invited', {}), game('joined', {}, { characterId: 'c' }), game('playing', {}, { characterId: 'c', status: 'running' }), game('mine', { role: 'gm' }),
      game('over', {}, { status: 'finished' }), game('here', { gameSet: DEFAULT_GAME_SET }),
    ]
    expect(waitingElsewhere(games, g => g !== OTHER).map(g => g.id)).toEqual(['invited', 'playing'])
  })

  it('counts loose Sagas and adventures of the games that show', () => {
    const loose = { sagas: 3, adventures: 5, byGameSet: { [OTHER]: { sagas: 1, adventures: 4 }, [DEFAULT_GAME_SET]: { sagas: 2, adventures: 1 } } }
    expect(looseIn(loose, g => g === OTHER)).toEqual({ sagas: 1, adventures: 4 })
    expect(looseIn({ sagas: 3, adventures: 5 }, () => false)).toEqual({ sagas: 3, adventures: 5 })
  })
})

describe('picking another game', () => {
  const ID = '00000000-0000-4000-8000-000000000001'
  const goes = (path: string, to = OTHER) => afterSwitch(parseRoute(path), to)

  it('stays on a list and on what every game shares, and leaves one thing for its list', () => {
    for (const path of ['/', '/characters', '/adventures', '/sagas', '/mythos', '/maps', '/friends', '/profile', '/games']) expect(goes(path)).toBeNull()
    expect([`/characters/${ID}`, '/adventures/new', `/sagas/${ID}`, `/mythos/${ID}/edit`, `/maps/${ID}`, `/games/${ID}/settings`].map(p => goes(p)))
      .toEqual(['/characters', '/adventures', '/sagas', '/mythos', '/maps', '/'])
  })

  it('opens the new game’s Library, or Home when it has no books', () => {
    expect(goes('/library')).toBe('/')
    for (const { gameSet } of SHELVES) expect(goes('/library', gameSet)).toBe(libraryPath(gameSet, gameSet))
  })

  it('never links the default game’s Library by an address that opens another one', () => {
    expect(libraryPath(DEFAULT_GAME_SET)).toBe('/library')
    expect(libraryPath(DEFAULT_GAME_SET, OTHER)).toBe(`/library/${DEFAULT_GAME_SET}`)
    expect(libraryPath(OTHER, OTHER)).toBe(`/library/${OTHER}`)
  })
})

it('writes a look for each theme alone, and only colours', () => {
  expect(lookCss(undefined)).toBe('')
  const css = lookCss({ light: { accent: '#112233' }, dark: { accent: '#445566', bg: 'url(x)' } })
  expect(css).toBe('@media (prefers-color-scheme:light){:root{--accent:#112233}}\n@media (prefers-color-scheme:dark){:root{--accent:#445566}}')
})
