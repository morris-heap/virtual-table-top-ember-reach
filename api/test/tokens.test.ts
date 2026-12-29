// A GameSet's token rules (VTTER-217): the bag, bets, staking everything, the pot, what is held apart and what carries
// over. Emberreach's numbers come from /data; a made-up GameSet runs on the same code.
import tokens from '../../data/gamesets/emberreach/tokens.json'
import { afterEach, describe, expect, it } from 'vitest'
import { liveDefinition, readLiveDefinition, registerLiveDefinition } from '../src/live-props.ts'
import { normalizeCharacter, parseLiveChange, startingState, type CharacterLive } from '../src/live.ts'
import { parseSheet } from '../src/sheet.ts'
import {
  applyTokens, bagLeft, checkPot, drawFrom, earnedTokens, emptyPot, GM_ACTIONS, payment, potFromNumber, potHolds, potPays, readTokens, tokensDefinition, type Counts, type TokenAction, type TokenTable,
} from '../src/tokens.ts'
import { applyWriteBack, isEmpty, writeBackOf } from '../src/write-back.ts'

const def = tokensDefinition('emberreach')!
const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const hand = (white = 0, red = 0, blue = 0, mythic = 0): Counts => ({ white, red, blue, mythic })
/** The pot, which holds none kept apart. */
const pile = (white = 0, red = 0, blue = 0): Counts => ({ white, red, blue })
const table = (over: Partial<TokenTable> = {}): TokenTable => ({
  held: { [A]: hand(2, 1, 1), [B]: hand() }, atTable: [A, B], caps: { [A]: 6, [B]: 6 }, pot: pile(2), extra: emptyPot(), potStart: 0, players: 2, ...over,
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

  it('draws at a session start for those below the cap', () => {
    const out = run({ action: 'session' }, table({ held: { [A]: hand(5), [B]: hand() } }))
    expect(out.held[A]).toEqual(hand(6))
    expect(out.held[B]).toEqual(hand(tokens.sessionDraw))
  })

  it('draws the GM its number for each character, once an adventure and from the same bag (VTTER-281)', () => {
    const { each } = tokens.potRules.draw
    for (const count of [1, 2, 3, 4, 5]) {
      const atTable = Array.from({ length: count }, (_, i) => `c${i}`)
      const held = Object.fromEntries(atTable.map(id => [id, hand()]))
      // Nine players: those without a character don't count.
      const out = run({ action: 'session' }, table({ held, atTable, caps: {}, pot: pile(), players: 9 }))
      expect(out.pot).toEqual(pile(count * each))
      expect(out.extra.used).toEqual(['draw'])
      expect(out.what).toContain(tokens.potRules.draw.label)
      // The next session leaves what the GM holds as it is.
      expect(run({ action: 'session' }, table({ ...out, atTable, caps: {}, players: 9 })).pot).toEqual(out.pot)
    }
  })

  it('keeps the GM’s draw for later while nobody has brought a character', () => {
    const none = run({ action: 'session' }, table({ held: {}, atTable: [], pot: pile() }))
    expect([none.pot, none.extra.used ?? []]).toEqual([pile(), []])
    expect(run({ action: 'session' }, table({ pot: none.pot, extra: none.extra })).pot).toEqual(pile(2 * tokens.potRules.draw.each))
  })

  it('draws the GM what is left when the bag runs short', () => {
    const t = table({ held: { [A]: hand(25, 15, 7), [B]: hand() }, pot: pile(), players: 6 })
    expect(run({ action: 'session' }, t).pot).toEqual(pile(0, 0, 1))
  })

  it('draws one at random up to the cap, whatever it was drawn for', () => {
    const gain = (at: number, t = table()) => applyTokens(def, { action: 'gain', characterId: A, id: 'draw' }, t, () => at)
    expect([0, 0.6, 0.99].map(at => gain(at).held[A])).toEqual([hand(3, 1, 1), hand(2, 2, 1), hand(2, 1, 2)])
    expect(gain(0).what).toBe(`${def.gain[0].label}: 1 white`)
    expect(() => gain(0, table({ caps: { [A]: 4 } }))).toThrow(/cap/)
    expect(() => gain(0, table({ held: { [A]: hand(), [B]: hand(23, 15, 8) } }))).toThrow(/empty/)
    // Nobody can ask for a colour.
    expect(() => run({ action: 'gain', characterId: A, id: 'blue' })).toThrow(/No such/)
  })

  it('spends one of the colour asked, or the cheapest better one, without change', () => {
    const spend = (id: string, held: Counts) => run({ action: 'spend', characterId: A, id }, table({ held: { [A]: held, [B]: hand() } })).held[A]
    expect(spend('plunder', hand(1, 1, 1))).toEqual(hand(0, 1, 1))
    expect(spend('plunder', hand(0, 1, 1))).toEqual(hand(0, 0, 1))
    expect(spend('recover', hand(4, 0, 1))).toEqual(hand(4))
    expect(spend('action', hand(4, 4, 1))).toEqual(hand(4, 4))
    expect(() => spend('action', hand(6, 6))).toThrow(/No blue or better/)
    expect(() => spend('plunder', hand())).toThrow(/No white or better/)
    // The one held apart is no better colour.
    expect(() => spend('plunder', hand(0, 0, 0, 1))).toThrow(/No white or better/)
  })

  it.each([
    ['won', hand(1, 1, 1), pile(2)],
    ['rode', hand(2, 1, 1), pile(2)],
    ['lost', hand(1, 1, 1), pile(3)],
  ] as const)('a white bet %s', (result, left, pot) => {
    const out = run({ action: 'bet', characterId: A, colour: 'white', result })
    expect(out.held[A]).toEqual(left)
    expect(out.pot).toEqual(pot)
  })

  it('a lost bet puts that very token in the pot', () => {
    const out = run({ action: 'bet', characterId: A, colour: 'red', result: 'lost' })
    expect(out.pot).toEqual(pile(2, 1))
    expect(out.extra.lost).toEqual({})
  })

  it('refuses a colour it doesn’t list, an object’s own names included', () => {
    for (const colour of ['green', 'constructor', 'toString']) {
      expect(() => run({ action: 'bet', characterId: A, colour, result: 'lost' })).toThrow(/can't be bet/)
    }
  })

  it('never bets a blue, and lets another GameSet spend a spend-only colour', () => {
    expect(() => run({ action: 'bet', characterId: A, colour: 'blue', result: 'won' })).toThrow(/can't be bet/)
    const own = { ...def, bet: { ...def.bet, colours: { ...def.bet.colours, blue: { text: 'x', spendOnly: true } } } }
    const bet = (result: 'won' | 'lost') => applyTokens(own, { action: 'bet', characterId: A, colour: 'blue', result }, table())
    expect(bet('won').held[A]).toEqual(hand(2, 1, 0))
    expect(() => bet('lost')).toThrow(/spent/)
    expect(() => run({ action: 'bet', characterId: B, colour: 'white', result: 'won' })).toThrow(/No white/)
  })

  it('stakes everything but what is held apart, and needs the minimum', () => {
    const t = table({ held: { [A]: hand(2, 1, 1, 1), [B]: hand(2) } })
    const lost = run({ action: 'allIn', characterId: A, result: 'lost' }, t)
    expect(lost.held[A]).toEqual(hand(0, 0, 0, 1))
    expect(lost.pot).toEqual(pile(4, 1, 1))
    expect(run({ action: 'allIn', characterId: A, result: 'won' }, t).pot).toEqual(pile(2))
    expect(() => run({ action: 'allIn', characterId: B, result: 'won' }, t)).toThrow(/at least 3/)
  })

  it('sends one held apart to the GM when lost, to be spent once', () => {
    const t = table({ held: { [A]: hand(0, 0, 0, 1) } , atTable: [A] })
    const lost = run({ action: 'bet', characterId: A, colour: 'mythic', result: 'lost' }, t)
    expect(lost).toMatchObject({ pot: pile(2), extra: { apart: 1 } })
    const spent = run({ action: 'villain', id: 'seize' }, table({ extra: lost.extra }))
    expect(spent.extra.apart).toBe(0)
    expect(() => run({ action: 'villain', id: 'seize' })).toThrow(/None/)
    expect(run({ action: 'menu', characterId: A, id: 'legend' }, t).held[A]).toEqual(hand())
  })

  it('a gamble is that very token: kept, returned to the bag or won by the target', () => {
    for (const colour of ['white', 'red']) {
      const t = table({ pot: pile(1, 1, 1) })
      const less = { ...pile(1, 1, 1), [colour]: 0 }
      expect(run({ action: 'gamble', colour, result: 'kept' }, t).pot).toEqual(pile(1, 1, 1))
      expect(run({ action: 'gamble', colour, result: 'hit' }, t).pot).toEqual(less)
      const won = run({ action: 'gamble', colour, result: 'missed', characterId: B }, t)
      expect(won.pot).toEqual(less)
      expect(won.held[B]).toEqual({ ...hand(), [colour]: 1 })
      expect(() => run({ action: 'gamble', colour, result: 'missed', characterId: B }, table({ pot: pile(1, 1), caps: { [B]: 0 } }))).toThrow(/cap/)
      // A better one doesn't stand in for it.
      expect(() => run({ action: 'gamble', colour, result: 'hit' }, table({ pot: { ...pile(0, 0, 3) } }))).toThrow(new RegExp(`no ${colour}`))
    }
  })

  it('spends a blue from the pot, which nobody keeps or wins', () => {
    const t = table({ pot: pile(1, 0, 1) })
    const spent = run({ action: 'gamble', colour: 'blue', result: 'hit', characterId: B }, t)
    expect([spent.pot, spent.held[B]]).toEqual([pile(1), hand()])
    for (const result of ['kept', 'missed'] as const) {
      expect(() => run({ action: 'gamble', colour: 'blue', result, characterId: B }, t)).toThrow(/spent/)
    }
    for (const colour of ['mythic', 'constructor']) expect(() => run({ action: 'gamble', colour, result: 'hit' }, t)).toThrow(/gambled/)
  })

  it('pays a price with one of its colour, or the cheapest better one, and is refused without (VTTER-281)', () => {
    const { items } = tokens.potRules.spend
    const white = items.find(i => i.colour === 'white')!.id
    const red = items.find(i => i.colour === 'red')!.id
    const blue = items.find(i => i.colour === 'blue')!.id
    const pay = (id: string, pot: Counts) => run({ action: 'potSpend', id }, table({ pot })).pot
    expect(pay(white, pile(1, 1, 1))).toEqual(pile(0, 1, 1))
    expect(pay(white, pile(0, 1, 1))).toEqual(pile(0, 0, 1))
    expect(pay(red, pile(1, 0, 2))).toEqual(pile(1, 0, 1))
    // Two never add up, however many there are.
    expect(() => pay(red, pile(9))).toThrow(/no red or better/)
    expect(() => pay(blue, pile(9, 9))).toThrow(/no blue or better/)
    expect(() => pay('constructor', pile(9))).toThrow(/No such/)
    expect(potPays(def.prop, pile(9), 'red')).toBeUndefined()
  })

  it('draws the pot one at random', () => {
    const gain = (at: number, held = hand()) => applyTokens(def, { action: 'potGain', id: 'draw' }, table({ held: { [A]: held, [B]: hand() }, pot: pile() }), () => at).pot
    expect([0, 0.6, 0.99].map(at => gain(at))).toEqual([pile(1), pile(0, 1), pile(0, 0, 1)])
    expect(gain(0, hand(25))).toEqual(pile(0, 1))
    expect(() => gain(0, hand(25, 15, 8))).toThrow(/empty/)
    expect(() => run({ action: 'potGain', id: 'white' })).toThrow(/No such/)
  })

  it('gains the pot the nearest colour the bag still has, where a GameSet names the colour', () => {
    const own = { ...def, potRules: { ...def.potRules, gain: [{ colour: 'white', label: 'x' }, { colour: 'red', label: 'y' }] } }
    const gain = (id: string, held: Counts) => applyTokens(own, { action: 'potGain', id }, table({ held: { [A]: held, [B]: hand() }, pot: pile() })).pot
    expect(gain('red', hand())).toEqual(pile(0, 1))
    expect(gain('white', hand(25))).toEqual(pile(0, 1))
    // White and blue are as near to red: the cheaper is taken.
    expect(gain('red', hand(0, 15))).toEqual(pile(1))
  })

  it('awards one drawn at random to a character or to the GM', () => {
    expect(run({ action: 'award', characterId: B }).held[B]).toEqual(hand(1))
    const gm = applyTokens(def, { action: 'award' }, table(), () => 0.999)
    expect([gm.pot, gm.characterId]).toEqual([pile(2, 0, 1), undefined])
    expect(() => run({ action: 'award', characterId: B }, table({ caps: { [B]: 0 } }))).toThrow(/cap/)
    expect(() => run({ action: 'award', characterId: B }, table({ held: { [A]: hand(23, 15, 8), [B]: hand() } }))).toThrow(/empty/)
    expect(() => run({ action: 'award', characterId: 'nobody' })).toThrow(/not at this table/)
  })

  it('stakes everyone’s tokens at once, once an adventure, if each has enough', () => {
    const t = table({ held: { [A]: hand(2, 1, 0, 1), [B]: hand(1, 1, 1), gone: hand(3) } })
    const req = (result: 'won' | 'lost') => ({ action: 'crewAllIn', characterId: B, result }) as const
    const won = run(req('won'), t)
    expect([won.held[A], won.held[B], won.held.gone, won.pot]).toEqual([hand(0, 0, 0, 1), hand(), hand(3), pile(2)])
    const lost = run(req('lost'), t)
    expect([lost.held[A], lost.held[B], lost.pot]).toEqual([hand(0, 0, 0, 1), hand(), pile(5, 2, 1)])
    expect(lost.what).toContain('(6)')
    expect(() => run(req('won'), table({ held: t.held, extra: won.extra }))).toThrow(/already used/)
    // One token held apart doesn't make up the number.
    expect(() => run(req('won'), table({ held: { [A]: hand(3), [B]: hand(1, 1, 0, 1) } }))).toThrow(new RegExp(`at least ${tokens.crewAllIn.min}`))
  })

  it('shares out the whole pot, the most valuable first, up to each cap', () => {
    const t = table({ held: { [A]: hand(5), [B]: hand(3) }, pot: pile(3, 1, 1) })
    const out = run({ action: 'loot' }, t)
    expect([out.held[A], out.held[B], out.pot]).toEqual([hand(5, 0, 1), hand(5, 1), pile()])
  })

  it('makes and loses no token, whatever is done', () => {
    const start = table({ held: { [A]: hand(2, 1, 1), [B]: hand(3, 1, 0) }, pot: pile(2, 1, 1), caps: { [A]: 9, [B]: 9 } })
    const all: TokenAction[] = [
      { action: 'session' }, { action: 'gain', characterId: A, id: 'draw' }, { action: 'bet', characterId: A, colour: 'red', result: 'lost' },
      { action: 'gamble', colour: 'white', result: 'missed', characterId: B }, { action: 'allIn', characterId: A, result: 'lost' },
      { action: 'award' }, { action: 'award', characterId: A }, { action: 'potGain', id: 'draw' }, { action: 'potSpend', id: tokens.potRules.spend.items[0].id },
      { action: 'crewAllIn', characterId: A, result: 'lost' }, { action: 'loot' },
    ]
    const sum = (t: Pick<TokenTable, 'held' | 'pot' | 'extra'>) => {
      const out = [...Object.values(t.held), ...potHolds(t.pot, t.extra)]
      const left = bagLeft(def, out)
      return Object.fromEntries(def.prop.colours.map(c => [c.id, left[c.id] + out.reduce((n, o) => n + (o[c.id] ?? 0), 0)]))
    }
    for (const req of all) {
      const out = applyTokens(def, req, start, () => 0.6)
      expect(sum(out), req.action).toEqual(tokens.bag)
      expect(Object.values(out.pot as Counts).every(n => n >= 0), req.action).toBe(true)
    }
  })

  it('reads a pot saved as a number as the most valuable tokens the bag has', () => {
    expect(potFromNumber(def, 5, [])).toEqual(pile(0, 1, 1))
    expect(potFromNumber(def, 0, [])).toEqual(pile())
    expect(potFromNumber(def, 4, [hand(0, 0, 8)])).toEqual(pile(0, 2))
  })

  it('holds the GM’s own change to the pot to what the bag has', () => {
    expect(checkPot(def, pile(2, 1), [hand()])).toBeNull()
    expect(checkPot(def, pile(0, 0, 2), [hand(0, 0, 7)])).toMatch(/only 1 blue/)
  })

  it('counts the pot when a character’s own change earns a token', () => {
    // Emberreach gives none for a Wound; a GameSet that hands one out for something says so.
    expect(def.onGain).toBeUndefined()
    const rule = { property: 'wounds', colour: 'white', label: 'Hurt' }
    const earn = (pot: Counts) => earnedTokens({ ...def, onGain: [rule] }, { [rule.property]: [] }, { [rule.property]: ['x'] }, B, { held: { [B]: hand() }, caps: { [B]: 6 }, extra: emptyPot(), pot }).held
    expect(earn(pile())[rule.colour]).toBe(1)
    expect(earn({ ...pile(), [rule.colour]: tokens.bag[rule.colour as 'white'] })[rule.colour]).toBe(0)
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
    for (const tokens of [{ action: 'steal' }, { action: 'bet', characterId: 'x', colour: 'red', result: 'lost' }, { action: 'gamble', colour: 'red', result: 'maybe' }, { action: 'gamble', result: 'hit' },
      { action: 'award', characterId: 'x' }, { action: 'potGain' }, { action: 'potGain', colour: 'red' }, { action: 'gain', characterId: A, colour: 'red' }, { action: 'potSpend' }, { action: 'crewAllIn', characterId: A }, { action: 'crewAllIn', result: 'won' }]) {
      expect(() => parseLiveChange({ rev: 1, tokens })).toThrow()
    }
    const read = (tokens: object) => parseLiveChange({ rev: 1, tokens: { ...tokens, pot: 99, ownerId: 'x' } })
    for (const tokens of [{ action: 'award' }, { action: 'award', characterId: A }, { action: 'potGain', id: 'draw' }, { action: 'potSpend', id: 'peril' }, { action: 'crewAllIn', characterId: A, result: 'won' }]) {
      expect(read(tokens)).toEqual({ rev: 1, kind: 'tokens', tokens })
      expect(GM_ACTIONS).toContain(tokens.action)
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

  /** The same made-up tokens with a pot that is a number, tokens or nothing. */
  const made = (pot: 'count' | 'tokens' | 'none') => {
    const colours = [{ id: 'brass', label: 'Brass', worth: 2 }, { id: 'jade', label: 'Jade', worth: 7 }]
    undo.push(registerLiveDefinition(readLiveDefinition('testset', {
      leftPlay: { causes: [] },
      live: { properties: [{ id: 'favours', label: 'Favours', type: 'tokens', colours, max: 'cap' }] },
      table: { properties: pot === 'none' ? [] : [pot === 'count' ? { id: 'trouble', label: 'Trouble', type: 'count', limit: 10 } : { id: 'trouble', label: 'Trouble', type: 'tokens', colours }] },
    })))
    const none = { label: 'x', items: [] }
    return readTokens('testset', {
      property: 'favours', colours, bag: { brass: 6, jade: 4 }, sessionDraw: 1, cap: { base: 4, perLevel: 0, levels: { min: 1, max: 1 } },
      gain: [], spend: { label: 'Call in', items: [] },
      bet: { label: 'Wager', spendLabel: 'use', results: { won: 'w', rode: 'r', lost: 'l' }, colours: { brass: { text: 'x' } } },
      allIn: { label: 'Everything', min: 1, text: 'x', results: { won: 'w', lost: 'l' } },
      crewAllIn: { label: 'Together', min: 2, text: 'x', results: { won: 'w', lost: 'l' } },
      award: { label: 'Gift', potLabel: 'Their gift' },
      menu: none, villainMenu: none, session: { label: 'Muster' },
      ...(pot === 'none' ? {} : {
        pot: 'trouble', loot: { label: 'Collect' },
        gamble: { label: 'Press', spendLabel: 'use', results: { kept: 'k', hit: 'h', missed: 'm' }, colours: { brass: { text: 'x' } } },
      }),
      ...(pot === 'tokens' ? { potRules: {
        draw: { of: 'players', per: 3, label: 'Trouble brews' }, gain: [{ colour: 'jade', label: 'Worse' }],
        spend: { label: 'Stir', items: [{ id: 'storm', colour: 'brass', label: 'A storm' }] },
      } } : {}),
    })
  }
  const both = { [A]: { brass: 2, jade: 0 }, [B]: { brass: 1, jade: 1 } }
  const at = (pot: number | Counts, over: Partial<TokenTable> = {}) => table({ held: both, caps: { [A]: 4, [B]: 4 }, pot, potStart: 3, players: 4, ...over })

  it('plays a pot of tokens by its own rules (VTTER-281)', () => {
    const own = made('tokens')
    const first = applyTokens(own, { action: 'session' }, at({ brass: 0, jade: 0 }), () => 0)
    expect(first).toMatchObject({ pot: { brass: 2, jade: 0 }, extra: { used: ['draw'] }, what: 'Muster. Trouble brews: 2 brass' })
    expect(applyTokens(own, { action: 'potGain', id: 'jade' }, at({ brass: 0, jade: 0 })).pot).toEqual({ brass: 0, jade: 1 })
    expect(applyTokens(own, { action: 'potSpend', id: 'storm' }, at({ brass: 0, jade: 1 }))).toMatchObject({ pot: { brass: 0, jade: 0 }, what: 'Stir (jade): A storm' })
    expect(applyTokens(own, { action: 'crewAllIn', characterId: A, result: 'lost' }, at({ brass: 0, jade: 0 }))).toMatchObject({ pot: { brass: 3, jade: 1 }, extra: { used: ['crewAllIn'] } })
  })

  it('still plays a pot that is a number', () => {
    const own = made('count')
    expect(applyTokens(own, { action: 'session' }, at(9), () => 0).pot).toBe(3)
    const lost = applyTokens(own, { action: 'crewAllIn', characterId: A, result: 'lost' }, at(0))
    expect(lost).toMatchObject({ pot: 10, extra: { lost: { [A]: { brass: 2 }, [B]: { brass: 1, jade: 1 } } } })
    // The losers get their own back.
    expect(applyTokens(own, { action: 'loot' }, at(10, { ...lost, held: { [A]: { brass: 0, jade: 0 }, [B]: { brass: 0, jade: 0 } } })).held).toEqual(both)
    expect(() => applyTokens(own, { action: 'gamble', colour: 'brass', result: 'hit' }, at(1))).toThrow(/too small/)
    for (const req of [{ action: 'award' }, { action: 'potGain', id: 'jade' }, { action: 'potSpend', id: 'storm' }] as TokenAction[]) {
      expect(() => applyTokens(own, req, at(9))).toThrow()
    }
  })

  it('plays with no pot at all: what is lost goes back to the bag', () => {
    const own = made('none')
    const lost = applyTokens(own, { action: 'bet', characterId: A, colour: 'brass', result: 'lost' }, at(0))
    expect(lost).toMatchObject({ pot: 0, held: { [A]: { brass: 1 } }, extra: { lost: {} }, what: 'Wager (brass) lost' })
    expect(applyTokens(own, { action: 'award', characterId: A }, at(0), () => 0).held[A]).toEqual({ brass: 3, jade: 0 })
    for (const req of [{ action: 'gamble', colour: 'brass', result: 'hit' }, { action: 'loot' }, { action: 'award' }] as TokenAction[]) {
      expect(() => applyTokens(own, req, at(0))).toThrow()
    }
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
