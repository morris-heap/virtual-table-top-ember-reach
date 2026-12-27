// The rules consistency checker (VTTER-39): a game's documents say the same numbers as its data, and no word the game has
// retired comes back. What to check is the GameSet's, in data/gamesets/<id>/consistency.json (README.md here has the
// format), so this file names no game and a new GameSet brings its own list. A GameSet without the file isn't checked.
//
// No dependencies, so CI runs it on every pull request without an install.

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = fileURLToPath(new URL('../../', import.meta.url))

/** The repo's files, read once each. `files` stands in for ones on disk, so a test can seed a mistake. */
export function repo(root = ROOT, files = {}) {
  const cache = new Map()
  const text = (path) => {
    if (path in files) return files[path]
    if (!cache.has(path)) cache.set(path, readFileSync(join(root, path), 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n'))
    return cache.get(path)
  }
  /** A path, or everything under a folder ("rules/"), without node_modules and built files. */
  const under = (path) => {
    if (!path.endsWith('/')) return [path]
    return readdirSync(join(root, path)).sort().flatMap((name) => {
      if (name === 'node_modules' || name === 'dist' || name.startsWith('.')) return []
      return under(statSync(join(root, path, name)).isDirectory() ? `${path}${name}/` : `${path}${name}`)
    })
  }
  return { text, under, has: (path) => path in files || existsSync(join(root, path)) }
}

const at = (value, path) => path.split('.').filter(Boolean).reduce((v, key) => v?.[key], value)

/**
 * What a pointer names: "core.json#party.min" in data/, "./tokens.json#cap.base" in the GameSet's own folder, or
 * "version:rules/x.md", the version in that document's title. A value that is itself such a pointer is followed.
 */
export function resolve(files, id, pointer) {
  if (pointer.startsWith('version:')) {
    const found = /^# .*\(v([\d.]+)/.exec(files.text(pointer.slice(8)))
    if (!found) throw new Error(`${pointer}: the title has no version`)
    return found[1]
  }
  const [file, path = ''] = pointer.split('#')
  const value = at(JSON.parse(files.text(file.startsWith('./') ? `data/gamesets/${id}/${file.slice(2)}` : `data/${file}`)), path)
  if (value === undefined) throw new Error(`${pointer} names nothing`)
  return typeof value === 'string' && /^(\.\/)?[\w.-]+\.json#[\w.]+$/.test(value) ? resolve(files, id, value) : value
}

/** The rows one or more pointers name, by name: a list's rows by `name`, `label`, `effect` or `id`, or an object's by key. */
function rowsOf(files, id, pointers, by) {
  const rows = new Map()
  for (const pointer of [pointers].flat()) {
    const value = resolve(files, id, pointer)
    for (const [key, row] of Object.entries(value)) {
      const name = Array.isArray(value) ? row[by ?? 'name'] : key
      if (typeof name !== 'string') throw new Error(`${pointer}: a row has no "${by ?? 'name'}"`)
      rows.set(plain(name), { name, row })
    }
  }
  return rows
}

/** Text as it is compared: no bold, italics or links, one space between words, a real minus as "-", any case. */
export const plain = (text) => String(text).replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`\\]/g, '')
  .replace(/−/g, '-').replace(/\s+/g, ' ').trim().toLowerCase()

/** A data value as the texts it may be printed as. A list or an object ("Melee 2, Athletics 1") counts in any order. */
const inOrder = (text) => plain(text).split(/[,·]/).map((part) => part.trim()).filter(Boolean).sort().join(', ')
function same(printed, value) {
  if (Array.isArray(value)) return inOrder(printed) === inOrder(value.join(','))
  if (value && typeof value === 'object') return inOrder(printed) === inOrder(Object.entries(value).map((e) => e.join(' ')).join(','))
  return plain(printed) === plain(value) || (/[,·]/.test(String(value)) && inOrder(printed) === inOrder(value))
}
const show = (value) => (Array.isArray(value) ? value.join(', ')
  : value && typeof value === 'object' ? Object.entries(value).map((e) => e.join(' ')).join(', ') : String(value))

/** The row names a fact leaves alone: whole names, as patterns. */
const skipped = (fact) => new RegExp(`^(?:${(fact.skip ?? []).join('|') || '(?!)'})$`, 'i')

const lineAt = (text, index) => text.slice(0, index).split('\n').length

/** The documents a list of paths names, without the ones it skips. */
const documents = (files, paths, skip = []) => [...new Set(paths.flatMap(files.under))]
  .filter((path) => !skip.some((s) => (s.endsWith('/') ? path.startsWith(s) : path === s)))

/** Every Markdown table in a text: its head, and each row's cells with the line it is on. */
export function tablesIn(text) {
  const tables = []
  let table = null
  const cells = (line) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())
  const lines = text.split('\n')
  for (const [n, line] of lines.entries()) {
    if (!line.trimStart().startsWith('|')) { table = null; continue }
    if (table) { if (!/^[\s|:-]+$/.test(line)) table.rows.push({ line: n + 1, cells: cells(line) }); continue }
    if (/^[\s|:-]+$/.test(lines[n + 1] ?? '')) tables.push(table = { head: cells(line).map(plain), rows: [] })
  }
  return tables
}

/** A cell's name: its bold start if it has one ("**Scar-miner**: dug minerals …"), else all of it. */
const cellName = (cell) => plain(/^\*\*(.+?)\*\*/.exec(cell)?.[1] ?? cell)

/** Every table with a fact's columns, wherever it is, says what the data's rows do. */
function checkTable(files, id, fact, docs, problem) {
  const rows = rowsOf(files, id, fact.rows, fact.by)
  const skip = skipped(fact)
  const [keyColumn, ...columns] = [fact.key, ...Object.keys(fact.columns)].map(plain)
  const paths = Object.values(fact.columns)
  const seen = new Map()
  for (const file of docs) {
    for (const table of tablesIn(files.text(file))) {
      const key = table.head.indexOf(keyColumn)
      const places = columns.map((c) => table.head.indexOf(c))
      if (key < 0 || places.includes(-1)) continue
      for (const { line, cells } of table.rows) {
        const name = cellName(cells[key] ?? '')
        if (!name || skip.test(name)) continue
        const found = rows.get(name)
        if (!found) { problem(file, line, `"${name}" isn't in ${[fact.rows].flat().join(' or ')}`); continue }
        seen.set(file, (seen.get(file) ?? new Set()).add(name))
        for (const [i, place] of places.entries()) {
          // "+{dodge}" is that text with the row's value put in; a path on its own is the value.
          const path = paths[i]
          const value = path.includes('{') ? path.replace(/\{([\w.]+)\}/g, (_, p) => show(at(found.row, p))) : at(found.row, path)
          if (value === undefined) throw new Error(`${fact.id}: "${found.name}" has no ${path}`)
          if (!same(cells[place] ?? '', value)) {
            problem(file, line, `${found.name}, ${Object.keys(fact.columns)[i]}: says "${cells[place]}", the data says "${show(value)}"`)
          }
        }
      }
    }
  }
  for (const file of fact.in) {
    const missing = [...rows].filter(([name]) => !skip.test(name) && !seen.get(file)?.has(name)).map(([, { name }]) => name)
    if (missing.length) problem(file, 0, `the table has no row for ${missing.join(', ')}`)
  }
}

/** Every place that says a fact, in any document, says the data's number. Named groups in `says` are the numbers. */
function checkPhrase(files, id, fact, docs, problem) {
  const rows = fact.rows && rowsOf(files, id, fact.rows, fact.by)
  const skip = skipped(fact)
  const seen = new Map()
  for (const file of docs) {
    const text = files.text(file)
    for (const match of text.matchAll(new RegExp(fact.says, 'gm'))) {
      const line = lineAt(text, match.index)
      const found = rows && rows.get(plain(match.groups.row))
      // A name the rows don't hold isn't this fact: the pattern fits other lists too. `in` says where each row must be.
      if (rows && (!found || skip.test(plain(match.groups.row)))) continue
      seen.set(file, (seen.get(file) ?? new Set()).add(found ? plain(found.name) : ''))
      for (const [group, path] of Object.entries(fact.is)) {
        if (match.groups[group] === undefined) continue
        const value = found ? at(found.row, path) : resolve(files, id, path)
        if (value === undefined) throw new Error(`${fact.id}: "${found.name}" has no ${path}`)
        if (!same(match.groups[group], value)) {
          problem(file, line, `${found ? `${found.name}, ` : ''}${group}: says "${match.groups[group]}", ${path.startsWith('version:') ? 'its title' : 'the data'} says "${show(value)}"`)
        }
      }
    }
  }
  for (const file of fact.in) {
    const missing = rows && fact.every !== false ? [...rows].filter(([name]) => !skip.test(name) && !seen.get(file)?.has(name)).map(([, { name }]) => name) : []
    if (missing.length) problem(file, 0, `nothing says this for ${missing.join(', ')}`)
    else if (!seen.has(file)) problem(file, 0, 'nothing here says it any more. If the wording changed, change `says` to match')
  }
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** No retired word, in any document, data file or screen, but where `allow` says it may be. An `allow` nothing needs fails too. */
function checkRetired(files, retired, docs, problem) {
  const words = Object.entries(retired.words).map(([word, now]) => ({
    // A word written with a capital counts only with it: "Blade" was a class, and a blade is a blade.
    word, now, pattern: new RegExp(`(?<![\\w-])${escape(word).replace(/ /g, '\\s+')}(?:s|es)?(?![\\w-])`, /[A-Z]/.test(word) ? 'g' : 'gi'),
  }))
  const allow = (retired.allow ?? []).map((entry) => ({ ...entry, used: false }))
  for (const file of documents(files, [...docs, ...retired.alsoIn ?? []], retired.skip)) {
    if (!/\.(md|json|tsx?|js|css|html|txt)$/.test(file) || /\.test\.tsx?$/.test(file)) continue
    const text = files.text(file)
    const lines = text.split('\n')
    for (const { word, now, pattern } of words) {
      for (const match of text.matchAll(pattern)) {
        const line = lineAt(text, match.index)
        const ok = allow.find((a) => a.file === file && a.word === word && lines[line - 1].includes(a.line))
        if (ok) ok.used = true
        else problem(file, line, `"${match[0].replace(/\s+/g, ' ')}" is retired${now ? `: it is now ${now}` : ''}`)
      }
    }
  }
  for (const a of allow) if (!a.used) problem(a.file, 0, `\`allow\` lists "${a.word}" on the line "${a.line}", which is gone. Remove the entry`)
}

/** Every GameSet that says what must agree, by id. */
export const checkedGameSets = (files, root = ROOT) => readdirSync(join(root, 'data/gamesets'), { withFileTypes: true })
  .filter((d) => d.isDirectory() && files.has(`data/gamesets/${d.name}/consistency.json`)).map((d) => d.name).sort()

/** One GameSet's problems, each `{ fact, file, line, text }`; line 0 is the whole file. */
export function check(id, files = repo()) {
  const config = JSON.parse(files.text(`data/gamesets/${id}/consistency.json`))
  const problems = []
  const docs = documents(files, config.docs)
  const ids = new Set()
  for (const fact of config.facts) {
    if (!fact.id || ids.has(fact.id)) throw new Error(`data/gamesets/${id}/consistency.json: every fact needs an id of its own (${fact.id})`)
    if (!fact.in?.length) throw new Error(`${fact.id}: \`in\` names the documents that must say it`)
    for (const file of fact.in) if (!docs.includes(file)) throw new Error(`${fact.id}: ${file} isn't one of \`docs\``)
    ids.add(fact.id)
    const problem = (file, line, text) => problems.push({ fact: fact.id, file, line, text })
    if (fact.columns) checkTable(files, id, fact, docs, problem)
    else checkPhrase(files, id, fact, docs, problem)
  }
  if (config.retired) checkRetired(files, config.retired, config.docs, (file, line, text) => problems.push({ fact: 'retired', file, line, text }))
  return problems
}
