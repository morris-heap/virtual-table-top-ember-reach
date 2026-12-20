// Emberreach's own names for what the shared sheet code does (VTTER-255), for tests that check its rules. The expected
// values in those tests come from core-rules.md and /data; the code under test names none of this.
import type { CharacterSheet } from '../../../../api/src/sheet.ts'
import character from '../../../../data/character.json'
import callings from '../../../../data/gamesets/emberreach/callings.json'
import core from '../../../../data/core.json'
import creation from '../../../../data/creation.json'
import * as sheets from '../sheet.ts'

export interface Talent { name: string; cost?: string; text: string }
export interface Spell { name: string; ember: number; target: string; effect: string }
export interface Mineral { name: string; vein: string; temper: string; power: string }
export interface CallingInfo {
  grit: { base: number; perLevel: number }
  ember: { base: number; attribute: string }
  armor: string
  skills: Record<string, number>
  signature: string
  casting?: { attribute: string; always?: string[] }
  talents: Talent[]
  kit: string
  shield: boolean
}

export const POINTS = creation.attributePoints
export const ATTRIBUTES: readonly string[] = core.attributes
export const SKILLS: readonly string[] = [...character.skills, ...character.weaponSkills]
export const callingInfo = (name: string) => (callings.callings as Record<string, CallingInfo>)[name] as CallingInfo | undefined
export const backgroundInfo = (name: string) => creation.backgrounds.find(b => b.name === name)
export const attributeValue = (sheet: CharacterSheet, name: string): number => sheet.attributes[name.toLowerCase()] ?? 0

export function derive(sheet: CharacterSheet) {
  const { max, derived } = sheets.derive(sheet)
  return {
    maxGrit: max.grit, maxEmber: max.ember, dodge: derived.dodge!, will: derived.will!, speed: derived.speed!, woundSlots: max.woundSlots!,
  }
}
export const attributePoints = (sheet: CharacterSheet) => sheets.pointBuy(sheet)!
export const skillBudget = (sheet: CharacterSheet) => sheets.rankBudget(sheet)!
export const allowances = (sheet: CharacterSheet) => ({
  talents: sheets.allowed(sheet, 'talents'), spells: sheets.allowed(sheet, 'spells'), minerals: sheets.allowed(sheet, 'minerals'),
})
const of = (calling: string, background = '') => ({ level: 1, name: 'A', rulesVersion: core.version, calling, background, ancestry: '' }) as CharacterSheet
export const spellList = (calling: string) => sheets.offeredItems(of(calling), 'spells') as readonly unknown[] as readonly Spell[]
export const mineralList = (calling: string) => sheets.offeredItems(of(calling), 'minerals') as readonly unknown[] as readonly Mineral[]
export const skillGrants = (calling: string, background: string) => sheets.rankGrants(of(calling, background)).map(g => ({ from: g.from, skill: g.name, ranks: g.ranks }))
export const grantedSkills = (calling: string, background: string) => sheets.grantedRanks(of(calling, background))
/** The Peril die each Attribute carries from Wounds (§6.6): "d4". */
export const woundPerils = (sheet: CharacterSheet) =>
  Object.fromEntries(Object.entries(sheets.marksOf(sheet)).map(([name, m]) => [name, m.text.replace('Peril ', '')]))

export const withAncestry = (sheet: CharacterSheet, name: string) => sheets.withPick(sheet, 'ancestry', name)
export const withCalling = (sheet: CharacterSheet, name: string) => sheets.withPick(sheet, 'calling', name)
export const withBackground = (sheet: CharacterSheet, name: string) => sheets.withPick(sheet, 'background', name)
export const withKit = (sheet: CharacterSheet) => sheets.withAction(sheet, 'kit')
export const withFullVitals = (sheet: CharacterSheet) => sheets.withAction(sheet, 'full')
