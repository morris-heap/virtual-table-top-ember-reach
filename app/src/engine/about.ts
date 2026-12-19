// What a GameSet says about itself (VTTER-251): its name, rules version and landing page, from
// data/gamesets/<id>/about.json through data/gamesets/shipped.json. Names no game. Pure.
import shipped from '../../../data/gamesets/shipped.json'
import { isObject } from '../../../api/src/sheet-definition.ts'
import { scoreCheck, type CheckResult } from './dice.ts'
import type { RollerDef } from './roller.ts'

/** The pictures a pillar can have. They ship with the app (Landing.tsx). */
export const PILLAR_ICONS = ['die', 'pips', 'arrow', 'lock'] as const
export type PillarIcon = (typeof PILLAR_ICONS)[number]

export interface Pillar { icon: PillarIcon; title: string; body: string }
export interface SampleDef {
  title: string
  /** The face on the die. */
  natural: number
  /** What each of the check's inputs is called in the example, and its value. */
  inputs: Record<string, { label: string; value: number }>
  /** The name of one of the check's targets. */
  target: string
  /** How many of the pips for your tokens are lit. */
  tokens?: number
}
export interface LandingDef {
  eyebrow: string
  title: string
  lead: string
  callToAction: string
  pillars: Pillar[]
  features: { title: string; body: string }[]
  sample?: SampleDef
}
export interface About { label: string; rulesVersion?: string; slice?: string; landing?: LandingDef }

const ABOUT = shipped.gameSets as Record<string, { about?: unknown }>

/** What a GameSet says about itself. One with no about.json goes by its id. */
export const aboutOf = (gameSet: string): About =>
  ((Object.hasOwn(ABOUT, gameSet) ? ABOUT[gameSet].about : undefined) as About | undefined) ?? { label: gameSet }

/** The most tokens a character of the lowest level holds; 0 with none. */
export const startingCap = ({ tokens }: RollerDef) => (tokens ? tokens.cap.base + tokens.cap.levels.min * tokens.cap.perLevel : 0)

/** What stops the app drawing this landing page. Tests hold every shipped one to none. */
export function landingProblems(landing: LandingDef, roller?: RollerDef): string[] {
  const out: string[] = []
  for (const key of ['eyebrow', 'title', 'lead', 'callToAction'] as const) if (!landing[key]) out.push(`${key} is missing`)
  for (const p of landing.pillars) if (!PILLAR_ICONS.includes(p.icon)) out.push(`pillar "${p.title}" has no icon ${p.icon}`)
  const s = landing.sample
  if (!s) return out
  if (!roller) return [...out, 'a sample needs a roller.json']
  if (!roller.check.targets.some(t => t.name === s.target)) out.push(`the sample's target ${s.target} isn't one of the check's`)
  if (s.natural < 1 || s.natural > roller.check.die) out.push(`the sample's ${s.natural} isn't a face of the die`)
  for (const i of roller.check.inputs) if (!isObject(s.inputs[i.id])) out.push(`the sample leaves out ${i.id}`)
  if (s.tokens !== undefined && s.tokens > startingCap(roller)) out.push('the sample lights more pips than a character can hold')
  return out
}

/** The landing page's example roll, scored by the real engine so it always matches the rules. */
export function sampleRoll(sample: SampleDef, roller: RollerDef): CheckResult | null {
  const target = roller.check.targets.find(t => t.name === sample.target)
  if (!target) return null
  const values = Object.fromEntries(Object.entries(sample.inputs).map(([id, v]) => [id, v.value]))
  return scoreCheck(roller.check, sample.natural, null, { values, target: target.dc })
}
