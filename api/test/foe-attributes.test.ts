// Foe and NPC Attributes (VTTER-180, rules/gm-guide.md §2.1, decision 2026-12-18): the API accepts them, a block
// saved without them reads 0, and every foe and NPC we ship sits inside its tier's cap.
import { describe, expect, it } from 'vitest'
import adventureData from '../../data/adventure.json'
import bestiary from '../../data/bestiary.json'
import core from '../../data/core.json'
import npcLibrary from '../../data/npc-library.json'
import pocketwarden from '../../data/adventures/pocketwarden.json'
import { parseAdventure } from '../src/adventure.ts'
import { migrateAdventure } from '../src/migrate.ts'

const KEYS = core.attributes.map(a => a.toLowerCase())
const { min, max, npcMax } = adventureData.foeAttributes
const largest = Math.max(npcMax, ...Object.values(max))
const zero = Object.fromEntries(KEYS.map(k => [k, 0]))

const foe = { id: 'eel', name: 'Lamp Eel', tier: 'minion', defense: 13, grit: 1, attackDc: 12, damage: '1d4 + 1', moves: '2', traits: [], dread: [] }
const npc = { id: 'mara', name: 'Mara', role: 'ferrywoman', attitude: 'wary', description: '', secret: '' }
const withFoe = (attributes: unknown) => parseAdventure({ title: 'T', enemies: [{ ...foe, attributes }] }).enemies[0].attributes
const withNpc = (attributes: unknown) => parseAdventure({ title: 'T', npcs: [{ ...npc, attributes }] }).npcs[0].attributes

describe('parseAdventure: foe and NPC Attributes', () => {
  it('keeps all six for a foe and an NPC', () => {
    const a = { might: 1, grace: -1, wits: 1, lore: 0, spirit: 0, presence: -1 }
    expect(withFoe(a)).toEqual(a)
    expect(withNpc({ ...a, lore: npcMax })).toEqual({ ...a, lore: npcMax })
  })

  it('reads a missing object, or a missing Attribute, as 0', () => {
    expect(withFoe(undefined)).toEqual(zero)
    expect(withNpc(null)).toEqual(zero)
    expect(withFoe({ wits: 1 })).toEqual({ ...zero, wits: 1 })
  })

  it("accepts a value above the tier's cap, up to the largest cap (the editor only warns)", () => {
    expect(max.minion).toBeLessThan(largest)
    expect(withFoe({ wits: largest }).wits).toBe(largest) // a Minion at the Boss cap
    expect(withNpc({ presence: largest }).presence).toBe(largest)
  })

  it.each([
    ['below the lowest', { wits: min - 1 }],
    ['above the largest cap', { might: largest + 1 }],
    ['not a whole number', { grace: 1.5 }],
    ['a string', { lore: '+1' }],
  ])('refuses an Attribute %s', (_why, attributes) => {
    expect(() => withFoe(attributes)).toThrow(/attributes\./)
    expect(() => withNpc(attributes)).toThrow(/attributes\./)
  })

  it('refuses attributes that are not an object', () => {
    expect(() => withFoe([1, 2, 3])).toThrow(/must be an object/)
  })
})

describe('reading an adventure saved before VTTER-180', () => {
  it('gives every foe and NPC all six Attributes, at 0', () => {
    const saved = { title: 'Old', enemies: [{ ...foe }], npcs: [{ ...npc }] }
    const read = migrateAdventure(saved) as unknown as { enemies: { attributes: unknown }[]; npcs: { attributes: unknown }[] }
    expect(read.enemies[0].attributes).toEqual(zero)
    expect(read.npcs[0].attributes).toEqual(zero)
  })

  it('keeps Attributes that are there, and fills only the missing ones', () => {
    const saved = { enemies: [{ ...foe, attributes: { wits: 1 } }], npcs: [{ ...npc, attributes: { ...zero, spirit: 2 } }] }
    const read = migrateAdventure(saved)
    expect(read.enemies[0].attributes).toEqual({ ...zero, wits: 1 })
    expect(read.npcs[0].attributes).toEqual({ ...zero, spirit: 2 })
  })

  it('leaves a summary with no foes or NPCs as it is', () => {
    const summary = { id: 'a', title: 'T' }
    expect(migrateAdventure(summary)).toEqual(summary)
  })
})

describe('every foe and NPC we ship has six Attributes inside its cap (GM guide §2.1)', () => {
  const capOf = (tier: string) => (max as Record<string, number>)[tier]
  const check = (who: string, attributes: Record<string, number> | undefined, cap: number) => {
    expect(Object.keys(attributes ?? {}).sort(), who).toEqual([...KEYS].sort())
    for (const k of KEYS) {
      expect(Number.isInteger(attributes![k]), `${who} ${k}`).toBe(true)
      expect(attributes![k], `${who} ${k}`).toBeGreaterThanOrEqual(min)
      expect(attributes![k], `${who} ${k}`).toBeLessThanOrEqual(cap)
    }
  }

  it.each(bestiary.enemies.map(e => [e.id, e] as const))('bestiary %s', (id, e) => check(id, e.attributes, capOf(e.tier)))
  it.each(npcLibrary.npcs.map(n => [n.id, n] as const))('NPC library %s', (id, n) => check(id, n.attributes, npcMax))
  it.each(pocketwarden.enemies.map(e => [e.id, e] as const))('The Pocketwarden foe %s', (id, e) => check(id, e.attributes, capOf(e.tier)))
  it.each(pocketwarden.npcs.map(n => [n.id, n] as const))('The Pocketwarden NPC %s', (id, n) => check(id, n.attributes, npcMax))

  it('the built-in foes are the bestiary foes, Attributes and all', () => {
    const lib = new Map(bestiary.enemies.map(e => [e.id, e]))
    for (const e of pocketwarden.enemies) expect(e.attributes, e.id).toEqual(lib.get(e.id)?.attributes)
  })

  it('every one parses through the API unchanged', () => {
    const parsed = parseAdventure({ ...pocketwarden, visibility: 'private' })
    expect(parsed.enemies.map(e => e.attributes)).toEqual(pocketwarden.enemies.map(e => e.attributes))
    expect(parsed.npcs.map(n => n.attributes)).toEqual(pocketwarden.npcs.map(n => n.attributes))
  })
})

describe('The Pocketwarden built-in matches the GM guide (VTTER-180, VTTER-371)', () => {
  const hollis = pocketwarden.enemies.find(e => e.id === 'pocketwarden')!
  it('is a Boss with Grit 220, 3d8 damage and Inside Out at half Grit', () => {
    expect(hollis).toMatchObject({ tier: 'boss', grit: 220, defense: 14, attackDc: 13, willDc: 13, damage: '3d8' })
    const half = Math.floor(hollis.grit * core.boss.phaseAtGritFraction)
    expect(hollis.traits.some(t => t.startsWith('Inside Out') && t.includes(`(${half})`))).toBe(true)
  })

  it('writes every foe damage as dice (GM guide §2.2)', () => {
    for (const e of pocketwarden.enemies) expect(e.damage, e.id).toMatch(/^\d+d\d+/)
  })
})
