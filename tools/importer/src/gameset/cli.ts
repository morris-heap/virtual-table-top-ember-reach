/**
 * npm run gameset -- check | lock | publish <id> <version> <draft.json>
 *
 * check:   every published GameSet version in data/gamesets/<id>/versions/, against the lock, the patch rules and the
 *          schema (docs/object-model/schema.md). Exits 1 on any problem. CI runs it.
 * lock:    adds a lock entry for each new version file. Run it once, when you publish a version, and commit the file and
 *          its lock entry together. It never rewrites an entry.
 * publish: writes data/gamesets/<id>/versions/<version>.json from a draft and the GameSet's shared definitions
 *          (tools/importer/labels/shared/<id>.json), which `--whole` leaves out. Then run lock.
 */
import { readPieceRules } from '../../../../app/src/engine/pieceRules.ts'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { SharedFile } from '../rules/records.ts'
import { turnsDefinition } from './cards.ts'
import { checkCombat } from './combat.ts'
import { checkTokens } from './tokens.ts'
import { publishVersion } from './publish.ts'
import { checkDefinition, checkMap, VERSION } from './schema.ts'
import { checkStore, lockStore, LOCK_FILE, type VersionFile } from './versions.ts'

const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const at = (...parts: string[]) => join(repo, ...parts)
const text = (path: string) => readFileSync(path, 'utf8')
const json = (path: string): unknown => JSON.parse(text(path).replace(/^﻿/, ''))

const gameSetsDir = at('data', 'gamesets')
const gameSets = () => readdirSync(gameSetsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort()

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
  const { definition, problems, warnings = [] } = publishVersion(draft, whole ? null : json(sharedPath) as SharedFile, { materials: materials(), exists: existsSync(target) })
  for (const problem of problems) console.error(problem)
  for (const warning of warnings) console.warn(`warning: ${warning}`)
  if (definition) {
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, `${JSON.stringify(definition, null, 2)}\n`)
    console.log(`Wrote ${target}. Check it, then run: npm run gameset -- lock`)
  } else process.exitCode = 1
} else if (command === 'check') {
  const loops = Object.fromEntries(gameSets().flatMap((gameSet) => {
    const path = join(gameSetsDir, gameSet, 'loops.json')
    return existsSync(path) ? [[gameSet, json(path)]] : []
  }))
  const files = versionFiles()
  const { problems, approved, warnings } = checkStore({ files, lock: readLock(), materials: materials(), loops })
  // The map rules the app runs now (data/gamesets/<id>/map.json), held to the same checks as a version's `map`.
  for (const gameSet of gameSets()) {
    const path = join(gameSetsDir, gameSet, 'map.json')
    if (!existsSync(path)) continue
    const { $comment: _note, id: _id, label: _label, movement: _movement, scale: _scale, pieces, ...map } = json(path) as Record<string, unknown>
    // Tokens on the stage map (VTTER-112), read by the same code as the app and the API.
    if (pieces !== undefined) {
      try {
        readPieceRules(pieces)
      } catch (e) {
        problems.push(`${gameSet}/map.json: ${(e as Error).message}`)
      }
    }
    checkMap(map, { materials: materials() }, (at, message) => problems.push(`${gameSet}/map.json: ${at}: ${message}`))
  }
  // A GameSet's turn order (data/gamesets/<id>/turns.json), where it has one, held to the same checks as a version.
  for (const gameSet of gameSets()) {
    const path = join(gameSetsDir, gameSet, 'turns.json')
    if (!existsSync(path)) continue
    const checked = checkDefinition(turnsDefinition(gameSet, json(path) as object), { materials: materials() })
    problems.push(...checked.problems.map((problem) => `${gameSet}/turns.json: ${problem}`))
    warnings.push(...checked.warnings.map((warning) => `${gameSet}/turns.json: ${warning}`))
  }
  // A GameSet's tokens (data/gamesets/<id>/tokens.json), read with their pointers from the generated shipped.json.
  const shipped = json(join(gameSetsDir, 'shipped.json')) as { gameSets: Record<string, Record<string, unknown>> }
  for (const gameSet of gameSets()) {
    if (!existsSync(join(gameSetsDir, gameSet, 'tokens.json'))) continue
    const set = shipped.gameSets[gameSet]
    if (!set?.tokens) problems.push(`${gameSet}/tokens.json: not in shipped.json: run node tools/gameset-guard/shipped.mjs`)
    else checkTokens(set.tokens, set, (at, message) => problems.push(`${gameSet}/tokens.json: ${at}: ${message}`))
  }
  // A GameSet's fights (data/gamesets/<id>/combat.json, VTTER-36), read with their pointers and version from fights.json.
  const fights = json(join(gameSetsDir, 'fights.json')) as { gameSets: Record<string, { combat: unknown; version: unknown }> }
  for (const gameSet of gameSets()) {
    if (!existsSync(join(gameSetsDir, gameSet, 'combat.json'))) continue
    const fight = fights.gameSets[gameSet]
    if (!fight) { problems.push(`${gameSet}/combat.json: not in fights.json: run node tools/gameset-guard/shipped.mjs`); continue }
    const character = shipped.gameSets[gameSet]?.character as { live?: { properties?: { id: string }[] }; table?: { properties?: { id: string }[] } } | undefined
    const live = {
      character: (character?.live?.properties ?? []).map((p) => p.id),
      table: (character?.table?.properties ?? []).map((p) => p.id),
    }
    checkCombat(fight.combat, { version: fight.version, live }, (at, message) => problems.push(`${gameSet}/combat.json: ${at}: ${message}`))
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
