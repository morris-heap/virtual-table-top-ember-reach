/**
 * npm run gameset -- check | lock
 *
 * check: every published GameSet version in data/gamesets/<id>/versions/, against the lock, the patch rules and the
 *        schema (docs/object-model/schema.md). Exits 1 on any problem. CI runs it.
 * lock:  adds a lock entry for each new version file. Run it once, when you publish a version, and commit the file and
 *        its lock entry together. It never rewrites an entry.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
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

const [command] = process.argv.slice(2)
if (command === 'check') {
  const materials = (json(at('data', 'materials.json')) as { materials: { id: string }[] }).materials.map((m) => m.id)
  const loops = Object.fromEntries(gameSets().flatMap((gameSet) => {
    const path = join(gameSetsDir, gameSet, 'loops.json')
    return existsSync(path) ? [[gameSet, json(path)]] : []
  }))
  const files = versionFiles()
  const { problems, approved } = checkStore({ files, lock: readLock(), materials, loops })
  for (const loop of approved) console.log(`approved loop ${loop}`)
  for (const problem of problems) console.error(problem)
  console.log(`${files.length} version file(s), ${problems.length} problem(s)`)
  if (problems.length) process.exitCode = 1
} else if (command === 'lock') {
  const { lock, added } = lockStore(versionFiles(), readLock())
  writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`)
  console.log(added.length ? `locked ${added.join(', ')}` : 'nothing new to lock')
} else {
  console.error('usage: npm run gameset -- check | lock')
  process.exitCode = 1
}
