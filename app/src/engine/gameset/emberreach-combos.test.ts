// Emberreach's suit table (core rules §6.14, VTTER-218) as its turns.json holds it, played through the table engine:
// every suit at every rank, Aces, a pair of Jokers, and which foes may combo.

import { describe, expect, it } from 'vitest'
import { turnsDefinition } from '../../../../tools/importer/src/gameset/cards.ts'
import turns from '../../../../data/gamesets/emberreach/turns.json'
import { newBattle } from './battle.ts'
import { beginMember, drawHand, endMember, pairs, playCombo, startCards } from './cards.ts'
import { loadGameSet } from './load.ts'
import { openSpace } from './space.ts'
import type { BattleState, Rng } from './types.ts'

const file = structuredClone(turns) as unknown as { tables: { combatant: { rows: object } } }
file.tables.combatant.rows = {
  hero: { wits: 0 }, plain: { wits: 0 },
  wolf: { wits: 0, packbound: true }, guard: { wits: 0, drilled: true }, ember: { wits: 0, flame: true },
}
const engine = loadGameSet(turnsDefinition('emberreach', file))
const low: Rng = () => 0
const still: Rng = () => 0.999999

type Unit = [id: string, row: string, side: 'characters' | 'foes']

/** One card to each hand: a natural 1 adds none to the draw. */
function deal(units: Unit[], draws: [hand: string, card: string][]): BattleState {
  const placed = units.map(([id, row, side], at) => ({ id, table: 'combatant', row, side, at, facing: 0 }))
  let s = startCards(engine, newBattle(engine, placed, ['characters', 'foes']), openSpace, still)
  for (const [hand, card] of draws) {
    s = drawHand(engine, { ...s, cards: { ...s.cards!, deck: [card] } }, openSpace, hand, low)
  }
  return s
}

/** ada finishes and bo sets it up; each takes their turn, and reports what reached them. */
function combo(finisher: string, partner: string) {
  let s = deal([['ada', 'hero', 'characters'], ['bo', 'hero', 'characters'], ['x', 'plain', 'foes']],
    [['ada', finisher], ['bo', partner], ['foes|combatant|plain', '2:clubs']])
  s = playCombo(engine, s, openSpace, { cards: [{ hand: 'ada', card: finisher, member: 'ada' }, { hand: 'bo', card: partner, member: 'bo' }] })
  const turn = (id: string) => {
    s = beginMember(engine, s, openSpace, id, still).state
    const got = {
      notes: s.log.flatMap((l) => (l.kind === 'note' && l.entity === id ? [l.text] : [])).join(' | '),
      conditions: s.entities.find((e) => e.id === id)!.conditions.map((c) => c.name),
    }
    s = endMember(engine, s, openSpace, still)
    return got
  }
  return { bo: turn('bo'), ada: turn('ada') }
}

const RANKS = ['J', 'Q', 'K', 'A']

/** By suit and rank: what the finisher is told, what the partner is told, and the conditions each has. */
const TABLE: Record<string, [finisher: RegExp, partner: RegExp | null, each: string[]][]> = {
  hearts: [
    [/\+1 weapon die/, null, []], [/\+2 weapon dice/, null, []], [/\+3 weapon dice/, null, []], [/\+4 weapon dice/, null, []],
  ],
  spades: [
    [/one rider: Prone, push 1 zone or disarm/, null, []],
    [/one rider, and it can't be Glancing/, null, []],
    [/two riders, and it can't be Glancing/, null, []],
    [/two riders, and the foe is Stunned.*Boss loses only one turn/, null, []],
  ],
  clubs: [
    [/gets a Plunder/, /gets a Plunder/, ['combo-plunder']],
    [/gets a Plunder.*reroll one die/, /gets a Plunder/, ['combo-plunder']],
    [/gets a Plunder.*reroll one die\. Stoke 1 Heat/, /gets a Plunder/, ['combo-plunder']],
    [/counts as a natural 20\. Stoke 2 Heat/, null, []],
  ],
  diamonds: [
    [/\+2 Dodge until your next turn/, /\+2 Dodge until your next turn/, ['combo-guard']],
    [/every ally in your zone gets \+2 Dodge too/, /\+2 Dodge/, ['combo-guard']],
    [/recovers 1d6 Grit/, /\+2 Dodge/, ['combo-guard']],
    [/no one on your Side can take a Wound/, /no one on your Side can take a Wound/, ['combo-unwoundable']],
  ],
}

describe('the suit table', () => {
  const cases = Object.entries(TABLE).flatMap(([suit, rows]) => rows.map((row, i) => [suit, RANKS[i]!, ...row] as const))

  it.each(cases)('%s at %s reaches the pair', (suit, rank, finisher, partner, each) => {
    // Beside a card of another suit, so only this suit's words are looked for.
    const other = suit === 'hearts' ? 'spades' : 'hearts'
    for (const [mine, theirs] of [[suit, other], [other, suit]]) {
      const got = combo(`${rank}:${mine}`, `${rank}:${theirs}`)
      // The card's suit adds its row to the pair whichever of them held it.
      expect(got.ada.notes).toMatch(finisher)
      if (partner) expect(got.bo.notes).toMatch(partner)
      for (const condition of each) {
        expect(got.ada.conditions).toContain(condition)
        expect(got.bo.conditions).toContain(condition)
      }
    }
  })

  it.each(RANKS)('%s explodes dice only when it is an Ace', (rank) => {
    const got = combo(`${rank}:hearts`, `${rank}:spades`)
    for (const who of [got.ada, got.bo]) expect(who.conditions.includes('combo-exploding')).toBe(rank === 'A')
  })

  it('gives a pair of Jokers chaos, and each their Joker\'s Plunder', () => {
    const got = combo('joker:1', 'joker:2')
    for (const who of [got.ada, got.bo]) {
      expect(who.notes).toMatch(/extra Action/)
      expect(who.conditions).toEqual(['joker-plunder', 'combo-chaos'])
    }
  })

  it('pairs no card below a Jack', () => {
    const s = deal([['ada', 'hero', 'characters'], ['bo', 'hero', 'characters'], ['x', 'plain', 'foes']],
      [['ada', '10:hearts'], ['bo', '10:spades'], ['foes|combatant|plain', '2:clubs']])
    expect(pairs(engine, s, openSpace, 'all')).toEqual([])
  })
})

describe('foe combos', () => {
  const found = (row: string) => {
    const s = deal([['ada', 'hero', 'characters'], ['a', row, 'foes'], ['b', row, 'foes']], [['ada', '2:clubs']])
    const key = `foes|combatant|${row}`
    const hand = { ...s.cards!.hands[key]!, drawn: true, cards: ['K:hearts', 'K:spades'] }
    return pairs(engine, { ...s, cards: { ...s.cards!, hands: { ...s.cards!.hands, [key]: hand } } }, openSpace, 'all').length
  }

  it.each(['wolf', 'guard', 'ember'])('lets two of a kind with a trait combo: %s', (row) => {
    expect(found(row)).toBe(1)
  })

  it('lets no other foe combo', () => {
    expect(found('plain')).toBe(0)
  })
})
