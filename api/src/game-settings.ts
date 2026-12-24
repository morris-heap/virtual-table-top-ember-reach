// What the GM picks for a whole Game (VTTER-220): each GameSet lists its settings under `gameSettings` in
// data/gamesets/<id>/character.json, with the allowed values and the default. This file reads that list and names no
// game's settings. Pure. Shared by the API and the app, so both read the same list the same way.
import shipped from '../../data/gamesets/shipped.json'
import { DEFAULT_GAMESET } from './live-props.ts'
import { findSheetDefinition, isObject, sheetNumber } from './sheet-definition.ts'
import { fail, obj } from './sheet.ts'

export interface GameSetting {
  id: string
  label: string
  help?: string
  default: string
  options: { id: string; label: string }[]
  /** By option, the numbers of the sheet (its `derived` formulas, by name) each character shows while it is picked. */
  shows: Record<string, { label: string; value: string }[]>
  /** It may change while a fight is under way. */
  anyTime?: true
  /** The options that show players the number a roll has to meet (VTTER-333). */
  targets: string[]
}

/** Reads a GameSet's `gameSettings`. Throws on anything shared code couldn't handle. A GameSet needn't have any. */
export function readSettingsDefinition(raw: unknown): GameSetting[] {
  if (raw === undefined) return []
  if (!isObject(raw)) throw new Error('gameSettings must be an object')
  return Object.entries(raw).map(([id, s]) => {
    const at = `gameSettings.${id}`
    const text = (v: unknown, name: string) => {
      if (typeof v !== 'string' || !v) throw new Error(`${at}: ${name} must be text`)
      return v
    }
    if (!/^[a-zA-Z][a-zA-Z0-9]*$/.test(id)) throw new Error(`${at}: bad id`)
    if (!isObject(s)) throw new Error(`${at} must be an object`)
    for (const key of Object.keys(s)) if (!['label', 'help', 'default', 'options', 'shows', 'anyTime', 'targets'].includes(key)) throw new Error(`${at}: unknown key "${key}"`)
    if (!isObject(s.options) || !Object.keys(s.options).length) throw new Error(`${at}: needs options`)
    const options = Object.entries(s.options).map(([option, label]) => ({ id: option, label: text(label, `options.${option}`) }))
    const has = (option: unknown) => options.some(o => o.id === option)
    if (!has(s.default)) throw new Error(`${at}: default must be one of its options`)
    if (s.shows !== undefined && !isObject(s.shows)) throw new Error(`${at}: shows must be an object`)
    const shows = Object.fromEntries(Object.entries(s.shows ?? {}).map(([option, rows]) => {
      if (!has(option)) throw new Error(`${at}: shows names "${option}", which isn't one of its options`)
      if (!Array.isArray(rows)) throw new Error(`${at}: shows.${option} must be a list`)
      return [option, rows.map((r: unknown) => {
        const row = isObject(r) ? r : {}
        return { label: text(row.label, `shows.${option} label`), value: text(row.value, `shows.${option} value`) }
      })]
    }))
    if (s.anyTime !== undefined && s.anyTime !== true) throw new Error(`${at}: anyTime is true or left out`)
    const targets = s.targets ?? []
    if (!Array.isArray(targets) || !targets.every(has)) throw new Error(`${at}: targets lists some of its options`)
    return { ...(s.anyTime ? { anyTime: true as const } : {}), targets, id, label: text(s.label, 'label'), ...(s.help === undefined ? {} : { help: text(s.help, 'help') }), default: s.default as string, options, shows }
  })
}

const SETTINGS = new Map<string, GameSetting[]>()

/** Adds a GameSet's settings, and returns the way to take them out again. Shipped ones are added below; tests add their own. */
export function registerGameSettings(gameSet: string, raw: unknown): () => void {
  SETTINGS.set(gameSet, readSettingsDefinition(raw))
  return () => { SETTINGS.delete(gameSet) }
}

for (const [id, entry] of Object.entries(shipped.gameSets) as [string, { character?: { gameSettings?: unknown } }][]) {
  registerGameSettings(id, entry.character?.gameSettings)
}

/** The settings a Game of this GameSet has, or none. */
export const gameSettingsOf = (gameSet: string = DEFAULT_GAMESET): GameSetting[] => SETTINGS.get(gameSet) ?? []

type Chosen = { settings?: Record<string, string>; solo: boolean }

/**
 * The value of every setting in a Game. The default stands in for one never picked (a Game stored before it), and for one
 * its GameSet no longer offers. They are the GM's choices, so a Game with no GM has the defaults.
 */
export function settingValues(game: Chosen, gameSet?: string): Record<string, string> {
  return Object.fromEntries(gameSettingsOf(gameSet).map(s => {
    const picked = game.solo ? undefined : game.settings?.[s.id]
    return [s.id, s.options.some(o => o.id === picked) ? picked as string : s.default]
  }))
}

/** Whether these settings let players see the number a roll has to meet. Off in a GameSet that has no such setting. */
export const showsTargets = (values: Record<string, string>, gameSet?: string): boolean =>
  gameSettingsOf(gameSet).some(s => s.targets.includes(values[s.id]))

/**
 * The settings to store for a save. Only what the GameSet lists is taken. What the request leaves out stays as it is in
 * the stored Game, so a page that doesn't know a setting never resets it.
 */
export function parseSettings(raw: unknown, game: Chosen, gameSet: string): Record<string, string> {
  const now = settingValues(game, gameSet)
  if (raw === undefined || game.solo) return now
  const asked = obj(raw, 'settings')
  const known = gameSettingsOf(gameSet)
  for (const [id, value] of Object.entries(asked)) {
    const setting = known.find(s => s.id === id)
    if (!setting) fail('settings names one this game does not have')
    else if (!setting.options.some(o => o.id === value)) fail(`settings.${id} must be one of ${setting.options.map(o => o.id).join(', ')}`)
    else now[id] = value as string
  }
  return now
}

/** The numbers a character shows at the table because of the Game's settings, worked out from its sheet and never stored. */
export function settingNumbers(values: Record<string, string>, sheet: object, gameSet: string): { label: string; value: number | null }[] {
  const def = findSheetDefinition(gameSet)
  if (!def) return []
  return gameSettingsOf(gameSet).flatMap(s => s.shows[values[s.id]] ?? [])
    .map(row => ({ label: row.label, value: sheetNumber(def, def.derived[row.value], sheet as Record<string, unknown>) }))
}
