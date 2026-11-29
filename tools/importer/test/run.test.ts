import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { approvedSource, parseManifest, Refusal } from '../src/manifest.ts'
import { run, type Catalog, type RunOptions } from '../src/run.ts'

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))

const source = (over: object = {}) => ({
  id: 'made-up',
  name: 'Made-up game',
  status: 'approved',
  license: 'CC-BY-4.0',
  attribution: 'Made-up game by Nobody',
  ...over,
})

describe('the manifest', () => {
  const check = (sources: object[], id = 'made-up') => () =>
    approvedSource(parseManifest(JSON.stringify({ sources })), id)

  it('allows an approved source with attribution', () => {
    expect(check([source()])().name).toBe('Made-up game')
  })

  it('refuses a source that is not listed', () => {
    expect(check([source()], 'other')).toThrow(/not listed/)
  })

  it.each(['hold', 'excluded', 'Approved', ''])('refuses a source whose status is "%s"', (status) => {
    expect(check([source({ status, reason: 'terms not read' })])).toThrow(/not "approved": terms not read/)
  })

  it.each([null, undefined, '', '  \n', 1])('refuses an approved source whose attribution is %j', (attribution) => {
    expect(check([source({ attribution })])).toThrow(/no attribution/)
  })

  it('refuses a source with no license, a repeated id or an unsafe id', () => {
    expect(check([source({ license: '' })])).toThrow(/no license/)
    expect(check([source(), source({ status: 'excluded' })])).toThrow(/more than once/)
    expect(check([source({ id: '../data' })], '../data')).toThrow(/safe folder name/)
  })

  it('refuses a manifest with no source list', () => {
    expect(() => parseManifest('{}')).toThrow(Refusal)
  })

  it('in the repository, refuses everything that is not approved and credited', () => {
    const manifest = parseManifest(readFileSync(here('../data-sources.json'), 'utf8'))
    expect(manifest.sources.length).toBeGreaterThan(0)
    for (const listed of manifest.sources) {
      const attempt = () => approvedSource(manifest, listed.id)
      if (listed.status === 'approved' && listed.attribution) expect(attempt().id).toBe(listed.id)
      else expect(attempt).toThrow(Refusal)
    }
    expect(approvedSource(manifest, 'emberreach').id).toBe('emberreach')
  })
})

describe('a run', () => {
  let dir: string
  let options: RunOptions
  const license = 'Do as you like, with credit.\n'

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'importer-'))
    mkdirSync(join(dir, 'input', 'deep'), { recursive: true })
    writeFileSync(join(dir, 'input', 'b.json'), '﻿{"rows": [{"v": "+1BC"}]}')
    writeFileSync(join(dir, 'input', 'deep', 'a.JSON'), '[{"n": 1}]')
    writeFileSync(join(dir, 'input', 'notes.txt'), 'not data')
    writeFileSync(join(dir, 'LICENSE'), license)
    writeFileSync(
      join(dir, 'manifest.json'),
      JSON.stringify({ sources: [source(), source({ id: 'held', status: 'hold' })] }),
    )
    options = {
      manifestPath: join(dir, 'manifest.json'),
      sourceId: 'made-up',
      sourceVersion: '1.2',
      downloaded: '2026-11-29',
      licensePath: join(dir, 'LICENSE'),
      inputs: [join(dir, 'input')],
      outDir: join(dir, 'out'),
    }
  })

  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('stamps the catalog and keeps a copy of the license', () => {
    const { catalogPath } = run(options)
    expect(catalogPath).toBe(join(dir, 'out', 'made-up', '1.2', 'catalog.json'))
    const written = JSON.parse(readFileSync(catalogPath, 'utf8')) as Catalog
    expect(written.source).toMatchObject({
      id: 'made-up',
      version: '1.2',
      license: 'CC-BY-4.0',
      attribution: 'Made-up game by Nobody',
      downloaded: '2026-11-29',
      licenseFile: 'license.txt',
      licenseSha256: createHash('sha256').update(license).digest('hex'),
    })
    expect(readFileSync(join(dir, 'out', 'made-up', '1.2', 'license.txt'), 'utf8')).toBe(license)
    expect(written.files.map((f) => f.file)).toEqual(['input/b.json', 'input/deep/a.JSON'])
    for (const file of written.files) {
      expect(file.sha256).toMatch(/^[0-9a-f]{64}$/)
      for (const found of file.groups) expect(found.sourceId).toBe('made-up')
    }
    // No local paths in the output.
    expect(readFileSync(catalogPath, 'utf8')).not.toContain('importer-')
  })

  it('reads single files too', () => {
    const { catalog } = run({ ...options, inputs: [join(dir, 'input', 'b.json')] })
    expect(catalog.files.map((f) => f.file)).toEqual(['b.json'])
  })

  const refused: [string, Partial<RunOptions>, RegExp][] = [
    ['an unlisted source', { sourceId: 'other' }, /not listed/],
    ['a source on hold', { sourceId: 'held' }, /not "approved"/],
    ['a version that would leave the output folder', { sourceVersion: '../x' }, /version/],
    ['a date that does not exist', { downloaded: '2026-02-30' }, /date/],
    ['a date written another way', { downloaded: '29/11/2026' }, /date/],
  ]

  it.each(refused)('refuses %s and writes nothing', (_, change, message) => {
    expect(() => run({ ...options, ...change })).toThrow(message)
    expect(existsSync(options.outDir)).toBe(false)
  })

  it('checks the source before it reads any data', () => {
    expect(() => run({ ...options, sourceId: 'held', inputs: [join(dir, 'missing')] })).toThrow(/not "approved"/)
  })

  it('refuses a missing or empty license and writes nothing', () => {
    expect(() => run({ ...options, licensePath: join(dir, 'missing') })).toThrow()
    writeFileSync(join(dir, 'LICENSE'), ' \n')
    expect(() => run(options)).toThrow(/empty/)
    expect(existsSync(options.outDir)).toBe(false)
  })

  it('writes nothing when any input is not JSON, and never runs it', () => {
    writeFileSync(join(dir, 'input', 'z.json'), '(() => process.exit(1))()')
    expect(() => run(options)).toThrow(/input\/z.json is not valid JSON/)
    expect(existsSync(options.outDir)).toBe(false)
  })

  it('refuses a folder with no JSON, and two files with one name', () => {
    mkdirSync(join(dir, 'bare'))
    expect(() => run({ ...options, inputs: [join(dir, 'bare')] })).toThrow(/no JSON files/)
    const twice = join(dir, 'input', 'b.json')
    expect(() => run({ ...options, inputs: [twice, twice] })).toThrow(/same file name/)
  })
})

describe('the command', () => {
  const command = (...args: string[]) =>
    spawnSync(process.execPath, ['--import', 'tsx', here('../src/cli.ts'), ...args], {
      cwd: here('..'),
      encoding: 'utf8',
      env: { ...process.env, INIT_CWD: here('..') },
    })

  it('shows how to use it when a flag is missing', () => {
    const result = command('--source', 'emberreach')
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('Usage:')
  })

  it('refuses a source on hold, using the manifest in the repository', () => {
    const result = command(
      ...['--source', 'open5e', '--source-version', '1', '--downloaded', '2026-11-29'],
      ...['--license', 'licenses/emberreach.txt', 'package.json'],
    )
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('not "approved"')
  })

  it('catalogs every property in the Emberreach data', () => {
    const out = mkdtempSync(join(tmpdir(), 'importer-'))
    try {
      const result = command(
        ...['--source', 'emberreach', '--source-version', 'test', '--downloaded', '2026-11-29'],
        ...['--license', 'licenses/emberreach.txt', '--out', out, '../../data'],
      )
      // The run fails if the catalog misses any property.
      expect(result.stderr).toBe('')
      expect(result.status).toBe(0)
      const catalog = JSON.parse(readFileSync(join(out, 'emberreach', 'test', 'catalog.json'), 'utf8')) as Catalog
      const files = catalog.files.map((f) => f.file)
      expect(files).toContain('data/core.json')
      expect(files.some((f) => f.startsWith('data/adventures/'))).toBe(true)
    } finally {
      rmSync(out, { recursive: true, force: true })
    }
  }, 30_000)
})
