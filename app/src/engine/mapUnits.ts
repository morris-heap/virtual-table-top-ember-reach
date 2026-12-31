// A map's unit and scale (VTTER-273): what a width, a depth or a height on it is written in, and how much of that one hex
// covers. The units, and what a map starts with, are the GameSet's (`units` in its map.json). It imports nothing, so the app,
// the API and the importer's check read them the same way. Nothing here changes a rule: moves and ranges count hexes until
// the grid is only an overlay (VTTER-327).

export interface MapUnit {
  id: string
  /** In words, for one and for more: "foot", "feet". */
  one: string
  label: string
  /** How many of the GameSet's first unit one of these is. The first is 1. */
  size: number
  /** How much of it one hex covers on a map that starts in it, and the most it may. */
  start: number
  max: number
}

/** What a map stores. `scale` is how much of the unit lies between the middles of two neighbouring hexes. */
export interface MapScale { unit: string; scale: number }

const ID = /^[a-z0-9][a-z0-9-]{0,39}$/
const FIELDS = ['id', 'one', 'label', 'size', 'start', 'max']
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * What is wrong with a GameSet's `units`, in words. `measure` is what its rules write distances in: the first unit is what a
 * map with no unit of its own is read in, so the two must say the same.
 */
export function unitProblems(raw: unknown, measure?: { unit?: unknown; hex?: unknown }): string[] {
  if (!Array.isArray(raw) || !raw.length) return ['must be a list with at least one unit']
  const out: string[] = []
  const seen = new Set<unknown>()
  raw.forEach((u, i) => {
    if (!isObject(u) || typeof u.id !== 'string' || !ID.test(u.id) || seen.has(u.id)) return out.push('needs a different id on each unit')
    seen.add(u.id)
    for (const key of Object.keys(u)) if (!FIELDS.includes(key)) out.push(`${u.id}: unknown key "${key}"`)
    for (const key of ['one', 'label'] as const) if (typeof u[key] !== 'string' || !u[key]) out.push(`${u.id}: ${key} must be a word`)
    for (const key of ['size', 'start', 'max'] as const) if (!Number.isInteger(u[key]) || (u[key] as number) < 1) out.push(`${u.id}: ${key} must be a whole number, 1 or more`)
    if ((u.start as number) > (u.max as number)) out.push(`${u.id}: start is more than max`)
    if (i === 0 && u.size !== 1) out.push(`${u.id}: the first unit has the size 1, and the others are counted in it`)
  })
  const [first] = raw as Record<string, unknown>[]
  if (measure && isObject(first) && (first.id !== measure.unit || first.start !== measure.hex)) out.push('the first unit and its start must match pieces.measure')
  return out
}

/** Nine digits are kept, and one a hair from a short number is that number, so a value turned into another unit and back is what it was. */
const tidy = (n: number) => {
  const short = Number(n.toPrecision(5))
  return Math.abs(n - short) <= Math.abs(n) * 1e-7 ? short : Number(n.toPrecision(9))
}

export const convert = (n: number, from: MapUnit, to: MapUnit): number => (from.id === to.id ? n : tidy((n * from.size) / to.size))

const unitById = (units: readonly MapUnit[] | undefined, id: unknown) => units?.find(u => u.id === id)

/** The unit and scale a map starts with, or none in a GameSet with no units. */
export const startScale = (units: readonly MapUnit[] | undefined, id = units?.[0]?.id): Partial<MapScale> => {
  const unit = unitById(units, id)
  return unit ? { unit: unit.id, scale: unit.start } : {}
}

/** A map's scale, with its GameSet's own for a map saved before maps had one. */
export const withScale = <M extends Partial<MapScale>>(units: readonly MapUnit[] | undefined, map: M): M =>
  (map.unit === undefined || map.scale === undefined ? { ...map, ...startScale(units) } : map)

/** The unit a map is in: its own, or the GameSet's first. Undefined in a GameSet with no units. */
export const unitOf = (units: readonly MapUnit[] | undefined, map: Partial<MapScale>): MapUnit | undefined => unitById(units, map.unit) ?? units?.[0]

/** What is wrong with a map's unit and scale, or null. */
export function scaleProblem(units: readonly MapUnit[] | undefined, map: { unit?: unknown; scale?: unknown }): string | null {
  if (map.unit === undefined && map.scale === undefined) return null
  if (!units?.length) return 'maps of this game have no unit or scale'
  const unit = unitById(units, map.unit)
  if (!unit) return `unit must be one of: ${units.map(u => u.id).join(', ')}`
  if (!Number.isInteger(map.scale) || (map.scale as number) < 1 || (map.scale as number) > unit.max) return `scale must be a whole number of ${unit.label} from 1 to ${unit.max}`
  return null
}

/** An amount in words: "5 feet", "1 mile". */
const amount = (n: number, unit: MapUnit) => `${n} ${n === 1 ? unit.one : unit.label}`

/** The scale in words, "1 hex = 5 feet", or null in a GameSet with no units. */
export function scaleText(units: readonly MapUnit[] | undefined, map: Partial<MapScale>): string | null {
  const unit = unitOf(units, map)
  return unit ? `1 hex = ${amount(withScale(units, map).scale ?? unit.start, unit)}` : null
}

/**
 * What a hex counts as in a fight, where this map's scale isn't the one the GameSet's distances are for: "5 feet". Null where it is,
 * or where the GameSet has no distances.
 */
export function countsAs(units: readonly MapUnit[] | undefined, measured: boolean, map: Partial<MapScale>): string | null {
  const unit = unitOf(units, map)
  const first = units?.[0]
  if (!measured || !unit || !first) return null
  return (withScale(units, map).scale ?? unit.start) * unit.size === first.start ? null : amount(first.start, first)
}

/** A number written in the map's unit (`measured`), with its bounds written in the GameSet's first one. */
export interface Measured { type: string; measured?: boolean; min?: number; max?: number; fields?: Record<string, Measured> }

/** The least and most a measured value may be on this map. */
export function boundsOn(units: readonly MapUnit[] | undefined, spec: Measured, map: Partial<MapScale>): { min: number; max: number } {
  const [first] = units ?? []
  const unit = unitOf(units, map)
  const here = (n: number) => (first && unit ? convert(n, first, unit) : n)
  return { min: here(spec.min ?? 0), max: here(spec.max ?? 1000) }
}

/** A property's value in another unit: the thing keeps its size, so its number changes. Whatever isn't measured stays. */
export function valueIn<V>(spec: Measured | undefined, value: V, from: MapUnit, to: MapUnit): V {
  if (spec?.type === 'number' && spec.measured && typeof value === 'number') return convert(value, from, to) as V
  if (spec?.type === 'object' && isObject(value)) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, valueIn(spec.fields?.[k], v, from, to)])) as V
  return value
}
