// Exporting a story (VTTER-324): what goes in, in what order, what is said to be left out, and that nothing of the account does.
// It packs for real and opens the file with the shared reader. The GameSet is a shipped one, whichever has a version.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import shipped from '../../data/gamesets/shipped.json'
import app from '../../data/app.json'
import { readPackage, type Bytes } from '../../tools/importer/src/package/package.ts'
import { openZip, unpack } from '../../tools/importer/src/package/zip.ts'

class ApiError extends Error {
  status: number
  constructor(message: string, status: number) { super(message); this.status = status }
}
/** What the API holds, by route. A thing that isn't here is a 404, as someone else's is. */
const db: Record<string, unknown> = {}
const calls: string[] = []
const get = async (path: string) => {
  calls.push(path)
  if (!(path in db)) throw new ApiError('Not found', 404)
  return structuredClone(db[path])
}
vi.mock('./api/client.ts', () => ({
  ApiError,
  call: (_method: string, path: string) => get(path),
  mythosApi: { get: (id: string) => get(`/mythos/${id}`) },
  sagasApi: { get: (id: string) => get(`/sagas/${id}`), shelf: () => get('/sagas?shelf=1') },
  adventuresApi: { get: (id: string) => get(`/adventures/${id}`) },
  mapsApi: { get: (id: string) => get(`/maps/${id}`) },
}))
const { gatherStory, packStory } = await import('./storyExport.ts')
const { fileName, missingImages } = await import('./engine/storyPackage.ts')

const [GAME, OTHER] = Object.keys(shipped.gameSets)
const uuid = (n: number) => `${String(n).repeat(8)}-1111-4111-8111-111111111111`
const SUB = 'f1bb9530-70a1-70ec-1234-abcdefabcdef'
const PLAYER = `${app.playerIdPrefix}-7KQ2MX`
const KEY = `scene/${'ab12'.repeat(8)}/${'cd34'.repeat(8)}`
const [WORLD, LOW, HIGH, ELSEWHERE, WRECK, CAVE, GONE, DECK] = [1, 2, 3, 4, 5, 6, 7, 8].map(uuid)
const HULL = 'img-0f8fad5b-d9cb'
const TIDE = 'img-1f8fad5b-d9cb'
const link = (name: string) => `https://bucket.test/${KEY}/${name}?X-Amz-Signature=sssh&X-Amz-Credential=AKIA`
const webp = (fill: string): Bytes => Uint8Array.from(`RIFF\x10\0\0\0WEBPVP8 ${fill}`, c => c.charCodeAt(0))

/** Each record with everything an API might one day send by mistake. */
const account = { ownerId: SUB, playerId: PLAYER, createdAt: '2026-12-01', updatedAt: '2026-12-02', visibility: 'friends' }
const scene = (id: string, stage: unknown, more = {}) => ({ id, title: `Scene ${id}`, type: 'exploration', readAloud: 'Cold.', gmNotes: 'It wakes.', checks: [], rewards: [], enemies: [], npcs: [], stage, ...more })
const adventure = (id: string, title: string, scenes: unknown[], more = {}) =>
  ({ ...account, id, gameSet: GAME, title, summary: '', levelMin: 1, levelMax: 2, hooks: [], enemies: [], npcs: [], scenes, ...more })
const entry = (id: string, title: string, source = 'own') => ({ source, id, title, summary: '', levelMin: 1, levelMax: 2, visibility: 'private' })
const saga = (id: string, title: string, mythosId: string | null, adventures: unknown[]) => ({ ...account, id, title, summary: '', gameSet: GAME, mythosId, adventures })

const fetched: Record<string, () => Response> = {}
beforeEach(() => {
  for (const o of [db, fetched]) for (const k of Object.keys(o)) delete o[k]
  calls.length = 0
  const sagas = [
    saga(LOW, 'Low water', WORLD, [entry(CAVE, 'The cave'), entry('the-lamp', 'The lamp', 'builtin'), { source: 'own', id: GONE, missing: true }, entry(WRECK, 'The wreck')]),
    saga(HIGH, 'High water', WORLD, [entry(WRECK, 'The wreck')]),
    saga(ELSEWHERE, 'Dry land', null, [entry(uuid(9), 'Not this one')]),
  ]
  Object.assign(db, {
    [`/mythos/${WORLD}`]: { ...account, id: WORLD, gameSet: GAME, title: 'The Drowned Coast', summary: 'Grey', entryCount: 1, entries: [{ id: 'bay', type: 'region', name: 'The Bay', text: 'Grey', gmNotes: 'A lie.', ownerId: SUB }] },
    '/sagas?shelf=1': { sagas, mythos: [] },
    [`/sagas/${LOW}`]: sagas[0], [`/sagas/${HIGH}`]: sagas[1],
    [`/adventures/${WRECK}`]: adventure(WRECK, 'The wreck', [
      scene('one', { kind: 'map', map: { source: 'own', id: DECK } }, { enemies: [{ id: 'crab', count: 2 }], npcs: ['pilot'] }),
      scene('two', { kind: 'image', imageId: HULL }),
      scene('three', { kind: 'slides', imageIds: [TIDE, HULL] }),
      scene('four', { kind: 'map', map: { source: 'builtin', id: 'the-hold' } }),
    ], {
      images: [{ id: HULL, name: 'secret' }],
      enemies: [{ id: 'crab', name: 'Crab', tier: 'standard', attributes: {} }], npcs: [{ id: 'pilot', name: 'Pilot', role: '', attitude: '', attributes: {}, description: '', secret: 'He did it.' }],
      counters: [{ id: 'tide', label: 'The tide', max: 4, rests: {}, notes: [] }], prompts: [{ id: 'p', title: 'Now', text: 'Roll.', when: { scene: 'one' } }],
    }),
    [`/adventures/${CAVE}`]: adventure(CAVE, 'The cave', [scene('one', { kind: 'map', map: { source: 'own', id: DECK } })]),
    [`/adventures/${WRECK}/images`]: { images: [{ id: HULL, name: 'The hull', url: link('hull') }, { id: TIDE, name: 'The tide', url: link('tide') }] },
    [`/adventures/${CAVE}/images`]: { images: [] },
    [`/adventures/${WRECK}/portraits`]: { portraits: { 'enemies/crab': link('crab') } },
    [`/adventures/${CAVE}/portraits`]: { portraits: {} },
    [`/maps/${DECK}`]: { ...account, id: DECK, schemaVersion: 3, gameSet: GAME, name: 'Deck', size: 'small', width: 10, height: 10, unit: 'span', scale: 3, objects: [{ id: 'o1', kind: 'space', type: 'room', at: [1, 2] }], mythosId: WORLD },
  })
  for (const name of ['hull', 'tide', 'crab']) fetched[link(name)] = () => new Response(webp(name))
  vi.stubGlobal('fetch', vi.fn(async (url: string) => fetched[url]?.() ?? new Response('', { status: 403 })))
})
afterEach(() => vi.unstubAllGlobals())

const gather = (kind: 'mythos' | 'saga' | 'adventure', id: string) => gatherStory({ kind, id }, new AbortController().signal)
async function open(file: Bytes) {
  const r = await readPackage(file)
  if (!r.ok) throw new Error(r.problems.join('\n'))
  return r.package
}
const exported = async (kind: 'mythos' | 'saga' | 'adventure', id: string) => open(await packStory(await gather(kind, id)))
type Doc = Record<string, any>
const docs = (p: Awaited<ReturnType<typeof open>>, folder: string) => [...p.content].filter(([path]) => path.startsWith(`content/${folder}/`)).map(([, v]) => v as Doc)
const titled = (p: Awaited<ReturnType<typeof open>>, folder: string, title: string) => docs(p, folder).find(x => x.title === title)!
const at = (p: Awaited<ReturnType<typeof open>>, ref: { $file: string }) => p.content.get(ref.$file) as Doc

describe('what goes in', () => {
  it('packs a Mythos with its own Sagas, their adventures in order, and each shared thing once', async () => {
    const p = await exported('mythos', WORLD)
    expect(p.manifest).toMatchObject({ kind: 'story', name: 'The Drowned Coast', gameSet: { id: GAME, version: (shipped.gameSets as Doc)[GAME].version } })
    expect(docs(p, 'mythos')).toEqual([{ gameSet: GAME, title: 'The Drowned Coast', summary: 'Grey', entries: [{ id: 'bay', type: 'region', name: 'The Bay', text: 'Grey', gmNotes: 'A lie.' }] }])
    expect(docs(p, 'sagas').map(s => s.title).sort()).toEqual(['High water', 'Low water'])
    expect(docs(p, 'adventures')).toHaveLength(2)
    expect(docs(p, 'maps')).toHaveLength(1)

    const low = titled(p, 'sagas', 'Low water')
    expect(low.adventures.map((a: any) => (a.$file ? at(p, a).title : a))).toEqual(['The cave', { source: 'builtin', id: 'the-lamp' }, 'The wreck'])
    expect(at(p, low.mythos).title).toBe('The Drowned Coast')
    expect(titled(p, 'sagas', 'High water').adventures[0]).toEqual(low.adventures[2])
    expect(at(p, docs(p, 'maps')[0].mythos).title).toBe('The Drowned Coast')
    expect(calls.filter(c => c === `/adventures/${WRECK}` || c === `/maps/${DECK}`)).toHaveLength(2)
  })

  it('packs an adventure whole, with its map, images and portraits connected', async () => {
    const p = await exported('adventure', WRECK)
    expect([docs(p, 'mythos'), docs(p, 'sagas')]).toEqual([[], []])
    const [a] = docs(p, 'adventures')
    const file = (ref: { $file: string }) => p.files.get(ref.$file)
    const image = (id: string) => a.images.find((x: any) => x.id === id)
    const [one, two, three, four] = a.scenes
    expect(at(p, one.stage.map)).toMatchObject({ name: 'Deck', unit: 'span', scale: 3 })
    expect(at(p, one.stage.map).mythos).toBeNull()
    expect(one).toMatchObject({ gmNotes: 'It wakes.', enemies: [{ id: 'crab', count: 2 }], npcs: ['pilot'] })
    expect(image(two.stage.imageId).name).toBe('The hull')
    expect(file(image(two.stage.imageId).file)).toEqual(webp('hull'))
    expect(three.stage.imageIds.map((x: string) => image(x).name)).toEqual(['The tide', 'The hull'])
    expect(four.stage).toEqual({ kind: 'map', map: { source: 'builtin', id: 'the-hold' } })
    expect(file(a.enemies[0].portrait)).toEqual(webp('crab'))
    expect(a.npcs[0]).toMatchObject({ name: 'Pilot', secret: 'He did it.' })
    expect(a.npcs[0].portrait).toBeUndefined()
    expect([a.counters[0].id, a.prompts[0].id]).toEqual(['tide', 'p'])
  })

  it('packs a Saga with its Mythos, and no other Saga', async () => {
    const p = await exported('saga', LOW)
    expect(docs(p, 'mythos')).toHaveLength(1)
    expect(docs(p, 'sagas').map(s => s.title)).toEqual(['Low water'])
  })

  it('works for every shipped GameSet', async () => {
    for (const gameSet of [GAME, OTHER]) {
      db[`/mythos/${WORLD}`] = { ...(db[`/mythos/${WORLD}`] as Doc), gameSet }
      db['/sagas?shelf=1'] = { sagas: [], mythos: [] }
      expect((await exported('mythos', WORLD)).manifest.gameSet.id).toBe(gameSet)
    }
  })
})

describe('what is left out, and said', () => {
  it('names a deleted adventure by its place, and one that went while it was being read', async () => {
    delete db[`/adventures/${CAVE}`]
    const story = await gather('mythos', WORLD)
    expect(story.leftOut).toEqual(['Adventure 3 of “Low water”', 'The adventure “The cave”'])
    const p = await open(await packStory(story))
    expect(titled(p, 'sagas', 'Low water').adventures).toHaveLength(2)
  })

  it('exports a Saga whose Mythos was deleted, in none', async () => {
    delete db[`/mythos/${WORLD}`]
    const story = await gather('saga', HIGH)
    expect(story.leftOut).toEqual(['The Mythos of “High water”'])
    const p = await open(await packStory(story))
    expect(docs(p, 'sagas')[0].mythos).toBeNull()
    expect(docs(p, 'maps')[0].mythos).toBeNull()
  })

  it('takes a map that is gone off its stage', async () => {
    delete db[`/maps/${DECK}`]
    const story = await gather('adventure', CAVE)
    expect(story.leftOut).toEqual(['The map of the scene “Scene one” in “The cave”'])
    expect(docs(await open(await packStory(story)), 'adventures')[0].scenes[0].stage).toEqual({ kind: 'none' })
  })

  it.each([
    ['refused', () => new Response('', { status: 403 })],
    ['cut off', () => { throw new TypeError('Failed to fetch') }],
    ['not an image', () => new Response('<Error/>')],
  ])('names each image that was %s, and packs the rest', async (_, answer) => {
    fetched[link('hull')] = answer
    fetched[link('crab')] = answer
    const story = await gather('adventure', WRECK)
    expect(missingImages(story)).toEqual(['The image “The hull” in “The wreck”', 'The portrait of Crab in “The wreck”'])
    const [a] = docs(await open(await packStory(story)), 'adventures')
    expect(a.images.map((x: any) => x.name)).toEqual(['The tide'])
    expect(a.scenes[1].stage).toEqual({ kind: 'none' })
    expect(a.scenes[2].stage.imageIds).toEqual([a.images[0].id])
    expect(a.enemies[0].portrait).toBeUndefined()
  })

  it('names an image whose upload never arrived', async () => {
    db[`/adventures/${WRECK}/images`] = { images: [{ id: HULL, name: 'The hull' }, { id: TIDE, name: 'The tide', url: link('tide') }] }
    expect(missingImages(await gather('adventure', WRECK))).toEqual(['The image “The hull” in “The wreck”'])
  })

  it('fails, rather than leave anything out, when the API can’t be reached', async () => {
    const { adventuresApi } = await import('./api/client.ts')
    vi.spyOn(adventuresApi, 'get').mockRejectedValueOnce(new ApiError('Cannot reach the server.', 0))
    await expect(gather('mythos', WORLD)).rejects.toThrow('Cannot reach the server.')
  })

  it('says which thing the check refuses, by its title', async () => {
    const wreck = db[`/adventures/${WRECK}`] as Doc
    wreck.scenes[0].gmNotes = PLAYER
    await expect(gather('adventure', WRECK).then(packStory)).rejects.toMatchObject({ problems: [expect.stringMatching(/^“The wreck”: scenes\[0\]\.gmNotes holds a player ID/)] })
  })
})

describe('what must never go in', () => {
  it('holds no Cognito id, player ID, stored id, storage key or signed link, and not who can read it', async () => {
    const file = await packStory(await gather('mythos', WORLD))
    let all = ''
    for (const e of openZip(file, 100)) all += `${e.path}\n${new TextDecoder().decode(await unpack(e, 1e6))}\n`
    expect(all).toContain('The Drowned Coast')
    for (const secret of [SUB, PLAYER, KEY, HULL, TIDE, WORLD, LOW, HIGH, WRECK, CAVE, GONE, DECK, 'bucket.test', 'X-Amz', 'ownerId', 'playerId', 'visibility', 'mythosId', 'updatedAt']) {
      expect(all.includes(secret), secret).toBe(false)
    }
  })

  it.each(['mythos', 'saga', 'adventure'] as const)('gives nothing for a %s the API says isn’t yours', async kind => {
    await expect(gather(kind, uuid(9))).rejects.toThrow()
    expect(calls.every(c => !c.startsWith('/friends'))).toBe(true)
  })
})

it('names the file for the story, in letters any computer takes', () => {
  expect(fileName({ name: 'Low water: “part 2/3”?' })).toBe('Low water “part 2 3”.zip')
  expect(fileName({ name: '???' })).toBe('story.zip')
})
