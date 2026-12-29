// Live properties (VTTER-229; GameSet alignment, 2026-12-18): what a character's live state in a Game, and the table's own
// state, are made of. Each GameSet lists its properties in data/gamesets/<id>/character.json; this file reads that list and
// knows only a small fixed set of property types, so it names no game's stats (api/test/live-agnostic.test.ts checks).
// Pure. Shared by the API and the app, so both read the same list the same way.
import gameData from '../../data/game.json'
import mapData from '../../data/map.json'
import shipped from '../../data/gamesets/shipped.json'

/** A live value as stored and sent. Tokens are counts by colour id. */
export type LiveValue = number | boolean | string | null | string[] | Record<string, number>

/**
 * The property types shared code understands. A GameSet picks from these; a new type is a code change, never a GameSet's.
 * - count: a whole number from 0, up to `limit` per request and the sheet maximum `max`, if any
 * - flag: true or false
 * - list: an ordered list of `options` (or '' when `blank`), at most `length` long and the sheet maximum `max`
 * - set: each of `options` at most once
 * - ladder: one of `options`, in order (a step down the list is a step down)
 * - choice: one of `options`, or null
 * - tokens: a count per colour, their total held to the sheet maximum `max`; `apart` counts outside it, and the whole
 *   table holds at most `apart.tableTotal` of those
 */
export type PropType = 'count' | 'flag' | 'list' | 'set' | 'ladder' | 'choice' | 'tokens'
export const PROP_TYPES: readonly PropType[] = ['count', 'flag', 'list', 'set', 'ladder', 'choice', 'tokens']

/** How the end of an adventure writes a value to the character record (field = the property id). */
export type WriteBackMode = 'list' | 'ladder' | 'left-play' | 'tokens'

export interface LiveProp {
  id: string
  label: string
  type: PropType
  /** The name of a sheet maximum (`sheetMaxima`) the value is held to, if any. */
  max?: string
  /** The most one request may send: a count's value, or a token colour's count. */
  limit: number
  /** The longest list one request may send. */
  length: number
  options: { id: string; label: string }[]
  /** A list item may be '' (not yet known). */
  blank: boolean
  start?: 'max' | 'sheet' | 'perPlayer' | 'carried'
  perPlayer: number
  writeBack?: WriteBackMode
  colours: { id: string; label: string; worth: number; tint?: Tint }[]
  apart?: { id: string; label: string; tableTotal: number; tint?: Tint }
  worthLabel?: string
  /** Kept for the rules alone, such as what is used up for the adventure: no page lists it (VTTER-359). */
  quiet?: true
  /** Only the rules and the GM change it: its player reads it (VTTER-374). */
  setBy?: 'gm'
  /** What the table log says of a character when this goes up, after their name (VTTER-88). Unset logs nothing. */
  logGain?: string
}

/** How the app colours a token. The GameSet's, so the app's styles name none. */
export interface Tint { background: string; text: string }

export interface LiveDefinition { gameSet: string; character: LiveProp[]; table: LiveProp[] }

/** Names an entry keeps for itself, so no property may take them. */
export const RESERVED = ['memberId', 'start', 'values']

const title = (id: string) => id[0].toUpperCase() + id.slice(1).replace(/-/g, ' ')

interface RawProp {
  id: string; label: string; type: string; max?: string; limit?: unknown; length?: unknown; options?: unknown; blank?: boolean
  start?: string; perPlayer?: unknown; writeBack?: string; colours?: unknown; apart?: { id: string; label: string; tableTotal: unknown; tint?: Tint }
  worthLabel?: string; logGain?: unknown; quiet?: unknown; setBy?: unknown
}
interface RawCharacterFile { leftPlay: { causes: { id: string; label: string }[] }; live: { properties: RawProp[] }; table: { properties: RawProp[] } }

function readProp(raw: RawProp, file: RawCharacterFile, where: string): LiveProp {
  const at = `${where} ${raw.id}`
  if (!/^[a-zA-Z][a-zA-Z0-9]*$/.test(raw.id) || RESERVED.includes(raw.id)) throw new Error(`${at}: bad id`)
  if (!(PROP_TYPES as string[]).includes(raw.type)) throw new Error(`${at}: unknown type ${raw.type}`)
  const type = raw.type as PropType
  let options: { id: string; label: string }[] = []
  if (raw.options === 'leftPlay') options = file.leftPlay.causes.map(c => ({ id: c.id, label: c.label }))
  else if (raw.options !== undefined) {
    const list = raw.options
    if (!Array.isArray(list) || !list.every(x => typeof x === 'string')) throw new Error(`${at}: options must be a list of names`)
    options = (list as string[]).map(id => ({ id, label: title(id) }))
  }
  if (['list', 'set', 'ladder', 'choice'].includes(type) && !options.length) throw new Error(`${at}: needs options`)
  const num = (v: unknown, fallback: number, name: string) => {
    const n = v === undefined ? fallback : v
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 0) throw new Error(`${at}: ${name} must be a whole number`)
    return n
  }
  const colours = type === 'tokens'
    ? (raw.colours as { id: string; label?: string; worth: number; tint?: Tint }[]).map(c => ({ id: c.id, label: c.label ?? title(c.id), worth: c.worth, tint: c.tint }))
    : []
  if (type === 'tokens' && !colours.length) throw new Error(`${at}: needs colours`)
  if (raw.writeBack && !['list', 'ladder', 'left-play', 'tokens'].includes(raw.writeBack)) throw new Error(`${at}: unknown writeBack ${raw.writeBack}`)
  if (raw.writeBack === 'list' && type !== 'list') throw new Error(`${at}: a list write-back needs a list`)
  if (raw.writeBack === 'ladder' && type !== 'ladder') throw new Error(`${at}: a ladder write-back needs a ladder`)
  if (raw.writeBack === 'left-play' && raw.options !== 'leftPlay') throw new Error(`${at}: a left-play write-back takes the left-play causes`)
  if (raw.writeBack === 'tokens' && type !== 'tokens') throw new Error(`${at}: a tokens write-back needs tokens`)
  if (raw.start === 'carried' && raw.writeBack !== 'tokens') throw new Error(`${at}: only what is written back is carried`)
  if (raw.logGain !== undefined && (typeof raw.logGain !== 'string' || !['count', 'list', 'set', 'flag'].includes(type))) {
    throw new Error(`${at}: logGain is a line of words, on a count, list, set or flag`)
  }
  if (raw.setBy !== undefined && raw.setBy !== 'gm') throw new Error(`${at}: setBy is gm, or left out`)
  return {
    id: raw.id,
    label: raw.label,
    type,
    max: raw.max,
    limit: num(raw.limit, gameData.live.valueMax, 'limit'),
    length: num(raw.length, options.length, 'length'),
    options,
    blank: raw.blank === true,
    start: raw.start as LiveProp['start'],
    perPlayer: num(raw.perPlayer, 0, 'perPlayer'),
    writeBack: raw.writeBack as WriteBackMode | undefined,
    colours,
    apart: raw.apart ? { id: raw.apart.id, label: raw.apart.label, tableTotal: num(raw.apart.tableTotal, 0, 'apart.tableTotal'), tint: raw.apart.tint } : undefined,
    worthLabel: raw.worthLabel,
    logGain: raw.logGain as string | undefined,
    ...(raw.quiet === true ? { quiet: true as const } : {}),
    ...(raw.setBy === 'gm' ? { setBy: 'gm' as const } : {}),
  }
}

/**
 * Reads a GameSet's character file, with its "file.json#path" values already read from /data (tools/gameset-guard/shipped.mjs).
 * Throws on anything shared code couldn't handle, so a bad file fails its tests.
 */
export function readLiveDefinition(gameSet: string, file: RawCharacterFile): LiveDefinition {
  const character = file.live.properties.map(p => readProp(p, file, `${gameSet} character property`))
  const table = file.table.properties.map(p => readProp(p, file, `${gameSet} table property`))
  for (const list of [character, table]) {
    const ids = list.map(p => p.id)
    if (new Set(ids).size !== ids.length) throw new Error(`${gameSet}: a property id is listed twice`)
  }
  return { gameSet, character, table }
}

/** Every shipped GameSet whose character.json lists live properties (through data/gamesets/shipped.json). */
const DEFINITIONS = new Map<string, LiveDefinition>(
  Object.entries(shipped.gameSets as Record<string, { character?: Partial<RawCharacterFile> }>)
    .filter(([, g]) => g.character?.live)
    .map(([id, g]) => [id, readLiveDefinition(id, g.character as RawCharacterFile)]),
)

/** The GameSet a Game or character without one belongs to. */
export const DEFAULT_GAMESET: string = mapData.defaultGameSet

export function liveDefinition(gameSet: string = DEFAULT_GAMESET): LiveDefinition {
  const def = DEFINITIONS.get(gameSet)
  if (!def) throw new Error(`No live properties for GameSet "${gameSet}"`)
  return def
}

/** Adds a GameSet's live properties for a test, and returns the way to take them out again. */
export function registerLiveDefinition(def: LiveDefinition): () => void {
  DEFINITIONS.set(def.gameSet, def)
  return () => { DEFINITIONS.delete(def.gameSet) }
}

/** The value a property has before anything sets it. */
export function emptyValue(p: LiveProp): LiveValue {
  switch (p.type) {
    case 'count': return 0
    case 'flag': return false
    case 'list': case 'set': return []
    case 'ladder': return p.options[0].id
    case 'choice': return null
    case 'tokens': return emptyTokens(p)
  }
}

export function emptyTokens(p: LiveProp): Record<string, number> {
  const t: Record<string, number> = {}
  for (const c of p.colours) t[c.id] = 0
  if (p.apart) t[p.apart.id] = 0
  return t
}

/** Tokens that count toward the maximum: every colour but the one held apart. */
export const tokenCount = (p: LiveProp, v: Record<string, number>) => p.colours.reduce((n, c) => n + (v[c.id] ?? 0), 0)
export const tokenWorth = (p: LiveProp, v: Record<string, number>) => p.colours.reduce((n, c) => n + (v[c.id] ?? 0) * c.worth, 0)
export const apartCount = (p: LiveProp, v: LiveValue | undefined) =>
  p.apart && v && typeof v === 'object' && !Array.isArray(v) ? (v[p.apart.id] ?? 0) : 0

/** The sheet maximum a property is held to, or null for none. */
export function maxOf(p: LiveProp, maxima: Record<string, number | null>): number | null {
  return p.max === undefined ? null : maxima[p.max] ?? null
}

/** The value a character comes into the Game with: its maximum, the sheet's own, or empty. */
export function startValue(p: LiveProp, sheet: Record<string, unknown>, maxima: Record<string, number | null>): LiveValue {
  const own = sheet[p.id]
  if (p.start === 'max') return maxOf(p, maxima) ?? (typeof own === 'number' ? own : emptyValue(p))
  if (p.start === 'carried') return storedValue(p, (sheet.carried as Record<string, unknown> | undefined)?.[p.id])
  if (p.start === 'sheet' && own !== undefined) return Array.isArray(own) ? [...own] as string[] : own as LiveValue
  return emptyValue(p)
}

/** A value held to a new maximum: a count or a list drops to it, anything else is kept. */
export function clampValue(p: LiveProp, v: LiveValue, max: number | null): LiveValue {
  if (max === null) return v
  if (p.type === 'count' && typeof v === 'number') return Math.min(v, max)
  if (p.type === 'list' && Array.isArray(v)) return v.slice(0, max)
  return v
}

class ValueError extends Error {
  override name = 'ValidationError'
}
const bad = (msg: string): never => { throw new ValueError(msg) }
const whole = (v: unknown, field: string, max: number) =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : bad(`${field} must be a whole number from 0 to ${max}`)

/**
 * Reads one value a request sends, by the property's type and request limits. The sheet maximum and the table-wide
 * total are checked by `checkValue`, which knows the character. `fail` is the caller's way to report a bad request.
 */
export function parseValue(p: LiveProp, raw: unknown, fail: (msg: string) => never = bad): LiveValue {
  const ids = p.options.map(o => o.id)
  const f = p.id
  try {
    switch (p.type) {
      case 'count': return whole(raw, f, p.limit)
      case 'flag': return typeof raw === 'boolean' ? raw : bad(`${f} must be true or false`)
      case 'ladder': return typeof raw === 'string' && ids.includes(raw) ? raw : bad(`${f} must be one of ${ids.join(', ')}`)
      case 'choice':
        return raw === null || (typeof raw === 'string' && ids.includes(raw)) ? raw : bad(`${f} must be one of: ${ids.join(', ')}`)
      case 'list': case 'set': {
        if (!Array.isArray(raw)) return bad(`${f} must be a list`)
        if (raw.length > p.length) return bad(`${f} can hold at most ${p.length}`)
        const allowed = p.type === 'list' && p.blank ? [...ids, ''] : ids
        raw.forEach((x, i) => { if (typeof x !== 'string' || !allowed.includes(x)) bad(`${f}[${i}] must be one of ${ids.join(', ')}`) })
        if (p.type === 'set' && new Set(raw).size !== raw.length) bad(`${f} lists something twice`)
        return [...raw] as string[]
      }
      case 'tokens': {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return bad(`${f} must be an object`)
        const r = raw as Record<string, unknown>
        const known = [...p.colours.map(c => c.id), ...(p.apart ? [p.apart.id] : [])]
        const extra = Object.keys(r).filter(k => !known.includes(k))
        if (extra.length) bad(`${f} has no colour ${extra.join(', ')}`)
        const t = emptyTokens(p)
        for (const c of p.colours) t[c.id] = r[c.id] === undefined ? 0 : whole(r[c.id], `${f}.${c.id}`, p.limit)
        if (p.apart) t[p.apart.id] = r[p.apart.id] === undefined ? 0 : whole(r[p.apart.id], `${f}.${p.apart.id}`, p.apart.tableTotal)
        return t
      }
    }
  } catch (e) {
    if (e instanceof ValueError) fail(e.message)
    throw e
  }
}

/**
 * Checks a value against the character's sheet maximum and, for tokens held apart, the rest of the table. Returns the
 * reason it doesn't fit, or null. `apartElsewhere` counts what the other characters at the table hold apart.
 */
export function checkValue(p: LiveProp, v: LiveValue, max: number | null, apartElsewhere = 0): string | null {
  if (max !== null) {
    if (p.type === 'count' && typeof v === 'number' && v > max) return `${p.label} can't be more than ${max}`
    if (p.type === 'list' && Array.isArray(v) && v.length > max) return `This character has ${max} ${p.label} slots`
    if (p.type === 'tokens' && v && typeof v === 'object' && !Array.isArray(v) && tokenCount(p, v) > max) return `The ${p.label.toLowerCase()} cap is ${max}`
  }
  if (p.apart && apartCount(p, v) + apartElsewhere > p.apart.tableTotal) return `Only ${p.apart.tableTotal} ${p.apart.label} ${p.label.toLowerCase()} exist`
  return null
}

/** A stored value read back: one that is missing or the wrong shape (stored before the property existed) reads as empty. */
export function storedValue(p: LiveProp, v: unknown): LiveValue {
  if (v === undefined) return emptyValue(p)
  if (p.type === 'tokens') return { ...emptyTokens(p), ...(v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, number> : {}) }
  if (Array.isArray(v)) return [...v] as string[]
  return v as LiveValue
}
