// The GameSet guard (locked rule 2026-12-18): shared code names no game. A game's rules, stats, names and numbers live
// in its GameSet (data/gamesets/<id>/), so another GameSet works with no code change. This finds, in shared code, the
// words and map ids each GameSet lists about itself (glossary.json, character.json, map.json) and any import of a /data file that holds one game's
// rules. Code written before the rule is listed in allow.json with a ticket; new code can't add to it.
//
// No dependencies, so the API's and the app's tests, the Claude hook and CI all use this one file.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = fileURLToPath(new URL('../../', import.meta.url))

/** Shared code: what every GameSet runs. Paths are relative to the repo root, with forward slashes. */
export const SCOPE = ['api/src/', 'app/src/', 'tools/importer/src/']

/**
 * Not shared code: tests and fixtures, and the one folder per game the rules allow (the Fissionbreak slice glue,
 * CLAUDE.md). A new exemption needs the user's approval, like any change to the locked rule.
 */
export const EXEMPT = [
  /\.test\.tsx?$/,
  /(^|\/)test-setup\.ts$/,
  /(^|\/)(test|tests|__tests__|fixtures?)\//,
  /^app\/src\/slice\//,
]

const CODE = /\.(ts|tsx|mts|cts|js|mjs|cjs|jsx)$/

const read = (path) => JSON.parse(readFileSync(path, 'utf8'))

/** Follow a "file.json#a.b" pointer into /data. A list of objects gives their `id`s and `name`s; an object its keys. */
function names(root, pointer) {
  const [file, path = ''] = pointer.split('#')
  let value = read(join(root, 'data', file))
  for (const key of path.split('.').filter(Boolean)) value = value?.[key]
  if (Array.isArray(value)) return value.flatMap((v) => (typeof v === 'string' ? [v] : [v?.id, v?.name, v?.label].filter(Boolean)))
  if (value && typeof value === 'object') return Object.keys(value)
  return []
}

/** The ids (an `id`, or a map property's `name`) of the rows a "file.json#path" pointer names, without their labels. */
function idsAt(root, pointer) {
  const [file, path = ''] = pointer.split('#')
  let value = read(join(root, 'data', file))
  for (const key of path.split('.').filter(Boolean)) value = value?.[key]
  return Array.isArray(value) ? value.map((v) => v?.id ?? v?.name).filter(Boolean) : []
}

/** What each GameSet says about itself: its words, its ids, and the /data files that hold its rules. */
export function gameSets(root = ROOT) {
  const dir = join(root, 'data', 'gamesets')
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort()
    .map((id) => {
      const glossaryPath = join(dir, id, 'glossary.json')
      const glossary = existsSync(glossaryPath) ? read(glossaryPath) : { terms: [], namesFrom: [], common: [], data: [] }
      const characterPath = join(dir, id, 'character.json')
      const character = existsSync(characterPath) ? read(characterPath) : {}
      const props = [...(character.live?.properties ?? []), ...(character.table?.properties ?? [])]
      const common = new Set((glossary.common ?? []).map((w) => w.toLowerCase()))
      const words = [
        ...(glossary.terms ?? []),
        ...(glossary.namesFrom ?? []).flatMap((p) => names(root, p)),
        ...props.flatMap((p) => [p.id, p.label, p.worthLabel, p.apart?.id, p.apart?.label]),
      ].filter((w) => typeof w === 'string' && w && !common.has(w.toLowerCase()))
      const ids = (glossary.idsFrom ?? []).flatMap((p) => idsAt(root, p)).filter((w) => !common.has(w.toLowerCase()))
      return { id, words: [...new Set(words)], ids: [...new Set(ids)], data: glossary.data ?? [] }
    })
}

/** Every game word, each with the GameSet that owns it. */
export function gameWords(root = ROOT) {
  const out = new Map()
  for (const g of gameSets(root)) for (const w of g.words) if (!out.has(w.toLowerCase())) out.set(w.toLowerCase(), { word: w, gameSet: g.id })
  return [...out.values()]
}

/**
 * Every GameSet's ids, such as its map types and properties (VTTER-141). Many are ordinary English ("wall", "gate"), so
 * they count only where code names one: as a whole quoted string or after a dot (`idsIn`). One GameSet's `common` ids
 * are skipped for all of them.
 */
export function gameIds(root = ROOT) {
  const sets = gameSets(root)
  const common = new Set(glossaries(root).flatMap((g) => (g.common ?? []).map((w) => w.toLowerCase())))
  return [...new Set(sets.flatMap((g) => g.ids))].filter((id) => !common.has(id.toLowerCase()))
}

const glossaries = (root) => {
  const dir = join(root, 'data', 'gamesets')
  return readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory())
    .map((d) => join(dir, d.name, 'glossary.json')).filter((p) => existsSync(p)).map((p) => read(p))
}

/**
 * An id that means something else in a few files: id → those files (`commonIn` in a glossary). A dice tray has walls, and
 * an adventure's cast is foes and NPCs in every game. Everywhere else the id still counts.
 */
export function commonIn(root = ROOT) {
  const out = new Map()
  for (const g of glossaries(root)) for (const [id, files] of Object.entries(g.commonIn ?? {})) out.set(id, [...(out.get(id) ?? []), ...files])
  return out
}

/** Comments may explain a game; code may not name one. */
export const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1')

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The game words a piece of code names: whole words, any case, comments aside. */
export function wordsIn(src, words = gameWords().map((w) => w.word)) {
  const code = stripComments(src)
  return words.filter((w) => new RegExp(`(?<![\\w$])${escape(w)}(?![\\w$])`, 'i').test(code))
}

/** The ids a piece of code names: `'wall'` or `props.wall`, never `wall` on its own or inside a longer text. */
export function idsIn(src, ids = gameIds()) {
  const code = stripComments(src)
  return ids.filter((id) => new RegExp(`(['"\`])${escape(id)}\\1|\\.${escape(id)}(?![\\w$-])`).test(code))
}

/** The /data files of one game that a piece of code imports or reads. */
export function dataIn(src, files = gameSets().flatMap((g) => g.data)) {
  const code = stripComments(src)
  return files.filter((f) => new RegExp(`data/${escape(f)}(?![\\w.-])`).test(code))
}

const slash = (p) => p.split(sep).join('/')

/** Is this repo-relative path shared code the guard checks? */
export function inScope(rel) {
  const p = slash(rel)
  return CODE.test(p) && SCOPE.some((s) => p.startsWith(s)) && !EXEMPT.some((e) => e.test(p))
}

function walk(root, dir, out) {
  if (!existsSync(join(root, dir))) return out
  for (const name of readdirSync(join(root, dir))) {
    if (name === 'node_modules' || name === 'dist' || name.startsWith('.')) continue
    const rel = `${dir}${name}`
    if (statSync(join(root, rel)).isDirectory()) walk(root, `${rel}/`, out)
    else if (inScope(rel)) out.push(rel)
  }
  return out
}

/** Every shared code file, repo-relative. */
export const scopeFiles = (root = ROOT) => SCOPE.flatMap((s) => walk(root, s, [])).sort()

export const ALLOW_PATH = fileURLToPath(new URL('./allow.json', import.meta.url))

/** Code from before the rule: file → { ticket, words, data }. */
export const readAllow = (path = ALLOW_PATH) => read(path).files ?? {}

/** What one file holds that the allow-list doesn't cover. */
export function offences(rel, src, allow = readAllow(), words, files, ids, elsewhere = commonIn()) {
  const entry = allow[slash(rel)] ?? { words: [], data: [] }
  const okWords = new Set((entry.words ?? []).map((w) => w.toLowerCase()))
  const okData = new Set(entry.data ?? [])
  return {
    words: [...new Set([...wordsIn(src, words), ...idsIn(src, ids).filter((id) => !elsewhere.get(id)?.includes(slash(rel)))])].filter((w) => !okWords.has(w.toLowerCase())),
    data: dataIn(src, files).filter((f) => !okData.has(f)),
  }
}

/**
 * The whole check. `offences` are new game words or game data in shared code; `stale` are allow-list entries the code
 * no longer needs (remove them, so the list only shrinks); `bad` are entries with no ticket or for files out of scope.
 */
export function check(root = ROOT, allow = readAllow()) {
  const words = gameWords(root).map((w) => w.word)
  const ids = gameIds(root)
  const elsewhere = commonIn(root)
  const files = gameSets(root).flatMap((g) => g.data)
  const result = { offences: [], stale: [], bad: [] }
  const seen = new Set()
  for (const rel of scopeFiles(root)) {
    seen.add(rel)
    const src = readFileSync(join(root, rel), 'utf8')
    const o = offences(rel, src, allow, words, files, ids, elsewhere)
    if (o.words.length || o.data.length) result.offences.push({ file: rel, ...o })
    const entry = allow[rel]
    if (entry) {
      const found = new Set([...wordsIn(src, words), ...idsIn(src, ids)].map((w) => w.toLowerCase()))
      const foundData = new Set(dataIn(src, files))
      const staleWords = (entry.words ?? []).filter((w) => !found.has(w.toLowerCase()))
      const staleData = (entry.data ?? []).filter((f) => !foundData.has(f))
      if (staleWords.length || staleData.length) result.stale.push({ file: rel, words: staleWords, data: staleData })
    }
  }
  for (const [file, entry] of Object.entries(allow)) {
    if (!seen.has(file)) result.stale.push({ file, words: entry.words ?? [], data: entry.data ?? [], gone: true })
    if (!/^VTTER-\d+$/.test(entry.ticket ?? '')) result.bad.push({ file, why: 'needs a VTTER ticket' })
  }
  return result
}

export const relPath = (abs, root = ROOT) => slash(relative(root, abs))

export const RULE =
  'Locked rule (2026-12-18, CLAUDE.md "GameSets, not code"): shared code names no game. A game\'s rules, stats, names and ' +
  'numbers live in its GameSet (data/gamesets/<id>/), are read through it, and must work with the importer, so another ' +
  'GameSet runs with no code change. Read the value from the GameSet instead. Do not add to tools/gameset-guard/allow.json: ' +
  'it only lists code from before the rule, and only shrinks.'
