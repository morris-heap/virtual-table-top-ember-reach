// A GameSet's token rules (VTTER-217): the bag, bets, staking everything, the pot, what is held apart and what carries
// over. Emberreach's numbers come from /data; a made-up GameSet runs on the same code.
import tokens from '../../data/gamesets/emberreach/tokens.json'
import { afterEach, describe, expect, it } from 'vitest'
import { liveDefinition, readLiveDefinition, registerLiveDefinition } from '../src/live-props.ts'
import { normalizeCharacter, parseLiveChange, startingState, type CharacterLive } from '../src/live.ts'
import { parseSheet } from '../src/sheet.ts'
import {
  applyTokens, bagLeft, drawFrom, emptyPot, payment, readTokens, tokensDefinition, type Counts, type TokenAction, type TokenTable,
} from '../src/tokens.ts'
import { applyWriteBack, isEmpty, writeBackOf } from '../src/write-back.ts'

const def = tokensDefinition('emberreach')!
const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const hand = (white = 0, red = 0, blue = 0, mythic = 0): Counts => ({ white, red, blue, mythic })
const table = (over: Partial<TokenTable> = {}): TokenTable => ({
  held: { [A]: hand(2, 1, 1), [B]: hand() }, atTable: [A, B], caps: { [A]: 6, [B]: 6 }, pot: 2, extra: emptyPot(), potStart: 2, ...over,
})
const run = (req: TokenAction, t = table()) => applyTokens(def, req, t, () => 0)

describe('Emberreach’s tokens', () => {
  it('takes its numbers from /data', () => {
    expect(def.bag).toEqual(tokens.bag)
    expect(def.sessionDraw).toBe(tokens.sessionDraw)
    expect(def.allIn.min).toBe(tokens.allIn.min)
    expect(def.spend.items).toEqual(tokens.spend.items)
    expect(def.cap).toMatchObject({ base: tokens.cap.base, perLevel: tokens.cap.perLevel })
  })

  it('leaves in the bag what is in no hand and not in the pot, never below nothing', () => {
    expect(bagLeft(def, [hand(3, 1, 0), hand(30)])).toEqual({ white: 0, red: tokens.bag.red - 1, blue: tokens.bag.blue })
  })

  it('draws each colour as likely as its share of what is left', () => {
    const bag = { white: 1, red: 1, blue: 2 }
    expect(drawFrom(def, bag, 1, () => 0.2)).toEqual({ white: 1 })
    expect(drawFrom(def, bag, 1, () => 0.3)).toEqual({ red: 1 })
    expect(drawFrom(def, bag, 1, () => 0.5)).toEqual({ blue: 1 })
    expect(drawFrom(def, bag, 9, () => 0)).toEqual(bag)
  })

  it('pays with as little over as can be, then as few tokens', () => {
    expect(payment(def.prop, hand(3, 1, 1), 3)).toEqual({ blue: 1 })
    expect(payment(def.prop, hand(1, 1), 2)).toEqual({ red: 1 })
    expect(payment(def.prop, hand(0, 0, 1), 1)).toEqual({ blue: 1 })
    expect(payment(def.prop, hand(2), 3)).toBeNull()
  })

  it('draws at a session start for those below the cap, and resets the pot', () => {
    const out = run({ action: 'session' }, table({ held: { [A]: hand(5), [B]: hand() }, pot: 9 }))
    expect(out.held[A]).toEqual(hand(6))
    expect(out.held[B]).toEqual(hand(tokens.sessionDraw))
    expect(out.pot).toBe(2)
  })

  it('gains one up to the cap, from the bag', () => {
    expect(run({ action: 'gain', characterId: A, colour: 'red' }).held[A]).toEqual(hand(2, 2, 1))
    expect(() => run({ action: 'gain', characterId: A, colour: 'white' }, table({ caps: { [A]: 4 } }))).toThrow(/cap/)
    expect(() => run({ action: 'gain', characterId: B, colour: 'red' }, table({ held: { [A]: hand(0, 15), [B]: hand() } }))).toThrow(/bag/)
  })

  it('spends without change', () => {
    expect(run({ action: 'spend', characterId: A, id: 'recover' }).held[A]).toEqual(hand(2, 1, 0))
    expect(() => run({ action: 'spend', characterId: B, id: 'plunder' })).toThrow(/Not enough/)
  })

  it.each([
    ['won', hand(1, 1, 1), 2],
    ['rode', hand(2, 1, 1), 2],
    ['lost', hand(1, 1, 1), 3],
  ] as const)('a white bet %s', (result, left, pot) => {
    const out = run({ action: 'bet', characterId: A, colour: 'white', result })
    expect(out.held[A]).toEqual(left)
    expect(out.pot).toBe(pot)
  })

  it('a lost bet puts the token’s worth in the pot and remembers whose it was', () => {
    const out = run({ action: 'bet', characterId: A, colour: 'red', result: 'lost' })
    expect(out.pot).toBe(4)
    expect(out.extra.lost[A]).toEqual({ red: 1 })
  })

  it('refuses a colour it doesn’t list, an object’s own names included', () => {
    for (const colour of ['green', 'constructor', 'toString']) {
      expect(() => run({ action: 'bet', characterId: A, colour, result: 'lost' })).toThrow(/can't be bet/)
    }
  })

  it('spends a spend-only colour, and never loses it', () => {
    expect(run({ action: 'bet', characterId: A, colour: 'blue', result: 'won' }).held[A]).toEqual(hand(2, 1, 0))
    expect(() => run({ action: 'bet', characterId: A, colour: 'blue', result: 'lost' })).toThrow(/spent/)
    expect(() => run({ action: 'bet', characterId: B, colour: 'white', result: 'won' })).toThrow(/No white/)
  })

  it('stakes everything but what is held apart, and needs the minimum', () => {
    const t = table({ held: { [A]: hand(2, 1, 1, 1), [B]: hand(2) } })
    const lost = run({ action: 'allIn', characterId: A, result: 'lost' }, t)
    expect(lost.held[A]).toEqual(hand(0, 0, 0, 1))
    expect(lost.pot).toBe(2 + 2 + 2 + 3)
    expect(run({ action: 'allIn', characterId: A, result: 'won' }, t).pot).toBe(2)
    expect(() => run({ action: 'allIn', characterId: B, result: 'won' }, t)).toThrow(/at least 3/)
  })

  it('sends one held apart to the GM when lost, to be spent once', () => {
    const t = table({ held: { [A]: hand(0, 0, 0, 1) } , atTable: [A] })
    const lost = run({ action: 'bet', characterId: A, colour: 'mythic', result: 'lost' }, t)
    expect(lost).toMatchObject({ pot: 2, extra: { apart: 1 } })
    const spent = run({ action: 'villain', id: 'seize' }, table({ extra: lost.extra }))
    expect(spent.extra.apart).toBe(0)
    expect(() => run({ action: 'villain', id: 'seize' })).toThrow(/None/)
    expect(run({ action: 'menu', characterId: A, id: 'legend' }, t).held[A]).toEqual(hand())
  })

  it('a gamble is kept, returned to the bag or won by the target', () => {
    for (const colour of ['white', 'red']) {
      const worth = def.prop.colours.find(c => c.id === colour)!.worth
      const t = table({ pot: 5 })
      expect(run({ action: 'gamble', colour, result: 'kept' }, t).pot).toBe(5)
      expect(run({ action: 'gamble', colour, result: 'hit' }, t).pot).toBe(5 - worth)
      const won = run({ action: 'gamble', colour, result: 'missed', characterId: B }, t)
      expect(won.pot).toBe(5 - worth)
      expect(won.held[B]).toEqual({ ...hand(), [colour]: 1 })
      expect(() => run({ action: 'gamble', colour, result: 'missed', characterId: B }, table({ caps: { [B]: 0 } }))).toThrow(/cap/)
      expect(() => run({ action: 'gamble', colour, result: 'hit' }, table({ pot: worth - 1 }))).toThrow(/too small/)
    }
  })

  it('spends a blue from the pot, which nobody keeps or wins', () => {
    const t = table({ pot: 4 })
    const spent = run({ action: 'gamble', colour: 'blue', result: 'hit', characterId: B }, t)
    expect([spent.pot, spent.held[B]]).toEqual([1, hand()])
    for (const result of ['kept', 'missed'] as const) {
      expect(() => run({ action: 'gamble', colour: 'blue', result, characterId: B }, t)).toThrow(/spent/)
    }
    for (const colour of ['mythic', 'constructor']) expect(() => run({ action: 'gamble', colour, result: 'hit' }, t)).toThrow(/gambled/)
  })

  it('returns the lost ones to their losers first, then to whoever has room', () => {
    const t = table({ held: { [A]: hand(5), [B]: hand() }, extra: { lost: { [A]: { white: 1, red: 2 } }, apart: 0 } })
    const out = run({ action: 'loot' }, t)
    expect(out.held[A]).toEqual(hand(6))
    expect(out.held[B]).toEqual(hand(0, 2))
    expect(out.extra.lost).toEqual({})
  })

  it('changes nothing it was given', () => {
    const t = table()
    const before = structuredClone(t)
    run({ action: 'bet', characterId: A, colour: 'red', result: 'lost' }, t)
    expect(t).toEqual(before)
  })

  it('reads a request field by field', () => {
    expect(parseLiveChange({ rev: 1, tokens: { action: 'bet', characterId: A, colour: 'red', result: 'lost', pot: 99 } }))
      .toEqual({ rev: 1, kind: 'tokens', tokens: { action: 'bet', characterId: A, colour: 'red', result: 'lost' } })
    for (const tokens of [{ action: 'steal' }, { action: 'bet', characterId: 'x', colour: 'red', result: 'lost' }, { action: 'gamble', colour: 'red', result: 'maybe' }, { action: 'gamble', result: 'hit' }]) {
      expect(() => parseLiveChange({ rev: 1, tokens })).toThrow()
    }
  })
})

describe('tokens carried over', () => {
  const sheet = () => parseSheet({ name: 'Ash', level: 1, calling: 'Anchor', ancestry: 'Human', attributes: {} })
  const prop = def.prop.id
  const at = '2026-12-19T00:00:00.000Z'
  const played = (from: CharacterLive, held: Counts): CharacterLive => ({ ...from, values: { ...from.values, [prop]: held } })

  it('start the next adventure, after changes are written back to the record', () => {
    const start = startingState(sheet(), 'sub')
    const delta = writeBackOf(played(start, hand(2, 1)))
    expect(isEmpty(delta)).toBe(false)
    const patch = applyWriteBack(sheet(), delta, 'G', at)
    expect(patch.set.carried).toEqual({ [prop]: hand(2, 1) })
    expect(patch.lastWriteBack.changes).toContainEqual({ property: prop, gained: 3, lost: 0 })
    const next = startingState({ ...sheet(), carried: patch.set.carried as Record<string, unknown> }, 'sub')
    expect(next.values[prop]).toEqual(hand(2, 1))
    expect(next.start![prop]).toEqual(hand(2, 1))
  })

  it('are written as changes, held to the cap', () => {
    const record = { ...sheet(), carried: { [prop]: hand(5) } }
    const start = startingState({ ...sheet(), carried: { [prop]: hand(2) } }, 'sub')
    const patch = applyWriteBack(record, writeBackOf(played(start, hand(1, 3))), 'G', at)
    // 5 - 1 white + 3 red is one over a level 1 cap of 6.
    expect(patch.set.carried).toEqual({ [prop]: hand(3, 3) })
  })

  it('are never taken from a sheet save', () => {
    expect(parseSheet({ name: 'Ash', carried: { [prop]: hand(9) } })).not.toHaveProperty('carried')
  })

  it('are left alone for an entry that never recorded its start', () => {
    const old = normalizeCharacter({ values: { [prop]: hand(2) } } as unknown as CharacterLive, 'sub')
    expect(isEmpty(writeBackOf(old))).toBe(true)
  })
})

describe('a made-up GameSet', () => {
  const undo: (() => void)[] = []
  afterEach(() => { undo.splice(0).forEach(u => u()) })

  it('runs on the same code with its own tokens', () => {
    undo.push(registerLiveDefinition(readLiveDefinition('testset', {
      leftPlay: { causes: [] },
      live: { properties: [{ id: 'favours', label: 'Favours', type: 'tokens', colours: [{ id: 'brass', worth: 2 }], max: 'cap' }] },
      table: { properties: [{ id: 'trouble', label: 'Trouble', type: 'count', limit: 10 }] },
    })))
    const none = { label: 'x', items: [] }
    const other = readTokens('testset', {
      property: 'favours', pot: 'trouble', colours: [{ id: 'brass', label: 'Brass', worth: 2 }], bag: { brass: 3 }, sessionDraw: 2, cap: { base: 4, perLevel: 0, levels: { min: 1, max: 1 } },
      gain: [], spend: { label: 'Call in', items: [] },
      bet: { label: 'Wager', spendLabel: 'use', results: { won: 'w', rode: 'r', lost: 'l' }, colours: { brass: { text: 'x' } } },
      allIn: { label: 'Everything', min: 1, text: 'x', results: { won: 'w', lost: 'l' } },
      gamble: { label: 'Press', spendLabel: 'use', results: { kept: 'k', hit: 'h', missed: 'm' }, colours: { brass: { text: 'x' } } },
      menu: none, villainMenu: none, loot: { label: 'x' }, session: { label: 'Muster' },
    })
    const out = applyTokens(other, { action: 'bet', characterId: A, colour: 'brass', result: 'lost' }, table({ held: { [A]: { brass: 1 } }, atTable: [A], pot: 0 }))
    expect(out).toMatchObject({ pot: 2, what: 'Wager (brass) lost to Trouble' })
    const won = applyTokens(other, { action: 'gamble', colour: 'brass', result: 'missed', characterId: A }, table({ held: { [A]: { brass: 1 } }, atTable: [A], pot: 5 }))
    expect(won).toMatchObject({ pot: 3, held: { [A]: { brass: 2 } } })
    expect(liveDefinition('testset').table[0].id).toBe('trouble')
  })

  it('has no token actions when it defines none', () => {
    undo.push(registerLiveDefinition(readLiveDefinition('plainset', {
      leftPlay: { causes: [] }, live: { properties: [{ id: 'hull', label: 'Hull', type: 'count' }] }, table: { properties: [] },
    })))
    expect(tokensDefinition('plainset')).toBeUndefined()
    expect(tokensDefinition('fissionbreak')).toBeUndefined()
    expect(() => parseLiveChange({ rev: 1, tokens: { action: 'session' } }, 'plainset')).toThrow(/no tokens/)
  })

  it('is refused when its file names what it hasn’t got', () => {
    expect(() => readTokens('emberreach', { property: 'nothing' })).toThrow(/live tokens property/)
  })
})
