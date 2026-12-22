// How a card is said and drawn, for any GameSet's deck (VTTER-263).
import { describe, expect, it } from 'vitest'
import fights from '../../../data/gamesets/fights.json'
import { type CardLabels, faceOf, fanned, shortCard } from './cardFace.ts'

const labels = (fights.gameSets.emberreach.combat as unknown as { labels: CardLabels }).labels
const deck = fights.gameSets.emberreach.version.actionEconomy.cards.deck
/** A deck of our own: two suits, and ranks that are neither letters nor in the usual run. */
const gears: CardLabels = {
  suits: { cog: '⚙', wave: '≈' }, joker: 'Wild',
  cards: { name: '{suit}, {rank}', ranks: { '0': 'Nought', Captain: 'the Captain' }, suits: { cog: { name: 'Cogs', ink: '#224466' }, wave: { name: 'Waves', ink: '#006655' } } },
}

describe('faceOf', () => {
  it('says and draws every card of a shipped deck', () => {
    const faces = deck.suits.flatMap(s => deck.ranks.map(r => faceOf(labels, `${r}:${s}`)))
    expect(new Set(faces.map(f => f.name)).size).toBe(deck.suits.length * deck.ranks.length)
    for (const f of faces) {
      expect(f.ink).toMatch(/^#/)
      if (/^\d+$/.test(f.rank)) expect(f.pips).toHaveLength(Number(f.rank))
      else expect(f.pips).toEqual([])
    }
    // Suits are told apart by shape, not only by colour.
    expect(new Set(deck.suits.map(s => labels.suits[s as keyof typeof labels.suits])).size).toBe(deck.suits.length)
    expect(faceOf(labels, 'A:spades').name).toBe('Ace of Spades')
  })

  it('draws a made-up deck from its own words', () => {
    expect(faceOf(gears, 'Captain:cog')).toMatchObject({ rank: 'Captain', mark: '⚙', name: 'Cogs, the Captain', ink: '#224466', pips: [] })
    expect(faceOf(gears, '0:wave')).toMatchObject({ name: 'Waves, Nought', pips: [] })
    expect(faceOf(gears, '12:wave')).toMatchObject({ name: 'Waves, 12', pips: [] })
    expect(faceOf(gears, 'joker:2')).toMatchObject({ name: 'Wild', joker: true })
  })

  it('falls back to rank and mark where a deck names nothing', () => {
    expect(faceOf({ suits: { x: '×' }, joker: 'Joker' }, '7:x')).toMatchObject({ name: '7×', ink: undefined })
    expect(faceOf({ suits: {}, joker: 'Joker' }, '7:moon').name).toBe('7moon')
  })
})

it('writes a card in a line of text', () => {
  expect([shortCard(gears, '3:cog'), shortCard(gears, 'joker:1'), shortCard(gears, null)]).toEqual(['3⚙', 'Wild', 'a face-down card'])
})

it('fans cards evenly about the middle, and never past 15 degrees', () => {
  expect(fanned(0, 1)).toEqual({ turn: 0, drop: 0 })
  expect([0, 1, 2].map(i => fanned(i, 3).turn)).toEqual([-8, 0, 8])
  for (const n of [2, 5, 9]) expect(Math.abs(fanned(0, n).turn)).toBeLessThanOrEqual(15)
  expect(fanned(0, 3).drop).toBe(fanned(2, 3).drop)
})
