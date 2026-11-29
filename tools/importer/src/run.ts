/** One run: check the source, read its files, and write the stamped catalog with a copy of the license. */
import { createHash } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { basename, extname, join, relative, sep } from 'node:path'
import { uncovered } from './coverage.ts'
import { discover, type Group, type Property } from './discover.ts'
import { approvedSource, parseManifest, Refusal } from './manifest.ts'

export interface RunOptions {
  manifestPath: string
  sourceId: string
  sourceVersion: string
  /** The date the data and its license were downloaded, YYYY-MM-DD. */
  downloaded: string
  /** The license as it read on that date. */
  licensePath: string
  /** JSON files, or folders of them. */
  inputs: string[]
  outDir: string
}

export interface Catalog {
  format: 1
  source: {
    id: string
    name: string
    version: string
    license: string
    attribution: string
    downloaded: string
    url: string | null
    conditions: string[]
    aiTraining: string | null
    licenseFile: string
    licenseSha256: string
  }
  files: { file: string; sha256: string; groups: (Group & { sourceId: string })[]; properties: Property[] }[]
}

const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')

function isDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false
  const date = new Date(`${text}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text)
}

/** The JSON files named by the inputs. A folder means every `.json` file in it. Labels hold no local paths. */
function inputFiles(inputs: string[]): { path: string; label: string }[] {
  const files = inputs.flatMap((input) => {
    if (!statSync(input).isDirectory()) return [{ path: input, label: basename(input) }]
    return readdirSync(input, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.json'))
      .map((entry) => {
        const path = join(entry.parentPath, entry.name)
        return { path, label: [basename(input), ...relative(input, path).split(sep)].join('/') }
      })
      .sort((a, b) => (a.label < b.label ? -1 : 1))
  })
  if (files.length === 0) throw new Refusal('There are no JSON files to read')
  const labels = new Set(files.map((file) => file.label))
  if (labels.size !== files.length) throw new Refusal('Two inputs have the same file name. Pass their folder instead')
  return files
}

export function run(options: RunOptions): { catalog: Catalog; catalogPath: string } {
  // The source is checked before any of its data is read.
  const source = approvedSource(parseManifest(readFileSync(options.manifestPath, 'utf8')), options.sourceId)
  // The version names the output folder.
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(options.sourceVersion)) {
    throw new Refusal('The source version may hold only letters, digits, dots, hyphens and underscores')
  }
  if (!isDate(options.downloaded)) throw new Refusal('The download date must be a real date written YYYY-MM-DD')
  const license = readFileSync(options.licensePath)
  if (license.toString('utf8').trim() === '') throw new Refusal('The license file is empty')
  const licenseFile = `license${extname(options.licensePath) || '.txt'}`

  // Every file is read and profiled before anything is written.
  const files = inputFiles(options.inputs).map(({ path, label }) => {
    const bytes = readFileSync(path)
    let data: unknown
    try {
      // JSON.parse only: imported data never runs as code.
      data = JSON.parse(bytes.toString('utf8').replace(/^﻿/, ''))
    } catch (error) {
      throw new Refusal(`${label} is not valid JSON: ${(error as Error).message}`)
    }
    const found = discover(data)
    const missed = uncovered(data, found)
    if (missed.length > 0) throw new Error(`${label}: the catalog missed ${missed.slice(0, 5).join(', ')}`)
    return {
      file: label,
      sha256: sha256(bytes),
      groups: found.groups.map((group) => ({ sourceId: source.id, ...group })),
      properties: found.properties,
    }
  })

  const catalog: Catalog = {
    format: 1,
    source: {
      id: source.id,
      name: source.name,
      version: options.sourceVersion,
      license: source.license,
      attribution: source.attribution!,
      downloaded: options.downloaded,
      url: source.url ?? null,
      conditions: source.conditions ?? [],
      aiTraining: source.aiTraining ?? null,
      licenseFile,
      licenseSha256: sha256(license),
    },
    files,
  }
  const folder = join(options.outDir, source.id, options.sourceVersion)
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, licenseFile), license)
  const catalogPath = join(folder, 'catalog.json')
  writeFileSync(catalogPath, `${JSON.stringify(catalog, null, 2)}\n`)
  return { catalog, catalogPath }
}
