// The adventure editor's helpers read the adventure's GameSet (VTTER-248): its levels, what a check may name, and its
// foe stat block's fields. A made-up GameSet, with nothing of Emberreach's, shows the engine names no game; the default
// GameSet's foe still starts exactly as it did.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import adventureData from '../../../data/adventure.json'
import { registerAdventureRules, type AdventureRules } from '../../../api/src/gameset.ts'
import type { AdventureDraft, Enemy } from '../api/types.ts'
import {
  addCheck, addScene, attributeCap, attributeWarnings, checkLine, checkSkillsOf, draftOf, emptyAdventure, emptyEnemy, emptyNpc, foeLines,
  foeValueText, levelsOf, problems, rulesOf, updateEnemy,
} from './adventure.ts'
import { parseImport } from './adventureImport.ts'

const SKY = 'skyreach-test'
const sky: AdventureRules = {
  levels: { min: 2, max: 4 },
  attributes: ['Brawn', 'Nerve'],
  checks: {
    skillLists: [['Piloting'], ['Gunnery']],
    attributeOnly: false,
    difficulties: [{ name: 'Routine', dc: 6 }, { name: 'Tough', dc: 11 }],
    default: { attribute: 'Nerve', skill: 'Gunnery', difficulty: 'Tough' },
  },
  foe: {
    tiers: ['grunt', 'ace'],
    defaultTier: 'ace',
    attributeCaps: { min: 0, max: { grunt: 1, ace: 3 }, npcMax: 2 },
    fields: [
      { id: 'hull', label: 'Hull', type: 'number', min: 1, max: 50, default: 20 },
      { id: 'shields', label: 'Shields', type: 'number', min: 0, max: 9, optional: true },
      { id: 'callsign', label: 'Callsign', type: 'text', max: 12, default: 'Bogey' },
      { id: 'quirks', label: 'Quirks', item: 'Quirk', type: 'lines' },
    ],
  },
}

let unregister = () => {}
beforeEach(() => { unregister = registerAdventureRules(SKY, sky) })
afterEach(() => unregister())

const rand = () => 0.5
const titled = (patch: Partial<AdventureDraft> = {}): AdventureDraft => ({ ...emptyAdventure(SKY), title: 'Dogfight', ...patch })

describe("a made-up GameSet's adventure", () => {
  it('starts with its own level range and GameSet', () => {
    expect(emptyAdventure(SKY)).toMatchObject({ gameSet: SKY, levelMin: 2, levelMax: 4 })
    expect(levelsOf(rulesOf(SKY))).toEqual([2, 3, 4])
  })

  it('starts a foe at its default tier, with its own fields and Attributes, and none of Emberreach\'s', () => {
    const e = emptyEnemy([], rulesOf(SKY), rand)
    expect(e).toEqual({ id: e.id, name: '', tier: 'ace', attributes: { brawn: 0, nerve: 0 }, hull: 20, shields: null, callsign: 'Bogey', quirks: [] })
    expect(emptyNpc([], rulesOf(SKY), rand).attributes).toEqual({ brawn: 0, nerve: 0 })
  })

  it('adds a check from its own default: Attribute, skill and named difficulty', () => {
    const withScene = addScene(titled(), rand)
    const d = addCheck(withScene, withScene.scenes[0].id, rand)
    expect(d.scenes[0].checks[0]).toMatchObject({ attribute: 'Nerve', skill: 'Gunnery', dc: 11, kind: 'single' })
    expect(checkLine(d.scenes[0].checks[0], rulesOf(SKY))).toBe('Nerve + Gunnery · DC 11 Tough')
    expect(checkSkillsOf(rulesOf(SKY))).toEqual(['Piloting', 'Gunnery'])
  })

  it('checks its foe fields by their own bounds, and lets an optional number stay blank', () => {
    const base = { ...emptyEnemy([], rulesOf(SKY), rand), name: 'Kite' }
    expect(problems(titled({ enemies: [base] }))).toEqual([])
    const bad = (patch: Partial<Enemy>) => problems(titled({ enemies: [{ ...base, ...patch } as Enemy] }))
    expect(bad({ hull: 51 })).toEqual(['Enemy 1\'s Hull must be a whole number from 1 to 50.'])
    expect(bad({ hull: 0 })).toEqual(['Enemy 1\'s Hull must be a whole number from 1 to 50.'])
    expect(bad({ shields: 10 })).toEqual(['Enemy 1\'s Shields must be a whole number from 0 to 9.'])
    expect(bad({ callsign: 'x'.repeat(13) })).toEqual(['Enemy 1\'s Callsign can be at most 12 characters.'])
    expect(bad({ quirks: Array(adventureData.limits.maxTraits + 1).fill('q') })).toEqual([`Enemy 1 can have at most ${adventureData.limits.maxTraits} Quirks.`])
    expect(bad({ attributes: { brawn: 4, nerve: 0 } })).toEqual(['Enemy 1\'s Attributes must be whole numbers from 0 to +3.'])
  })

  it('warns above its own tier caps, never blocks', () => {
    const r = rulesOf(SKY)
    expect([attributeCap(r, 'grunt'), attributeCap(r, 'ace'), attributeCap(r, 'npc')]).toEqual([1, 3, 2])
    const d = titled({ enemies: [{ ...emptyEnemy([], r, rand), name: 'Grunt', tier: 'grunt', attributes: { brawn: 2, nerve: 0 } }] })
    expect(attributeWarnings(d, r)).toEqual(["Grunt's Brawn +2 is above the +1 cap for a Grunt foe."])
    expect(problems(d)).toEqual([])
  })

  it('patches any of its foe fields', () => {
    const e = emptyEnemy([], rulesOf(SKY), rand)
    const d = updateEnemy(titled({ enemies: [e] }), e.id, { hull: 33, quirks: ['Loops'] })
    expect(foeValueText(d.enemies[0], sky.foe.fields[0])).toBe('33')
    expect(foeLines(d.enemies[0], sky.foe.fields[3])).toEqual(['Loops'])
    expect(foeValueText(d.enemies[0], sky.foe.fields[1])).toBe('') // blank optional
  })

  it('imports a file into its GameSet, reading its own Attribute and skill names and foe fields', () => {
    const r = parseImport(JSON.stringify({
      title: 'Imported', levelMin: 1, levelMax: 9,
      scenes: [{ id: 's', title: 'S', type: 'combat', checks: [{ label: 'Hold on', attribute: 'brawn', skill: 'piloting', dc: 6 }] }],
      enemies: [{ id: 'k', name: 'Kite', tier: 'grunt', hull: 12, callsign: 7, quirks: ['Loops', ' '], grit: 9 }],
    }), rand, SKY)
    if (!r.ok) throw new Error(r.errors.join(' '))
    expect(r.draft).toMatchObject({ gameSet: SKY, levelMin: 2, levelMax: 4 })
    expect(r.draft.scenes[0].checks[0]).toMatchObject({ attribute: 'Brawn', skill: 'Piloting', dc: 6 })
    expect(r.draft.enemies[0]).toEqual({ id: 'k', name: 'Kite', tier: 'grunt', attributes: { brawn: 0, nerve: 0 }, hull: 12, shields: null, callsign: '7', quirks: ['Loops'] })
  })

  it('opens a saved adventure in its own GameSet, and one saved before VTTER-248 in the default', () => {
    const saved = { ...titled(), id: 'a', updatedAt: '' }
    expect(draftOf(saved).gameSet).toBe(SKY)
    const { gameSet: _g, ...legacy } = saved
    expect(draftOf(legacy as never).gameSet).toBe('emberreach')
  })
})

describe('the default GameSet', () => {
  it("starts a foe exactly as before: gm-guide §2.2's level-1 numbers, blank optional DCs, no lines", () => {
    const e = emptyEnemy([], rulesOf(), rand)
    expect(Object.keys(e)).toEqual(['id', 'name', 'tier', 'attributes', 'defense', 'grit', 'attackDc', 'damage', 'willDc', 'resolve', 'moves', 'counter', 'studiedWith', 'clues', 'traits', 'dread'])
    expect(e).toMatchObject({ tier: 'standard', defense: 12, grit: 9, attackDc: 12, damage: '2d4', willDc: null, resolve: null, moves: '2', traits: [], dread: [] })
  })

  it('falls back to the default rules for a GameSet with none', () => {
    expect(rulesOf('no-such-game')).toBe(rulesOf())
  })
})
