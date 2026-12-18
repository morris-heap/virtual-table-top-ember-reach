// The end-of-adventure write-back's pure rules (VTTER-229; decision 2026-12-06 point 7). Numbers come from /data.
import { describe, expect, it } from 'vitest'
import character from '../../data/character.json'
import hero from '../../data/gamesets/emberreach/hero.json'
import { maximaOf, normalizeHero, startingState, type HeroLive } from '../src/live.ts'
import { parseSheet } from '../src/sheet.ts'
import { applyWriteBack, isEmpty, writeBackKey, writeBackOf } from '../src/write-back.ts'

const SUPPLY = character.supplyDice
const [DIED, LOST] = hero.leftPlay.causes.map(c => c.id)
const AT = '2026-12-18T12:00:00.000Z'
const sheet = (wounds: string[] = [], supplyDie = SUPPLY[0]) =>
  parseSheet({ name: 'Ash', level: 1, calling: 'Rifter', ancestry: 'Human', wounds, supplyDie })

/** The hero came in with `sheet`, then the table changed some of its live values. */
const played = (from: ReturnType<typeof sheet>, set: Partial<HeroLive>): HeroLive => ({ ...startingState(from, 'sub-1'), ...set })

describe('writeBackOf: the changes, measured from when the hero came in', () => {
  it('counts Wounds gained and healed as multisets by Attribute', () => {
    const d = writeBackOf(played(sheet(['Grace', 'Might']), { wounds: ['Might', 'Wits', 'Wits'] }))
    expect(d.woundsGained.sort()).toEqual(['Wits', 'Wits'])
    expect(d.woundsHealed).toEqual(['Grace'])
  })

  it('counts Supply steps along the ladder: down is positive, bought back up is negative', () => {
    expect(writeBackOf(played(sheet([], SUPPLY[0]), { supplyDie: SUPPLY[2] })).supply).toEqual({ steps: 2 })
    expect(writeBackOf(played(sheet([], SUPPLY[2]), { supplyDie: SUPPLY[1] })).supply).toEqual({ steps: -1 })
  })

  it('carries how the hero left play', () => {
    expect(writeBackOf(played(sheet(), { leftPlay: DIED })).leftPlay).toBe(DIED)
  })

  it('is empty when nothing that lasts changed, whatever Grit, chips and conditions did', () => {
    expect(isEmpty(writeBackOf(played(sheet(['Lore']), { grit: 0, down: true, conditions: ['prone'], oathbreaks: 1 })))).toBe(true)
    expect(isEmpty(writeBackOf(played(sheet(), { wounds: ['Lore'] })))).toBe(false)
  })

  it('reads an entry stored before VTTER-229 as no change: its start is its own values', () => {
    const old = { ...startingState(sheet(['Grace']), 'x'), wounds: ['Grace', 'Might'] } as Partial<HeroLive>
    delete old.start
    delete old.conditions
    const h = normalizeHero(old as HeroLive)
    expect(h.conditions).toEqual([])
    expect(isEmpty(writeBackOf(h))).toBe(true)
  })
})

describe('applyWriteBack: changes applied to the record as it is now', () => {
  it('keeps Wounds the record took in another Game, and adds this Game’s (#8)', () => {
    const delta = writeBackOf(played(sheet(), { wounds: ['Might'] }))
    const now = sheet(['Wits']) // Wits came from another Game since
    expect(applyWriteBack(now, delta, 'Ashfall', AT).wounds).toEqual(['Wits', 'Might'])
  })

  it('heals the matching Attribute first, then a blank one, then the newest', () => {
    const delta = writeBackOf(played(sheet(['Grace', 'Lore', 'Spirit']), { wounds: [] }))
    expect(applyWriteBack({ ...sheet(), wounds: ['Might', 'Grace', ''] }, delta, 'G', AT).wounds).toEqual([])
    expect(applyWriteBack(sheet(['Might', 'Lore', 'Wits']), writeBackOf(played(sheet(['Grace']), { wounds: [] })), 'G', AT).wounds)
      .toEqual(['Might', 'Lore'])
  })

  it('never fills more Wound slots than the hero has', () => {
    const slots = maximaOf(sheet()).woundSlots
    const many = Array.from({ length: slots }, () => 'Might')
    const delta = writeBackOf(played(sheet(), { wounds: many }))
    expect(applyWriteBack(sheet(['Wits']), delta, 'G', AT).wounds).toHaveLength(slots)
  })

  it('steps the Supply die from where the record is now, and holds it to the ladder', () => {
    const down2 = writeBackOf(played(sheet([], SUPPLY[0]), { supplyDie: SUPPLY[2] }))
    expect(applyWriteBack(sheet([], SUPPLY[1]), down2, 'G', AT).supplyDie).toBe(SUPPLY[3])
    const last = SUPPLY[SUPPLY.length - 1]
    const p = applyWriteBack(sheet([], last), down2, 'G', AT)
    expect(p.supplyDie).toBe(last)
    expect(p.lastWriteBack.supplySteps).toBe(0) // nothing left to lose
  })

  it('marks the hero out of play, keeping a cause already recorded', () => {
    const delta = writeBackOf(played(sheet(), { leftPlay: LOST }))
    expect(applyWriteBack(sheet(), delta, 'G', AT).leftPlay).toEqual({ cause: LOST, at: AT })
    const already = { ...sheet(), leftPlay: { cause: DIED, at: '2026-01-01T00:00:00.000Z' } }
    const p = applyWriteBack(already, delta, 'G', AT)
    expect(p.leftPlay).toEqual(already.leftPlay)
    expect(p.lastWriteBack.leftPlay).toBeNull()
  })

  it('records what changed for the owner, naming the Game and no person', () => {
    const delta = writeBackOf(played(sheet(['Grace'], SUPPLY[0]), { wounds: ['Might'], supplyDie: SUPPLY[1] }))
    expect(applyWriteBack(sheet(['Grace']), delta, 'Ashfall', AT).lastWriteBack)
      .toEqual({ game: 'Ashfall', at: AT, woundsGained: 1, woundsHealed: 1, supplySteps: 1, leftPlay: null })
  })
})

describe('writeBackKey', () => {
  it('is one key per Game and run', () => {
    expect(writeBackKey('g', 'r1')).not.toBe(writeBackKey('g', 'r2'))
    expect(writeBackKey('g', 'r1')).toBe(writeBackKey('g', 'r1'))
  })
})
