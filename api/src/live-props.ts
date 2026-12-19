// Live properties (VTTER-229; GameSet alignment, 2026-12-18): what a hero's live state in a Game, and the table's own
// state, are made of. Each GameSet lists its properties in data/gamesets/<id>/hero.json; this file reads that list and
// knows only a small fixed set of property types, so it names no game's stats (api/test/live-agnostic.test.ts checks).
// Pure. Shared by the API and the app, so both read the same list the same way.
import character from '../../data/character.json'
import core from '../../data/core.json'
import creation from '../../data/creation.json'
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

/** How the end of an adventure writes a value to the hero record (field = the property id). */
export type WriteBackMode = 'list' | 'ladder' | 'left-play'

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
  start?: 'max' | 'sheet' | 'perPlayer'
  perPlayer: number
  writeBack?: WriteBackMode
  colours: { id: string; label: string; worth: number }[]
  apart?: { id: string; label: string; tableTotal: number }
  worthLabel?: string
}

export interface LiveDefinition { gameSet: string; hero: LiveProp[]; table: LiveProp[] }

/** Names an entry keeps for itself, so no property may take them. */
export const RESERVED = ['memberId', 'start', 'values']

const DATA: Record<string, unknown> = {
  'core.json': core, 'character.json': character, 'creation.json': creation, 'game.json': gameData,
}

/** A value written "file.json#a.b" is read from /data; anything else is itself. */
export function fromData(v: unknown): unknown {
  if (typeof v !== 'string' || !/^[a-z]+\.json#/.test(v)) return v
  const [file, path] = v.split('#')
  let at: unknown = DATA[file]
  if (at === undefined) throw new Error(`No data file ${file}`)
  for (const key of path.split('.')) {
    if (!at || typeof at !== 'object' || !(key in at)) throw new Error(`${v} doesn't point at a value`)
    at = (at as Record<string, unknown>)[key]
  }
  return at
}

const title = (id: string) => id[0].toUpperCase() + id.slice(1).replace(/-/g, ' ')

interface RawProp {
  id: string; label: string; type: string; max?: string; limit?: unknown; length?: unknown; options?: unknown; blank?: boolean
  start?: string; perPlayer?: unknown; writeBack?: string; colours?: unknown; apart?: { id: string; label: string; tableTotal: unknown }
  worthLabel?: string
}
interface RawHeroFile { leftPlay: { causes: { id: string; label: string }[] }; live: { properties: RawProp[] }; table: { properties: RawProp[] } }

function readProp(raw: RawProp, file: RawHeroFile, where: string): LiveProp {
  const at = `${where} ${raw.id}`
  if (!/^[a-zA-Z][a-zA-Z0-9]*$/.test(raw.id) || RESERVED.includes(raw.id)) throw new Error(`${at}: bad id`)
  if (!(PROP_TYPES as string[]).includes(raw.type)) throw new Error(`${at}: unknown type ${raw.type}`)
  const type = raw.type as PropType
  let options: { id: string; label: string }[] = []
  if (raw.options === 'leftPlay') options = file.leftPlay.causes.map(c => ({ id: c.id, label: c.label }))
  else if (raw.options !== undefined) {
    const list = fromData(raw.options)
    if (!Array.isArray(list) || !list.every(x => typeof x === 'string')) throw new Error(`${at}: options must be a list of names`)
    options = (list as string[]).map(id => ({ id, label: title(id) }))
  }
  if (['list', 'set', 'ladder', 'choice'].includes(type) && !options.length) throw new Error(`${at}: needs options`)
  const num = (v: unknown, fallback: number, name: string) => {
    const n = v === undefined ? fallback : fromData(v)
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 0) throw new Error(`${at}: ${name} must be a whole number`)
    return n
  }
  const colours = type === 'tokens'
    ? (fromData(raw.colours) as { id: string; worth: number }[]).map(c => ({ id: c.id, label: title(c.id), worth: c.worth }))
    : []
  if (type === 'tokens' && !colours.length) throw new Error(`${at}: needs colours`)
  if (raw.writeBack && !['list', 'ladder', 'left-play'].includes(raw.writeBack)) throw new Error(`${at}: unknown writeBack ${raw.writeBack}`)
  if (raw.writeBack === 'list' && type !== 'list') throw new Error(`${at}: a list write-back needs a list`)
  if (raw.writeBack === 'ladder' && type !== 'ladder') throw new Error(`${at}: a ladder write-back needs a ladder`)
  if (raw.writeBack === 'left-play' && raw.options !== 'leftPlay') throw new Error(`${at}: a left-play write-back takes the left-play causes`)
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
    apart: raw.apart ? { id: raw.apart.id, label: raw.apart.label, tableTotal: num(raw.apart.tableTotal, 0, 'apart.tableTotal') } : undefined,
    worthLabel: raw.worthLabel,
  }
}

/** Reads a GameSet's hero file. Throws on anything shared code couldn't handle, so a bad file fails its tests. */
export function readLiveDefinition(gameSet: string, file: RawHeroFile): LiveDefinition {
  const hero = file.live.properties.map(p => readProp(p, file, `${gameSet} hero property`))
  const table = file.table.properties.map(p => readProp(p, file, `${gameSet} table property`))
  for (const list of [hero, table]) {
    const ids = list.map(p => p.id)
    if (new Set(ids).size !== ids.length) throw new Error(`${gameSet}: a property id is listed twice`)
  }
  return { gameSet, hero, table }
}

/** Every shipped GameSet whose hero.json lists live properties (through data/gamesets/shipped.json). */
const DEFINITIONS = new Map<string, LiveDefinition>(
  Object.entries(shipped.gameSets as Record<string, { hero?: Partial<RawHeroFile> }>)
    .filter(([, g]) => g.hero?.live)
    .map(([id, g]) => [id, readLiveDefinition(id, g.hero as RawHeroFile)]),
)

/** The GameSet a Game or hero without one belongs to. */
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

/** The value a hero comes into the Game with: its maximum, the sheet's own, or empty. */
export function startValue(p: LiveProp, sheet: Record<string, unknown>, maxima: Record<string, number | null>): LiveValue {
  const own = sheet[p.id]
  if (p.start === 'max') return maxOf(p, maxima) ?? (typeof own === 'number' ? own : emptyValue(p))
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
 * total are checked by `checkValue`, which knows the hero. `fail` is the caller's way to report a bad request.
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
 * Checks a value against the hero's sheet maximum and, for tokens held apart, the rest of the table. Returns the
 * reason it doesn't fit, or null. `apartElsewhere` counts what the other heroes at the table hold apart.
 */
export function checkValue(p: LiveProp, v: LiveValue, max: number | null, apartElsewhere = 0): string | null {
  if (max !== null) {
    if (p.type === 'count' && typeof v === 'number' && v > max) return `${p.label} can't be more than ${max}`
    if (p.type === 'list' && Array.isArray(v) && v.length > max) return `This hero has ${max} ${p.label} slots`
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
