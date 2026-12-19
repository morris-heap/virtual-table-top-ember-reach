// Fails the build if a built-in adventure's spoilers reached the app bundle (VTTER-237).
// Built-in adventures are served by the API, which sends scenes only to a GM or behind the spoiler button. If a page
// imports data/adventures or data/gamesets/built-ins.json, every browser would get the whole adventure, so this runs after `vite build`.
//
// Usage: node scripts/check-bundle.mjs [dist folder]   (default: dist)
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(new URL('.', import.meta.url))
const adventures = join(here, '../../data/adventures')
const dist = process.argv[2] ?? join(here, '../dist')

/** Letters and digits only, so escaping and minifying can't hide a match. */
const squash = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '')

/** The text only a GM should read: scene text, NPC secrets and the follow-up hooks. */
function spoilers(a) {
  return [
    ...a.scenes.map(s => [`scene "${s.title}"`, s.text]),
    ...a.npcs.filter(n => n.secret).map(n => [`${n.name}'s secret`, n.secret]),
    ...a.hooks.map((h, i) => [`hook ${i + 1}`, h]),
  ]
    .map(([what, text]) => [what, squash(text).slice(0, 80)])
    // Too short to tell a spoiler from an ordinary phrase.
    .filter(([, needle]) => needle.length >= 30)
}

function files(dir) {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? files(path) : [path]
  })
}

const bundle = files(dist).filter(f => /\.(js|mjs|html|json|css|map)$/.test(f)).map(f => [f, squash(readFileSync(f, 'utf8'))])
const leaks = []
for (const file of readdirSync(adventures).filter(f => f.endsWith('.json'))) {
  const a = JSON.parse(readFileSync(join(adventures, file), 'utf8'))
  for (const [what, needle] of spoilers(a)) {
    for (const [path, text] of bundle) if (text.includes(needle)) leaks.push(`${a.title}: ${what} is in ${path}`)
  }
}

if (leaks.length) {
  console.error('Built-in adventure spoilers are in the app bundle. Read them from the API (builtInsApi) instead:')
  for (const l of leaks) console.error(`  ${l}`)
  process.exit(1)
}
console.log(`check-bundle: no adventure spoilers in ${bundle.length} files`)
