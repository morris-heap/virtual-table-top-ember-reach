#!/usr/bin/env node
// The rules consistency checker's CLI, run in CI on every pull request (.github/workflows/rules-check.yml).
//   node tools/rules-check/check.mjs                fails when a document and the data disagree, or a retired word is back
//   node tools/rules-check/check.mjs <game set id>  only that GameSet

import { check, checkedGameSets, repo } from './rules-check.mjs'

const files = repo()
const all = checkedGameSets(files)
const ids = process.argv.length > 2 ? process.argv.slice(2) : all
let failed = false
for (const id of ids) {
  if (!all.includes(id)) {
    console.error(`data/gamesets/${id}/consistency.json isn't there. These have one: ${all.join(', ')}.`)
    process.exit(1)
  }
  for (const p of check(id, files)) {
    failed = true
    console.error(`${p.file}${p.line ? `:${p.line}` : ''}  [${p.fact}] ${p.text}`)
  }
}
if (failed) {
  console.error('\nThe documents and the data must agree. Fix whichever is wrong (/change-rule if the rule itself changes).')
  console.error('What is checked is in data/gamesets/<id>/consistency.json: tools/rules-check/README.md.')
  process.exit(1)
}
console.log(`Rules check: the documents and the data agree, and no retired word is back (${ids.join(', ')}).`)
