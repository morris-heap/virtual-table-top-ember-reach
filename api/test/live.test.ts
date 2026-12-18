// The live state's pure rules (VTTER-87): starting values, limits and change requests. Numbers come from /data.
import { describe, expect, it } from 'vitest'
import character from '../../data/character.json'
import core from '../../data/core.json'
import creation from '../../data/creation.json'
import gameData from '../../data/game.json'
import { derive } from '../../app/src/engine/sheet.ts'
import {
  applyHeroSet, chipCount, chipWorth, clampToSheet, describeChange, emptyState, maximaOf, noChips, parseLiveChange,
  startingDread, startingState,
} from '../src/live.ts'
import { parseSheet } from '../src/sheet.ts'

const HERO = '33333333-3333-4333-8333-333333333333'
const rifter = (level = 1) => parseSheet({
  name: 'Ash', level, calling: 'Rifter', ancestry: 'Stoneborn',
  attributes: { might: 2, grace: 1, wits: 0, lore: 3, spirit: 0, presence: 0 },
  grit: 1, ember: 1, wounds: ['Grace'], supplyDie: character.supplyDice[1],
})

describe('maximaOf', () => {
  it('matches the app’s derive() for every calling and ancestry, so the API and the sheet agree', () => {
    for (const calling of Object.keys(creation.callings)) {
      for (const ancestry of Object.keys(creation.ancestries)) {
        for (const level of [1, 4, 10]) {
          const sheet = parseSheet({ name: 'X', level, calling, ancestry, attributes: { might: 1, grace: 2, wits: -1, lore: 3, spirit: 2, presence: 0 } })
          const d = derive(sheet)
          expect(maximaOf(sheet)).toMatchObject({ grit: d.maxGrit, ember: d.maxEmber, woundSlots: d.woundSlots })
        }
      }
    }
  })

  it('works out a Rifter’s numbers from creation.json, and the chip cap as 5 + level', () => {
    const r = creation.callings.Rifter
    const m = maximaOf(rifter(3))
    expect(m.grit).toBe(r.grit.base + 2 + 3 * r.grit.perLevel)
    expect(m.ember).toBe(r.ember.base + 3) // Lore +3 is the Rifter's casting Attribute
    expect(m.woundSlots).toBe(character.woundSlots.base + 1) // Stoneborn
    expect(m.chipCap).toBe(core.chips.capBase + 3 * core.chips.capPerLevel)
    expect(maximaOf(rifter(1)).chipCap).toBe(6) // §6.7: 6 at level 1
  })

  it('gives no Grit or Ember maximum for a calling it doesn’t know', () => {
    expect(maximaOf({ ...rifter(), calling: 'Juggler' })).toMatchObject({ grit: null, ember: null })
  })
})

describe('startingState and clampToSheet', () => {
  it('starts a hero at full Grit and Ember, with the sheet’s Wounds and Supply die, no chips and not Down', () => {
    const sheet = rifter()
    const max = maximaOf(sheet)
    expect(startingState(sheet, 'sub-1')).toEqual({
      grit: max.grit, ember: max.ember, wounds: ['Grace'], deathFails: 0, down: false, stable: false,
      supplyDie: character.supplyDice[1], chips: noChips(),
      conditions: [], oathSpent: false, oathbreaks: 0, leftPlay: null,
      memberId: 'sub-1', start: { wounds: ['Grace'], supplyDie: character.supplyDice[1] },
    })
  })

  it('drops values above a new maximum and keeps the rest', () => {
    const sheet = rifter()
    const max = maximaOf(sheet)
    const over = { ...startingState(sheet, 'sub-1'), grit: max.grit! + 5, ember: 0, wounds: ['Might', 'Grace', 'Wits', 'Lore', 'Spirit'] }
    const clamped = clampToSheet(over, max)
    expect(clamped.grit).toBe(max.grit)
    expect(clamped.ember).toBe(0)
    expect(clamped.wounds).toHaveLength(max.woundSlots)
  })
})

describe('Dread', () => {
  it('starts at the number of players: everyone but the GM, or the one player in a solo Game (§6.8)', () => {
    expect(startingDread(4, false)).toBe(3 * core.dread.startPerPlayer)
    expect(startingDread(1, true)).toBe(core.dread.startPerPlayer)
    expect(emptyState(5, false)).toEqual({ rev: 0, runId: '', dread: 4, stage: { sceneId: null, mapId: null, rev: 0 }, heroes: {}, lastChange: null, updatedAt: '' })
  })
})

describe('chips', () => {
  it('counts chips toward the cap without Mythic chips, and worth by colour', () => {
    const c = { white: 2, red: 1, blue: 1, mythic: 1 }
    expect(chipCount(c)).toBe(4)
    const worth = Object.fromEntries(core.chips.colours.map(x => [x.id, x.worth]))
    expect(chipWorth(c)).toBe(2 * worth.white + worth.red + worth.blue)
    expect(chipWorth(c)).toBe(7)
  })
})

describe('parseLiveChange', () => {
  it('reads a Dread change and a hero change', () => {
    expect(parseLiveChange({ rev: 3, dread: 5 })).toEqual({ rev: 3, kind: 'dread', dread: 5 })
    expect(parseLiveChange({ rev: 0, hero: { id: HERO.toUpperCase(), set: { grit: 4, chips: { red: 1 } } } }))
      .toEqual({ rev: 0, kind: 'hero', heroId: HERO, set: { grit: 4, chips: { white: 0, red: 1, blue: 0, mythic: 0 } } })
  })

  it('ignores an owner id, a sub or a GM flag in the body: the caller comes from the token (decision 2026-12-06, #5)', () => {
    expect(parseLiveChange({ rev: 1, dread: 2, ownerId: 'x', sub: 'y', gm: true, role: 'gm' })).toEqual({ rev: 1, kind: 'dread', dread: 2 })
  })

  it('refuses a request that names a result rather than a value to set (#6), and every malformed shape', () => {
    expect(() => parseLiveChange({ rev: 1, hero: { id: HERO, set: { damage: 5 } } })).toThrow(/can't change damage/)
    expect(() => parseLiveChange({ rev: 1, action: 'deal 5 to hero X' })).toThrow(/one of dread, hero or stage/)
    expect(() => parseLiveChange({ rev: 1, dread: 1, hero: { id: HERO, set: { grit: 1 } } })).toThrow(/one of dread, hero or stage/)
    expect(() => parseLiveChange({ dread: 1 })).toThrow(/rev/)
    expect(() => parseLiveChange({ rev: 1, dread: gameData.live.dreadMax + 1 })).toThrow(/dread/)
    expect(() => parseLiveChange({ rev: 1, dread: -1 })).toThrow(/dread/)
    expect(() => parseLiveChange({ rev: 1, hero: { id: 'nope', set: { grit: 1 } } })).toThrow(/UUID/)
    expect(() => parseLiveChange({ rev: 1, hero: { id: HERO, set: {} } })).toThrow(/empty/)
    expect(() => parseLiveChange({ rev: 1, hero: { id: HERO, set: { supplyDie: 'd20' } } })).toThrow(/supplyDie/)
    expect(() => parseLiveChange({ rev: 1, hero: { id: HERO, set: { wounds: ['Luck'] } } })).toThrow(/wounds/)
    expect(() => parseLiveChange({ rev: 1, hero: { id: HERO, set: { chips: { gold: 1 } } } })).toThrow(/gold/)
    expect(() => parseLiveChange({ rev: 1, hero: { id: HERO, set: { chips: { mythic: core.chips.mythicTotal + 1 } } } })).toThrow(/mythic/)
    expect(() => parseLiveChange({ rev: 1, hero: { id: HERO, set: { down: 'yes' } } })).toThrow(/down/)
    expect(() => parseLiveChange({ rev: 1, hero: { id: HERO, set: { deathFails: character.deathRollFailures + 1 } } })).toThrow(/deathFails/)
  })
})

describe('applyHeroSet', () => {
  const sheet = rifter()
  const max = maximaOf(sheet)
  const start = startingState(sheet, 'sub-1')

  it('applies the values set and keeps the others', () => {
    const next = applyHeroSet(start, { grit: 3, down: true }, max, 0)
    expect(next).toEqual({ ...start, grit: 3, down: true })
  })

  it('refuses Grit or Ember above the maximum, and more Wounds than slots', () => {
    expect(() => applyHeroSet(start, { grit: max.grit! + 1 }, max, 0)).toThrow(/Grit/)
    expect(() => applyHeroSet(start, { ember: max.ember! + 1 }, max, 0)).toThrow(/Ember/)
    expect(() => applyHeroSet(start, { wounds: Array(max.woundSlots + 1).fill('') }, max, 0)).toThrow(/Wound slots/)
  })

  it('holds chips to the cap, with Mythic chips outside it', () => {
    const atCap = { ...noChips(), white: max.chipCap }
    expect(applyHeroSet(start, { chips: { ...atCap, mythic: 1 } }, max, 0).chips).toEqual({ ...atCap, mythic: 1 })
    expect(() => applyHeroSet(start, { chips: { ...atCap, red: 1 } }, max, 0)).toThrow(new RegExp(`cap is ${max.chipCap}`))
  })

  it('allows only as many Mythic chips at the table as exist', () => {
    const total = core.chips.mythicTotal
    expect(() => applyHeroSet(start, { chips: { ...noChips(), mythic: 1 } }, max, total)).toThrow(/Mythic/)
    expect(applyHeroSet(start, { chips: { ...noChips(), mythic: 1 } }, max, total - 1).chips.mythic).toBe(1)
  })
})

describe('describeChange', () => {
  it('says what changed, by name, never with an id', () => {
    expect(describeChange({ rev: 1, kind: 'dread', dread: 4 })).toBe('Dread set to 4')
    expect(describeChange({ rev: 1, kind: 'hero', heroId: HERO, set: { grit: 2, chips: noChips() } }, 'Ash')).toBe('Ash: grit, chips changed')
  })
})

describe('parseLiveChange: conditions, the Oath, Oathbreaks and leaving play (VTTER-229)', () => {
  const set = (v: object) => parseLiveChange({ rev: 0, hero: { id: HERO, set: v } })
  it('accepts the values /data allows', () => {
    expect(set({ conditions: core.conditions.slice(0, 2), oathSpent: true, oathbreaks: core.oathbreaks.max, leftPlay: null }))
      .toMatchObject({ set: { conditions: core.conditions.slice(0, 2), oathSpent: true, oathbreaks: core.oathbreaks.max, leftPlay: null } })
    expect(set({ leftPlay: 'died' })).toMatchObject({ set: { leftPlay: 'died' } })
  })
  it('refuses an unknown or repeated condition, too many Oathbreaks and an unknown way to leave play', () => {
    expect(() => set({ conditions: ['sleepy'] })).toThrow(/conditions/)
    expect(() => set({ conditions: [core.conditions[0], core.conditions[0]] })).toThrow(/twice/)
    expect(() => set({ oathbreaks: core.oathbreaks.max + 1 })).toThrow(/oathbreaks/)
    expect(() => set({ leftPlay: 'retired' })).toThrow(/leftPlay/)
  })
  it('never lets a request set who brought the hero or its starting values', () => {
    expect(() => set({ memberId: 'sub-x' })).toThrow(/memberId/)
    expect(() => set({ start: { wounds: [], supplyDie: 'd8' } })).toThrow(/start/)
  })
})
