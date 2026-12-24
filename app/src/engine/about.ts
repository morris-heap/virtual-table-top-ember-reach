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
/** The 3D scenes a landing page can play as it scrolls (VTTER-321). They ship with the app (front/scenes.ts). */
export const SCENE_IDS = ['sea-dive'] as const
export type SceneId = (typeof SCENE_IDS)[number]

interface Point { title: string; body: string }
/** One stretch of the scrolling page, and `at`, the point of its scene it belongs to: 0 is the top of the page, 10 its end. */
export type DivePart = { at: number } & (
  /** A few short panels, one after another. */
  | { kind: 'panels'; items: Point[] }
  /** Words with no panel. With a body they sit low, clear of what the scene shows. */
  | { kind: 'line'; title: string; body?: string }
  /** A playing card, with what is printed in its corners. */
  | { kind: 'card'; corner: string; red?: boolean; title: string; body: string }
  /** Lists side by side. */
  | { kind: 'columns'; items: { title: string; points: Point[] }[] }
  /** A picture in app/public, with a caption. */
  | { kind: 'picture'; image: string; alt: string; width: number; height: number; title: string; body: string }
)
export interface DiveDef { scene: SceneId; cue: string; parts: DivePart[] }

/** A landing page. With `dive` it scrolls through a scene; without, it is the plain page of `pillars`, `features` and `sample`. */
export interface LandingDef {
  title: string
  lead: string
  callToAction: string
  dive?: DiveDef
  eyebrow?: string
  pillars?: Pillar[]
  features?: Point[]
  sample?: SampleDef
}
export interface About { label: string; rulesVersion?: string; slice?: string; landing?: LandingDef }

const ABOUT = shipped.gameSets as Record<string, { about?: unknown }>

/** What a GameSet says about itself. One with no about.json goes by its id. */
export const aboutOf = (gameSet: string): About =>
  ((Object.hasOwn(ABOUT, gameSet) ? ABOUT[gameSet].about : undefined) as About | undefined) ?? { label: gameSet }

/** The most tokens a character of the lowest level holds; 0 with none. */
export const startingCap = ({ tokens }: RollerDef) => (tokens ? tokens.cap.base + tokens.cap.levels.min * tokens.cap.perLevel : 0)

function diveProblems({ scene, parts }: DiveDef): string[] {
  const out: string[] = []
  if (!SCENE_IDS.includes(scene)) out.push(`the app has no scene ${scene}`)
  let before = 0
  for (const p of parts) {
    if (!(p.at > before && p.at < 10)) out.push(`the part at ${p.at} isn't after ${before} and before 10`)
    before = p.at
  }
  return out
}

/** What stops the app drawing this landing page. Tests hold every shipped one to none. */
export function landingProblems(landing: LandingDef, roller?: RollerDef): string[] {
  const out: string[] = []
  for (const key of ['title', 'lead', 'callToAction'] as const) if (!landing[key]) out.push(`${key} is missing`)
  if (landing.dive) out.push(...diveProblems(landing.dive))
  for (const p of landing.pillars ?? []) if (!PILLAR_ICONS.includes(p.icon)) out.push(`pillar "${p.title}" has no icon ${p.icon}`)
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
