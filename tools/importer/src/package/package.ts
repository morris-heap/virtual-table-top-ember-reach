/**
 * The package file (docs/package-format.md, VTTER-323): one ZIP that holds a GameSet, or a story, with its
 * media. This is the one writer, reader and check, for the browser and for this command line, so it uses nothing only one
 * of them has. Everything in a package is read as data, and nothing in one ever runs.
 */
import app from '../../../../data/app.json'
import { VERSION } from '../gameset/schema.ts'
import { checkGameSet, checkPrivate, checkStory, GAMESET_FILE } from './content.ts'
import { MEDIA_TYPES, typeOfPath } from './media.ts'
import { openZip, TooBigError, unpack, zip, ZipError, type Bytes } from './zip.ts'

export type { Bytes } from './zip.ts'

/** Raise it when a package of the new shape can't be read by the reader before it. */
export const FORMAT_VERSION = 1
export const KINDS = ['gameset', 'story'] as const
export type PackageKind = (typeof KINDS)[number]
const MANIFEST = 'manifest.json'
const JSON_TYPE = 'application/json'

/** The product's limits, from data/app.json. */
export interface PackageLimits {
  maxFiles: number
  maxUnpackedBytes: number
  maxJsonBytes: number
  maxName: number
  /** The media each kind may hold. */
  media: Record<PackageKind, { contentTypes: string[]; maxBytes: number }>
}

/** A story's images are the ones people upload in the app, so they follow the same setting. */
export const PACKAGE_LIMITS: PackageLimits = {
  ...app.package.limits,
  media: { gameset: app.package.gameSetMedia, story: { contentTypes: app.portrait.contentTypes, maxBytes: app.portrait.maxBytes } },
}

export interface ManifestFile {
  path: string
  type: string
  size: number
  sha256: string
}

export interface Manifest {
  kind: PackageKind
  formatVersion: number
  name: string
  /** The GameSet in the package, or the one a story needs, with the version it was made with. */
  gameSet: { id: string; version: string }
  files: ManifestFile[]
}

/** What goes in a package: each file's bytes by its path. `jsonFile` makes the bytes of a content file. */
export interface PackageParts {
  kind: PackageKind
  name: string
  gameSet: { id: string; version: string }
  files: Map<string, Bytes>
}

export interface Package {
  manifest: Manifest
  /** Every file but the manifest, exactly as it was packed. */
  files: Map<string, Bytes>
  /** Each content file, parsed. */
  content: Map<string, unknown>
}

export type ReadResult = { ok: true; package: Package } | { ok: false; problems: string[] }

/** The parts don't make a package. `problems` says everything that is wrong, one line each. */
export class PackageError extends Error {
  readonly problems: string[]
  constructor(problems: string[]) {
    super(problems.join('\n'))
    this.problems = problems
  }
}

/** A value as the bytes of a content file. */
export const jsonFile = (value: unknown): Bytes => new TextEncoder().encode(`${JSON.stringify(value, null, 2)}\n`)

/** Plain names between slashes, under content/ or media/. No name starts with a dot, so none leads out of the package. */
const PATH = /^(content|media)(\/[A-Za-z0-9_][A-Za-z0-9_.-]*)+$/
const MAX_PATH = 200
const isPath = (path: string) => path.length <= MAX_PATH && PATH.test(path)
const GAMESET_ID = /^[a-z0-9][a-z0-9-]{0,39}$/
const SHA256 = /^[0-9a-f]{64}$/

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
/** 2 KB, 1.5 MB: a size as a person says it. */
const sizeText = (n: number) => (n < 1024 ? `${n} bytes` : n < 1024 * 1024 ? `${Math.round(n / 102.4) / 10} KB` : `${Math.round(n / 1024 / 102.4) / 10} MB`)

const sha256 = async (bytes: Bytes) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(b => b.toString(16).padStart(2, '0')).join('')

function parseJson(bytes: Bytes): { value: unknown } | null {
  try {
    return { value: JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) }
  } catch {
    return null
  }
}

/** The most bytes a file of this type may be in this kind of package, or null when it may not be in one. */
function maxBytesOf(kind: PackageKind, path: string, type: string, limits: PackageLimits): number | null {
  if (path.startsWith('content/')) return type === JSON_TYPE ? limits.maxJsonBytes : null
  const { contentTypes, maxBytes } = limits.media[kind]
  return contentTypes.includes(type) && Object.hasOwn(MEDIA_TYPES, type) ? maxBytes : null
}

/** The manifest, rebuilt field by field, or null when it is too wrong to say what the rest should be. */
function readManifest(raw: unknown, limits: PackageLimits, problems: string[]): Manifest | null {
  if (!isObj(raw)) {
    problems.push(`${MANIFEST} isn't a package's manifest.`)
    return null
  }
  const kind = KINDS.find(k => k === raw.kind)
  if (!kind) problems.push(`The app doesn't know this kind of package: ${JSON.stringify(raw.kind) ?? 'none given'}.`)
  const { formatVersion } = raw
  if (!Number.isInteger(formatVersion) || (formatVersion as number) < 1) problems.push(`${MANIFEST} doesn't say which format version it is.`)
  else if ((formatVersion as number) > FORMAT_VERSION) problems.push('This package was made by a newer version of the app. Update the app to open it.')
  // Another kind or version may look like anything, so the rest can't be judged.
  if (!kind || problems.length) return null

  const name = typeof raw.name === 'string' ? raw.name : ''
  if (!name.trim() || name.length > limits.maxName) problems.push(`The package's name must be 1 to ${limits.maxName} characters.`)
  const { id, version } = isObj(raw.gameSet) ? raw.gameSet : {}
  if (typeof id !== 'string' || !GAMESET_ID.test(id) || typeof version !== 'string' || !VERSION.test(version)) {
    problems.push(`${MANIFEST} doesn't name a GameSet and its version.`)
    return null
  }

  const files: ManifestFile[] = []
  const seen = new Set<string>()
  if (!Array.isArray(raw.files)) problems.push(`${MANIFEST} doesn't list the package's files.`)
  for (const f of Array.isArray(raw.files) ? raw.files as unknown[] : []) {
    if (!isObj(f) || typeof f.path !== 'string') {
      problems.push(`${MANIFEST} lists a file with no path.`)
      continue
    }
    const { path, type, size, sha256: hash } = f
    if (!isPath(path)) problems.push(`${JSON.stringify(path)} isn't a path a package may have.`)
    else if (seen.has(path.toLowerCase())) problems.push(`${path}: is listed twice.`)
    else if (typeof type !== 'string' || !Number.isInteger(size) || (size as number) < 0 || typeof hash !== 'string' || !SHA256.test(hash)) {
      problems.push(`${path}: is listed without its type, size and SHA-256.`)
    } else files.push({ path, type, size: size as number, sha256: hash })
    seen.add(path.toLowerCase())
  }
  if (files.length + 1 > limits.maxFiles) problems.push(`It lists ${files.length + 1} files. A package holds up to ${limits.maxFiles}.`)
  return { kind, formatVersion: formatVersion as number, name, gameSet: { id, version }, files }
}

/**
 * The one check, run on every package written or read. `files` holds the listed files that could be unpacked; one that
 * couldn't has its problem said already.
 */
async function check(manifest: Manifest, files: Map<string, Bytes>, limits: PackageLimits, problems: string[]): Promise<Map<string, unknown>> {
  const { kind, gameSet } = manifest
  const say = (path: string, problem: string) => problems.push(`${path}: ${problem}.`)
  const listed = new Set(manifest.files.map(f => f.path))
  const has = (path: string) => listed.has(path)
  const content = new Map<string, unknown>()

  checkPrivate(MANIFEST, { name: manifest.name }, say)
  for (const { path, type, size, sha256: hash } of manifest.files) {
    const max = maxBytesOf(kind, path, type, limits)
    if (max === null || typeOfPath(path) !== type) {
      say(path, `a ${kind} package can't hold this type of file here`)
      continue
    }
    const bytes = files.get(path)
    if (!bytes) continue
    if (bytes.length > max) say(path, `is ${sizeText(bytes.length)}. The most is ${sizeText(max)}`)
    if (bytes.length !== size) say(path, `is ${bytes.length} bytes, but the manifest says ${size}`)
    else if (await sha256(bytes) !== hash) say(path, "isn't the file the manifest describes (its SHA-256 is different)")
    if (path.startsWith('media/')) {
      checkPrivate(path, null, say)
      const problem = MEDIA_TYPES[type].problem(bytes)
      if (problem) say(path, problem)
      continue
    }
    const json = parseJson(bytes)
    if (!json) {
      say(path, "isn't valid JSON")
      continue
    }
    content.set(path, json.value)
    checkPrivate(path, json.value, say)
    if (kind === 'story') checkStory(path, json.value, gameSet.id, has, say)
    else if (path !== GAMESET_FILE) say(path, `a GameSet package has only ${GAMESET_FILE} in content/`)
    else checkGameSet(json.value, gameSet, limits.media.gameset.contentTypes, has, say)
  }
  if (kind === 'gameset' ? !has(GAMESET_FILE) : ![...listed].some(p => p.startsWith('content/'))) {
    problems.push(kind === 'gameset' ? `There is no ${GAMESET_FILE}, so there is no GameSet in the package.` : 'The package has nothing in it.')
  }
  return content
}

/** Makes a package. Throws a PackageError, with every problem, rather than make one the reader would refuse. */
export async function writePackage(parts: PackageParts, limits = PACKAGE_LIMITS): Promise<Bytes> {
  // By path, so the same parts always make the same file.
  const files = new Map([...parts.files].sort(([a], [b]) => (a < b ? -1 : 1)))
  const listing: ManifestFile[] = []
  for (const [path, bytes] of files) listing.push({ path, type: typeOfPath(path) ?? 'unknown', size: bytes.length, sha256: await sha256(bytes) })
  const manifest = { kind: parts.kind, formatVersion: FORMAT_VERSION, name: parts.name, gameSet: { id: parts.gameSet.id, version: parts.gameSet.version }, files: listing }

  const problems: string[] = []
  const read = readManifest(manifest, limits, problems)
  if (read) await check(read, files, limits, problems)
  const packedManifest = jsonFile(manifest)
  if (packedManifest.length > limits.maxJsonBytes) problems.push(`${MANIFEST}: is ${sizeText(packedManifest.length)}. The most is ${sizeText(limits.maxJsonBytes)}.`)
  const total = listing.reduce((n, f) => n + f.size, packedManifest.length)
  if (total > limits.maxUnpackedBytes) problems.push(`It is ${sizeText(total)} unpacked. The most is ${sizeText(limits.maxUnpackedBytes)}.`)
  if (problems.length) throw new PackageError(problems)
  return zip([[MANIFEST, packedManifest], ...files])
}

/**
 * Opens a package and checks all of it, before anything in it is used. A file is unpacked only when the manifest lists
 * it, and unpacking stops at the limits, whatever sizes the package claims.
 */
export async function readPackage(bytes: Bytes, limits = PACKAGE_LIMITS): Promise<ReadResult> {
  const problems: string[] = []
  const failed = (): ReadResult => ({ ok: false, problems })
  let left = limits.maxUnpackedBytes
  let full = false
  /** One file's bytes, or null once its problem is said. What it unpacked to counts even when it was too big to keep. */
  const take = async (entry: Parameters<typeof unpack>[0], max: number): Promise<Bytes | null> => {
    const cap = Math.min(max, left)
    try {
      const out = await unpack(entry, cap)
      left -= out.length
      return out
    } catch (err) {
      if (err instanceof TooBigError) {
        left -= cap
        full = cap < max
        problems.push(!full ? `${entry.path}: is more than ${sizeText(max)}, the most it may be.` : `It is more than ${sizeText(limits.maxUnpackedBytes)} unpacked, the most a package may be.`)
      } else if (err instanceof ZipError) problems.push(err.message)
      else throw err
      return null
    }
  }

  let entries: ReturnType<typeof openZip>
  try {
    entries = openZip(bytes, limits.maxFiles)
  } catch (err) {
    if (!(err instanceof ZipError)) throw err
    problems.push(err.message)
    return failed()
  }
  const first = entries.find(e => e.path === MANIFEST)
  if (!first) {
    problems.push(`There is no ${MANIFEST}, so this isn't a package.`)
    return failed()
  }
  const packedManifest = await take(first, limits.maxJsonBytes)
  if (!packedManifest) return failed()
  const raw = parseJson(packedManifest)
  if (!raw) {
    problems.push(`${MANIFEST}: isn't valid JSON.`)
    return failed()
  }
  const manifest = readManifest(raw.value, limits, problems)
  if (!manifest) return failed()

  const listed = new Map(manifest.files.map(f => [f.path, f]))
  const packed = new Set(entries.map(e => e.path))
  for (const { path } of manifest.files) if (!packed.has(path)) problems.push(`${path}: is listed, but isn't in the package.`)
  const files = new Map<string, Bytes>()
  for (const entry of entries) {
    if (entry === first) continue
    const file = listed.get(entry.path)
    if (!isPath(entry.path)) problems.push(`${JSON.stringify(entry.path)} isn't a path a package may have.`)
    else if (!file) problems.push(`${entry.path}: is in the package, but isn't listed.`)
    else {
      // A type the package may not hold is said by the check, and never unpacked.
      const max = maxBytesOf(manifest.kind, file.path, file.type, limits)
      const out = max === null ? null : await take(entry, max)
      if (out) files.set(entry.path, out)
      if (full) return failed()
    }
  }
  const content = await check(manifest, files, limits, problems)
  // In the manifest's order, whatever order the ZIP has them in.
  return problems.length ? failed() : { ok: true, package: { manifest, files: new Map(manifest.files.map(f => [f.path, files.get(f.path)!])), content } }
}
