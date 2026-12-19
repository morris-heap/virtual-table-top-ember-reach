import { describe, expect, it } from 'vitest'
import core from '../../../data/core.json'
import type { GameMember } from '../api/types.ts'
import { cleanPlayerId, GAME_LIMITS, gameLink, characterCount, characterCountWarning, joinBlocker, memberName, newGame, partyAdvice, partyWarning, playerCount } from './game.ts'

const RECOMMENDED_PARTY = core.party.recommendedMax
const character = (name: string) => ({ id: name, name, level: 1, ancestry: 'Emberkin', calling: 'Rifter' })
/** A player with a character, unless `withCharacter` says otherwise. */
const player = (n: number, withCharacter = true): GameMember => ({
  playerId: `EMBER-${n}AAAA`, displayName: '', role: 'player', character: withCharacter ? character(`H${n}`) : null, mine: false,
})
const gm: GameMember = { playerId: 'EMBER-GGGGG', displayName: 'Kit', role: 'gm', character: null, mine: false }
const ref = { source: 'builtin' as const, id: 'pocketwarden' }

describe('cleanPlayerId', () => {
  it('accepts pasted IDs in any case, with spaces', () => {
    expect(cleanPlayerId('  ember-7k2q9f ')).toBe('EMBER-7K2Q9F')
  })
  it('accepts both the new 6-character IDs and the older 5-character ones', () => {
    expect(cleanPlayerId('EMBER-7K2Q9F')).toBe('EMBER-7K2Q9F')
    expect(cleanPlayerId('EMBER-7K2Q9')).toBe('EMBER-7K2Q9')
  })
  it.each(['', 'EMBER-7K2Q', 'EMBER-7K2Q9FG', 'EMBER-0O1I1', 'ABCDE-7K2Q9'])('rejects %j', v => {
    expect(cleanPlayerId(v)).toBeNull()
  })
})

describe('newGame', () => {
  it('starts private, trims and falls back to a name', () => {
    expect(newGame('  Friday  ', ref, false)).toEqual({ name: 'Friday', adventure: ref, visibility: 'private', solo: false, listed: false })
    expect(newGame('   ', ref, true).name).toBe('New Game')
    expect(newGame('x'.repeat(200), ref, false).name).toHaveLength(80)
  })
})

describe('party', () => {
  it('counts players, not the GM', () => {
    expect(playerCount([gm, player(1), player(2)])).toBe(2)
  })
  it('counts characters, not people: a member without one adds no turn', () => {
    expect(characterCount([gm, player(1), player(2, false)])).toBe(1)
    // A GM who brings a character is counted too: it takes a turn like any other.
    expect(characterCount([{ ...gm, character: character('Gm') }, player(1)])).toBe(2)
  })
  it('warns only past the recommended number of characters, and never forbids', () => {
    const table = (n: number) => [gm, ...Array.from({ length: n }, (_, i) => player(i))]
    expect(partyWarning(table(RECOMMENDED_PARTY))).toBeNull()
    expect(partyWarning(table(RECOMMENDED_PARTY + 1))).toMatch(/a turn to every round/)
    // Past the recommended size in people, but not in characters: no warning.
    const characterless = [gm, ...Array.from({ length: RECOMMENDED_PARTY + 3 }, (_, i) => player(i, false))]
    expect(partyWarning(characterless)).toBeNull()
  })
  it("takes the advice from the Game's own GameSet, and gives none when it has none (VTTER-251)", () => {
    expect(partyAdvice('emberreach')?.recommendedMax).toBe(RECOMMENDED_PARTY)
    const crowd = [gm, ...Array.from({ length: RECOMMENDED_PARTY + 1 }, (_, i) => player(i))]
    expect(partyWarning(crowd, 'emberreach')).not.toBeNull()
    expect(partyWarning(crowd, 'fissionbreak')).toBeNull()
    expect(characterCountWarning(RECOMMENDED_PARTY + 1, 'fissionbreak')).toBeNull()
  })
})

describe('labels', () => {
  it('builds the join link', () => {
    expect(gameLink('https://emberreach.morris-heap.com', 'abc')).toBe('https://emberreach.morris-heap.com/games/abc')
  })
  it('names a member by display name, then player ID', () => {
    expect(memberName(gm)).toBe('Kit')
    expect(memberName(player(1))).toBe('EMBER-1AAAA')
    expect(memberName({ playerId: '', displayName: '', role: 'player', character: null, mine: false })).toBe('A player')
  })
})

describe('browsing public Games (VTTER-76)', () => {
  it('starts a new Game unlisted, so listing is always the GM\'s own choice', () => {
    expect(newGame('Friday', ref, false).listed).toBe(false)
    expect(newGame('Friday', ref, true).listed).toBe(false)
  })

  it('blocks joining only a full table, never a crowded one', () => {
    expect(joinBlocker({ full: false, joined: false })).toBeNull()
    expect(joinBlocker({ full: true, joined: false })).toMatch(new RegExp(String(GAME_LIMITS.maxMembers)))
    // Already in: there is no Join button to block, so no reason either.
    expect(joinBlocker({ full: true, joined: true })).toBeNull()
  })

  it('warns past the recommended party without blocking', () => {
    expect(characterCountWarning(RECOMMENDED_PARTY)).toBeNull()
    const warning = characterCountWarning(RECOMMENDED_PARTY + 1)
    expect(warning).toMatch(new RegExp(String(RECOMMENDED_PARTY + 1)))
    // Advice, not a block: a crowded table is still joinable.
    expect(joinBlocker({ full: false, joined: false })).toBeNull()
  })
})
