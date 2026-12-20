// The product's own settings (VTTER-249): read from data/app.json, so shared code names no game, while every value a
// player already has stored (sign-in, guest characters, player IDs) stays exactly as it was.
import { describe, expect, it } from 'vitest'
import app from '../../data/app.json'
import { cleanPlayerId } from './engine/game.ts'
import { PLAYER_ID, PLAYER_ID_EXAMPLE, PRODUCT_NAME, SLICE_GAMESETS, storageKey } from './product.ts'
import { parseRoute, pathFor } from './router.ts'

describe('the player ID', () => {
  it('is the prefix from data/app.json, a dash and 5 or 6 characters', () => {
    expect(PLAYER_ID.test(`${app.playerIdPrefix}-7K2Q9`)).toBe(true)
    expect(PLAYER_ID.test(`${app.playerIdPrefix}-7K2Q9F`)).toBe(true)
    expect(PLAYER_ID.test(`${app.playerIdPrefix}-7K2Q9FA`)).toBe(false)
    expect(PLAYER_ID.test('OTHER-7K2Q9F')).toBe(false)
    // No 0 O 1 I L, so an ID read aloud isn't misread.
    for (const c of '0O1IL') expect(PLAYER_ID.test(`${app.playerIdPrefix}-7K2Q9${c}`)).toBe(false)
  })

  it('keeps the prefix player IDs have always had, because a player ID never changes', () => {
    expect(app.playerIdPrefix).toBe('EMBER')
  })

  it('is cleaned from what people paste: any case, stray spaces', () => {
    expect(cleanPlayerId(` ${app.playerIdPrefix.toLowerCase()}-7k2q9f `)).toBe(`${app.playerIdPrefix}-7K2Q9F`)
    expect(cleanPlayerId(`${app.playerIdPrefix}-OOOOOO`)).toBeNull()
  })

  it('shows an example the app itself accepts', () => {
    expect(cleanPlayerId(PLAYER_ID_EXAMPLE)).toBe(PLAYER_ID_EXAMPLE)
  })

  it('is matched in any case in an address', () => {
    const id = PLAYER_ID_EXAMPLE
    expect(parseRoute(`/friends/${id.toLowerCase()}/chat`)).toEqual({ name: 'chat', playerId: id })
  })
})

describe('storage keys', () => {
  it('start with the slug, so what a browser stored before is still found', () => {
    expect(storageKey('auth.tokens')).toBe(`${app.slug}.auth.tokens`)
    expect(storageKey('chat-read', ':')).toBe(`${app.slug}:chat-read`)
    // The keys signed-in players and guests already hold.
    expect(app.slug).toBe('emberreach')
  })
})

describe('the product', () => {
  it('takes its name from data/app.json', () => {
    expect(PRODUCT_NAME).toBe(app.name)
  })

  it('opens a slice for each GameSet data/app.json names', () => {
    expect(SLICE_GAMESETS).toEqual(app.slices)
    for (const gameSet of app.slices) {
      expect(pathFor({ name: 'slice', gameSet })).toBe(`/slice/${gameSet}`)
      expect(parseRoute(`/slice/${gameSet}`)).toEqual({ name: 'slice', gameSet })
    }
    expect(parseRoute('/slice/no-such-game')).toEqual({ name: 'notFound' })
  })
})
