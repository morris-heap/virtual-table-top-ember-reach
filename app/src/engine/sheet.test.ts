import { describe, expect, it } from 'vitest'
import { parseSheet } from '../../../api/src/sheet.ts'
import character from '../../../data/character.json'
import callings from '../../../data/gamesets/emberreach/callings.json'
import {
  allowances, attributePoints, derive, grantedSkills, mineralList, POINTS, skillBudget, skillGrants, spellList, withAncestry, withBackground, withCalling,
  withFullVitals, withKit, woundPerils,
} from './fixtures/emberreach.ts'
import {
  bonusOn as ancestryBonus, canLower, canLowerRank as canLowerSkill, canRaise, canRaiseRank as canRaiseSkill, creationSteps, ranksLocked as skillsLocked,
  signed, withBonus as withAncestryBonus, type CharacterSheet,
} from './sheet.ts'
import creation from '../../../data/creation.json'

// Kestrel Ashvane, the mockup character (docs/mockups): Emberkin Rifter, level 1.
const kestrel = () => parseSheet({
  name: 'Kestrel Ashvane', ancestry: 'Emberkin', calling: 'Rifter', background: 'Reach scholar',
  attributes: { might: -1, grace: 1, wits: 2, lore: 3, spirit: 2, presence: 0 },
  skills: { Spellcraft: 2, Arcana: 2, History: 1, Insight: 1, Notice: 1 },
})

describe('derived numbers (§3.5)', () => {
  it('matches the mockup: Grit 10, Ember 7, Dodge +1, Will +2, Speed 2', () => {
    expect(derive(kestrel())).toEqual({ maxGrit: 10, maxEmber: 7, dodge: 1, will: 2, speed: 2, woundSlots: 3 })
  })
  it('adds armor and shield to Dodge and the level to Grit', () => {
    const d = derive({ ...kestrel(), level: 3, armor: 'heavy', shield: true })
    expect(d.dodge).toBe(1 + 3 + 1)
    expect(d.maxGrit).toBe(8 - 1 + 3 * 3)
  })
  it('gives Stoneborn a fourth Wound slot', () => {
    expect(derive({ ...kestrel(), ancestry: 'Stoneborn' }).woundSlots).toBe(4)
  })
  it('has no Grit or Ember without a known Calling', () => {
    expect(derive({ ...kestrel(), calling: '' })).toMatchObject({ maxGrit: null, maxEmber: null })
  })
  it('uses each Calling casting attribute for Ember', () => {
    const warden = { ...kestrel(), calling: 'Anchor' }
    expect(derive(warden).maxEmber).toBe(2 + 2)
    expect(derive({ ...warden, calling: 'Reachblade' }).maxEmber).toBe(2 + 1)
  })
})

describe('Wound Perils (§6.6)', () => {
  it('steps d4, d6, d8 for repeats on one Attribute', () => {
    expect(woundPerils({ ...kestrel(), wounds: ['Grace'] })).toEqual({ Grace: 'd4' })
    expect(woundPerils({ ...kestrel(), wounds: ['Grace', 'Might', 'Grace'] })).toEqual({ Grace: 'd6', Might: 'd4' })
    expect(woundPerils({ ...kestrel(), wounds: ['Grace', 'Grace', 'Grace', 'Grace'] })).toEqual({ Grace: 'd8' })
  })
})

// The order the sheet lists Attributes in (data/core.json): Might, Grace, Wits, Lore, Spirit, Presence.
const attrs = (might: number, grace: number, wits: number, lore: number, spirit: number, presence: number) =>
  ({ might, grace, wits, lore, spirit, presence })
const total = (a: Record<string, number>) => Object.values(a).reduce((x, y) => x + y, 0)
const blank = (ancestry = '', more: Partial<CharacterSheet> = {}): CharacterSheet => ({ ...parseSheet({ name: 'A', ancestry }), ...more })

describe('the starting point-buy (§3.1, VTTER-168)', () => {
  it('reads its numbers from /data', () => {
    expect(POINTS).toEqual(creation.attributePoints)
  })

  it('starts a blank character at 0 everywhere with every point to spend', () => {
    expect(attributePoints(blank())).toMatchObject({ left: POINTS.points, complete: false, bonus: null })
  })

  it('still accepts the old array, which spends exactly the points', () => {
    // +3 +2 +1 +1 0 −1 totals +6: 7 points spent, 1 given back by the −1.
    const old = blank('', { attributes: attrs(3, 2, 1, 1, 0, -1) })
    expect(total(old.attributes)).toBe(POINTS.points)
    expect(attributePoints(old)).toMatchObject({ left: 0, complete: true })
  })

  it('accepts flatter spreads', () => {
    expect(attributePoints(blank('', { attributes: attrs(2, 2, 2, 0, 0, 0) })).complete).toBe(true)
    expect(attributePoints(blank('', { attributes: attrs(2, 2, 1, 1, 0, 0) })).complete).toBe(true)
  })

  it('counts the points left after each raise, and gives one back for a −1', () => {
    expect(attributePoints(blank('', { attributes: attrs(2, 0, 0, 0, 0, 0) })).left).toBe(POINTS.points - 2)
    expect(attributePoints(blank('', { attributes: attrs(2, 0, 0, 0, 0, POINTS.low) })).left).toBe(POINTS.points - 2 - POINTS.low)
  })

  it('refuses a second +3 and a second −1', () => {
    expect(attributePoints(blank('', { attributes: attrs(3, 3, 1, 0, 0, -1) })).complete).toBe(false)
    expect(attributePoints(blank('', { attributes: attrs(3, 2, 2, 1, -1, -1) })).complete).toBe(false)
  })

  it('is not complete with points left or overspent', () => {
    expect(attributePoints(blank('', { attributes: attrs(2, 2, 1, 0, 0, 0) }))).toMatchObject({ left: 1, complete: false })
    expect(attributePoints(blank('', { attributes: attrs(3, 2, 2, 0, 0, 0) }))).toMatchObject({ left: -1, complete: false })
  })

  it('takes the Ancestry bonus off before counting points', () => {
    // Kestrel is Emberkin: Spirit 2 is 1 bought + 1 Emberkin.
    expect(attributePoints(kestrel())).toMatchObject({ complete: true, left: 0, bonus: 'Spirit', tooHigh: false })
    expect(attributePoints(kestrel()).base.Spirit).toBe(1)
  })

  it('warns when an Attribute is above +4 at level 1', () => {
    expect(attributePoints({ ...kestrel(), attributes: { ...kestrel().attributes, lore: 5 } }).tooHigh).toBe(true)
  })
})

describe('guided steppers (VTTER-168)', () => {
  it('raises while there are points, and stops at 0 left', () => {
    expect(canRaise(blank(), 'Might')).toBe(true)
    expect(canRaise(blank('', { attributes: attrs(2, 2, 2, 0, 0, 0) }), 'Lore')).toBe(false)
  })

  it('stops at +3, and once one Attribute is at +3 no other can reach it', () => {
    expect(canRaise(blank('', { attributes: attrs(3, 0, 0, 0, 0, 0) }), 'Might')).toBe(false)
    const one = blank('', { attributes: attrs(3, 2, 0, 0, 0, 0) })
    expect(canRaise(one, 'Grace')).toBe(false)
    expect(canRaise(one, 'Wits')).toBe(true)
  })

  it('lowers one Attribute to −1 and no further, and no second one', () => {
    expect(canLower(blank(), 'Presence')).toBe(true)
    const low = blank('', { attributes: attrs(0, 0, 0, 0, 0, -1) })
    expect(canLower(low, 'Presence')).toBe(false)
    expect(canLower(low, 'Lore')).toBe(false)
    expect(canLower(blank('', { attributes: attrs(1, 0, 0, 0, 0, -1) }), 'Might')).toBe(true)
  })

  it('a −1 gives the point that lets a full character raise again', () => {
    const full = blank('', { attributes: attrs(2, 2, 2, 0, 0, -1) })
    expect(canRaise(full, 'Lore')).toBe(true)
  })

  it('counts from the bought value, not the total with the bonus', () => {
    // Stoneborn Might 4 is +3 bought and +1 Stoneborn: Might can't go higher, and +3 is taken.
    const stone = blank('Stoneborn', { ancestryBonus: 'Might', attributes: attrs(4, 0, 0, 0, 0, 0) })
    expect(canRaise(stone, 'Might')).toBe(false)
    expect(canRaise(stone, 'Grace')).toBe(true)
    expect(attributePoints(stone).left).toBe(POINTS.points - 3)
  })
})

describe('the Ancestry bonus (VTTER-168)', () => {
  it('puts a single-choice bonus on at once, and shows it in the total', () => {
    const stone = withAncestry(blank(), 'Stoneborn')
    expect(stone.attributes.might).toBe(1)
    expect(stone.ancestryBonus).toBe('Might')
    expect(attributePoints(stone)).toMatchObject({ bonus: 'Might', left: POINTS.points, bonusChosen: true })
  })

  it('leaves a choice open until the player picks, and the step is not done', () => {
    const human = withAncestry(blank('', { attributes: attrs(3, 2, 1, 1, 0, -1) }), 'Human')
    expect(attributePoints(human)).toMatchObject({ bonus: null, bonusChosen: false, left: 0, complete: false })
    const picked = withAncestryBonus(human, 'Wits')
    expect(picked.attributes.wits).toBe(2)
    expect(attributePoints(picked)).toMatchObject({ bonus: 'Wits', complete: true })
  })

  it('moves the +1 when the choice changes, keeping every bought value', () => {
    const wild = withAncestryBonus(withAncestry(blank(), 'Wildkin'), 'Grace')
    expect(withAncestryBonus(wild, 'Wits').attributes).toEqual(attrs(0, 0, 1, 0, 0, 0))
  })

  it('takes the old +1 off when the Ancestry changes', () => {
    const stone = withAncestry(blank('', { attributes: attrs(2, 0, 0, 0, 0, 0) }), 'Stoneborn')
    expect(stone.attributes.might).toBe(3)
    const ember = withAncestry(stone, 'Emberkin')
    expect(ember.attributes).toEqual(attrs(2, 0, 0, 0, 1, 0))
    expect(ember.ancestryBonus).toBe('Spirit')
  })

  it('stores a bonus at once only where /data gives one option', () => {
    for (const [name, info] of Object.entries(creation.ancestries)) {
      const options = 'attributes' in info.bonus ? info.bonus.attributes : []
      expect(withAncestry(blank(), name).ancestryBonus).toBe(options.length === 1 ? options[0] : '')
    }
  })

  it('works out the bonus for a character saved before it was stored', () => {
    // A Human with Lore 4 is only a full buy with the +1 on Lore.
    const human = blank('Human', { attributes: attrs(0, 1, 2, 4, 1, -1) })
    expect(ancestryBonus(human)).toBe('Lore')
    expect(attributePoints(human)).toMatchObject({ complete: true, bonus: 'Lore' })
  })

  it("ignores a stored bonus this Ancestry can't have", () => {
    expect(ancestryBonus(blank('Wildkin', { ancestryBonus: 'Might' }))).toBeNull()
  })

  it('above level 1, a new Ancestry leaves the Attributes alone', () => {
    const character = blank('Stoneborn', { level: 3, ancestryBonus: 'Might', attributes: attrs(4, 0, 0, 0, 0, 0) })
    expect(withAncestry(character, 'Human').attributes).toEqual(character.attributes)
  })
})

describe('skill ranks', () => {
  it('budgets Calling + Background + 2 free ranks, plus 1 for a Human', () => {
    expect(skillBudget(kestrel())).toMatchObject({ used: 7, total: 3 + 2 + 2 })
    expect(skillBudget({ ...kestrel(), ancestry: 'Human' }).total).toBe(8)
  })
  it('names who gives each rank: the Calling from /data, 1 for each Background skill', () => {
    // Rifter: Spellcraft 2, Arcana 1. Reach scholar: Arcana, History.
    expect(skillGrants('Rifter', 'Reach scholar')).toEqual([
      ...Object.entries(callings.callings.Rifter.skills).map(([skill, ranks]) => ({ from: 'Rifter', skill, ranks })),
      { from: 'Reach scholar', skill: 'Arcana', ranks: 1 },
      { from: 'Reach scholar', skill: 'History', ranks: 1 },
    ])
    expect(grantedSkills('Rifter', 'Reach scholar')).toEqual({ Spellcraft: 2, Arcana: 2, History: 1 })
    expect(grantedSkills('', 'My own story')).toEqual({})
  })

  it('puts the Calling ranks on when you pick a Calling, and swaps them for a new one', () => {
    const warden = withCalling(blank(), 'Anchor')
    expect(warden.skills).toEqual(callings.callings.Anchor.skills)
    const spent = { ...warden, skills: { ...warden.skills, Stealth: 1 } }
    expect(withCalling(spent, 'Rifter').skills).toEqual({ ...callings.callings.Rifter.skills, Stealth: 1 })
  })

  it('puts the Background ranks on, adding to the Calling ones', () => {
    const character = withBackground(withCalling(blank(), 'Anchor'), 'Drift-farmer')
    // Anchor: Melee 2, Athletics 1. Drift-farmer: Nature, Athletics.
    expect(character.skills).toEqual({ Melee: 2, Athletics: 2, Nature: 1 })
    expect(withBackground(character, 'My own story').skills).toEqual(callings.callings.Anchor.skills)
  })

  it('leaves only the free ranks to spend once both are on', () => {
    const character = withBackground(withCalling(blank(), 'Anchor'), 'Drift-farmer')
    expect(skillBudget(character).left).toBe(creation.freeSkillRanks)
  })

  it('locks the skills until a Background is chosen', () => {
    const warden = withCalling(blank(), 'Anchor')
    expect(skillsLocked(warden)).toBe(true)
    expect(canRaiseSkill(warden, 'Stealth')).toBe(false)
    const chosen = withBackground(warden, 'My own story')
    expect(skillsLocked(chosen)).toBe(false)
    expect(canRaiseSkill(chosen, 'Stealth')).toBe(true)
  })

  it("won't raise a skill with no ranks left, or past the max rank", () => {
    const sheet = withBackground(withCalling(blank(), 'Anchor'), 'Drift-farmer')
    const spent = { ...sheet, skills: { ...sheet.skills, Stealth: creation.freeSkillRanks } }
    expect(skillBudget(spent).left).toBe(0)
    expect(canRaiseSkill(spent, 'Notice')).toBe(false)
    const atMax = { ...sheet, skills: { ...sheet.skills, Melee: character.skillRank.max } }
    expect(canRaiseSkill(atMax, 'Melee')).toBe(false)
    expect(canRaiseSkill(atMax, 'Notice')).toBe(true)
  })

  it("won't lower a skill below the ranks you were given", () => {
    const character = withBackground(withCalling(blank(), 'Anchor'), 'Drift-farmer')
    expect(canLowerSkill(character, 'Melee')).toBe(false)
    expect(canLowerSkill({ ...character, skills: { ...character.skills, Melee: 3 } }, 'Melee')).toBe(true)
  })

  it('above level 1, a new Calling leaves the skills alone', () => {
    const character = blank('', { level: 3, calling: 'Anchor', skills: { Melee: 3 } })
    expect(withCalling(character, 'Rifter').skills).toEqual({ Melee: 3 })
  })
})

describe('talents and spells', () => {
  it('gives 2 talents at level 1 and 1 more per level, +1 for a Human', () => {
    expect(allowances(kestrel())).toEqual({ talents: 2, spells: 3, minerals: 0 })
    expect(allowances({ ...kestrel(), level: 4, ancestry: 'Human' })).toEqual({ talents: 6, spells: 6, minerals: 0 })
  })
  it('lists spells only for casters', () => {
    expect(spellList('Rifter').map(s => s.name)).toContain('Reach Lance')
    expect(spellList('Flamekeeper')[0].name).toBe('Mend Wounds')
    expect(spellList('Reachblade')).toEqual([])
    expect(allowances({ ...kestrel(), calling: 'Reachblade' }).spells).toBe(0)
  })
  it('keeps the Reach Lance at 3 Ember (decisions 2026-11-21)', () => {
    expect(spellList('Rifter').find(s => s.name === 'Reach Lance')?.ember).toBe(3)
  })
})

describe('the Kilnheart (§4.7)', () => {
  const kiln = () => ({ ...kestrel(), calling: 'Kilnheart', attributes: { ...kestrel().attributes, might: 3 } })

  it('has Grit 9 + Might + 4 per level and Ember 2 + Might', () => {
    expect(derive(kiln())).toMatchObject({ maxGrit: 16, maxEmber: 5 })
    expect(derive({ ...kiln(), level: 3 }).maxGrit).toBe(9 + 3 + 3 * 4)
  })
  it('knows 3 minerals, and 2 more with Wide Palate, whatever the level', () => {
    expect(allowances(kiln()).minerals).toBe(3)
    expect(allowances({ ...kiln(), level: 5 }).minerals).toBe(3)
    expect(allowances({ ...kiln(), talents: ['Wide Palate'] }).minerals).toBe(5)
  })
  it('pairs one Hot and one Cold mineral in each of four Veins', () => {
    const pairs = mineralList('Kilnheart').map(m => `${m.vein} ${m.temper}`).sort()
    expect(pairs).toEqual(['Blood', 'Marrow', 'Mind', 'Stride'].flatMap(v => [`${v} Cold`, `${v} Hot`]))
    expect(mineralList('Reachblade')).toEqual([])
  })
  it('drops listed minerals on leaving the Calling, and keeps written ones', () => {
    const left = withCalling({ ...kiln(), minerals: ['Slate', 'My own'] }, 'Reachblade')
    expect(left.minerals).toEqual(['My own'])
  })
  it('writes its kit', () => {
    expect(withKit(kiln())).toMatchObject({ armor: 'light', shield: false })
    expect(withKit(kiln()).equipment.map((i: { name: string }) => i.name)).toContain('Mineral pouch')
  })
})

describe('helpers that fill the sheet in', () => {
  it('writes the Calling kit', () => {
    const kit = withKit({ ...kestrel(), calling: 'Flamekeeper' })
    expect(kit).toMatchObject({ armor: 'medium', shield: true, silver: 20, supplyDie: 'd8' })
    expect(kit.equipment.map((i: { name: string }) => i.name)).toContain('Holy symbol')
    expect(kit.gear).toContain(`Supply die ${character.supplyDice[0]}`)
  })
  it('fills Grit and Ember to full', () => {
    expect(withFullVitals(kestrel())).toMatchObject({ grit: 10, ember: 7 })
  })
  it('adds the Background contact without overwriting the player\'s own', () => {
    const picked = withBackground(kestrel(), 'Node-war deserter')
    expect(picked.contacts).toBe('An old squad-mate, still fighting for the node (from Node-war deserter)')
    expect(withBackground(picked, 'Reach scholar').contacts).toBe('A rival scholar with a competing theory of the Reach (from Reach scholar)')
    expect(withBackground({ ...kestrel(), contacts: 'My own' }, 'Node-war deserter').contacts).toBe('My own')
  })
})

describe('picking a Calling', () => {
  it("follows with the signature feature and drops the old Calling's talents and spells", () => {
    const hexer = { ...kestrel(), signature: 'Arcane Casting', talents: ['Familiar', 'My own'], spells: [{ name: 'Blink', ember: 1, target: 'Self', effect: '' }] }
    const warden = withCalling(hexer, 'Anchor')
    expect(warden).toMatchObject({ calling: 'Anchor', signature: 'Bulwark', talents: ['My own'], spells: [] })
  })
  it('keeps a signature the player wrote and adds Mend Wounds for a Flamekeeper', () => {
    const mender = withCalling({ ...kestrel(), signature: 'Mine' }, 'Flamekeeper')
    expect(mender.signature).toBe('Mine')
    expect(mender.spells.map((s: { name: string }) => s.name)).toEqual(['Mend Wounds'])
  })
})

describe('creation steps (§3)', () => {
  it('walks the nine steps', () => {
    const steps = creationSteps(kestrel())
    expect(steps.map(s => s.id)).toEqual(['ancestry', 'calling', 'attributes', 'background', 'skills', 'gear', 'numbers', 'oath', 'spark'])
    expect(steps.filter(s => s.done).map(s => s.id)).toEqual(['ancestry', 'calling', 'attributes', 'background', 'skills'])
  })
  it('is all done once gear, vitals, the Oath and a Spark are in', () => {
    const full = withFullVitals(withKit({ ...kestrel(), oath: 'Learn what fell from the sky.', spark: 'Null' }))
    expect(creationSteps(full).every(s => s.done)).toBe(true)
  })
  it('starts empty', () => {
    expect(creationSteps(parseSheet({ name: 'A' })).filter(s => s.done)).toEqual([])
  })
})

describe('signed', () => {
  it('shows + and a real minus', () => {
    expect([signed(3), signed(0), signed(-1)]).toEqual(['+3', '0', '−1'])
  })
})
