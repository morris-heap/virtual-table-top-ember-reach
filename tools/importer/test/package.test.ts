import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { deflateRawSync, inflateRawSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import app from '../../../data/app.json'
import { MEDIA_TYPES } from '../src/package/media.ts'
import { FORMAT_VERSION, jsonFile, PACKAGE_LIMITS, PackageError, readPackage, writePackage, type Bytes, type PackageLimits, type PackageParts } from '../src/package/package.ts'
import { openZip, unpack, zip } from '../src/package/zip.ts'

const bytes = (s: string): Bytes => Uint8Array.from(s, c => c.charCodeAt(0))
const text = (s: string): Bytes => new TextEncoder().encode(s)
const webp = (fill = 'art') => bytes(`RIFF\x10\0\0\0WEBPVP8 ${fill}\0\xff\x80`)
const svg = (inside: string, root = '') => text(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"${root}>${inside}</svg>`)

const GAME = { id: 'tidewrack', version: '1.2.0' }

/** A made-up story in a made-up GameSet: a world, two Sagas that share an adventure, a map, a scene image and a portrait. */
const story = () => ({
  mythos: { gameSet: GAME.id, title: 'The Drowned Coast', entries: [{ id: 'bay', type: 'region', name: 'The Bay', text: 'Grey — and “cold”.', gmNotes: 'It wakes.' }] },
  first: { gameSet: GAME.id, title: 'Low water', mythos: { $file: 'content/mythos/coast.json' }, adventures: [{ $file: 'content/adventures/wreck.json' }, { source: 'builtin', id: 'the-lamp' }] },
  second: { gameSet: GAME.id, title: 'High water', mythos: null, adventures: [{ $file: 'content/adventures/wreck.json' }] },
  wreck: {
    gameSet: GAME.id, title: 'The wreck',
    enemies: [{ id: 'crab', name: 'Crab', portrait: { $file: 'media/crab.webp' } }],
    npcs: [{ id: 'pilot', name: 'Pilot' }],
    images: [{ id: 'hull', name: 'The hull', file: { $file: 'media/hull.webp' } }],
    scenes: [
      { id: 'one', enemies: [{ id: 'crab', count: 2 }], npcs: ['pilot'], stage: { kind: 'map', map: { $file: 'content/maps/deck.json' } } },
      { id: 'two', stage: { kind: 'image', imageId: 'hull' } },
      { id: 'three', stage: { kind: 'slides', imageIds: ['hull', 'hull'] } },
      { id: 'four', stage: { kind: 'map', map: { source: 'builtin', id: 'the-hold' } } },
    ],
  },
  deck: { gameSet: GAME.id, name: 'Deck', mythos: { $file: 'content/mythos/coast.json' }, objects: [{ id: 'o1', props: { sound: 'https://example.com/0f8fad5b-d9cb-469f-a165-70867728950e.mp3' } }] },
})
type Story = ReturnType<typeof story>

function parts(change: (s: Story) => void = () => {}, more: Record<string, Bytes> = {}): PackageParts {
  const s = story()
  change(s)
  return {
    kind: 'story', name: 'The Drowned Coast', gameSet: GAME,
    files: new Map(Object.entries({
      'content/mythos/coast.json': jsonFile(s.mythos),
      'content/sagas/low.json': jsonFile(s.first),
      'content/sagas/high.json': jsonFile(s.second),
      'content/adventures/wreck.json': jsonFile(s.wreck),
      'content/maps/deck.json': jsonFile(s.deck),
      'media/hull.webp': webp('hull'),
      'media/crab.webp': webp('crab'),
      ...more,
    })),
  }
}

const gameSet = (more: Record<string, Bytes> = {}): PackageParts => ({
  kind: 'gameset', name: 'Tidewrack', gameSet: GAME,
  files: new Map(Object.entries({
    'content/gameset.json': text(`{"gameSet":"tidewrack",  "version":"1.2.0","table":{"empty":{"logo":{"image":"gamesets/tidewrack/logo.svg"}}}}`),
    'media/gamesets/tidewrack/logo.svg': svg('<path d="M0 0h8"/>'),
    ...more,
  })),
})

const problemsOf = async (file: Bytes, limits?: PackageLimits) => {
  const r = await readPackage(file, limits)
  return r.ok ? [] : r.problems
}
const refusedBy = async (p: PackageParts, limits?: PackageLimits) => {
  try {
    await writePackage(p, limits)
  } catch (err) {
    if (err instanceof PackageError) return err.problems
    throw err
  }
  return []
}

/** Takes a good package apart, lets a test spoil it, and packs it again without any check. */
async function spoiled(change: (files: Map<string, Bytes>, manifest: any) => void, from = parts()): Promise<Bytes> {
  const files = new Map<string, Bytes>()
  for (const e of openZip(await writePackage(from), 100)) files.set(e.path, await unpack(e, 1e6))
  const manifest = JSON.parse(new TextDecoder().decode(files.get('manifest.json')))
  files.delete('manifest.json')
  change(files, manifest)
  return zip([['manifest.json', jsonFile(manifest)], ...files])
}

/** Another tool to check the ZIP against. CI has it; a computer without it skips that one test. */
const python = process.platform === 'win32' ? 'python' : 'python3'
const hasPython = spawnSync(python, ['--version']).status === 0

describe('writing and reading', () => {
  it.each([['story', parts()], ['gameset', gameSet()]])('gives a %s back byte for byte', async (_, p) => {
    const r = await readPackage(await writePackage(p))
    if (!r.ok) throw new Error(r.problems.join('\n'))
    expect(r.package.manifest).toMatchObject({ kind: p.kind, formatVersion: FORMAT_VERSION, name: p.name, gameSet: GAME })
    expect([...r.package.files.keys()].sort()).toEqual([...p.files.keys()].sort())
    for (const [path, b] of p.files) expect(r.package.files.get(path), path).toEqual(b)
    for (const [path, value] of r.package.content) expect(value).toEqual(JSON.parse(new TextDecoder().decode(p.files.get(path))))
  })

  it('makes the same file from the same parts, in any order', async () => {
    const p = parts()
    const file = await writePackage(p)
    expect(await writePackage({ ...p, files: new Map([...p.files].reverse()) })).toEqual(file)
  })

  it('packs a big file that needs many pieces', async () => {
    const big = JSON.stringify({ ...story().mythos, notes: Array.from({ length: 60_000 }, (_, i) => Math.imul(i, 2654435761)) })
    const p = parts(undefined, { 'content/mythos/big.json': text(big) })
    const r = await readPackage(await writePackage(p))
    expect(r.ok && r.package.files.get('content/mythos/big.json')).toEqual(text(big))
  })

  it.skipIf(!hasPython)('is a ZIP other tools read, and reads one they made', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'package-'))
    try {
      const file = join(dir, 'a.zip')
      writeFileSync(file, await writePackage(parts()))
      // Python's own zipfile: it checks every file, then packs them again its own way, folders and a comment included.
      const script = `
import sys, zipfile
a = zipfile.ZipFile(sys.argv[1])
assert a.testzip() is None
with zipfile.ZipFile(sys.argv[2], 'w', zipfile.ZIP_DEFLATED) as b:
    b.comment = b'made elsewhere'
    b.mkdir('content') if hasattr(b, 'mkdir') else None
    for n in a.namelist(): b.writestr(n, a.read(n))
`
      execFileSync(python, ['-I', '-c', script, file, join(dir, 'b.zip')])
      expect(await problemsOf(new Uint8Array(readFileSync(join(dir, 'b.zip'))))).toEqual([])
    } finally {
      rmSync(dir, { recursive: true })
    }
  })
})

describe('the manifest', () => {
  it.each<[string, (m: any) => void, RegExp]>([
    ['an unknown kind', m => { m.kind = 'character' }, /doesn't know this kind of package: "character"/],
    ['no kind', m => { delete m.kind }, /doesn't know this kind of package: none given/],
    ['a newer format', m => { m.formatVersion = FORMAT_VERSION + 1 }, /newer version of the app/],
    ['no format', m => { m.formatVersion = '1' }, /which format version/],
    ['no name', m => { m.name = ' ' }, /name must be 1 to/],
    ['no GameSet', m => { m.gameSet = { id: 'tidewrack' } }, /doesn't name a GameSet/],
    ['no list of files', m => { m.files = null }, /doesn't list the package's files/],
    ['a file with no hash', m => { delete m.files[0].sha256 }, /without its type, size and SHA-256/],
    ['a file listed twice', m => { m.files.push(m.files[0]) }, /listed twice/],
    ['a wrong size', m => { m.files[0].size++ }, /but the manifest says/],
    ['a wrong hash', m => { m.files[0].sha256 = '0'.repeat(64) }, /SHA-256 is different/],
    ['a type the file is not', m => { m.files.at(-1).type = 'image/jpeg' }, /can't hold this type of file/],
  ])('refuses %s', async (_, change, problem) => {
    expect((await problemsOf(await spoiled((_f, m) => change(m)))).join('\n')).toMatch(problem)
  })

  it('refuses a file that is missing, one that is not listed, and one that was changed', async () => {
    const problems = await problemsOf(await spoiled(files => {
      files.delete('media/hull.webp')
      files.set('media/extra.webp', webp())
      files.set('media/crab.webp', webp('CRAB'))
    }))
    expect(problems).toEqual([
      "media/hull.webp: is listed, but isn't in the package.",
      "media/extra.webp: is in the package, but isn't listed.",
      "media/crab.webp: isn't the file the manifest describes (its SHA-256 is different).",
    ])
  })

  it('refuses a ZIP with no manifest, or one that is not JSON', async () => {
    expect(await problemsOf(await zip([['a.txt', text('hello')]]))).toEqual(["There is no manifest.json, so this isn't a package."])
    expect(await problemsOf(await zip([['manifest.json', text('{')]]))).toEqual(["manifest.json: isn't valid JSON."])
    expect(await problemsOf(await zip([['manifest.json', text('[]')]]))).toEqual(["manifest.json isn't a package's manifest."])
  })
})

describe('paths', () => {
  it.each(['../evil.webp', 'media/../../evil.webp', '/media/a.webp', 'media\\a.webp', 'C:/a.webp', 'media/./a.webp', 'media//a.webp', 'media/.hidden.webp', 'other/a.webp', 'media/a b.webp', `media/${'a'.repeat(200)}.webp`])(
    'refuses %s, listed or not, written or read', async path => {
      const wrong = "isn't a path a package may have"
      expect((await refusedBy(parts(undefined, { [path]: webp() }))).join()).toContain(wrong)
      expect((await problemsOf(await spoiled(f => { f.set(path, webp()) }))).join()).toContain(wrong)
      expect((await problemsOf(await spoiled((f, m) => {
        f.set(path, webp())
        m.files.push({ ...m.files.at(-1), path })
      }))).join()).toContain(wrong)
    })
})

describe('limits', () => {
  const limits = (over: Partial<PackageLimits>): PackageLimits => ({ ...PACKAGE_LIMITS, ...over })
  const unpackedSize = async (file: Bytes) => openZip(file, 100).reduce((n, e) => n + e.claimed, 0)

  it('come from the product settings, and name only types the app knows', () => {
    expect(PACKAGE_LIMITS).toMatchObject(app.package.limits)
    for (const { contentTypes } of Object.values(PACKAGE_LIMITS.media)) for (const t of contentTypes) expect(MEDIA_TYPES).toHaveProperty([t])
  })

  it('refuses too many files, before it unpacks any', async () => {
    const file = await writePackage(parts())
    expect(await problemsOf(file, limits({ maxFiles: 8 }))).toEqual([])
    expect(await problemsOf(file, limits({ maxFiles: 7 }))).toEqual(['It holds 8 files. A package holds up to 7.'])
    expect((await refusedBy(parts(), limits({ maxFiles: 7 }))).join()).toContain('up to 7')
  })

  it('refuses a package that unpacks to more than the limit, and takes one exactly at it', async () => {
    const file = await writePackage(parts())
    const size = await unpackedSize(file)
    expect(await problemsOf(file, limits({ maxUnpackedBytes: size }))).toEqual([])
    expect((await problemsOf(file, limits({ maxUnpackedBytes: size - 1 }))).join()).toContain('the most a package may be')
    expect(await refusedBy(parts(), limits({ maxUnpackedBytes: size }))).toEqual([])
    expect((await refusedBy(parts(), limits({ maxUnpackedBytes: size - 1 }))).join()).toContain('unpacked')
  })

  it('refuses a file over the size for its type', async () => {
    const { maxBytes } = PACKAGE_LIMITS.media.story
    const image = (size: number) => {
      const out = new Uint8Array(size)
      out.set(webp())
      return out
    }
    expect(await refusedBy(parts(undefined, { 'media/big.webp': image(maxBytes) }))).toEqual([])
    expect((await refusedBy(parts(undefined, { 'media/big.webp': image(maxBytes + 1) }))).join()).toMatch(/media\/big\.webp: is .* The most is/)
    const file = await spoiled((f, m) => {
      f.set('media/big.webp', image(maxBytes + 1))
      m.files.push({ ...m.files.at(-1), path: 'media/big.webp' })
    })
    expect(await problemsOf(file)).toEqual(['media/big.webp: is more than 200 KB, the most it may be.'])
  })

  it('stops a bomb while it unpacks, whatever size the ZIP and the manifest claim', async () => {
    const file = await spoiled((f, m) => {
      f.set('content/mythos/bomb.json', new Uint8Array(64 * 1024 * 1024))
      m.files.push({ ...m.files[0], path: 'content/mythos/bomb.json', size: 10 })
    })
    // Both of the ZIP's own records of its size say 10 bytes too.
    const view = new DataView(file.buffer)
    let changed = 0
    for (let i = 0; i + 4 <= file.length; i++) {
      if (view.getUint32(i, true) === 64 * 1024 * 1024) {
        view.setUint32(i, 10, true)
        changed++
      }
    }
    expect(changed).toBe(2)
    expect(await problemsOf(file)).toEqual(['content/mythos/bomb.json: is more than 4 MB, the most it may be.'])
  })
})

describe('the ZIP file', () => {
  it('refuses what is not one, and one cut short or added to', async () => {
    const file = await writePackage(parts())
    const notZip = ["This isn't a ZIP file, or part of it is missing."]
    expect(await problemsOf(new Uint8Array(0))).toEqual(notZip)
    expect(await problemsOf(text('hello, this is not a ZIP file at all'))).toEqual(notZip)
    expect(await problemsOf(file.slice(0, -5))).toEqual(notZip)
    expect(await problemsOf(new Uint8Array([...file, 0]))).toEqual(notZip)
    expect(await problemsOf(new Uint8Array([0, ...file]))).toEqual(['The ZIP file is damaged.'])
  })

  it('says something is wrong for any one byte changed, and never throws', async () => {
    const file = await writePackage(gameSet())
    let unnoticed = 0
    for (let i = 0; i < file.length; i++) {
      const copy = file.slice()
      copy[i] ^= 0x5a
      const r = await readPackage(copy)
      // A changed date or version in a header is harmless, and then what comes out is still what went in.
      if (r.ok) {
        unnoticed++
        expect([...r.package.files.values()]).toEqual([...gameSet().files.values()])
      } else expect(r.problems.length).toBeGreaterThan(0)
    }
    expect(unnoticed).toBeLessThan(file.length / 4)
  })

  it('refuses a name that is there twice, even in another case', async () => {
    expect(await problemsOf(await zip([['media/a.webp', webp()], ['media/A.webp', webp()]]))).toEqual(['media/A.webp is in the ZIP file twice.'])
  })

  it('compresses as every other tool does', async () => {
    const data = text('tide '.repeat(5000))
    const [entry] = openZip(await zip([['a', data]]), 1)
    expect(entry.data.length).toBeLessThan(data.length / 10)
    expect(new Uint8Array(inflateRawSync(entry.data))).toEqual(data)
    expect(await unpack({ ...entry, data: new Uint8Array(deflateRawSync(data)) }, data.length)).toEqual(data)
  })
})

describe('references in a story', () => {
  it.each<[string, (s: any) => void, string]>([
    ['an adventure that is not there', s => { s.first.adventures[0].$file = 'content/adventures/gone.json' }, "adventures[0] names content/adventures/gone.json, which isn't in the package"],
    ['a Mythos that is not there', s => { s.deck.mythos.$file = 'content/mythos/gone.json' }, "mythos names content/mythos/gone.json, which isn't in the package"],
    ['a map that is not there', s => { s.wreck.scenes[0].stage.map.$file = 'content/maps/gone.json' }, "scenes[0].stage.map names content/maps/gone.json, which isn't in the package"],
    ['a reference with more in it', s => { s.first.mythos.id = 'x' }, "mythos isn't a reference the app can read"],
    ['a Mythos where an adventure goes', s => { s.first.adventures[0].$file = 'content/mythos/coast.json' }, 'adventures[0] must name an adventure in the package, or a built-in one'],
    ['an image where a map goes', s => { s.wreck.scenes[0].stage.map = { $file: 'media/hull.webp' } }, 'scenes[0].stage.map must name a map in the package, or a built-in one'],
    ['a map where a portrait goes', s => { s.wreck.enemies[0].portrait = { $file: 'content/maps/deck.json' } }, 'enemies[0].portrait must name an image in the package'],
    ['an image with no file', s => { delete s.wreck.images[0].file }, 'images[0].file must name an image in the package'],
    ['a scene image it does not have', s => { s.wreck.scenes[1].stage.imageId = 'mast' }, `scenes[1].stage.imageId names "mast", which isn't one of the adventure's images`],
    ['a slide it does not have', s => { s.wreck.scenes[2].stage.imageIds[1] = 'mast' }, `scenes[2].stage.imageIds[1] names "mast", which isn't one of the adventure's images`],
    ['a foe it does not have', s => { s.wreck.scenes[0].enemies[0].id = 'eel' }, `scenes[0].enemies[0] names "eel", which isn't one of the adventure's enemies`],
    ['an NPC it does not have', s => { s.wreck.scenes[0].npcs[0] = 'cook' }, `scenes[0].npcs[0] names "cook", which isn't one of the adventure's npcs`],
    ['two foes with one id', s => { s.wreck.enemies.push({ id: 'crab' }) }, 'enemies[1] has the id "crab", which another one has'],
    ['content for another GameSet', s => { s.deck.gameSet = 'other' }, 'is for the GameSet "other", but the package is for "tidewrack"'],
  ])('refuses %s', async (_, change, problem) => {
    const problems = await refusedBy(parts(change))
    expect(problems).toHaveLength(1)
    expect(problems[0]).toContain(problem)
  })

  it('reports every problem at once', async () => {
    const problems = await refusedBy(parts(s => {
      s.wreck.scenes[1].stage = { kind: 'image', imageId: 'mast' }
      s.deck.gameSet = 'other'
      s.second.adventures[0].$file = 'content/adventures/gone.json'
    }, { 'media/a.txt': text('x') }))
    expect(problems).toHaveLength(4)
  })

  it('refuses a folder it does not know, content that is not JSON, and an empty package', async () => {
    expect((await refusedBy(parts(undefined, { 'content/characters/a.json': jsonFile({}) }))).join()).toContain("isn't in a folder a story package has")
    expect(await refusedBy(parts(undefined, { 'content/maps/bad.json': text('{') }))).toEqual(["content/maps/bad.json: isn't valid JSON."])
    expect(await refusedBy({ ...parts(), files: new Map() })).toEqual(['The package has nothing in it.'])
  })

  it('reads very deep content without failing', async () => {
    const deep = text(`{"gameSet":"tidewrack","x":${'['.repeat(100_000)}${']'.repeat(100_000)}}`)
    expect(await refusedBy(parts(undefined, { 'content/maps/deep.json': deep }))).toEqual([])
  })
})

describe('nothing of an account', () => {
  const uuid = '0f8fad5b-d9cb-469f-a165-70867728950e'
  it.each<[string, (s: any) => void]>([
    ['an owner', s => { s.deck.ownerId = 'someone' }],
    ['a stored id', s => { s.first.mythosId = uuid }],
    ['a stored id as a key', s => { s.deck.places = { [uuid]: 1 } }],
    ['a storage key', s => { s.wreck.npcs[0].art = `${uuid}/${uuid}` }],
    ['a one-way storage key', s => { s.wreck.npcs[0].art = `scene/${'a1'.repeat(16)}/${'b2'.repeat(16)}` }],
    ['an uploaded image\'s id', s => { s.wreck.npcs[0].art = 'img-0f8fad5b-d9cb' }],
    ['a signed link', s => { s.wreck.npcs[0].art = 'https://bucket.example/a?X-Amz-Signature=abc' }],
    ['a player ID', s => { s.mythos.entries[0].by = `${app.playerIdPrefix}-AB2CD` }],
  ])('refuses %s', async (_, change) => {
    expect((await refusedBy(parts(change))).join()).toMatch(/which a package never does/)
  })

  it('refuses a file named after a stored id', async () => {
    expect((await refusedBy(parts(undefined, { [`media/${uuid}.webp`]: webp() }))).join()).toContain('is named after')
  })
})

describe('media', () => {
  it('refuses a file that is not what its name says, and one the app does not know', async () => {
    expect(await refusedBy(parts(undefined, { 'media/a.webp': text('<html>') }))).toEqual(["media/a.webp: isn't the type of file its name says."])
    expect((await refusedBy(parts(undefined, { 'media/a.html': text('<html>') }))).join()).toContain("can't hold this type of file")
    expect((await refusedBy(parts(undefined, { 'media/a.json': text('{}') }))).join()).toContain("can't hold this type of file")
  })

  it('takes no SVG in a story, even a harmless one', async () => {
    expect((await refusedBy(parts(undefined, { 'media/a.svg': svg('<path d="M0 0"/>') }))).join()).toContain("a story package can't hold this type of file")
  })

  it.each<[string, Bytes]>([
    ['a script', svg('<script>alert(1)</script>')],
    ['a script in a namespace', svg('<x:script>alert(1)</x:script>')],
    ['an event', svg('<path onload="alert(1)" d="M0 0"/>')],
    ['an event on the root', svg('', ' onload="alert(1)"')],
    ['HTML', svg('<foreignObject><body/></foreignObject>')],
    ['a link', svg('<a href="javascript:alert(1)"><path d="M0 0"/></a>')],
    ['another file', svg('<use href="https://example.com/a.svg#b"/>')],
    ['an image', svg('<image href="#a"/>')],
    ['a hidden address', svg('<path fill="u&#114;l(https://example.com)"/>')],
    ['a style that loads', svg('<style>@import "https://example.com/a.css";</style>')],
    ['a style that loads a picture', svg('<style>path { fill: url(https://example.com/a) }</style>')],
    ['a style with an escape', svg('<style>path { fill: \\75rl(https://example.com/a) }</style>')],
    ['an animation', svg('<set attributeName="href" to="javascript:alert(1)"/>')],
    ['a doctype', text('<!DOCTYPE svg [<!ENTITY a "b">]><svg xmlns="http://www.w3.org/2000/svg"/>')],
    ['a stylesheet', text('<?xml-stylesheet href="a.css"?><svg xmlns="http://www.w3.org/2000/svg"/>')],
    ['hidden markup', svg('<![CDATA[<script/>]]>')],
    ['an attribute without quotes', svg('<path onload=alert(1) />')],
    ['a comment that never ends', svg('<!-- <path/>')],
    ['a comment that ends twice', svg('<!-- a -- b -->')],
    ['another root', text('<html><svg/></html>')],
    ['another namespace', text('<svg xmlns="http://www.w3.org/1999/xhtml"/>')],
  ])('refuses an SVG with %s', async (_, file) => {
    expect(await refusedBy(gameSet({ 'media/a.svg': file }))).toHaveLength(1)
  })

  it('reads an SVG made to be slow without hanging', async () => {
    const { maxBytes } = PACKAGE_LIMITS.media.gameset
    for (const piece of ['<!--', '<a ', '<a a="" ', ' ', 'url( ']) {
      const start = performance.now()
      await refusedBy(gameSet({ 'media/a.svg': text(piece.repeat(Math.floor(maxBytes / piece.length))) }))
      expect(performance.now() - start, piece).toBeLessThan(2000)
    }
  })

  it('takes an SVG of shapes, colours and its own styles', async () => {
    const file = text('<?xml version="1.0" encoding="UTF-8"?>\n<!-- a > b --><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><title>A &amp; B</title><defs><linearGradient id="a"><stop offset="0" stop-color="#fff"/></linearGradient></defs><path d="M0 0h8" fill="url(#a)"/><use href="#a"/></svg>')
    expect(await refusedBy(gameSet({ 'media/a.svg': file }))).toEqual([])
  })
})

describe('a GameSet package', () => {
  it('refuses a picture its version names that is not there', async () => {
    const p = gameSet()
    p.files.delete('media/gamesets/tidewrack/logo.svg')
    expect(await refusedBy(p)).toEqual(["content/gameset.json: table.empty.logo.image names gamesets/tidewrack/logo.svg, which isn't in the package."])
  })

  it('refuses another version than the manifest says, more content, and no version at all', async () => {
    expect((await refusedBy({ ...gameSet(), gameSet: { ...GAME, version: '1.3.0' } })).join()).toContain('is tidewrack 1.2.0, but the manifest says tidewrack 1.3.0')
    expect((await refusedBy(gameSet({ 'content/more.json': jsonFile({}) }))).join()).toContain('has only content/gameset.json')
    const { files, ...rest } = gameSet()
    files.delete('content/gameset.json')
    expect((await refusedBy({ ...rest, files })).join()).toContain('there is no GameSet in the package')
  })
})

/** The newest version of every GameSet we have, as it is. None is named here. */
describe('the GameSets we have', () => {
  const root = join(import.meta.dirname, '../../..')
  const read = (path: string): Bytes => new Uint8Array(readFileSync(join(root, path)))
  const sets = readdirSync(join(root, 'data/gamesets'), { withFileTypes: true }).filter(d => d.isDirectory()).map(d => {
    const newest = readdirSync(join(root, 'data/gamesets', d.name, 'versions')).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).at(-1)!
    return [d.name, newest] as const
  })

  it.each(sets)('%s %s goes in with its pictures, and comes out the same', async (id, newest) => {
    const version = read(`data/gamesets/${id}/versions/${newest}`)
    const p: PackageParts = { kind: 'gameset', name: id, gameSet: { id, version: newest.replace('.json', '') }, files: new Map([['content/gameset.json', version]]) }
    // The check itself says which pictures the version names.
    const missing = (await refusedBy(p)).map(problem => / names (\S+), which isn't in the package\.$/.exec(problem)?.[1] ?? problem)
    expect(missing.length).toBeGreaterThan(0)
    for (const path of missing) p.files.set(`media/${path}`, read(`app/public/${path}`))
    const r = await readPackage(await writePackage(p))
    expect(r.ok && r.package.files.get('content/gameset.json')).toEqual(version)
    expect(r.ok && r.package.files.size).toBe(1 + new Set(missing).size)
  })
})
