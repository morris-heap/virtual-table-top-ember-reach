// Saved data under today's names. A GameSet says what changed in data/gamesets/<id>/migrations.json (through
// data/gamesets/shipped.json, VTTER-252): the names and catalogue text a saved character, foe or map may still hold, and what
// each reads as now. This applies it wherever one is read or saved: parseSheet (API writes, and saves from a tab that
// still runs the old app), the DynamoDB store and the app's repositories. Nothing rewrites the table in bulk, and this
// file names no game.
//
// Only values that came from a GameSet's own catalogue are changed, and only on an exact match, so it is safe to run
// twice and never rewrites what a player typed.
import shipped from '../../data/gamesets/shipped.json'
import mapData from '../../data/map.json'

/** Old text → today's. */
type Renames = Record<string, string>

/** One change to a saved sheet's `field`: a text, a list of texts, or one `column` of a list of rows. */
export interface SheetStep {
  field: string
  /** The column of each row to change, when the field is a list of rows. */
  column?: string
  /** Only the rows that say this. */
  where?: Renames
  /** Change each line of a text on its own. */
  lines?: boolean
  /** Only a character whose fields say this, after the steps before it. */
  when?: Renames
  values: Renames
}

export interface Migrations {
  /** Today's rules version: a character saved under an older one reads as this. */
  rulesVersion?: string
  /** Run in order. */
  sheet?: SheetStep[]
  /** Per old foe: its new name, each old line's new one (null drops it), and its old text fields' new ones, by field. */
  foes?: Record<string, { name: string; lines: Record<string, string | null>; texts?: Record<string, Renames> }>
  /** Lines translated on any foe, whatever its name. */
  anyFoe?: Renames
  /** Text fields translated on any foe, by field, after its own block's: exact matches only (VTTER-219). */
  anyFoeTexts?: Record<string, Renames>
  /** The Attributes a foe or NPC may have been saved without: each missing one is 0 (VTTER-180). */
  foeAttributes?: string[]
}

const MIGRATIONS = new Map<string, Migrations>()

/** Adds a GameSet's migrations, and returns the way to take them out again. Tests add their own. */
export function registerMigrations(id: string, migrations: Migrations): () => void {
  MIGRATIONS.set(id, migrations)
  return () => { MIGRATIONS.delete(id) }
}

for (const [id, entry] of Object.entries(shipped.gameSets) as [string, { migrations?: unknown }][]) {
  if (entry.migrations) registerMigrations(id, entry.migrations as Migrations)
}

/** What a GameSet renamed. Anything saved before it recorded a GameSet is the default one's; one with no file has none. */
const migrationsOf = (gameSet: unknown): Migrations => MIGRATIONS.get(String(gameSet ?? mapData.defaultGameSet)) ?? {}

/** Own keys only: a player may call a foe "constructor". */
const lookup = <V>(values: Record<string, V> | undefined, key: string): V | undefined =>
  values && Object.hasOwn(values, key) ? values[key] : undefined

const isEntry = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)
const says = (entry: Record<string, unknown>, want: Renames = {}) => Object.entries(want).every(([k, v]) => entry[k] === v)

/** Rules versions are "major.minor" numbers, so compare the numbers: as text, "0.9" would come after "0.29". */
export function olderRules(version: string, than: string): boolean {
  const [a, b] = [version, than].map(v => v.split('.').map(Number))
  if ([...a, ...b].some(Number.isNaN)) return false
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) < (b[i] ?? 0)
  }
  return false
}

function applyStep(step: SheetStep, value: unknown): unknown {
  const renamed = (v: unknown) => (typeof v === 'string' ? lookup(step.values, v) ?? v : v)
  const { column } = step
  if (typeof value === 'string') return step.lines ? value.split('\n').map(renamed).join('\n') : renamed(value)
  if (!Array.isArray(value)) return value
  if (column === undefined) return value.map(renamed)
  return value.map(row => (isEntry(row) && column in row && says(row, step.where) ? { ...row, [column]: renamed(row[column]) } : row))
}

/** An attack made from an entry of this field goes by its name (VTTER-357), so it follows the entry's new one. */
function followRename(out: Record<string, unknown>, step: SheetStep): void {
  for (const [field, value] of Object.entries(out)) {
    if (!Array.isArray(value) || !value.some(row => isEntry(row) && isEntry(row.from) && row.from.source === step.field)) continue
    out[field] = value.map(row => {
      if (!isEntry(row) || !isEntry(row.from) || row.from.source !== step.field) return row
      return { ...row, from: { ...row.from, id: lookup(step.values, String(row.from.id)) ?? row.from.id } }
    })
  }
}

/**
 * A character, or part of one (a list summary holds only a few fields), under its GameSet's names of today. Fields that
 * aren't there stay that way.
 */
export function migrateSheet<T extends object>(character: T, gameSet?: string): T {
  const { sheet = [], rulesVersion } = migrationsOf(gameSet)
  const out = { ...character } as Record<string, unknown>
  for (const step of sheet) {
    if (out[step.field] === undefined || !says(out, step.when)) continue
    out[step.field] = applyStep(step, out[step.field])
    if (step.column === 'name') followRename(out, step)
  }
  if (rulesVersion && typeof out.rulesVersion === 'string' && olderRules(out.rulesVersion, rulesVersion)) out.rulesVersion = rulesVersion
  return out as T
}

/** Today's name for a foe saved under one its GameSet retired; any other name, as it is. */
export function renamedFoe(name: string, gameSet?: unknown): string {
  return lookup(migrationsOf(gameSet).foes, name)?.name ?? name
}

/**
 * One saved foe stat block: its name if it is still an old one, and every line and text field while they still
 * equal our old text. A line the new block no longer has is dropped.
 */
export function migrateFoe<T extends object>(foe: T, gameSet?: unknown): T {
  const { foes, anyFoe, anyFoeTexts } = migrationsOf(gameSet)
  const out = { ...foe } as Record<string, unknown>
  const entry = typeof out.name === 'string' ? lookup(foes, out.name) : undefined
  const line = (text: unknown) => {
    if (typeof text !== 'string') return text
    const own = lookup(entry?.lines, text)
    return own !== undefined ? own : lookup(anyFoe, text) ?? text
  }
  for (const [field, value] of Object.entries(out)) {
    // A stat block's lists are its GameSet's line fields.
    if (Array.isArray(value)) out[field] = value.map(line).filter(t => t !== null)
  }
  if (entry) out.name = entry.name
  for (const [field, values] of Object.entries(entry?.texts ?? {})) {
    const text = out[field]
    if (typeof text === 'string') out[field] = lookup(values, text) ?? text
  }
  for (const [field, values] of Object.entries(anyFoeTexts ?? {})) {
    const text = out[field]
    if (typeof text === 'string') out[field] = lookup(values, text) ?? text
  }
  return out as T
}

/**
 * A foe or NPC saved before it had Attributes (VTTER-180): each missing Attribute is 0. Values that are there stay as
 * they are.
 */
export function withAttributes<T extends object>(entry: T, gameSet?: unknown): T {
  const keys = (migrationsOf(gameSet).foeAttributes ?? []).map(a => a.toLowerCase())
  const saved = (entry as { attributes?: unknown }).attributes
  const have = isEntry(saved) ? saved : {}
  if (keys.every(a => typeof have[a] === 'number')) return entry
  return { ...entry, attributes: Object.fromEntries(keys.map(a => [a, typeof have[a] === 'number' ? have[a] : 0])) }
}

/**
 * An adventure, or a summary of one: its foes under its GameSet's names of today, and every foe and NPC with its
 * Attributes. Fields that aren't there stay that way. One that names no GameSet is the default one's (VTTER-248).
 */
export function migrateAdventure<T extends object>(adventure: T): T {
  const { enemies, npcs, scenes, gameSet } = adventure as { enemies?: unknown; npcs?: unknown; scenes?: unknown; gameSet?: unknown }
  const out = { ...adventure } as Record<string, unknown>
  if (Array.isArray(scenes)) out.scenes = scenes.map(s => (isEntry(s) ? migrateScene(s) : s))
  if (Array.isArray(enemies)) out.enemies = enemies.map(e => (isEntry(e) ? withAttributes(migrateFoe(e, gameSet), gameSet) : e))
  if (Array.isArray(npcs)) out.npcs = npcs.map(n => (isEntry(n) ? withAttributes(n, gameSet) : n))
  return out as T
}

/**
 * A scene saved before VTTER-222 had one `text` field. It becomes the GM notes, never the read-aloud text, so nothing
 * written for the GM alone is ever shown to players. Missing lists and the stage item read as empty. Safe to run twice:
 * a scene that already has `gmNotes` keeps it, and `text` is dropped either way.
 */
export function migrateScene<T extends object>(scene: T): T {
  const s = scene as Record<string, unknown>
  const { text, ...rest } = s
  const out: Record<string, unknown> = { ...rest }
  if (typeof out.gmNotes !== 'string') out.gmNotes = typeof text === 'string' ? text : ''
  if (typeof out.readAloud !== 'string') out.readAloud = ''
  for (const key of ['checks', 'rewards', 'enemies', 'npcs']) if (!Array.isArray(out[key])) out[key] = []
  if (!out.stage || typeof out.stage !== 'object') out.stage = { kind: 'none' }
  return out as T
}

/** A map object: an Entity's foe reference under its GameSet's name of today. Anything else, as it is. */
export function migrateFoeRef<T extends object>(object: T, gameSet?: unknown): T {
  const { ref } = object as { ref?: { foe?: unknown } }
  const foe = ref?.foe
  if (typeof foe !== 'string' || renamedFoe(foe, gameSet) === foe) return object
  return { ...object, ref: { ...ref, foe: renamedFoe(foe, gameSet) } }
}
