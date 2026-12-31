/**
 * Published GameSet versions (docs/decisions/2026-12-03-gameset-versions.md). A version is `edition.patch`, kept in
 * data/gamesets/<id>/versions/<edition>.<patch>.json and locked by its hash in data/gamesets/versions.lock.json. A
 * campaign always runs the latest patch of its edition, so a patch may add and fix but never remove, rename, retype or
 * narrow. Only the latest patch of an edition that isn't retired is checked against the current schema; older patches
 * need only keep their hash. Everything here is pure: the CLI reads the files.
 */
import { createHash } from 'node:crypto'
import { checkDefinition, definitionIds, inSection, isOwnMaterial, propertyDecls, VERSION, type GameSetDefinition, type PropertyDecl } from './schema.ts'

export interface VersionFile {
  /** The GameSet's folder name, data/gamesets/<gameSet>. */
  gameSet: string
  /** The file's name, `<edition>.<patch>.json`. */
  file: string
  text: string
}

/** An event loop someone has checked ends, with why. */
export interface ApprovedLoop {
  loop: string
  why: string
}

export interface Store {
  files: VersionFile[]
  lock: Record<string, string>
  /** Material ids from data/materials.json. */
  materials: string[]
  /** Each GameSet's data/gamesets/<id>/loops.json, where there is one. */
  loops: Record<string, unknown>
  /**
   * What is wrong with a version's sections (sections.ts), asked of each GameSet's newest version, the one the app and
   * the API run. Left out, only their names are checked.
   */
  sections?: (def: GameSetDefinition) => string[]
}

export interface StoreChecked {
  problems: string[]
  /** Approved loops that are still loops, printed for information. */
  approved: string[]
  /** The latest patches' warnings, which fail nothing. */
  warnings: string[]
}

const KEY = /^([a-z][a-z0-9-]*)@(\d+\.\d+\.\d+)$/
export const LOCK_FILE = 'data/gamesets/versions.lock.json'

/** SHA-256 of a file, the same on Windows and Linux checkouts: line endings and a byte order mark don't count. */
const withoutBom = (text: string) => text.replace(/^﻿/, '')
export const hashText = (text: string) => createHash('sha256').update(withoutBom(text).replace(/\r\n/g, '\n')).digest('hex')

const versionOf = (file: string) => file.replace(/\.json$/, '')
const numbers = (version: string) => VERSION.exec(version)!.slice(1).map(Number) as [number, number, number]
const byVersion = (a: string, b: string) => {
  const [x, y] = [numbers(a), numbers(b)]
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]
}
/** JSON with sorted keys, so two definitions compare by content. */
const stable = (value: unknown): string => JSON.stringify(value, (_, v) =>
  v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v)

interface Parsed {
  gameSet: string
  version: string
  at: string
  def: GameSetDefinition
}

export function checkStore(store: Store): StoreChecked {
  const problems: string[] = []
  const say = (at: string, message: string) => problems.push(`${at}: ${message}`)
  const parsed: Parsed[] = []
  const present = new Set<string>()

  for (const file of store.files) {
    const version = versionOf(file.file)
    const at = `data/gamesets/${file.gameSet}/versions/${file.file}`
    if (!file.file.endsWith('.json') || !VERSION.test(version)) {
      say(at, 'is named <edition>.<patch>.json, such as 0.6.0.json')
      continue
    }
    const key = `${file.gameSet}@${version}`
    present.add(key)
    const locked = store.lock[key]
    if (locked === undefined) say(at, 'has no lock entry: run "npm run gameset -- lock" when you publish it')
    else if (locked !== hashText(file.text)) say(at, 'changed after it was published: a published version never changes, so publish a new patch')
    let def: GameSetDefinition
    try {
      def = JSON.parse(withoutBom(file.text)) as GameSetDefinition
    } catch {
      say(at, 'is not JSON')
      continue
    }
    if (def?.gameSet !== file.gameSet || def?.version !== version) {
      say(at, `says it is ${String(def?.gameSet)}@${String(def?.version)}, not ${key}`)
      continue
    }
    parsed.push({ gameSet: file.gameSet, version, at, def })
  }
  for (const key of Object.keys(store.lock)) {
    if (!KEY.test(key)) say(LOCK_FILE, `"${key}" is not <gameSet>@<edition>.<patch>`)
    else if (!present.has(key)) say(LOCK_FILE, `${key} has no file: a published version is never removed`)
  }

  // Material ids are never removed while a locked version uses them.
  for (const { gameSet, version, at, def } of parsed) {
    if (store.lock[`${gameSet}@${version}`] === undefined) continue
    const materials = def.map && typeof def.map === 'object' && def.map.materials
      ? Object.entries(def.map.materials).filter(([, rules]) => !isOwnMaterial(rules)).map(([id]) => id) : []
    for (const id of materials) {
      if (!store.materials.includes(id)) say(at, `uses material "${id}", which is gone from data/materials.json: material ids are never removed`)
    }
  }

  const editions = new Map<string, Parsed[]>()
  for (const entry of parsed) {
    const [major, minor] = numbers(entry.version)
    const key = `${entry.gameSet}@${major}.${minor}`
    editions.set(key, [...(editions.get(key) ?? []), entry])
  }
  const newest = new Map<string, string>()
  for (const { gameSet, version, def } of parsed) {
    if (def.retired !== true && (!newest.has(gameSet) || byVersion(version, newest.get(gameSet)!) > 0)) newest.set(gameSet, version)
  }
  const found = new Map<string, Set<string>>()
  const warnings: string[] = []
  for (const patches of editions.values()) {
    patches.sort((a, b) => byVersion(a.version, b.version))
    for (let i = 1; i < patches.length; i++) {
      for (const problem of comparePatches(patches[i - 1]!.def, patches[i]!.def)) say(patches[i]!.at, problem)
    }
    const latest = patches[patches.length - 1]!
    // A retired edition still plays in running campaigns, but starts no new ones and is not held to a newer schema.
    if (latest.def.retired === true) continue
    const checked = checkDefinition(latest.def, { materials: store.materials })
    problems.push(...checked.problems.map((p) => `${latest.at}: ${p}`))
    if (store.sections && newest.get(latest.gameSet) === latest.version) problems.push(...store.sections(latest.def).map((p) => `${latest.at}: ${p}`))
    warnings.push(...checked.warnings.map((w) => `${latest.at}: ${w}`))
    const loops = found.get(latest.gameSet) ?? found.set(latest.gameSet, new Set()).get(latest.gameSet)!
    checked.loops.forEach((loop) => loops.add(loop))
  }

  const approved: string[] = []
  for (const gameSet of new Set([...found.keys(), ...Object.keys(store.loops)])) {
    const at = `data/gamesets/${gameSet}/loops.json`
    const listed = approvedLoops(store.loops[gameSet], at, say)
    const loops = found.get(gameSet) ?? new Set<string>()
    for (const loop of loops) {
      if (listed.has(loop)) approved.push(`${gameSet}: ${loop} (${listed.get(loop)})`)
      else say(gameSet, `event loop needs review: ${loop}. If it always ends, list it with why in ${at}`)
    }
    for (const loop of listed.keys()) if (!loops.has(loop)) say(at, `"${loop}" is no longer a loop: remove it`)
  }
  return { problems, approved, warnings }
}

function approvedLoops(value: unknown, at: string, say: (at: string, message: string) => void): Map<string, string> {
  const listed = new Map<string, string>()
  if (value === undefined) return listed
  if (!Array.isArray(value)) {
    say(at, 'must be a list of { "loop", "why" }')
    return listed
  }
  value.forEach((entry, index) => {
    const { loop, why } = (entry ?? {}) as Partial<ApprovedLoop>
    if (typeof loop !== 'string' || !loop || typeof why !== 'string' || !why.trim() || Object.keys(entry).some((k) => k !== 'loop' && k !== 'why')) {
      say(`${at}[${index}]`, 'is { "loop": the checker\'s text, "why": why it always ends }')
    } else if (listed.has(loop)) say(`${at}[${index}]`, 'is listed twice')
    else listed.set(loop, why)
  })
  return listed
}

/** An item as players see it: `points` are for whoever writes the rules, so changing them needs no note. */
function seen(id: string, value: unknown): unknown {
  if (!/^(action|feature)\./.test(id)) return value
  return JSON.parse(JSON.stringify(value, (key, v) => (key === 'points' ? undefined : v)))
}

/**
 * What a patch may not do to the patch before it, because a running campaign moves to it at its next session: remove or
 * rename anything, retype or retarget a Property, narrow one (lower max, higher min, fewer options), or add a Property to
 * something that already existed with no default. Every item it adds or changes needs a note about it, or about what
 * holds it (a note about `frame` covers `frame.flux`).
 */
export function comparePatches(before: GameSetDefinition, after: GameSetDefinition): string[] {
  const problems: string[] = []
  const was = definitionIds(before)
  const now = definitionIds(after)
  for (const id of was.keys()) {
    if (!now.has(id)) problems.push(`removes "${id}": a patch may not remove or rename anything, so publish a new edition`)
  }
  const oldDecls = propertyDecls(before)
  for (const [id, { holder, decl }] of propertyDecls(after)) {
    const old = oldDecls.get(id)?.decl
    if (!old) {
      // An instance Property belongs to every live instance of the table's rows, which a campaign may already hold.
      const instanceOf = /^(.+)\.instance$/.exec(holder)?.[1]
      const existed = holder === 'game' || was.has(instanceOf ?? holder)
      if (existed && decl.type !== 'formula' && decl.default === undefined) {
        problems.push(instanceOf
          ? `adds the instance Property "${id}" with no default: live instances don't have it, so give it one`
          : `adds the Property "${id}" with no default: saved games don't have it, so give it one`)
      }
      continue
    }
    problems.push(...narrowed(id, old, decl))
  }
  // What saved data keeps by its id in a section can't become another type of thing either.
  for (const [id, value] of now) {
    const [old, next] = [was.get(id), value] as { type?: unknown }[]
    if (id.startsWith('section.') && old?.type !== undefined && old.type !== next?.type) {
      problems.push(`changes the type of "${id}" from ${String(old.type)} to ${String(next?.type)}, so publish a new edition`)
    }
  }
  // Saved maps hold numbers in a unit (VTTER-273), so it goes on meaning what it did and reaching as far.
  for (const [id, value] of now) {
    const [old, next] = [was.get(id), value] as { size?: number; max?: number }[]
    if (!id.startsWith('unit.') || !old) continue
    if (old.size !== next!.size) problems.push(`changes the size of "${id}", so publish a new edition`)
    if (next!.max! < old.max!) problems.push(`lowers the max of "${id}", so publish a new edition`)
  }
  const covered = (id: string) => (after.notes ?? []).some((note) =>
    (note?.about ?? []).some((about) => inSection(id, about)))
  for (const [id, value] of now) {
    const changed = !was.has(id) || stable(seen(id, was.get(id))) !== stable(seen(id, value))
    if (changed && !covered(id)) problems.push(`changes "${id}", but no note is about it`)
  }
  return problems
}

function narrowed(id: string, old: PropertyDecl, decl: PropertyDecl): string[] {
  const edition = 'so publish a new edition'
  if (old.type !== decl.type) return [`changes the type of "${id}" from ${old.type} to ${decl.type}, ${edition}`]
  const problems: string[] = []
  if (old.table !== decl.table || old.group !== decl.group) {
    problems.push(`points "${id}" at ${decl.table ?? decl.group} instead of ${old.table ?? old.group}, which is a change of type, ${edition}`)
  }
  // An instance Property's bound may be a formula over its row (`"max": "maxUses"`): changing one may narrow it.
  const formulaBound = (a: unknown, b: unknown) => (typeof a === 'string' || typeof b === 'string') && a !== b
  if (formulaBound(old.max, decl.max)) {
    if (decl.max !== undefined) problems.push(`changes the max of "${id}" to a different formula, which may lower it, ${edition}`)
  } else if (decl.max !== undefined && (old.max === undefined || decl.max < old.max)) problems.push(`lowers the max of "${id}", ${edition}`)
  if (formulaBound(old.min, decl.min)) {
    if (decl.min !== undefined) problems.push(`changes the min of "${id}" to a different formula, which may raise it, ${edition}`)
  } else if (decl.min !== undefined && (old.min === undefined || decl.min > old.min)) problems.push(`raises the min of "${id}", ${edition}`)
  if (decl.options !== undefined) {
    const gone = old.options === undefined ? ['(any text)'] : old.options.filter((o) => !decl.options!.includes(o))
    if (gone.length) problems.push(`takes options from "${id}" (${gone.join(', ')}), ${edition}`)
  }
  return problems
}

/** Adds a lock entry for each version file that has none. It never rewrites an entry. */
export function lockStore(files: VersionFile[], lock: Record<string, string>): { lock: Record<string, string>; added: string[] } {
  const next = { ...lock }
  const added: string[] = []
  for (const file of files) {
    const version = versionOf(file.file)
    if (!VERSION.test(version)) continue
    const key = `${file.gameSet}@${version}`
    if (next[key] !== undefined) continue
    next[key] = hashText(file.text)
    added.push(key)
  }
  const sorted = Object.fromEntries(Object.entries(next).sort(([a], [b]) => a.localeCompare(b)))
  return { lock: sorted, added }
}
