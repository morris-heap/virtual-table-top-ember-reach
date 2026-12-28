// The live state's pure rules (VTTER-87): starting values, limits and change requests. Numbers come from /data.
import tokens from '../../data/gamesets/emberreach/tokens.json'
import { describe, expect, it } from 'vitest'
import character from '../../data/character.json'
import callings from '../../data/gamesets/emberreach/callings.json'
import core from '../../data/core.json'
import creation from '../../data/creation.json'
import { derive } from '../../app/src/engine/fixtures/emberreach.ts'
import characterRules from '../../data/gamesets/emberreach/character.json'
import {
  apartElsewhere, applyCharacterSet, clampToSheet, describeChange, emptyState, maximaOf, normalizeCharacter, normalizeTable, parseLiveChange, potAsTokens,
  startingState, startingTable, type CharacterLive, type LiveState,
} from '../src/live.ts'
import {
  emptyTokens, liveDefinition, readLiveDefinition, registerLiveDefinition, tokenCount, tokenWorth,
} from '../src/live-props.ts'
import { readSheetDefinition, registerSheetDefinition } from '../src/sheet-definition.ts'
import { parseSheet } from '../src/sheet.ts'

const CHARACTER = '33333333-3333-4333-8333-333333333333'
const rifter = (level = 1) => parseSheet({
  name: 'Ash', level, calling: 'Rifter', ancestry: 'Stoneborn',
  attributes: { might: 2, grace: 1, wits: 0, lore: 3, spirit: 0, presence: 0 },
  grit: 1, ember: 1, wounds: ['Grace'], supplyDie: character.supplyDice[1],
})

describe('maximaOf', () => {
  it('matches the app’s derive() for every calling and ancestry, so the API and the sheet agree', () => {
    for (const calling of Object.keys(callings.callings)) {
      for (const ancestry of Object.keys(creation.ancestries)) {
        for (const level of [1, 4, 10]) {
          const sheet = parseSheet({ name: 'X', level, calling, ancestry, attributes: { might: 1, grace: 2, wits: -1, lore: 3, spirit: 2, presence: 0 } })
          const d = derive(sheet)
          expect(maximaOf(sheet)).toMatchObject({ grit: d.maxGrit, ember: d.maxEmber, wounds: d.woundSlots })
        }
      }
    }
  })

  it('works out a Rifter’s numbers from creation.json, and the chip cap as 5 + level', () => {
    const r = callings.callings.Rifter
    const m = maximaOf(rifter(3))
    expect(m.grit).toBe(r.grit.base + 2 + 3 * r.grit.perLevel)
    expect(m.ember).toBe(r.ember.base + 3) // Lore +3 is the Rifter's casting Attribute
    expect(m.wounds).toBe(character.woundSlots.base + 1) // Stoneborn
    expect(m.chips).toBe(tokens.cap.base + 3 * tokens.cap.perLevel)
    expect(maximaOf(rifter(1)).chips).toBe(6) // §6.7: 6 at level 1
  })

  it('gives no Grit or Ember maximum for a calling it doesn’t know', () => {
    expect(maximaOf({ ...rifter(), calling: 'Juggler' })).toMatchObject({ grit: null, ember: null })
  })
})

const chipsProp = liveDefinition().character.find(p => p.id === 'chips')!
const pile = (white = 0, red = 0, blue = 0) => ({ white, red, blue })
const noChips = () => emptyTokens(chipsProp)
const v = (h: CharacterLive) => h.values

describe('Emberreach’s live properties (data/gamesets/emberreach/character.json)', () => {
  it('reads every property, with its numbers from /data', () => {
    const def = liveDefinition('emberreach')
    expect(def.character.map(p => p.id)).toEqual(characterRules.live.properties.map(p => p.id))
    expect(def.table.map(p => p.id)).toEqual(['dread'])
    expect(def.character.find(p => p.id === 'supplyDie')!.options.map(o => o.id)).toEqual(character.supplyDice)
    expect(def.character.find(p => p.id === 'deathFails')!.limit).toBe(character.deathRollFailures)
    expect(def.character.find(p => p.id === 'oathbreaks')!.limit).toBe(core.oathbreaks.max)
    expect(chipsProp.colours.map(c => [c.id, c.worth])).toEqual(tokens.colours.map(c => [c.id, c.worth]))
    expect(chipsProp.apart).toMatchObject({ id: 'mythic', tableTotal: tokens.apart.tableTotal })
    expect(def.table[0]).toMatchObject({ type: 'tokens' })
    expect(def.table[0].colours.map(c => [c.id, c.worth])).toEqual(tokens.colours.map(c => [c.id, c.worth]))
  })

  it('keeps what is for the rules alone off the page’s lists, and still sends it (VTTER-359)', () => {
    const read = readLiveDefinition('x', { leftPlay: characterRules.leftPlay, live: { properties: [{ id: 'spent', label: 'Spent', type: 'flag', quiet: true }, { id: 'worn', label: 'Worn', type: 'flag' }] }, table: { properties: [] } } as never)
    expect(read.character.map(p => [p.id, p.quiet])).toEqual([['spent', true], ['worn', undefined]])
  })

  it('refuses a file shared code couldn’t handle', () => {
    const file = (props: object[]) => ({ leftPlay: characterRules.leftPlay, live: { properties: props }, table: { properties: [] } }) as never
    expect(() => readLiveDefinition('x', file([{ id: 'a', label: 'A', type: 'teleport' }]))).toThrow(/unknown type/)
    expect(() => readLiveDefinition('x', file([{ id: 'start', label: 'S', type: 'flag' }]))).toThrow(/bad id/)
    expect(() => readLiveDefinition('x', file([{ id: 'a', label: 'A', type: 'set' }]))).toThrow(/needs options/)
    expect(() => readLiveDefinition('x', file([{ id: 'a', label: 'A', type: 'flag', writeBack: 'ladder' }]))).toThrow(/ladder/)
    expect(() => readLiveDefinition('x', file([{ id: 'a', label: 'A', type: 'flag' }, { id: 'a', label: 'B', type: 'flag' }]))).toThrow(/twice/)
  })
})

describe('startingState and clampToSheet', () => {
  it('starts a character at full Grit and Ember, with the sheet’s Wounds and Supply die, no chips and not Down', () => {
    const sheet = rifter()
    const max = maximaOf(sheet)
    expect(startingState(sheet, 'sub-1')).toEqual({
      values: {
        grit: max.grit, ember: max.ember, wounds: ['Grace'], deathFails: 0, down: false, stable: false,
        supplyDie: character.supplyDice[1], chips: noChips(),
        conditions: [], oathSpent: false, riseSpent: false, oathbreaks: 0, leftPlay: null,
      },
      memberId: 'sub-1', start: { wounds: ['Grace'], supplyDie: character.supplyDice[1], chips: noChips() },
    })
  })

  it('drops values above a new maximum and keeps the rest', () => {
    const sheet = rifter()
    const max = maximaOf(sheet)
    const h = startingState(sheet, 'sub-1')
    const over = { ...h, values: { ...h.values, grit: max.grit! + 5, ember: 0, wounds: ['Might', 'Grace', 'Wits', 'Lore', 'Spirit'] } }
    const clamped = clampToSheet(over, max)
    expect(v(clamped).grit).toBe(max.grit)
    expect(v(clamped).ember).toBe(0)
    expect(v(clamped).wounds).toHaveLength(max.wounds!)
  })

  it('reads an entry stored before values were grouped (VTTER-87), filling what it lacks', () => {
    const old = { grit: 3, ember: 1, wounds: ['Grace'], deathFails: 0, down: true, stable: false, supplyDie: 'd6', chips: { white: 1, red: 0, blue: 0, mythic: 0 } }
    const h = normalizeCharacter(old as unknown as CharacterLive, 'sub-1')
    expect(v(h)).toMatchObject({ grit: 3, down: true, supplyDie: 'd6', conditions: [], oathSpent: false, leftPlay: null })
    expect(h.memberId).toBe('sub-1')
    expect(h.start).toEqual({ wounds: ['Grace'], supplyDie: 'd6', chips: { ...noChips(), white: 1 } })
  })
})

describe('the table’s values (Dread)', () => {
  it('starts with no chips: the GM draws them at the first session (§6.8, VTTER-281)', () => {
    expect(startingTable(4, false)).toEqual({ dread: pile() })
    expect(emptyState(5, false)).toEqual({ rev: 0, runId: '', table: { dread: pile() }, stage: { sceneId: null, mapId: null, rev: 0 }, characters: {}, lastChange: null, updatedAt: '' })
  })

  it('reads an item stored with Dread at its top level (VTTER-87)', () => {
    expect(normalizeTable({ dread: pile(1, 1) } as unknown as LiveState)).toEqual({ dread: pile(1, 1) })
  })

  it('reads Dread saved as a number as chips, already drawn (VTTER-281)', () => {
    const held = { [CHARACTER]: { values: { chips: { ...noChips(), blue: 8 } } } }
    const old = (patch: object) => ({ characters: held, ...patch }) as unknown as LiveState
    const read = (state: LiveState) => potAsTokens(state, normalizeTable(state))
    // No blue is left in the bag, so 5 is two reds and a white, wherever the number was kept.
    for (const state of [old({ dread: 5 }), old({ table: { dread: 5 } })]) {
      expect(read(state)).toEqual({ table: { dread: pile(1, 2) }, pot: { lost: {}, apart: 0, used: ['draw'] } })
    }
    // Before anyone has played there is nothing to keep, and chips are left as they are.
    expect(read(old({ table: { dread: 5 }, characters: {} }))).toEqual({ table: { dread: pile() }, pot: undefined })
    expect(read(old({ table: { dread: pile(2) } }))).toEqual({ table: { dread: pile(2) }, pot: undefined })
  })
})

describe('chips', () => {
  it('counts chips toward the cap without Mythic chips, and worth by colour', () => {
    const c = { white: 2, red: 1, blue: 1, mythic: 1 }
    expect(tokenCount(chipsProp, c)).toBe(4)
    const worth = Object.fromEntries(tokens.colours.map(x => [x.id, x.worth]))
    expect(tokenWorth(chipsProp, c)).toBe(2 * worth.white + worth.red + worth.blue)
    expect(tokenWorth(chipsProp, c)).toBe(7)
  })
})

describe('parseLiveChange', () => {
  it('reads a table change and a character change', () => {
    expect(parseLiveChange({ rev: 3, table: { dread: pile(5) } })).toEqual({ rev: 3, kind: 'table', set: { dread: pile(5) } })
    expect(parseLiveChange({ rev: 0, character: { id: CHARACTER.toUpperCase(), set: { grit: 4, chips: { red: 1 } } } }))
      .toEqual({ rev: 0, kind: 'character', characterId: CHARACTER, set: { grit: 4, chips: { white: 0, red: 1, blue: 0, mythic: 0 } } })
  })

  it('ignores an owner id, a sub or a GM flag in the body: the caller comes from the token (decision 2026-12-06, #5)', () => {
    expect(parseLiveChange({ rev: 1, table: { dread: pile(2) }, ownerId: 'x', sub: 'y', gm: true, role: 'gm' })).toEqual({ rev: 1, kind: 'table', set: { dread: pile(2) } })
  })

  it('refuses a request that names a result rather than a value to set (#6), and every malformed shape', () => {
    expect(() => parseLiveChange({ rev: 1, character: { id: CHARACTER, set: { damage: 5 } } })).toThrow(/can't change damage/)
    expect(() => parseLiveChange({ rev: 1, action: 'deal 5 to character X' })).toThrow(/one of table, character, stage or tokens/)
    expect(() => parseLiveChange({ rev: 1, table: { dread: pile(1) }, character: { id: CHARACTER, set: { grit: 1 } } })).toThrow(/one of table, character, stage or tokens/)
    expect(() => parseLiveChange({ table: { dread: pile(1) } })).toThrow(/rev/)
    expect(() => parseLiveChange({ rev: 1, table: { dread: 5 } })).toThrow(/dread/)
    expect(() => parseLiveChange({ rev: 1, table: { dread: pile(-1) } })).toThrow(/dread/)
    expect(() => parseLiveChange({ rev: 1, table: { grit: 1 } })).toThrow(/can't change grit/)
    expect(() => parseLiveChange({ rev: 1, character: { id: 'nope', set: { grit: 1 } } })).toThrow(/UUID/)
    expect(() => parseLiveChange({ rev: 1, character: { id: CHARACTER, set: {} } })).toThrow(/empty/)
    expect(() => parseLiveChange({ rev: 1, character: { id: CHARACTER, set: { supplyDie: 'd20' } } })).toThrow(/supplyDie/)
    expect(() => parseLiveChange({ rev: 1, character: { id: CHARACTER, set: { wounds: ['Luck'] } } })).toThrow(/wounds/)
    expect(() => parseLiveChange({ rev: 1, character: { id: CHARACTER, set: { chips: { gold: 1 } } } })).toThrow(/gold/)
    expect(() => parseLiveChange({ rev: 1, character: { id: CHARACTER, set: { chips: { mythic: tokens.apart.tableTotal + 1 } } } })).toThrow(/mythic/)
    expect(() => parseLiveChange({ rev: 1, character: { id: CHARACTER, set: { down: 'yes' } } })).toThrow(/down/)
    expect(() => parseLiveChange({ rev: 1, character: { id: CHARACTER, set: { deathFails: character.deathRollFailures + 1 } } })).toThrow(/deathFails/)
  })
})

describe('applyCharacterSet', () => {
  const sheet = rifter()
  const max = maximaOf(sheet)
  const start = startingState(sheet, 'sub-1')
  const none = {}

  it('applies the values set and keeps the others', () => {
    const next = applyCharacterSet(start, { grit: 3, down: true }, max, none)
    expect(next).toEqual({ ...start, values: { ...start.values, grit: 3, down: true } })
  })

  it('refuses Grit or Ember above the maximum, and more Wounds than slots', () => {
    expect(() => applyCharacterSet(start, { grit: max.grit! + 1 }, max, none)).toThrow(/Grit/)
    expect(() => applyCharacterSet(start, { ember: max.ember! + 1 }, max, none)).toThrow(/Ember/)
    expect(() => applyCharacterSet(start, { wounds: Array(max.wounds! + 1).fill('') }, max, none)).toThrow(/Wounds slots/)
  })

  it('holds chips to the cap, with Mythic chips outside it', () => {
    const atCap = { ...noChips(), white: max.chips! }
    expect(v(applyCharacterSet(start, { chips: { ...atCap, mythic: 1 } }, max, none)).chips).toEqual({ ...atCap, mythic: 1 })
    expect(() => applyCharacterSet(start, { chips: { ...atCap, red: 1 } }, max, none)).toThrow(new RegExp(`cap is ${max.chips}`))
  })

  it('allows only as many Mythic chips at the table as exist', () => {
    const total = tokens.apart.tableTotal
    expect(() => applyCharacterSet(start, { chips: { ...noChips(), mythic: 1 } }, max, { chips: total })).toThrow(/Mythic/)
    expect((v(applyCharacterSet(start, { chips: { ...noChips(), mythic: 1 } }, max, { chips: total - 1 })).chips as Record<string, number>).mythic).toBe(1)
  })

  it('counts what the other characters hold apart', () => {
    const other = { ...start, values: { ...start.values, chips: { ...noChips(), mythic: 2 } } }
    expect(apartElsewhere({ a: start, b: other }, 'a')).toEqual({ chips: 2 })
    expect(apartElsewhere({ a: start, b: other }, 'b')).toEqual({ chips: 0 })
  })
})

describe('describeChange', () => {
  it('says what changed, by the GameSet’s labels, never with an id', () => {
    expect(describeChange({ rev: 1, kind: 'table', set: { dread: pile(4) } })).toBe('Dread changed')
    expect(describeChange({ rev: 1, kind: 'character', characterId: CHARACTER, set: { grit: 2, chips: noChips() } }, 'Ash')).toBe('Ash: Grit, Chips changed')
  })
})

describe('parseLiveChange: conditions, the Oath, Oathbreaks and leaving play (VTTER-229)', () => {
  const set = (val: object) => parseLiveChange({ rev: 0, character: { id: CHARACTER, set: val } })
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
  it('never lets a request set who brought the character or its starting values', () => {
    expect(() => set({ memberId: 'sub-x' })).toThrow(/memberId/)
    expect(() => set({ start: { wounds: [], supplyDie: 'd8' } })).toThrow(/start/)
  })
})

describe('another GameSet brings its own live properties (GameSet alignment, 2026-12-18)', () => {
  // A made-up GameSet: shared code must run it with no change, from its list alone.
  const def = readLiveDefinition('testset', {
    leftPlay: { causes: [{ id: 'scrapped', label: 'Scrapped' }] },
    live: {
      properties: [
        { id: 'hull', label: 'Hull', type: 'count', max: 'hull', start: 'max' },
        { id: 'heatSinks', label: 'Heat sinks', type: 'tokens', colours: [{ id: 'cool', worth: 1 }], max: 'sinks' },
        { id: 'damage', label: 'Damage', type: 'set', options: ['arm', 'leg'] },
      ],
    },
    table: { properties: [{ id: 'turn', label: 'Turn', type: 'count', limit: 12 }] },
  } as never)
  const sheetDef = readSheetDefinition('testset', { rulesVersion: '1', levels: { min: 1, max: 5 }, maxima: { hull: '10 + level', sinks: '3' } })
  let undo: (() => void)[] = []
  const setup = () => {
    undo = [registerLiveDefinition(def), registerSheetDefinition(sheetDef)]
  }
  const teardown = () => { for (const u of undo) u() }

  it('starts, checks and describes values by its own names', () => {
    setup()
    try {
      const h = startingState(rifter(2), 'sub-1', 'testset')
      expect(h.values).toEqual({ hull: 12, heatSinks: { cool: 0 }, damage: [] })
      expect(h.start).toEqual({})
      expect(emptyState(3, false, 'testset').table).toEqual({ turn: 0 })
      const change = parseLiveChange({ rev: 0, character: { id: CHARACTER, set: { hull: 4, damage: ['leg'] } } }, 'testset')
      expect(change).toMatchObject({ set: { hull: 4, damage: ['leg'] } })
      expect(() => parseLiveChange({ rev: 0, character: { id: CHARACTER, set: { grit: 4 } } }, 'testset')).toThrow(/can't change grit/)
      const max = maximaOf(rifter(2), 'testset')
      expect(max).toEqual({ hull: 12, heatSinks: 3 })
      expect(() => applyCharacterSet(h, { heatSinks: { cool: 4 } }, max, {}, 'testset')).toThrow(/cap is 3/)
      expect(describeChange(change, 'Kestrel', 'testset')).toBe('Kestrel: Hull, Damage changed')
    } finally {
      teardown()
    }
  })
})
