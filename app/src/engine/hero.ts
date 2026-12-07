// Starting a new hero from Home: a name, an Ancestry and a Calling (rules/core-rules.md §3.2, §4).
// The rest of creation (attributes, skills, gear) is the guided sheet editor, VTTER-47. Names come from /data/character.json.
import character from '../../../data/character.json'
import core from '../../../data/core.json'
import creation from '../../../data/creation.json'

export const ANCESTRIES: readonly string[] = character.ancestries
export const CALLINGS: readonly string[] = character.callings
export const NAME_MAX = 80

export interface NewHero {
  name: string
  ancestry: string
  calling: string
}

export const emptyHero = (): NewHero => ({ name: '', ancestry: '', calling: '' })

/** What's missing or wrong, as messages for the player. Empty means it can be saved. */
export function heroProblems(h: NewHero): string[] {
  const out: string[] = []
  const name = h.name.trim()
  if (!name) out.push('Give your character a name.')
  else if (name.length > NAME_MAX) out.push(`Keep the name to ${NAME_MAX} characters.`)
  if (!ANCESTRIES.includes(h.ancestry)) out.push('Pick an Ancestry.')
  if (!CALLINGS.includes(h.calling)) out.push('Pick a Calling.')
  return out
}

/**
 * The sheet the API saves for a new hero: level 1, everything else at its default. An Ancestry with only one
 * bonus Attribute (Stoneborn: Might) has its +1 already on; a choice waits for the sheet editor (§3.1, §3.2).
 * The Calling's skill ranks are on too (§4).
 */
export function newHeroSheet(h: NewHero) {
  const info = (creation.ancestries as Record<string, { bonus: { attributes?: string[] } }>)[h.ancestry]
  const only = info?.bonus.attributes?.length === 1 ? info.bonus.attributes[0] : undefined
  const skills = (creation.callings as Record<string, { skills: Record<string, number> }>)[h.calling]?.skills
  return {
    rulesVersion: core.version,
    name: h.name.trim(),
    level: character.levels.min,
    ancestry: h.ancestry,
    calling: h.calling,
    ...(only && { ancestryBonus: only, attributes: { [only.toLowerCase()]: 1 } }),
    ...(skills && { skills: { ...skills } }),
  }
}
