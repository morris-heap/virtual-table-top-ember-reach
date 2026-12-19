// What a character sheet means (rules/core-rules.md §3 Making a hero, §3.5 Derived numbers, §4 Callings, §6.6 Wounds).
// Pure functions over the sheet, used by the sheet view, the editor and the creation guide (VTTER-47).
// Every number comes from /data (core.json, character.json, creation.json), never hard-coded.
import type { CharacterSheet } from '../../../api/src/sheet.ts'
import character from '../../../data/character.json'
import core from '../../../data/core.json'
import creation from '../../../data/creation.json'

export type { CharacterSheet }
export type Attribute = (typeof core.attributes)[number]

export interface Talent { name: string; cost?: string; text: string }
export interface SpellInfo { name: string; ember: number; target: string; effect: string }
export interface Attack { name: string; toHit: string; damage: string; properties: string; notes: string }
interface Casting { attribute: string; list: string; startingSpells: number; perLevel: number; always?: string[] }
interface Alchemy { startingMinerals: number; emberCost: number; extraMinerals: { talent: string; count: number } }
export interface Mineral { name: string; vein: string; temper: string; power: string }
export interface CallingInfo {
  grit: { base: number; perLevel: number }
  ember: { base: number; attribute: string }
  armor: string
  skills: Record<string, number>
  signature: string
  signatureText: string
  casting?: Casting
  alchemy?: Alchemy
  talents: Talent[]
  kit: string
  shield: boolean
}
export interface AncestryInfo {
  bonus: { any?: number; attributes?: string[] }
  extraSkillRanks?: number
  extraTalents?: number
  extraWoundSlots?: number
  trait: string
}
export interface Background { name: string; skills: string[]; contact: string }

/** The starting point-buy (§3.1): points to spend, the most and how many may reach it, the lowest and how many. */
export const POINTS: Readonly<{ points: number; max: number; atMax: number; low: number; atLow: number }> = creation.attributePoints
export const BACKGROUNDS: readonly Background[] = creation.backgrounds
export const ATTRIBUTE_NAMES: readonly string[] = core.attributes
export const SKILLS: readonly string[] = [...character.skills, ...character.weaponSkills]

export const callingInfo = (calling: string): CallingInfo | undefined =>
  (creation.callings as Record<string, CallingInfo>)[calling]
export const ancestryInfo = (ancestry: string): AncestryInfo | undefined =>
  (creation.ancestries as Record<string, AncestryInfo>)[ancestry]
export const backgroundInfo = (name: string): Background | undefined => BACKGROUNDS.find(b => b.name === name)
export const spellList = (calling: string): readonly SpellInfo[] => {
  const list = callingInfo(calling)?.casting?.list
  return list ? (creation.spellLists as Record<string, SpellInfo[]>)[list] ?? [] : []
}

/** The common minerals a Kilnheart can learn (§4.7). Deep minerals are treasure, so they aren't here. */
export const MINERALS: readonly Mineral[] = creation.minerals.common
export const mineralList = (calling: string): readonly Mineral[] => (callingInfo(calling)?.alchemy ? MINERALS : [])

/** "+2", "−1", "0": the sign shown on the sheet. */
export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0')

const key = (attribute: string) => attribute.toLowerCase() as keyof CharacterSheet['attributes']
export const attributeValue = (sheet: CharacterSheet, attribute: string) => sheet.attributes[key(attribute)] ?? 0

/** Grit, Ember, Dodge, Will, Speed and Wound slots (§3.5). Callings we don't know give null for Grit and Ember. */
export function derive(sheet: CharacterSheet) {
  const calling = callingInfo(sheet.calling)
  const ancestry = ancestryInfo(sheet.ancestry)
  const armor = character.armor.find(a => a.id === sheet.armor)?.dodge ?? 0
  return {
    maxGrit: calling ? calling.grit.base + attributeValue(sheet, 'Might') + sheet.level * calling.grit.perLevel : null,
    maxEmber: calling ? calling.ember.base + attributeValue(sheet, calling.ember.attribute) : null,
    dodge: attributeValue(sheet, 'Grace') + armor + (sheet.shield ? character.shieldDodge : 0),
    will: attributeValue(sheet, 'Spirit'),
    speed: creation.speed,
    woundSlots: character.woundSlots.base + (ancestry?.extraWoundSlots ?? 0),
  }
}

/** The Peril die each Attribute carries from Wounds: the first Wound is d4, repeats step up (§6.6). */
export function woundPerils(sheet: CharacterSheet): Partial<Record<string, string>> {
  const count: Record<string, number> = {}
  for (const attribute of sheet.wounds) if (attribute) count[attribute] = (count[attribute] ?? 0) + 1
  const dice = core.plunderDice
  return Object.fromEntries(Object.entries(count).map(([attribute, n]) => [attribute, `d${dice[Math.min(n, dice.length) - 1]}`]))
}

/** The Attributes an Ancestry's +1 can go on (§3.2). Empty for an unknown Ancestry. */
export function bonusOptions(ancestry: string): readonly string[] {
  const info = ancestryInfo(ancestry)
  return info?.bonus.any ? ATTRIBUTE_NAMES : info?.bonus.attributes ?? []
}

/** The bought values (before the Ancestry bonus) if the +1 sits on `bonus`. */
function basesWith(sheet: CharacterSheet, bonus: string | null): Record<string, number> {
  return Object.fromEntries(ATTRIBUTE_NAMES.map(a => [a, attributeValue(sheet, a) - (a === bonus ? 1 : 0)]))
}

/** How a set of bought values sits against the point-buy (§3.1): points left, and whether each limit holds. */
function spend(base: Record<string, number>) {
  const values = Object.values(base)
  const left = POINTS.points - values.reduce((a, b) => a + b, 0)
  const atMax = values.filter(v => v === POINTS.max).length
  const atLow = values.filter(v => v === POINTS.low).length
  const withinLimits = values.every(v => v >= POINTS.low && v <= POINTS.max) && atMax <= POINTS.atMax && atLow <= POINTS.atLow
  return { left, atMax, atLow, withinLimits }
}

/**
 * Which Attribute holds the Ancestry's +1: the stored choice, else the only option (Stoneborn: Might), else,
 * for heroes saved before the choice was stored, the option that reads their Attributes as a legal, full buy.
 * Null when the player hasn't chosen yet.
 */
export function ancestryBonus(sheet: CharacterSheet): string | null {
  const options = bonusOptions(sheet.ancestry)
  if (sheet.ancestryBonus && options.includes(sheet.ancestryBonus)) return sheet.ancestryBonus
  if (options.length === 1) return options[0]
  const plain = spend(basesWith(sheet, null))
  if (plain.withinLimits && plain.left >= 0) return null
  return options.find(o => { const s = spend(basesWith(sheet, o)); return s.withinLimits && s.left === 0 }) ?? null
}

/** The starting point-buy (§3.1): what each Attribute was bought at, the points left, and whether creation is done. */
export function attributePoints(sheet: CharacterSheet) {
  const options = bonusOptions(sheet.ancestry)
  const bonus = ancestryBonus(sheet)
  const base = basesWith(sheet, bonus)
  const { left, withinLimits } = spend(base)
  const bonusChosen = options.length === 0 || bonus !== null
  const tooHigh = sheet.level === 1 && ATTRIBUTE_NAMES.some(a => attributeValue(sheet, a) > creation.ancestryCapAtLevel1)
  return { bonus, base, left, bonusChosen, complete: left === 0 && withinLimits && bonusChosen && !tooHigh, tooHigh }
}

/** Whether guided creation lets this Attribute go up one: a point to spend, below +3, and +3 not already taken. */
export function canRaise(sheet: CharacterSheet, attribute: string): boolean {
  const { base, left } = attributePoints(sheet)
  const next = base[attribute] + 1
  if (left < 1 || next > POINTS.max) return false
  return next < POINTS.max || spend(base).atMax < POINTS.atMax
}

/** Whether guided creation lets this Attribute go down one: not below −1, and −1 not already taken. */
export function canLower(sheet: CharacterSheet, attribute: string): boolean {
  const { base } = attributePoints(sheet)
  const next = base[attribute] - 1
  if (next < POINTS.low) return false
  return next > POINTS.low || spend(base).atLow < POINTS.atLow
}

/** Move the Ancestry's +1 to `attribute` (or take it off, with null), keeping every bought value. */
export function withAncestryBonus(sheet: CharacterSheet, attribute: string | null): CharacterSheet {
  const from = ancestryBonus(sheet)
  const attributes = { ...sheet.attributes }
  if (from) attributes[key(from)] -= 1
  if (attribute) attributes[key(attribute)] += 1
  return { ...sheet, attributes, ancestryBonus: attribute ?? '' }
}

/** A new Ancestry. At level 1 its +1 moves with it: onto its only option, or off until the player chooses. */
export function withAncestry(sheet: CharacterSheet, name: string): CharacterSheet {
  if (sheet.level !== 1) return { ...sheet, ancestry: name, ancestryBonus: '' }
  // Read the old +1 under the old Ancestry: under the new one a single option always reads as already on.
  const from = ancestryBonus(sheet)
  const options = bonusOptions(name)
  const to = options.length === 1 ? options[0] : null
  const attributes = { ...sheet.attributes }
  if (from) attributes[key(from)] -= 1
  if (to) attributes[key(to)] += 1
  return { ...sheet, ancestry: name, attributes, ancestryBonus: to ?? '' }
}

/** Skill ranks to spend at level 1 (§3): Calling ranks, Background ranks and the free ranks. */
export function skillBudget(sheet: CharacterSheet) {
  const calling = callingInfo(sheet.calling)
  const total = Object.values(calling?.skills ?? {}).reduce((a, b) => a + b, 0)
    + creation.backgroundSkillRanks + creation.freeSkillRanks + (ancestryInfo(sheet.ancestry)?.extraSkillRanks ?? 0)
  const used = Object.values(sheet.skills as Record<string, number>).reduce((a, b) => a + b, 0)
  return { used, total, left: total - used }
}

/** How many talents, spells and minerals this hero should have at this level. */
export function allowances(sheet: CharacterSheet) {
  const { casting, alchemy } = callingInfo(sheet.calling) ?? {}
  return {
    talents: creation.talentsAtLevel1 + (sheet.level - 1) * creation.talentsPerLevel + (ancestryInfo(sheet.ancestry)?.extraTalents ?? 0),
    spells: casting ? casting.startingSpells + (sheet.level - 1) * casting.perLevel : 0,
    minerals: alchemy
      ? alchemy.startingMinerals + (sheet.talents.includes(alchemy.extraMinerals.talent) ? alchemy.extraMinerals.count : 0)
      : 0,
  }
}

/** The creation guide: rules §3 steps 1–8, each with what the hero has so far. */
export interface Step { id: string; title: string; summary: string; done: boolean }
export function creationSteps(sheet: CharacterSheet): Step[] {
  const points = attributePoints(sheet)
  const skills = skillBudget(sheet)
  const d = derive(sheet)
  const hasAncestry = Boolean(ancestryInfo(sheet.ancestry))
  const hasCalling = Boolean(callingInfo(sheet.calling))
  return [
    { id: 'ancestry', title: 'Ancestry', summary: sheet.ancestry || 'pick one', done: hasAncestry },
    { id: 'calling', title: 'Calling', summary: sheet.calling || 'pick one', done: hasCalling },
    { id: 'attributes', title: 'Attributes', summary: !points.bonusChosen && points.left === 0 ? 'choose a bonus' : `${points.left} ${points.left === 1 ? 'point' : 'points'} left`, done: points.complete },
    { id: 'background', title: 'Background', summary: sheet.background || 'pick one', done: Boolean(sheet.background) },
    { id: 'skills', title: 'Skills', summary: `${skills.used} of ${skills.total} ranks`, done: hasCalling && skills.left === 0 },
    { id: 'gear', title: 'Gear', summary: callingInfo(sheet.calling)?.kit.split(',')[0] ?? 'from your kit', done: Boolean(sheet.gear.trim()) },
    { id: 'numbers', title: 'Numbers', summary: 'fill Grit & Ember', done: hasCalling && d.maxGrit !== null && sheet.grit === d.maxGrit && sheet.ember === d.maxEmber },
    { id: 'oath', title: 'Oath', summary: sheet.oath ? 'written' : 'not yet', done: Boolean(sheet.oath.trim()) },
  ]
}

/** A hero with the Calling kit written in: gear, silver, Supply, armor and shield (§7.3). Doesn't touch skills or talents. */
export function withKit(sheet: CharacterSheet): CharacterSheet {
  const calling = callingInfo(sheet.calling)
  if (!calling) return sheet
  const extras = `Backpack, bedroll, rope, torches, Supply die ${character.supplyDice[0]}`
  return {
    ...sheet,
    armor: calling.armor,
    shield: calling.shield,
    silver: creation.startingSilver,
    supplyDie: character.supplyDice[0],
    gear: `${calling.kit}. ${extras}.`,
  }
}

/** A hero at full Grit and Ember. */
export function withFullVitals(sheet: CharacterSheet): CharacterSheet {
  const d = derive(sheet)
  return { ...sheet, grit: d.maxGrit ?? sheet.grit, ember: d.maxEmber ?? sheet.ember }
}

/** Picking a Background adds its contact once, and never overwrites what the player wrote. */
export function withBackground(sheet: CharacterSheet, name: string): CharacterSheet {
  const background = backgroundInfo(name)
  const previous = backgroundInfo(sheet.background)
  let contacts = sheet.contacts
  if (previous && contacts.trim() === `${previous.contact} (from ${previous.name})`) contacts = ''
  if (background && !contacts.trim()) contacts = `${background.contact} (from ${background.name})`
  const skills = sheet.level === 1 ? regrant(sheet.skills, grantedSkills(sheet.calling, sheet.background), grantedSkills(sheet.calling, name)) : sheet.skills
  return { ...sheet, background: name, contacts, skills }
}

/** One source of skill ranks: who gives them, and how many to each skill. */
export interface SkillGrant { from: string; skill: string; ranks: number }

/** The ranks your Calling and Background give (§3 step 4, §4): a Background gives 1 rank to each of its skills. */
export function skillGrants(calling: string, background: string): SkillGrant[] {
  const out: SkillGrant[] = Object.entries(callingInfo(calling)?.skills ?? {}).map(([skill, ranks]) => ({ from: calling, skill, ranks }))
  const info = backgroundInfo(background)
  const each = info ? creation.backgroundSkillRanks / info.skills.length : 0
  for (const skill of info?.skills ?? []) out.push({ from: background, skill, ranks: each })
  return out
}

/** The ranks your Calling and Background give, added up per skill. */
export function grantedSkills(calling: string, background: string): Record<string, number> {
  const out: Record<string, number> = {}
  for (const g of skillGrants(calling, background)) out[g.skill] = (out[g.skill] ?? 0) + g.ranks
  return out
}

/** Guided creation keeps the skills locked until a Background is chosen, since it decides where 2 ranks go. */
export const skillsLocked = (sheet: CharacterSheet) => !sheet.background.trim()

/** Whether guided creation lets this skill go up one: unlocked, a rank left to spend, and below the max rank. */
export function canRaiseSkill(sheet: CharacterSheet, skill: string): boolean {
  const max = sheet.level >= 7 ? character.skillRank.maxAtLevel7 : character.skillRank.max
  return !skillsLocked(sheet) && skillBudget(sheet).left > 0 && (sheet.skills[skill] ?? 0) < max
}

/** Whether guided creation lets this skill go down one: unlocked, and not below the ranks you were given. */
export function canLowerSkill(sheet: CharacterSheet, skill: string): boolean {
  return !skillsLocked(sheet) && (sheet.skills[skill] ?? 0) > (grantedSkills(sheet.calling, sheet.background)[skill] ?? 0)
}

/** Take the old given ranks off and put the new ones on, keeping every rank the player spent. */
function regrant(skills: Record<string, number>, before: Record<string, number>, after: Record<string, number>) {
  const out = { ...skills }
  for (const [skill, ranks] of Object.entries(before)) out[skill] = Math.max(0, (out[skill] ?? 0) - ranks)
  for (const [skill, ranks] of Object.entries(after)) out[skill] = (out[skill] ?? 0) + ranks
  return Object.fromEntries(Object.entries(out).filter(([, ranks]) => ranks > 0))
}

/**
 * Picking a Calling: the signature feature follows it, talents, spells and minerals from the old Calling's lists are dropped
 * (anything the player wrote themselves stays), and the new Calling's always-known spells are added.
 */
export function withCalling(sheet: CharacterSheet, name: string): CharacterSheet {
  const previous = callingInfo(sheet.calling)
  const next = callingInfo(name)
  const oldSpells = new Set(spellList(sheet.calling).map(s => s.name))
  const oldTalents = new Set(previous?.talents.map(t => t.name))
  const spells = sheet.spells.filter((s: SpellInfo) => !oldSpells.has(s.name))
  for (const always of next?.casting?.always ?? []) {
    const spell = spellList(name).find(s => s.name === always)
    if (spell && !spells.some((s: SpellInfo) => s.name === always)) spells.push({ ...spell })
  }
  const oldMinerals = new Set(next?.alchemy ? [] : mineralList(sheet.calling).map(m => m.name))
  const ownSignature = sheet.signature && sheet.signature !== previous?.signature
  return {
    ...sheet,
    calling: name,
    skills: sheet.level === 1 ? regrant(sheet.skills, grantedSkills(sheet.calling, sheet.background), grantedSkills(name, sheet.background)) : sheet.skills,
    signature: ownSignature ? sheet.signature : next?.signature ?? '',
    talents: sheet.talents.filter((t: string) => !oldTalents.has(t)),
    spells,
    minerals: sheet.minerals.filter((m: string) => !oldMinerals.has(m)),
  }
}
