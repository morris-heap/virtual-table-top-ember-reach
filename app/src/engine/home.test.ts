import { describe, expect, it } from 'vitest'
import type { GameNow, HomeGame, OwnMythosShelf, Person } from '../api/types.ts'
import { atTheTable, dayName, gamesInOrder, mythosFirst, namesOf, standing, yourPart } from './home.ts'

const people = (...names: string[]): Person[] => names.map((displayName, i) => ({ playerId: `ID-${i}`, displayName }))
const game = (id: string, now: Partial<GameNow> = {}, extra: Partial<HomeGame> = {}): HomeGame => ({
  id, name: id, adventure: { source: 'builtin', id: 'x' }, visibility: 'private', solo: false, listed: false, role: 'player', memberCount: 3, updatedAt: 't',
  now: { status: 'new', pausedAt: null, characterId: null, online: [], image: false, ...now }, ...extra,
})

describe('gamesInOrder', () => {
  it('puts a Game being played first, one with people at it before an empty one', () => {
    const { playing, rest } = gamesInOrder([
      game('over', { status: 'finished' }), game('new'), game('empty', { status: 'running' }),
      game('busy', { status: 'running', online: people('Robin') }), game('paused', { status: 'paused' }), game('new 2'),
    ])
    expect(playing?.id).toBe('busy')
    expect(rest.map(g => g.id)).toEqual(['empty', 'paused', 'new', 'new 2', 'over'])
  })

  it('has none playing when nothing is running', () => {
    expect(gamesInOrder([game('a')])).toMatchObject({ playing: null, rest: [{ id: 'a' }] })
    expect(gamesInOrder([])).toEqual({ playing: null, rest: [] })
  })
})

describe('what Home says of a Game', () => {
  const now = new Date(2026, 11, 24, 9)
  const on = (month: number, day: number, year = 2026) => new Date(year, month, day, 23, 30).toISOString()
  it('names the day it was paused', () => {
    expect([on(11, 24), on(11, 23), on(11, 20), on(11, 17), on(10, 2), on(10, 2, 2025)].map(d => dayName(d, now)))
      .toEqual(['today', 'yesterday', 'Sunday', 'Dec 17', 'Nov 2', 'Nov 2, 2025'])
  })

  it('says where it stands', () => {
    const say = (n: Partial<GameNow>) => standing(game('g', n).now, now)
    expect(say({ status: 'paused', pausedAt: on(11, 20) })).toBe('Paused Sunday')
    expect(say({ status: 'paused' })).toBe('Paused')
    expect([say({}), say({ status: 'running' }), say({ status: 'finished' })]).toEqual(['Not started yet', 'Playing now', 'Adventure finished'])
  })

  it('says your part in it', () => {
    expect(yourPart(game('g'), 'Tally')).toBe('You play Tally')
    expect(yourPart(game('g'))).toBe('You play in it')
    expect(yourPart(game('g', {}, { role: 'gm' }))).toBe("You're the GM")
    expect(yourPart(game('g', {}, { role: 'gm', solo: true }), 'Tally')).toBe('Playing alone as Tally')
  })

  it('names who is there, and counts the rest', () => {
    expect(namesOf(people('Robin', 'Sam'))).toBe('Robin and Sam')
    expect(atTheTable(people('Robin', 'Sam', 'Ines'))).toBe('Robin, Sam and Ines are already at the table.')
    expect(atTheTable(people('A', 'B', 'C', 'D'))).toBe('A, B and 2 others are already at the table.')
    // Someone with no name goes by their player ID.
    expect(atTheTable(people(''))).toBe('ID-0 is already at the table.')
    expect(atTheTable([])).toBe('')
  })
})

it('gives the Mythos changed last, then the next ones', () => {
  const m = (id: string, updatedAt: string) => ({ id, updatedAt }) as OwnMythosShelf
  const { newest, next } = mythosFirst([m('a', '1'), m('b', '4'), m('c', '3'), m('d', '2')], 2)
  expect([newest?.id, next.map(x => x.id)]).toEqual(['b', ['c', 'd']])
  expect(mythosFirst([], 2)).toEqual({ newest: null, next: [] })
})
