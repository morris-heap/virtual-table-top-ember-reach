// What the stage shows while nothing is on it (VTTER-260): a logo on a simple backdrop, from the GameSet's
// data/gamesets/<id>/table.json through data/gamesets/shipped.json. What a GameSet leaves out is the app's own, from
// data/app.json. Names no game. Pure.
import app from '../../../data/app.json'
import shipped from '../../../data/gamesets/shipped.json'
import { isObject } from '../../../api/src/sheet-definition.ts'
import { isHex } from './diceStyle.ts'

export interface EmptyStage {
  /** A picture that ships with the app, as a path in app/public, and what it is for someone who can't see it. */
  logo: { image: string; alt: string }
  /** The colours from the middle outward, for each of the browser's two modes. One colour is a plain backdrop. */
  backdrop: { light: string[]; dark: string[] }
}

const IMAGE = /^[\w-]+(\/[\w-]+)*\.(svg|png|webp|jpg)$/
const MAX_COLOURS = 4

function only(value: unknown, at: string, keys: string[]): Record<string, unknown> {
  if (!isObject(value)) throw new Error(`${at} must be an object`)
  for (const key of Object.keys(value)) if (!keys.includes(key)) throw new Error(`${at}: unknown key "${key}"`)
  return value
}

/** Reads the `empty` part of a GameSet's `table` section. Throws on what the app can't draw. */
export function readEmptyStage(table: unknown): Partial<EmptyStage> {
  const raw = isObject(table) ? table.empty : undefined
  if (raw === undefined) return {}
  const { logo, backdrop } = only(raw, 'empty', ['logo', 'backdrop'])
  const out: Partial<EmptyStage> = {}
  if (logo !== undefined) {
    const { image, alt } = only(logo, 'empty.logo', ['image', 'alt'])
    if (typeof image !== 'string' || !IMAGE.test(image)) throw new Error('empty.logo.image must be the path of an svg, png, webp or jpg in app/public')
    if (typeof alt !== 'string' || !alt.trim()) throw new Error('empty.logo.alt must say what the logo is')
    out.logo = { image, alt }
  }
  if (backdrop !== undefined) {
    const modes = only(backdrop, 'empty.backdrop', ['light', 'dark'])
    const colours = (mode: 'light' | 'dark') => {
      const list = modes[mode]
      if (!Array.isArray(list) || !list.length || list.length > MAX_COLOURS || !list.every(isHex)) {
        throw new Error(`empty.backdrop.${mode} must list 1 to ${MAX_COLOURS} colours such as #1d1714`)
      }
      return list as string[]
    }
    out.backdrop = { light: colours('light'), dark: colours('dark') }
  }
  return out
}

/** The app's own, for whatever a GameSet leaves out. */
export const DEFAULT_EMPTY_STAGE = readEmptyStage({ empty: app.emptyStage }) as EmptyStage

const STAGES = new Map<string, Partial<EmptyStage>>()

/** Adds a GameSet's empty stage, and returns the way to take it out again. Shipped ones are added below; tests add their own. */
export function registerEmptyStage(id: string, table: unknown): () => void {
  STAGES.set(id, readEmptyStage(table))
  return () => { STAGES.delete(id) }
}
for (const [id, set] of Object.entries(shipped.gameSets) as [string, { table?: unknown }][]) registerEmptyStage(id, set.table)

export const emptyStageOf = (gameSet: string): EmptyStage => ({ ...DEFAULT_EMPTY_STAGE, ...STAGES.get(gameSet) })

/** Colours from the middle outward, as a CSS background. */
export const backdropCss = (colours: string[]) =>
  (colours.length === 1 ? colours[0] : `radial-gradient(circle farthest-corner at center, ${colours.join(', ')})`)
