/**
 * Finds a game's areas from its own data, so nothing is assumed about what a game has. An area is a list of things in a
 * game's JSON: a list of objects or of names, or an object whose values are all objects of a like shape. A game with no
 * spells has no such list, so it has no spell area. It reads data only. It can build each area's table, but it can't
 * write or rate a rule.
 */
import type { CoverageFile, Item } from './coverage.ts'

/** Which files make up a game, and which lists in them aren't rules. Kept in `games/<id>.json`. */
export interface Game {
  sourceId: string
  /** JSON files, from the importer's folder. */
  files: string[]
  /** Areas to leave out, by id. An id also leaves out what is inside it. */
  ignore?: { area: string; why: string }[]
}

export interface Entry {
  name: string
  /** The entry as the data holds it. A list of names has none. */
  fields?: Record<string, unknown>
}

export interface Area {
  /** The file's name, then the path to the list. `*` stands for each entry of the list above. */
  id: string
  entries: Entry[]
  /** Other lists with the same names, folded into this one. */
  also?: string[]
}

type Obj = Record<string, unknown>
const isObject = (value: unknown): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value)
/** An entry's name, or its first text, or its place in the list. */
const label = (value: Obj, index: number) =>
  String([value.name, value.id, value.label, ...Object.values(value)].find((v) => typeof v === 'string' && v) ?? index + 1)

/** An object used as a list: two or more values, all objects, with a field that at least half of them have. */
function keyed(value: Obj): [string, Obj][] | undefined {
  const list = Object.entries(value).filter(([key]) => !key.startsWith('$'))
  if (list.length < 2 || !list.every(([, v]) => isObject(v))) return undefined
  const fields = list.flatMap(([, v]) => Object.keys(v as Obj))
  const shared = fields.some((field) => fields.filter((f) => f === field).length * 2 >= list.length)
  return shared ? (list as [string, Obj][]) : undefined
}

/** `docs` pairs a short file name with its parsed JSON. */
export function findAreas(docs: { name: string; data: unknown }[]): Area[] {
  const areas = new Map<string, Map<string, Entry>>()
  const record = (id: string, entry: Entry) => {
    const own = areas.get(id) ?? areas.set(id, new Map()).get(id)!
    const old = own.get(entry.name)
    own.set(entry.name, old ? { name: entry.name, fields: { ...old.fields, ...entry.fields } } : entry)
  }

  // Inside an entry, a list of names only points at things listed elsewhere, so only lists of objects are areas there.
  const walk = (value: unknown, path: string, inEntry: boolean) => {
    if (Array.isArray(value)) {
      if (value.length && value.every(isObject)) {
        value.forEach((fields, index) => {
          record(path, { name: label(fields, index), fields })
          walk(fields, `${path}.*`, true)
        })
      } else if (!inEntry && value.length > 1 && value.every((v) => typeof v === 'string')) {
        for (const name of value as string[]) record(path, { name })
      }
      return
    }
    if (!isObject(value)) return
    // An entry's own fields are walked one by one. It isn't read as a list itself.
    const list = path.endsWith('.*') ? undefined : keyed(value)
    if (list) {
      for (const [name, fields] of list) {
        record(path, { name, fields })
        walk(fields, `${path}.*`, true)
      }
      return
    }
    for (const [key, child] of Object.entries(value)) {
      if (!key.startsWith('$')) walk(child, `${path}.${key}`, inEntry)
    }
  }

  for (const { name, data } of docs) {
    // A file is a holder of lists, never a list of them.
    if (!isObject(data)) walk(data, name, false)
    else for (const [key, child] of Object.entries(data)) if (!key.startsWith('$')) walk(child, `${name}.${key}`, false)
  }
  return [...areas].map(([id, entries]) => ({ id, entries: [...entries.values()] }))
}

/** Folds together lists that name the same things, keeping the one that says most about them. */
export function fold(areas: Area[]): Area[] {
  const weight = (area: Area) => area.entries.reduce((n, e) => n + Object.keys(e.fields ?? {}).length, 0)
  const groups = new Map<string, Area[]>()
  for (const area of areas) {
    const key = JSON.stringify(area.entries.map((e) => slug(e.name)).sort())
    groups.set(key, [...(groups.get(key) ?? []), area])
  }
  return [...groups.values()].map((group) => {
    const [best, ...rest] = [...group].sort((a, b) => weight(b) - weight(a))
    return rest.length ? { ...best!, also: rest.map((a) => a.id) } : best!
  })
}

const within = (id: string, outer: string) => id === outer || id.startsWith(`${outer}.`)

/** The areas to cover, and the ignore lines that no longer match anything. Ignore before folding. */
export function applyIgnore(areas: Area[], ignore: NonNullable<Game['ignore']> = []) {
  return {
    areas: areas.filter((area) => !ignore.some((line) => within(area.id, line.area))),
    stale: ignore.filter((line) => !areas.some((area) => within(area.id, line.area))).map((line) => line.area),
  }
}

export const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

export interface Found {
  area: string
  entries: number
  /** Entries that are a row of some table, or have a rule of their own. */
  held: number
  /** Entries with an effect, a condition or a rated item named after them. */
  ruled: number
  missing: string[]
}

/** How much of each area the coverage files hold. An entry is matched by its name or its `id`. */
export function areaCoverage(areas: Area[], files: CoverageFile[]): Found[] {
  const items = files.flatMap((file) => file.items)
  const keys = (key: string) => items.flatMap((item) => Object.keys((item.rule?.[key] ?? {}) as object)).map(slug)
  const rows = new Set(items.flatMap((item) => Object.values((item.rule?.tables ?? {}) as Record<string, { rows: object }>))
    .flatMap((table) => Object.keys(table.rows)).map(slug))
  const rules = new Set([
    ...items.filter((item) => item.status === 'rated').map((item) => item.id),
    ...keys('effects'), ...keys('conditions'), ...keys('formulas'),
  ])
  // A bare number names nothing: any numbered table would match it.
  const among = (set: Set<string>, entry: Entry) => [entry.name, entry.fields?.id]
    .some((name) => typeof name === 'string' && !/^\d+$/.test(name) && set.has(slug(name)))
  return areas.map((area) => {
    const ruled = area.entries.filter((entry) => among(rules, entry))
    const missing = area.entries.filter((entry) => !among(rows, entry) && !among(rules, entry)).map((entry) => entry.name)
    const entries = area.entries.length
    return { area: area.id, entries, held: entries - missing.length, ruled: ruled.length, missing }
  })
}

/** A table for each area, filled from the data, ready for rules to be written and rated. */
export function draft(areas: Area[]): CoverageFile {
  const items: Item[] = areas.map((area) => {
    const id = slug(area.id.replace(/\*/g, 'each'))
    const rows = Object.fromEntries(area.entries.map((entry) => [entry.name, entry.fields ?? { name: entry.name }]))
    return {
      id, source: area.id, title: area.id, status: 'drafted', rule: { tables: { [id]: { rows } } },
    }
  })
  return { area: 'draft', items }
}

export function areaReport(found: Found[]): string {
  const lines = ['| Area | Entries | In a table or rule | With own rule |', '|---|---|---|---|']
  for (const f of found) lines.push(`| ${f.area} | ${f.entries} | ${f.held} | ${f.ruled} |`)
  return lines.join('\n') + '\n'
}
