// A character who has left play (VTTER-159, decision 2026-12-18). Causes come from the GameSet's own data, never this file.
import { describe, expect, it } from 'vitest'
import emberreach from '../../data/gamesets/emberreach/character.json'
import mapData from '../../data/map.json'
import { CHARACTER_GAMESET, leftPlayCauses, leftPlayOnSave, markLeftPlay, parseLeftPlay } from '../src/left-play.ts'
import { parseSheet, ValidationError } from '../src/sheet.ts'

const CAUSES = emberreach.leftPlay.causes.map(c => c.id)
const [FIRST, SECOND] = CAUSES
const AT = '2026-12-18T19:00:00.000Z'
const LATER = '2026-12-19T09:30:00.000Z'

describe('the causes', () => {
  it("are the character's GameSet's own, and every character is the default GameSet's for now", () => {
    expect(CHARACTER_GAMESET).toBe(mapData.defaultGameSet)
    expect(leftPlayCauses()).toEqual(CAUSES)
    expect(leftPlayCauses('emberreach')).toEqual(CAUSES)
    // Emberreach has two: death (§6.6) and loss to chaos (§8.3).
    expect(CAUSES).toHaveLength(2)
  })

  it('are none for a GameSet that defines none', () => {
    expect(leftPlayCauses('no-such-game')).toEqual([])
  })
})

describe('parseLeftPlay', () => {
  it('tells "not mentioned" (undefined) apart from "clear it" (null)', () => {
    expect(parseLeftPlay(undefined)).toBeUndefined()
    expect(parseLeftPlay(null)).toBeNull()
  })

  it('accepts a cause from the GameSet and an ISO time, and drops anything else', () => {
    expect(parseLeftPlay({ cause: FIRST, at: AT, extra: 'x' })).toEqual({ cause: FIRST, at: AT })
  })

  it('refuses a cause the GameSet does not define, or one from another GameSet', () => {
    expect(() => parseLeftPlay({ cause: 'retired', at: AT })).toThrow(ValidationError)
    expect(() => parseLeftPlay({ cause: FIRST, at: AT }, 'no-such-game')).toThrow(ValidationError)
  })

  it('refuses a bad shape or time', () => {
    for (const v of ['died', 1, true, [], { cause: FIRST }, { at: AT }, { cause: FIRST, at: 'yesterday' },
      { cause: FIRST, at: '2026-13-45T99:00:00Z' }, { cause: FIRST, at: '2026-12-18' }]) {
      expect(() => parseLeftPlay(v), JSON.stringify(v)).toThrow(ValidationError)
    }
  })

  it('is part of the sheet', () => {
    expect(parseSheet({ name: 'Kestrel' }).leftPlay).toBeUndefined()
    expect(parseSheet({ name: 'Kestrel', leftPlay: null }).leftPlay).toBeNull()
    expect(parseSheet({ name: 'Kestrel', leftPlay: { cause: SECOND, at: AT } }).leftPlay).toEqual({ cause: SECOND, at: AT })
    expect(() => parseSheet({ name: 'Kestrel', leftPlay: { cause: 'nope', at: AT } })).toThrow(ValidationError)
  })
})

describe("leftPlayOnSave: the owner's save", () => {
  const out = { cause: FIRST, at: AT }

  it('leaves the stored value untouched when the request leaves the field out', () => {
    // undefined means "don't write it", so a write-back landing between the read and the save survives.
    expect(leftPlayOnSave(out, undefined)).toBeUndefined()
    expect(leftPlayOnSave(null, undefined)).toBeUndefined()
  })

  it('lets the owner clear it, which puts the character back in play', () => {
    expect(leftPlayOnSave(out, null)).toBeNull()
    expect(leftPlayOnSave(null, null)).toBeNull()
  })

  it('accepts the stored value sent back unchanged', () => {
    expect(leftPlayOnSave(out, { ...out })).toEqual(out)
  })

  it('never lets the owner set it or change its cause or time', () => {
    expect(() => leftPlayOnSave(null, out)).toThrow(ValidationError)
    expect(() => leftPlayOnSave(out, { cause: SECOND, at: AT })).toThrow(ValidationError)
    expect(() => leftPlayOnSave(out, { cause: FIRST, at: LATER })).toThrow(ValidationError)
  })
})

describe('markLeftPlay: the end-of-adventure write-back', () => {
  it('sets the cause and time on a character in play', () => {
    for (const cause of CAUSES) expect(markLeftPlay(null, cause, AT)).toEqual({ cause, at: AT })
  })

  it('is safe to repeat: a character already out of play keeps its first cause and time', () => {
    const first = markLeftPlay(null, FIRST, AT)
    expect(markLeftPlay(first, FIRST, LATER)).toEqual(first)
    expect(markLeftPlay(first, SECOND, LATER)).toEqual(first)
  })

  it("refuses a cause the character's GameSet does not define", () => {
    expect(() => markLeftPlay(null, 'retired', AT)).toThrow()
    expect(() => markLeftPlay(null, FIRST, AT, 'no-such-game')).toThrow()
  })
})
