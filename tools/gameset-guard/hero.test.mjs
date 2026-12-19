// Characters aren't always heroes (VTTER-253, decision 2026-12-19): code, the API and the words a GameSet puts on screen
// say character. Only the storage edge keeps the old names, because a stored key can't be renamed in place.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { test } from 'node:test'
import { ROOT } from './guard.mjs'

/** The one thing each of these files may still say, and nothing else in it. */
const STORED = {
  'api/src/store.ts': [/hero#/g, /kind: 'hero'/g, /`heroId`/g],
  'api/src/game-store.ts': [/`heroId`/g, /'heroId'/g, /\bit\.heroId\b/g],
  'api/src/live-store.ts': [/`heroes`/g, /'heroes'/g, /\bit\.heroes\b/g, /#heroes\b/g, /:heroes\b/g],
  // The copy on a person's own device, which may hold a save not sent yet.
  'app/src/characters/repository.ts': [/heroes\.v1/g, /`hero`/g, /\{ hero\b/g, /migrateSheet\(hero\)/g],
  // The old address of /characters (VTTER-144), kept so saved links work.
  'app/src/router.ts': [/`\/heroes`/g, /'heroes'/g],
}

const files = (dir) => readdirSync(join(ROOT, dir), { withFileTypes: true, recursive: true })
  .filter((d) => d.isFile() && /\.(tsx?|css|html)$/.test(d.name) && !/\.test\.tsx?$/.test(d.name))
  .map((d) => relative(ROOT, join(d.parentPath ?? d.path, d.name)).split(sep).join('/'))

/** The lines that say hero once what the file may say is taken out. */
const says = (file, text) => {
  const left = (STORED[file] ?? []).reduce((s, allowed) => s.replace(allowed, ''), text)
  return left.split('\n').flatMap((line, i) => (/hero/i.test(line) ? [`${file}:${i + 1} ${line.trim()}`] : []))
}

test('shared code says character, never hero, outside the storage edge', () => {
  const all = [...files('api/src'), ...files('app/src'), 'app/index.html']
  assert.ok(all.length > 100, 'the files were found')
  assert.deepEqual(all.flatMap((f) => says(f, readFileSync(join(ROOT, f), 'utf8'))), [])
})

test('a file may only say the stored names it lists', () => {
  assert.deepEqual(says('api/src/store.ts', "const P = 'hero#'"), [])
  assert.equal(says('api/src/store.ts', 'const heroes = []').length, 1)
  assert.equal(says('api/src/handler.ts', "const P = 'hero#'").length, 1)
})

/** Every string a person may read. Notes (`$…`) and anchors, which are the rules files' own headings, are left out. */
function strings(value, path) {
  if (typeof value === 'string') return [[path, value]]
  if (!value || typeof value !== 'object') return []
  return Object.entries(value).flatMap(([k, v]) => (k.startsWith('$') || k === 'anchor' ? [] : strings(v, `${path}.${k}`)))
}

test('no GameSet puts hero on screen in its own interface text', () => {
  const { gameSets } = JSON.parse(readFileSync(join(ROOT, 'data/gamesets/shipped.json'), 'utf8'))
  // library (foe and NPC text) and migrations (old text, matched exactly) are rules and adventure wording, a ticket of
  // their own. "Heroic" is the rules' name for a DC.
  const found = Object.entries(gameSets).flatMap(([id, { library: _l, migrations: _m, ...parts }]) => strings(parts, id))
    .filter(([, s]) => /\bhero(es)?\b/i.test(s))
  assert.deepEqual(found, [])
})
