// The parts of a GameSet beside its rules (VTTER-285): a published version holds them as sections, and each is edited as
// a settings file, data/gamesets/<id>/<section>.json, until its own ticket turns it into tables. `gather` reads those
// files as `npm run gameset -- publish` copies them into a version: every pointer read, every "$" note left out. Plain
// JavaScript, so the guard needs no install; the importer reads it through sections.d.mts.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/** The sections of a version. Kept the same as SECTIONS in tools/importer/src/gameset/schema.ts, which a test checks. */
export const SECTIONS = ['map', 'character', 'adventure', 'sheet', 'screen', 'roller', 'about', 'library', 'migrations', 'tokens', 'combat', 'table', 'premade', 'rulebook', 'books']
export const POINTER = /^(\.\/)?[\w.-]+\.json#[\w.]+$/

export const read = (path) => JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''))

function resolve(root, pointer, own) {
  const [file, path] = pointer.split('#')
  // "./" is a file of the same GameSet folder, so a copied GameSet points at its own.
  let value = read(file.startsWith('./') ? join(own, file) : join(root, 'data', file))
  for (const key of path.split('.')) {
    value = value?.[key]
    if (value === undefined) throw new Error(`${pointer} names nothing in ${file}`)
  }
  return value
}

/** Every pointer in a value read, at any depth, and every key that starts with "$" (a note to whoever edits it) dropped. */
function whole(root, value, own) {
  // What is pointed at may point on (a GameSet's file at /data).
  if (typeof value === 'string') return POINTER.test(value) ? whole(root, resolve(root, value, own), own) : value
  if (Array.isArray(value)) return value.map((v) => whole(root, v, own))
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).filter(([k]) => !k.startsWith('$')).map(([k, v]) => [k, whole(root, v, own)]))
  }
  return value
}

/** Every GameSet folder, by id. */
export const gameSetIds = (root) =>
  readdirSync(join(root, 'data', 'gamesets'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort()

/** A GameSet's settings files as the sections of a version. */
export function gather(root, id) {
  const own = join(root, 'data', 'gamesets', id)
  const sections = {}
  for (const name of SECTIONS) {
    const path = join(own, `${name}.json`)
    if (!existsSync(path)) continue
    const value = whole(root, read(path), own)
    if (name === 'map') {
      if (value.id !== id) throw new Error(`data/gamesets/${id}/map.json has id "${value.id}", not "${id}"`)
      delete value.id // The version says which GameSet it is.
    }
    sections[name] = value
  }
  return sections
}

/** The version the app and the API run: the newest one, leaving out retired editions while another is there. Null with none. */
export function latestVersion(root, id) {
  const dir = join(root, 'data', 'gamesets', id, 'versions')
  if (!existsSync(dir)) return null
  const numbers = (file) => file.split('.').slice(0, 3).map(Number)
  const versions = readdirSync(dir).filter((file) => /^\d+\.\d+\.\d+\.json$/.test(file))
    .sort((a, b) => numbers(b).reduce((order, n, i) => order || n - numbers(a)[i], 0)).map((file) => read(join(dir, file)))
  return versions.find((v) => v.retired !== true) ?? versions[0] ?? null
}

// Key order doesn't count: the same content is the same section.
const stable = (value) => JSON.stringify(value, (_, v) =>
  (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v))

/** The settings files that no longer say what the running version does, so what they say isn't in the app yet. */
export function unpublished(root, id) {
  const [files, version] = [gather(root, id), latestVersion(root, id) ?? {}]
  return SECTIONS.filter((name) => stable(files[name]) !== stable(version[name]))
}
