#!/usr/bin/env node
// The GameSet guard's CLI, run in CI (.github/workflows/gameset-guard.yml).
//   node tools/gameset-guard/check.mjs           fails on game words or game data in shared code
//   node tools/gameset-guard/check.mjs --prune   drops allow-list entries the code no longer needs (never adds one)
//   node tools/gameset-guard/check.mjs --base <allow.json from the base branch>
//                                                also fails if allow.json lists anything the base branch's didn't
// It also fails when data/gamesets/shipped.json or built-ins.json is out of date (shipped.mjs writes them).

import { readFileSync, writeFileSync } from 'node:fs'
import { ALLOW_PATH, RULE, check, readAllow } from './guard.mjs'
import { upToDate } from './shipped.mjs'

const allow = readAllow()
const result = check(undefined, allow)

if (process.argv.includes('--prune')) {
  for (const s of result.stale) {
    if (s.gone) { delete allow[s.file]; continue }
    const entry = allow[s.file]
    entry.words = (entry.words ?? []).filter((w) => !s.words.includes(w))
    entry.data = (entry.data ?? []).filter((f) => !s.data.includes(f))
    if (!entry.words.length && !entry.data.length) delete allow[s.file]
  }
  const whole = JSON.parse(readFileSync(ALLOW_PATH, 'utf8'))
  whole.files = Object.fromEntries(Object.entries(allow).sort(([a], [b]) => a.localeCompare(b)))
  writeFileSync(ALLOW_PATH, JSON.stringify(whole, null, 2) + '\n')
  console.log(`Pruned ${result.stale.length} stale entr${result.stale.length === 1 ? 'y' : 'ies'}.`)
  process.exit(0)
}

let failed = false

const baseAt = process.argv.indexOf('--base')
if (baseAt > 0) {
  const base = JSON.parse(readFileSync(process.argv[baseAt + 1], 'utf8')).files ?? {}
  for (const [file, entry] of Object.entries(allow)) {
    const was = base[file] ?? { words: [], data: [] }
    const added = [
      ...(entry.words ?? []).filter((w) => !(was.words ?? []).includes(w)),
      ...(entry.data ?? []).filter((f) => !(was.data ?? []).includes(f)).map((f) => `data/${f}`),
    ]
    if (added.length) {
      failed = true
      console.error(`allow.json gained ${file}: ${added.join(', ')}. The allow-list only shrinks; read the value from the GameSet.`)
    }
  }
}
for (const o of result.offences) {
  failed = true
  const what = [...o.words.map((w) => `"${w}"`), ...o.data.map((f) => `imports data/${f}`)].join(', ')
  console.error(`${o.file}: ${what}`)
}
if (result.offences.length) console.error(`\n${RULE}\n`)
for (const s of result.stale) {
  failed = true
  const what = s.gone ? 'the file is gone or out of scope' : [...s.words, ...s.data].join(', ')
  console.error(`allow.json lists ${s.file} for ${what}, which the code no longer needs. Run with --prune.`)
}
if (!upToDate()) {
  failed = true
  console.error('data/gamesets/shipped.json or built-ins.json is out of date with data/gamesets/<id>/ or data/adventures/. Run `node tools/gameset-guard/shipped.mjs`.')
}
for (const b of result.bad) {
  failed = true
  console.error(`allow.json: ${b.file} ${b.why}.`)
}
if (failed) process.exit(1)
console.log('GameSet guard: shared code names no new game words.')
