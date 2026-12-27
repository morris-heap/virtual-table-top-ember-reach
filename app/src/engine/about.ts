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
/** The app's colours a GameSet may give its own of (VTTER-343). Each is a custom property in index.css. */
export const LOOK_COLOURS = ['bg', 'panel', 'text', 'muted', 'border', 'accent', 'accent-soft', 'gold'] as const
type Colours = Partial<Record<(typeof LOOK_COLOURS)[number], string>>
/** A game's own colours, for each of the two themes. Whatever is left out stays the app's. */
export interface LookDef { light?: Colours; dark?: Colours }

export interface About {
  label: string
  rulesVersion?: string
  slice?: string
  landing?: LandingDef
  /** One short line under its name in the list of games. */
  tagline?: string
  /** A picture in app/public. */
  icon?: string
  /** Ready to be picked from the name at the top left (VTTER-343). */
  offered?: boolean
  look?: LookDef
}

const ABOUT: Record<string, { about?: unknown }> = { ...(shipped.gameSets as Record<string, { about?: unknown }>) }

/** Adds a GameSet's about.json for a test, and returns the way to put things back. */
export function registerAbout(gameSet: string, about: About): () => void {
  const before = ABOUT[gameSet]
  ABOUT[gameSet] = { about }
  return () => { if (before) ABOUT[gameSet] = before; else delete ABOUT[gameSet] }
}

/** The newest published version of each GameSet, which is the one the app runs. */
const VERSIONS = shipped.gameSets as Record<string, { version?: string }>
export const versionOf = (gameSet: string): string | undefined => (Object.hasOwn(VERSIONS, gameSet) ? VERSIONS[gameSet].version : undefined)

/** The ids of the GameSets ready to be picked, in the order they ship. */
export const offeredGameSets = (): string[] => Object.keys(ABOUT).filter(id => aboutOf(id).offered)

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

const HEX = /^#[0-9a-f]{6}$/i

/** What stops the app offering this game, or using its colours. */
export function offerProblems({ offered, tagline, icon, look }: About): string[] {
  const out: string[] = []
  if (offered && !tagline) out.push('a game that is offered needs a tagline')
  if (offered && !icon) out.push('a game that is offered needs an icon')
  for (const [theme, colours] of Object.entries(look ?? {})) {
    for (const [name, value] of Object.entries(colours as Colours)) {
      if (!LOOK_COLOURS.some(c => c === name)) out.push(`look.${theme}: the app has no colour ${name}`)
      if (!HEX.test(value)) out.push(`look.${theme}.${name}: ${value} isn't a colour like #d9531e`)
    }
  }
  return out
}

/** A look as CSS over the app's own, each theme's only while that theme is on. Empty without one. */
export function lookCss(look: LookDef | undefined): string {
  return (['light', 'dark'] as const).flatMap(theme => {
    const own = LOOK_COLOURS.flatMap(name => {
      const value = look?.[theme]?.[name]
      return value && HEX.test(value) ? [`--${name}:${value}`] : []
    })
    return own.length ? [`@media (prefers-color-scheme:${theme}){:root{${own.join(';')}}}`] : []
  }).join('\n')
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
