// The shared /data guard (locked rule 2026-12-18, CLAUDE.md "GameSets, not code"): new game data goes in the GameSet's
// own folder (data/gamesets/<id>/), never in the shared files directly in data/. Those still hold older Emberreach data
// that VTTER-256 moves out, so their keys today are listed in data-keys.json, which only shrinks. A key (at any depth)
// that isn't listed there fails CI and is blocked by the Claude hook. Values may change; new keys may not.
//
// No dependencies, so the Claude hook and CI use this one file.

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ROOT } from './guard.mjs'

export const DATA_KEYS_PATH = fileURLToPath(new URL('./data-keys.json', import.meta.url))

/**
 * Shared data files that hold only the product's own settings (its name, chat, friends, profile, Sagas, Mythoi), never a
 * game's, so they may gain keys. A new entry here needs the user's approval, like any change to the locked rule.
 */
export const PRODUCT = ['app.json', 'chat.json', 'friends.json', 'profile.json', 'saga.json', 'mythos.json']

/**
 * Parts of shared data files that hold only product limits every GameSet shares (sizes, counts, lengths), so they may
 * gain keys inside: file → top-level key. The key itself stays listed. A new entry needs the user's approval too.
 */
export const PRODUCT_PARTS = { 'adventure.json': ['limits'], 'game.json': ['limits'], 'map.json': ['limits'] }

const productPart = (file, path) => (PRODUCT_PARTS[file] ?? []).some((p) => path.startsWith(`${p}.`) || path.startsWith(`${p}[]`))

/** The key paths of a shared data file that the guard checks: all of them but those inside its product parts. */
export const checkedKeys = (file, value) => [...keyPaths(value)].filter((k) => !productPart(file, k)).sort()

/** Is this repo-relative path a shared data file the guard checks: a .json directly in data/, not a product file? */
export function sharedData(rel) {
  const m = /^data\/([^/]+\.json)$/.exec(String(rel).replace(/\\/g, '/'))
  return Boolean(m) && !PRODUCT.includes(m[1])
}

/**
 * Every key path in a JSON value: `a`, `a.b`, and `a[].c` for the keys of objects in a list. Notes (`$comment` and any
 * key that starts with `$`) don't count.
 */
export function keyPaths(value, prefix = '', out = new Set()) {
  if (Array.isArray(value)) for (const v of value) keyPaths(v, `${prefix}[]`, out)
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (k.startsWith('$')) continue
      const path = prefix ? `${prefix}.${k}` : k
      out.add(path)
      keyPaths(v, path, out)
    }
  }
  return out
}

/** The shared data files in a repo: file name in data/ → its key paths, sorted. */
export function sharedKeys(root = ROOT) {
  const dir = join(root, 'data')
  if (!existsSync(dir)) return {}
  return Object.fromEntries(readdirSync(dir).filter((f) => sharedData(`data/${f}`)).sort()
    .map((f) => [f, checkedKeys(f, JSON.parse(readFileSync(join(dir, f), 'utf8')))]))
}

/** The baseline: file name in data/ → the key paths it held when the guard began. */
export const readDataKeys = (path = DATA_KEYS_PATH) => JSON.parse(readFileSync(path, 'utf8')).files ?? {}

/** The keys a shared data file's text has that the baseline doesn't list for it. Unparsable text adds nothing. */
export function addedKeys(file, text, baseline = readDataKeys()) {
  let value
  try { value = JSON.parse(text) } catch { return [] }
  const listed = new Set(baseline[file] ?? [])
  return checkedKeys(file, value).filter((k) => !listed.has(k))
}

/**
 * The whole check. `added` are new keys in shared data files (or a new shared file); `stale` are baseline keys no file
 * holds any more (prune them, so the list only shrinks).
 */
export function checkData(root = ROOT, baseline = readDataKeys()) {
  const now = sharedKeys(root)
  const added = []
  const stale = []
  for (const [file, keys] of Object.entries(now)) {
    const listed = new Set(baseline[file] ?? [])
    const extra = keys.filter((k) => !listed.has(k))
    if (extra.length) added.push({ file, keys: extra })
  }
  for (const [file, keys] of Object.entries(baseline)) {
    const held = new Set(now[file] ?? [])
    const gone = keys.filter((k) => !held.has(k))
    if (gone.length) stale.push({ file, keys: gone, gone: !now[file] })
  }
  return { added, stale }
}

/** The baseline with every stale key dropped (never adds one). */
export function prunedDataKeys(root = ROOT, baseline = readDataKeys()) {
  const now = sharedKeys(root)
  const out = {}
  for (const [file, keys] of Object.entries(baseline)) {
    const held = new Set(now[file] ?? [])
    const kept = keys.filter((k) => held.has(k))
    if (kept.length) out[file] = kept
  }
  return out
}

/** Keys the working baseline lists that the base branch's didn't: the list only shrinks. */
export function grownDataKeys(baseline, base) {
  const out = []
  for (const [file, keys] of Object.entries(baseline)) {
    const was = new Set(base[file] ?? [])
    const extra = keys.filter((k) => !was.has(k))
    if (extra.length) out.push({ file, keys: extra })
  }
  return out
}

export const DATA_RULE =
  'Locked rule (2026-12-18, CLAUDE.md "GameSets, not code"): shared data files (data/*.json, outside data/gamesets/) ' +
  'get no new keys. A game\'s rules, stats, names and numbers go in its GameSet folder (data/gamesets/<id>/, as ' +
  'turns.json did for VTTER-184), are read through it, and must pass `npm run gameset -- check` ' +
  'in tools/importer. The keys already there are older Emberreach data that VTTER-256 moves out. Do not add to ' +
  'tools/gameset-guard/data-keys.json: it only shrinks.'
