/**
 * npm run gameset -- check | lock | publish <id> <version> <draft.json>
 *
 * check:   every published GameSet version in data/gamesets/<id>/versions/, against the lock, the patch rules and the
 *          schema (docs/object-model/schema.md). Exits 1 on any problem. CI runs it.
 * lock:    adds a lock entry for each new version file. Run it once, when you publish a version, and commit the file and
 *          its lock entry together. It never rewrites an entry.
 * publish: writes data/gamesets/<id>/versions/<version>.json, the whole game in one file: a draft, the GameSet's shared
 *          definitions (tools/importer/labels/shared/<id>.json), which `--whole` leaves out, its turn order (turns.json) and
 *          its settings files (sheet.json, map.json and the rest), with everything they point at copied in. Then run lock.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gameSetIds, gather, latestVersion, unpublished } from '../../../gameset-guard/sections.mjs'
import type { SharedFile } from '../rules/records.ts'
import { turnsDefinition } from './cards.ts'
import { publishVersion } from './publish.ts'
import { checkDefinition, VERSION, type GameSetDefinition } from './schema.ts'
import { checkSections, rulebookProblems, unshippedImages } from './sections.ts'
import { checkStore, lockStore, LOCK_FILE, type VersionFile } from './versions.ts'

const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const at = (...parts: string[]) => join(repo, ...parts)
const text = (path: string) => readFileSync(path, 'utf8')
const json = (path: string): unknown => JSON.parse(text(path).replace(/^﻿/, ''))

const gameSetsDir = at('data', 'gamesets')
const gameSets = () => gameSetIds(repo)

function versionFiles(): VersionFile[] {
  return gameSets().flatMap((gameSet) => {
    const dir = join(gameSetsDir, gameSet, 'versions')
    if (!existsSync(dir)) return []
    return readdirSync(dir).filter((file) => !file.startsWith('.')).sort().map((file) => ({ gameSet, file, text: text(join(dir, file)) }))
  })
}

const lockPath = at(...LOCK_FILE.split('/'))
const readLock = () => (existsSync(lockPath) ? json(lockPath) as Record<string, string> : {})

const materials = () => (json(at('data', 'materials.json')) as { materials: { id: string }[] }).materials.map((m) => m.id)

const [command, ...args] = process.argv.slice(2)
if (command === 'publish') {
  // `--whole`: the draft already holds everything, so the labeled shared definitions aren't copied in.
  const whole = args.includes('--whole')
  const [id, version, draftPath] = args.filter((a) => a !== '--whole')
  if (!id || !/^[a-z][a-z0-9-]*$/.test(id) || !version || !VERSION.test(version) || !draftPath) {
    throw new Error('usage: npm run gameset -- publish <id> <edition.patch> <draft.json> [--whole]')
  }
  const sharedPath = at('tools', 'importer', 'labels', 'shared', `${id}.json`)
  if (!whole && !existsSync(sharedPath)) throw new Error(`No shared definitions for ${id} in tools/importer/labels/shared/`)
  const target = join(gameSetsDir, id, 'versions', `${version}.json`)
  const draft = json(resolve(draftPath)) as Record<string, unknown>
  if (draft.gameSet !== id || draft.version !== version) throw new Error(`The draft must say "gameSet": "${id}" and "version": "${version}"`)
  const turnsPath = join(gameSetsDir, id, 'turns.json')
  const { definition, problems, warnings = [] } = publishVersion(draft, whole ? null : json(sharedPath) as SharedFile,
    { materials: materials(), exists: existsSync(target) },
    { turns: existsSync(turnsPath) ? json(turnsPath) as Record<string, unknown> : undefined, sections: gather(repo, id), check: checkSections })
  for (const problem of problems) console.error(problem)
  for (const warning of warnings) console.warn(`warning: ${warning}`)
  if (definition) {
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, `${JSON.stringify(definition, null, 2)}\n`)
    console.log(`Wrote ${target}. Check it, then run: npm run gameset -- lock, and node tools/gameset-guard/shipped.mjs from the repo root`)
  } else process.exitCode = 1
} else if (command === 'check') {
  const loops = Object.fromEntries(gameSets().flatMap((gameSet) => {
    const path = join(gameSetsDir, gameSet, 'loops.json')
    return existsSync(path) ? [[gameSet, json(path)]] : []
  }))
  const files = versionFiles()
  const { problems, approved, warnings } = checkStore({ files, lock: readLock(), materials: materials(), loops, sections: checkSections })
  // The settings files are where a section is edited, so a change to one is published before it is merged.
  for (const gameSet of gameSets()) {
    for (const name of unpublished(repo, gameSet)) problems.push(`${gameSet}/${name}.json: not what the newest version says, so no Game has it: publish a patch`)
  }
  // A picture ships with the app, not in the version, so the running version's are looked for there.
  for (const gameSet of gameSets()) {
    const running = latestVersion(repo, gameSet) as GameSetDefinition | null
    if (!running) continue
    try {
      problems.push(...unshippedImages(running, (path) => existsSync(at('app', 'public', path))).map((problem) => `${gameSet}/${running.version}.json: ${problem}`))
    } catch {
      // The section can't be read, which checkSections has said.
    }
    try {
      const rules = (file: string) => (existsSync(at('rules', file)) ? text(at('rules', file)) : null)
      problems.push(...rulebookProblems(running, rules).map((problem) => `${gameSet}/${running.version}.json: ${problem}`))
    } catch {
      // The same.
    }
  }
  // A GameSet's turn order (data/gamesets/<id>/turns.json), where it has one, held to the same checks as a version.
  for (const gameSet of gameSets()) {
    const path = join(gameSetsDir, gameSet, 'turns.json')
    if (!existsSync(path)) continue
    const checked = checkDefinition(turnsDefinition(gameSet, json(path) as object), { materials: materials() })
    problems.push(...checked.problems.map((problem) => `${gameSet}/turns.json: ${problem}`))
    warnings.push(...checked.warnings.map((warning) => `${gameSet}/turns.json: ${warning}`))
  }
  for (const loop of approved) console.log(`approved loop ${loop}`)
  for (const warning of warnings) console.warn(`warning: ${warning}`)
  for (const problem of problems) console.error(problem)
  console.log(`${files.length} version file(s), ${problems.length} problem(s)`)
  if (problems.length) process.exitCode = 1
} else if (command === 'lock') {
  const { lock, added } = lockStore(versionFiles(), readLock())
  writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`)
  console.log(added.length ? `locked ${added.join(', ')}` : 'nothing new to lock')
} else {
  console.error('usage: npm run gameset -- check | lock | publish <id> <edition.patch> <draft.json>')
  process.exitCode = 1
}
