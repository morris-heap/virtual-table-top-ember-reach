// Fails the build if a built-in adventure's spoilers (VTTER-237) or a built-in map (VTTER-225) reached the app bundle.
// Built-in adventures are served by the API, which sends scenes only to a GM or behind the spoiler button. If a page
// imports data/adventures or data/gamesets/built-ins.json, every browser would get the whole adventure, so this runs after `vite build`.
// The same goes for data/maps and data/gamesets/built-in-maps.json: a map holds GM-only objects and notes.
//
// Usage: node scripts/check-bundle.mjs [dist folder]   (default: dist)
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(new URL('.', import.meta.url))
const adventures = join(here, '../../data/adventures')
const maps = join(here, '../../data/maps')
const dist = process.argv[2] ?? join(here, '../dist')

/** Letters and digits only, so escaping and minifying can't hide a match. */
const squash = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '')

/** The text only a GM should read: a scene's read-aloud text and notes, NPC secrets and the follow-up hooks. */
function spoilers(a) {
  return [
    ...a.scenes.flatMap(s => [[`scene "${s.title}"'s read-aloud text`, s.readAloud ?? ''], [`scene "${s.title}"'s notes`, s.gmNotes ?? s.text ?? '']]),
    ...a.npcs.filter(n => n.secret).map(n => [`${n.name}'s secret`, n.secret]),
    ...a.hooks.map((h, i) => [`hook ${i + 1}`, h]),
  ]
    .map(([what, text]) => [what, squash(text).slice(0, 80)])
    // Too short to tell a spoiler from an ordinary phrase.
    .filter(([, needle]) => needle.length >= 30)
}

/** What only the API may hold of a map: its notes, and where its objects are (a long run of numbers no other file has). */
function mapSecrets(m) {
  return m.objects
    .flatMap(o => [[`${o.id}'s note`, o.note ?? ''], [`${o.id}'s place`, JSON.stringify(o.at)]])
    .map(([what, text]) => [what, squash(text).slice(0, 80)])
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
function look(dir, secretsOf) {
  if (!existsSync(dir)) return
  for (const file of readdirSync(dir).filter(f => f.endsWith('.json'))) {
    const item = JSON.parse(readFileSync(join(dir, file), 'utf8'))
    for (const [what, needle] of secretsOf(item)) {
      for (const [path, text] of bundle) if (text.includes(needle)) leaks.push(`${item.title ?? item.name}: ${what} is in ${path}`)
    }
  }
}
look(adventures, spoilers)
look(maps, mapSecrets)

if (leaks.length) {
  console.error('Built-in adventure spoilers or maps are in the app bundle. Read them from the API (builtInsApi, mapsApi) instead:')
  for (const l of leaks) console.error(`  ${l}`)
  process.exit(1)
}
console.log(`check-bundle: no adventure spoilers or built-in maps in ${bundle.length} files`)
