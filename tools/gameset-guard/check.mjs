#!/usr/bin/env node
// The GameSet guard's CLI, run in CI (.github/workflows/gameset-guard.yml).
//   node tools/gameset-guard/check.mjs           fails on game words or game data in shared code
//   node tools/gameset-guard/check.mjs --prune   drops allow-list entries the code no longer needs (never adds one)
//   node tools/gameset-guard/check.mjs --base <allow.json from the base branch>
//                                                also fails if allow.json lists anything the base branch's didn't
//   node tools/gameset-guard/check.mjs --base-data <data-keys.json from the base branch>
//                                                also fails if data-keys.json lists anything the base branch's didn't
// It also fails when data/gamesets/shipped.json or built-ins.json is out of date (shipped.mjs writes them), and when a
// shared data file (data/*.json, outside data/gamesets/) gains a key data-keys.json doesn't list (data-keys.mjs).

import { readFileSync, writeFileSync } from 'node:fs'
import { ALLOW_PATH, RULE, check, readAllow } from './guard.mjs'
import { upToDate } from './shipped.mjs'
import { DATA_KEYS_PATH, DATA_RULE, checkData, grownDataKeys, prunedDataKeys, readDataKeys } from './data-keys.mjs'

const allow = readAllow()
const result = check(undefined, allow)
const dataKeys = readDataKeys()
const data = checkData(undefined, dataKeys)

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
  const keysWhole = JSON.parse(readFileSync(DATA_KEYS_PATH, 'utf8'))
  keysWhole.files = prunedDataKeys(undefined, dataKeys)
  writeFileSync(DATA_KEYS_PATH, JSON.stringify(keysWhole, null, 2) + '\n')
  const keys = data.stale.reduce((n, s) => n + s.keys.length, 0)
  console.log(`Pruned ${result.stale.length} stale entr${result.stale.length === 1 ? 'y' : 'ies'} and ${keys} stale data key${keys === 1 ? '' : 's'}.`)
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
const baseDataAt = process.argv.indexOf('--base-data')
if (baseDataAt > 0) {
  const base = JSON.parse(readFileSync(process.argv[baseDataAt + 1], 'utf8')).files ?? {}
  for (const g of grownDataKeys(dataKeys, base)) {
    failed = true
    console.error(`data-keys.json gained data/${g.file}: ${g.keys.join(', ')}. The list only shrinks; put game data in data/gamesets/<id>/.`)
  }
}
for (const a of data.added) {
  failed = true
  console.error(`data/${a.file} gained ${a.keys.map((k) => `"${k}"`).join(', ')}`)
}
if (data.added.length) console.error(`\n${DATA_RULE}\n`)
for (const s of data.stale) {
  failed = true
  const what = s.gone ? 'the file is gone' : s.keys.join(', ')
  console.error(`data-keys.json lists data/${s.file} for ${what}, which it no longer holds. Run with --prune.`)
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
console.log('GameSet guard: shared code names no new game words, and shared data gains no new keys.')
