// Foe and NPC Attributes in the adventure editor (VTTER-180, rules/gm-guide.md §2.1, decision 2026-12-18).
// The tier caps only warn; problems() blocks only what the API would refuse.
import { describe, expect, it } from 'vitest'
import adventureData from '../../../data/adventure.json'
import type { Adventure, FoeAttributes } from '../api/types.ts'
import {
  attributeCap, attributeCeiling, attributeKeys, attributeLine, attributeWarnings, DEFAULT_ADVENTURE_GAMESET, draftOf, emptyAdventure, emptyEnemy, emptyNpc,
  problems, rulesOf, signedAttribute, withAttributes, zeroAttributes,
} from './adventure.ts'
import { parseImport } from './adventureImport.ts'
import { enemyFromLibrary, libraryOf, npcFromLibrary } from './library.ts'

const LIBRARY = libraryOf(DEFAULT_ADVENTURE_GAMESET)!
const BESTIARY = LIBRARY.enemies.entries
const NPC_LIBRARY = LIBRARY.npcs.entries

const caps = adventureData.foeAttributes
/** The default GameSet's adventure rules (VTTER-248). */
const R = rulesOf()
const ATTRIBUTE_MAX = attributeCeiling(R)
const at = (k: keyof FoeAttributes, v: number): FoeAttributes => ({ ...zeroAttributes(R), [k]: v })
const titled = () => ({ ...emptyAdventure(), title: 'The Cold Hearth' })

describe('the caps come from data/adventure.json', () => {
  it('caps each tier, and an NPC as a Standard foe', () => {
    for (const [tier, cap] of Object.entries(caps.max)) expect(attributeCap(R, tier)).toBe(cap)
    expect(attributeCap(R, 'npc')).toBe(caps.npcMax)
    expect(caps.npcMax).toBe(caps.max.standard)
    // GM guide §2.1: Minion +1, Standard +2, Elite +3, Boss +4; lowest −1.
    expect([caps.max.minion, caps.max.standard, caps.max.elite, caps.max.boss, caps.min]).toEqual([1, 2, 3, 4, -1])
    expect(ATTRIBUTE_MAX).toBe(caps.max.boss)
  })
})

describe('new and saved foes and NPCs', () => {
  it('starts a new enemy and NPC at 0 in all six', () => {
    expect(emptyEnemy([], R).attributes).toEqual(zeroAttributes(R))
    expect(emptyNpc([], R).attributes).toEqual(zeroAttributes(R))
    expect(Object.keys(zeroAttributes(R))).toEqual(attributeKeys(R))
  })

  it('opens an adventure saved without Attributes, with 0', () => {
    const saved = {
      ...titled(), id: 'a', createdAt: '', updatedAt: '',
      enemies: [{ ...emptyEnemy([], R), id: 'rat', name: 'Rat', attributes: undefined }],
      npcs: [{ ...emptyNpc([], R), id: 'mara', name: 'Mara', attributes: { wits: 1 } }],
    } as unknown as Adventure
    const d = draftOf(saved)
    expect(d.enemies[0].attributes).toEqual(zeroAttributes(R))
    expect(d.npcs[0].attributes).toEqual(at('wits', 1))
    expect(problems(d)).toEqual([])
  })

  it('keeps Attributes that are already whole', () => {
    const e = { ...emptyEnemy([], R), attributes: at('might', 2) }
    expect(withAttributes(e, R).attributes).toEqual(at('might', 2))
  })
})

describe('above the cap warns, never blocks', () => {
  it("warns about a Standard foe's Wits +3, and still saves", () => {
    const d = { ...titled(), enemies: [{ ...emptyEnemy([], R), name: 'Grubbin', tier: 'standard', attributes: at('wits', caps.max.standard + 1) }] }
    expect(attributeWarnings(d, R)).toEqual([`Grubbin's Wits +${caps.max.standard + 1} is above the +${caps.max.standard} cap for a Standard foe.`])
    expect(problems(d)).toEqual([])
  })

  it('says "an Elite foe", and names an unnamed NPC by its place', () => {
    const d = {
      ...titled(),
      enemies: [{ ...emptyEnemy([], R), name: 'Admiral', tier: 'elite', attributes: at('presence', caps.max.elite + 1) }],
      npcs: [{ ...emptyNpc([], R), attributes: at('lore', caps.npcMax + 1) }],
    }
    expect(attributeWarnings(d, R)).toEqual([
      `Admiral's Presence +${caps.max.elite + 1} is above the +${caps.max.elite} cap for an Elite foe.`,
      `NPC 1's Lore +${caps.npcMax + 1} is above the +${caps.npcMax} cap for an NPC.`,
    ])
  })

  it('says nothing at the cap exactly, or at the lowest', () => {
    for (const tier of Object.keys(caps.max)) {
      const d = { ...titled(), enemies: [{ ...emptyEnemy([], R), tier, attributes: { ...at('wits', attributeCap(R, tier)), grace: caps.min } }] }
      expect(attributeWarnings(d, R), tier).toEqual([])
    }
  })

  it('blocks only what the API refuses: below the lowest, above the largest cap, or not whole', () => {
    for (const bad of [caps.min - 1, ATTRIBUTE_MAX + 1, 1.5]) {
      const d = { ...titled(), enemies: [{ ...emptyEnemy([], R), name: 'X', attributes: at('wits', bad) }], npcs: [{ ...emptyNpc([], R), name: 'Y', attributes: at('lore', bad) }] }
      expect(problems(d)).toEqual([
        `Enemy 1's Attributes must be whole numbers from −1 to +${ATTRIBUTE_MAX}.`,
        `NPC 1's Attributes must be whole numbers from −1 to +${ATTRIBUTE_MAX}.`,
      ])
      expect(attributeWarnings(d, R)).toEqual([]) // the block says it; no second, contradicting warning
    }
  })
})

describe('showing Attributes', () => {
  it('writes them as the GM guide does, with a real minus sign', () => {
    expect([signedAttribute(2), signedAttribute(0), signedAttribute(-1)]).toEqual(['+2', '0', '−1'])
    expect(attributeLine({ might: 0, grace: 2, wits: 1, lore: -1, spirit: -1, presence: 0 }, R))
      .toBe('Might 0 · Grace +2 · Wits +1 · Lore −1 · Spirit −1 · Presence 0')
    expect(attributeLine(undefined, R)).toBe('Might 0 · Grace 0 · Wits 0 · Lore 0 · Spirit 0 · Presence 0')
  })
})

describe('importing and the libraries', () => {
  it('imports Attributes, and reads missing or broken ones as 0', () => {
    const r = parseImport(JSON.stringify({
      title: 'Imported',
      enemies: [{ id: 'a', name: 'A', attributes: { wits: 2, might: 'lots' } }, { id: 'b', name: 'B' }],
      npcs: [{ id: 'c', name: 'C', attributes: { presence: -1 } }],
    }))
    if (!r.ok) throw new Error(r.errors.join(' '))
    expect(r.draft.enemies.map(e => e.attributes)).toEqual([at('wits', 2), zeroAttributes(R)])
    expect(r.draft.npcs[0].attributes).toEqual(at('presence', -1))
  })

  it('copies a library foe or NPC with its own Attributes, not the library object', () => {
    const lib = BESTIARY.find(e => e.id === 'paper-admiral')!
    const copy = enemyFromLibrary(lib)
    expect(copy.attributes).toEqual(lib.attributes)
    expect(copy.attributes).not.toBe(lib.attributes)
    expect(copy.attributes.wits).toBe(3) // GM guide §3: the Paper Admiral is a commander, Wits +3
    const n = npcFromLibrary(NPC_LIBRARY[0])
    expect(n.attributes).toEqual(NPC_LIBRARY[0].attributes)
    expect(n.attributes).not.toBe(NPC_LIBRARY[0].attributes)
  })

  it('has every library foe and NPC inside its cap, so adding one never warns', () => {
    const d = { ...titled(), enemies: BESTIARY.map(enemyFromLibrary), npcs: NPC_LIBRARY.map(npcFromLibrary) }
    expect(attributeWarnings(d, R)).toEqual([])
    expect(R.foe.attributeCaps).toEqual(adventureData.foeAttributes)
  })
})
