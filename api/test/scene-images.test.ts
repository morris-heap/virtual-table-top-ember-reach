// Images of an adventure's scenes (VTTER-223, ADR 0024): only the author uploads one, and a player at the table is sent a
// link only to the one the GM has shown, and never learns that one waits or how many slides there are.
import { S3Client } from '@aws-sdk/client-s3'
import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import adventureData from '../../data/adventure.json'
import type { AdventureDraft, AdventureImage, AdventureRecord } from '../src/adventure.ts'
import { stageImageIds } from '../src/adventure.ts'
import { findBuiltIn, listBuiltIns } from '../src/built-in.ts'
import { builtInImage, castPrefix, imageKey, imagePrefix } from '../src/cast-portrait.ts'
import type { GameRecord } from '../src/game.ts'
import { playing } from './playing.ts'
import { handle, type AdventureStore, type Deps, type GameStore, type LiveStore, type MapStore, type ProfileStore } from '../src/handler.ts'
import type { LiveState } from '../src/live.ts'
import { DynamoLiveStore } from '../src/live-store.ts'
import { PORTRAIT } from '../src/portrait.ts'
import { S3PortraitStore } from '../src/portrait-store.ts'
import { DynamoAdventureStore } from '../src/store.ts'
import { MemoryPortraits } from './portraits-helper.ts'

const ORIGIN = 'https://emberreach.morris-heap.com'
const GM = 'sub-gm-0001'
const ANA = 'sub-ana-0002'
const EVE = 'sub-eve-0004' // never a member
const GAME = '11111111-1111-4111-8111-111111111111'
const ADV = '33333333-3333-4333-8333-333333333333'
const { maxImages, maxSlides } = adventureData.limits
const file = { contentType: PORTRAIT.contentTypes[0], size: 1000, name: 'The traitor unmasked' }

const scene = (id: string, stage: unknown) => ({ id, title: `Scene ${id}`, type: 'social', stage })
const draft = (scenes: unknown[] = []) => ({ title: 'The Cold Bell', visibility: 'friends', scenes })

function world() {
  const adventures = new Map<string, AdventureRecord>()
  const adventureStore = {
    get: async (o: string, id: string) => structuredClone(adventures.get(`${o}/${id}`) ?? null),
    save: async (o: string, id: string, d: AdventureDraft) => {
      const r = { ...adventures.get(`${o}/${id}`), ...d, id, ownerId: o, createdAt: 'x', updatedAt: 'x' }
      adventures.set(`${o}/${id}`, r)
      return r
    },
    delete: async (o: string, id: string) => adventures.delete(`${o}/${id}`),
    addImage: async (o: string, id: string, image: AdventureImage, max: number) => {
      const a = adventures.get(`${o}/${id}`)
      if (!a || (a.images ?? []).length >= max) return false
      a.images = [...(a.images ?? []), image]
      return true
    },
    removeImage: async (o: string, id: string, imageId: string) => {
      const a = adventures.get(`${o}/${id}`)!
      a.images = a.images?.filter(x => x.id !== imageId)
    },
  } as unknown as AdventureStore
  const profile = async () => ({ displayName: '', gameMaster: true, playerId: 'EMBER-AAAA2', createdAt: 'x', updatedAt: 'x' })
  const game = { id: GAME, ownerId: GM, name: 'Friday', adventure: { source: 'own', id: ADV }, visibility: 'private', solo: false, listed: false, memberIds: [GM, ANA], createdAt: 'x', updatedAt: 'x' } as GameRecord
  const games = {
    getForMember: async (u: string, id: string) => (id === GAME && game.memberIds.includes(u) ? game : null),
    charactersOf: async () => ({}),
  } as unknown as GameStore
  let state: LiveState | null = playing()
  const live = {
    get: async () => structuredClone(state),
    save: async (_gm: string, _id: string, next: LiveState) => { state = structuredClone(next); return true },
  } as unknown as LiveStore
  const portraits = new MemoryPortraits()
  const lines: string[] = []
  const deps: Deps = {
    store: {} as never, games, maps: { list: async () => [], get: async () => null } as unknown as MapStore, portraits, adventures: adventureStore,
    profiles: { getOrCreate: profile, peek: profile, ownerOfPlayer: async () => GM } as unknown as ProfileStore,
    presence: {} as never, friends: { areFriends: async () => true } as never, chat: {} as never,
    log: { append: async (_g: string, _i: string, e: { text: string }) => { lines.push(e.text) } } as never,
    live: { store: live, nudge: async () => {}, socketUrl: null, rng: () => 0.5 },
    allowedOrigins: [ORIGIN], verifyToken: async t => t.slice('token-'.length) || null,
  }
  const call = async (method: string, path: string, who: string | null, body?: unknown) => {
    const res = await handle(new Request(`https://api.test${path}`, {
      method, headers: { Origin: ORIGIN, ...(who ? { Authorization: `Bearer token-${who}` } : {}), 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }), deps)
    const text = await res.text()
    return { status: res.status, text, body: text ? JSON.parse(text) : null }
  }
  const images = `/adventures/${ADV}/images`
  const save = (scenes?: unknown[]) => call('PUT', `/adventures/${ADV}`, GM, draft(scenes))
  const upload = async (name = file.name) => (await call('POST', images, GM, { ...file, name })).body.image.id as string
  const change = (body: Record<string, unknown>, who = GM) => call('POST', `/games/${GAME}/live`, who, { rev: state?.rev ?? 0, ...body })
  const view = async (who = ANA) => call('GET', `/games/${GAME}/live`, who)
  const shown = (who = ANA) => call('GET', `/games/${GAME}/stage/image`, who)
  /** Three images uploaded; one scene shows the first, one a deck of all three, one nothing. */
  const ready = async () => {
    await save()
    const ids = [await upload('one'), await upload('two'), await upload('three')]
    expect((await save([
      scene('dock', { kind: 'image', imageId: ids[0] }), scene('lake', { kind: 'slides', imageIds: ids }), scene('road', { kind: 'none' }),
    ])).status).toBe(200)
    return ids
  }
  return { call, images, save, upload, change, view, shown, ready, portraits, game, state: () => state!, lines }
}
const link = (id: string) => `https://bucket.test/${imageKey(GM, ADV, id)}?sig=get`

describe("an author's images", () => {
  it('signs an upload under an id the API makes, whatever the request names', async () => {
    const w = world()
    await w.save()
    const r = await w.call('POST', w.images, GM, { ...file, id: 'mine', ownerId: EVE, key: 'other' })
    expect(r.body).toMatchObject({ image: { name: file.name }, method: 'PUT', expiresIn: PORTRAIT.urlSeconds, headers: { 'Content-Type': file.contentType, 'Content-Length': '1000' } })
    const { id } = r.body.image
    expect(id).not.toBe('mine')
    expect([...w.portraits.objects]).toEqual([imageKey(GM, ADV, id)])
    const list = await w.call('GET', w.images, GM)
    expect(list.body.images).toEqual([{ id, name: file.name, url: link(id) }])
    expect(r.text + list.text).not.toMatch(new RegExp(`${GM}|${EVE}|"key"`))
  })

  it('are the owner\'s alone: a 404 for anyone else, a player at the table too, and a 401 without sign-in', async () => {
    const w = world()
    const [id] = await w.ready()
    const before = w.portraits.objects.size
    for (const who of [ANA, EVE]) {
      expect((await w.call('GET', w.images, who)).status).toBe(404)
      expect((await w.call('POST', w.images, who, file)).status).toBe(404)
      expect((await w.call('DELETE', `${w.images}/${id}`, who)).status).toBe(404)
    }
    expect((await w.call('GET', w.images, null)).status).toBe(401)
    expect(w.portraits.objects.size).toBe(before)
  })

  it('refuses a wrong type, size or name, and any other route', async () => {
    const w = world()
    await w.save()
    for (const bad of [{ contentType: 'image/svg+xml' }, { size: PORTRAIT.maxBytes + 1 }, { size: 0 }, { name: '' }, { name: 7 }, { name: 'x'.repeat(adventureData.limits.nameMax + 1) }]) {
      expect((await w.call('POST', w.images, GM, { ...file, ...bad })).status, JSON.stringify(bad)).toBe(400)
    }
    expect((await w.call('PUT', w.images, GM, file)).status).toBe(405)
    expect((await w.call('GET', `${w.images}/img-1`, GM)).status).toBe(405)
    expect((await w.call('DELETE', `${w.images}/img-1`, GM)).status).toBe(404)
    expect((await w.call('GET', `${w.images}/img-1/more`, GM)).status).toBe(404)
    expect((await w.call('GET', '/adventures/nope/images', GM)).status).toBe(400)
    expect(w.portraits.objects.size).toBe(0)
  })

  it('holds an adventure to its limit', async () => {
    const w = world()
    await w.save()
    for (let i = 0; i < maxImages; i++) await w.upload()
    expect((await w.call('POST', w.images, GM, file)).status).toBe(409)
    expect(w.portraits.uploads).toHaveLength(maxImages)
  })

  it('stay when the adventure is saved, whatever the save says of them', async () => {
    const w = world()
    const ids = await w.ready()
    expect((await w.call('PUT', `/adventures/${ADV}`, GM, { ...draft(), images: [] })).status).toBe(200)
    expect((await w.call('GET', w.images, GM)).body.images.map((x: AdventureImage) => x.id)).toEqual(ids)
  })

  it('must be this adventure\'s own to go on a scene', async () => {
    const w = world()
    const [id] = await w.ready()
    expect((await w.save([scene('dock', { kind: 'image', imageId: 'img-other' })])).body.error).toMatch(/Scene dock/)
    expect((await w.save([scene('dock', { kind: 'slides', imageIds: [id, 'img-other'] })])).status).toBe(400)
  })

  it("can't be removed while a scene shows them, and all go with the adventure", async () => {
    const w = world()
    const [one, two] = await w.ready()
    const refused = await w.call('DELETE', `${w.images}/${two}`, GM)
    expect([refused.status, refused.body.error]).toEqual([409, expect.stringContaining('Scene lake')])
    await w.save([scene('dock', { kind: 'image', imageId: one })])
    expect((await w.call('DELETE', `${w.images}/${two}`, GM)).status).toBe(204)
    expect(w.portraits.objects.has(imageKey(GM, ADV, two))).toBe(false)
    expect((await w.call('GET', w.images, GM)).body.images).toHaveLength(2)
    expect((await w.call('DELETE', `/adventures/${ADV}`, GM)).status).toBe(204)
    expect(w.portraits.objects.size).toBe(0)
  })

  it('never reach a friend who reads the adventure, by name or by link', async () => {
    const w = world()
    await w.ready()
    const r = await w.call('GET', `/friends/EMBER-AAAA2/adventures/${ADV}`, ANA)
    expect(r.status).toBe(200)
    expect(r.body).not.toHaveProperty('images')
  })
})

describe('an image on the stage', () => {
  it('waits for the GM to show it, and until then a player learns nothing of it', async () => {
    const w = world()
    const [id] = await w.ready()
    const gm = await w.change({ stage: { sceneId: 'dock' } })
    expect(gm.body.stage).toMatchObject({ image: true, slides: { count: 1, at: 0, shown: false }, map: false })
    expect((await w.shown(GM)).body.url).toBe(link(id))

    const before = await w.view()
    expect(before.body.stage).toEqual({ map: false, rev: gm.body.stage.rev })
    const none = await w.shown()
    await w.change({ stage: { sceneId: 'road' } })
    const really = await w.shown()
    expect([none.status, none.text]).toEqual([404, really.text]) // the same answer as with no image at all

    await w.change({ stage: { sceneId: 'dock' } })
    const show = await w.change({ slide: { shown: true } })
    expect(show.body.stage.slides.shown).toBe(true)
    expect((await w.view()).body.stage).toEqual({ map: false, rev: show.body.stage.rev, image: true })
    expect((await w.shown()).body).toEqual({ url: link(id), expiresIn: PORTRAIT.urlSeconds })

    await w.change({ slide: { shown: false } })
    expect((await w.view()).body.stage).not.toHaveProperty('image')
    expect((await w.shown()).status).toBe(404)
  })

  it('steps through a deck, and every member follows once it is shown', async () => {
    const w = world()
    const ids = await w.ready()
    await w.change({ stage: { sceneId: 'lake' } })
    const before = (await w.view()).body
    await w.change({ slide: { at: 1 } }) // a look ahead: still the GM's alone, and nothing says so
    expect((await w.view()).body).toEqual({ ...before, rev: before.rev + 1 })
    expect((await w.shown(GM)).body.url).toBe(link(ids[1]))
    expect((await w.shown()).status).toBe(404)
    await w.change({ slide: { at: 0, shown: true } })
    const { rev } = (await w.view()).body.stage
    expect((await w.shown()).body.url).toBe(link(ids[0]))
    await w.change({ slide: { at: 1 } })
    const next = await w.view()
    expect(next.body.stage.rev).toBeGreaterThan(rev) // so each page reads the image again
    expect((await w.shown()).body.url).toBe(link(ids[1]))
    // Nothing a player is sent says how many there are, which scene it is, or any id or name.
    expect(next.body.stage).toEqual({ map: false, rev: next.body.stage.rev, image: true })
    const sent = next.text + (await w.shown()).text + w.lines.join()
    for (const secret of [GM, ADV, 'lake', '"count"', ...ids, '"one"', '"two"']) expect(sent).not.toContain(secret)
  })

  it('is the GM\'s alone to change, and only as far as the deck goes', async () => {
    const w = world()
    await w.ready()
    expect((await w.change({ slide: { shown: true } })).status).toBe(400) // nothing is up
    await w.change({ stage: { sceneId: 'lake' } })
    const { rev } = w.state()
    expect((await w.change({ slide: { shown: true } }, ANA)).status).toBe(403)
    expect((await w.change({ slide: { shown: true } }, EVE)).status).toBe(404)
    for (const slide of [{}, { at: 3 }, { at: -1 }, { at: 0.5 }, { at: maxSlides }, { at: '1' }, { shown: 'yes' }]) {
      expect((await w.change({ slide })).status, JSON.stringify(slide)).toBe(400)
    }
    expect(w.state().rev).toBe(rev)
  })

  it('makes way for a map or nothing, comes back unshown, and goes when the adventure ends', async () => {
    const w = world()
    await w.ready()
    await w.change({ stage: { sceneId: 'dock' } })
    await w.change({ slide: { shown: true } })
    expect((await w.change({ stage: { sceneId: 'dock', mapId: null } })).body.stage).not.toHaveProperty('slides')
    expect((await w.shown()).status).toBe(404)
    expect((await w.change({ stage: { sceneId: 'dock' } })).body.stage.slides).toEqual({ count: 1, at: 0, shown: false })
    await w.change({ slide: { shown: true } })
    await w.call('POST', `/games/${GAME}/live/end`, GM, { rev: w.state().rev })
    expect((await w.shown(GM)).status).toBe(404)
  })

  it('shows at once to a solo player, who has no GM to wait for', async () => {
    const w = world()
    await w.ready()
    w.game.solo = true
    expect((await w.change({ stage: { sceneId: 'dock' } })).body.stage.slides.shown).toBe(true)
  })

  it('is a 404 to anyone not in the Game, and only ever read', async () => {
    const w = world()
    await w.ready()
    await w.change({ stage: { sceneId: 'dock' } })
    await w.change({ slide: { shown: true } })
    expect((await w.shown(EVE)).status).toBe(404)
    expect((await w.call('GET', `/games/${GAME}/stage/image`, null)).status).toBe(401)
    expect((await w.call('POST', `/games/${GAME}/stage/image`, ANA, {})).status).toBe(405)
  })
})

describe('built-in adventures', () => {
  it('name files that ship with the app, by a plain file name, for every image a scene shows', () => {
    const a = { id: 'x', images: [{ id: 'a', name: 'A', file: 'a.webp' }, { id: 'b', name: 'B', file: '../b.webp' }] }
    expect([builtInImage(a, 'a'), builtInImage(a, 'b'), builtInImage(a, 'c')]).toEqual(['scenes/x/a.webp', null, null])
    for (const { id } of listBuiltIns()) {
      const real = findBuiltIn(id)!
      for (const imageId of [...(real.images ?? []).map(x => x.id), ...real.scenes.flatMap(stageImageIds)]) {
        const path = builtInImage(real, imageId)
        expect(path && existsSync(new URL(`../../app/public/${path}`, import.meta.url)), `${id}: ${imageId}`).toBe(true)
      }
    }
  })

  it('follow the same rule: nothing for a player until the GM shows it', async () => {
    const w = world()
    const { id } = listBuiltIns()[0]
    const real = findBuiltIn(id)!
    w.game.adventure = { source: 'builtin', id }
    const had = { images: real.images, stage: real.scenes[0].stage }
    real.images = [{ id: 'hall', name: 'Hall', file: 'hall.webp' }]
    real.scenes[0].stage = { kind: 'image', imageId: 'hall' }
    try {
      await w.change({ stage: { sceneId: real.scenes[0].id } })
      expect((await w.shown()).status).toBe(404)
      await w.change({ slide: { shown: true } })
      expect((await w.shown()).body.url).toBe(`scenes/${id}/hall.webp`)
    } finally {
      real.images = had.images
      real.scenes[0].stage = had.stage
    }
  })
})

describe('the stores', () => {
  it('keep images apart from portraits, under an address that shows no id', async () => {
    const s3 = new S3Client({ region: 'us-east-2', credentials: { accessKeyId: 'test', secretAccessKey: 'test' } })
    const sent: { name: string; input: Record<string, unknown> }[] = []
    s3.send = (async (cmd: { constructor: { name: string }; input: Record<string, unknown> }) => {
      sent.push({ name: cmd.constructor.name, input: cmd.input })
      return cmd.constructor.name === 'ListObjectsV2Command' ? { Contents: [{ Key: imageKey(GM, ADV, 'img-1') }] } : {}
    }) as never
    const store = new S3PortraitStore(s3, 'bucket')
    const urls = await store.imageUrls(GM, ADV, ['img-1', 'img-2'])
    expect(Object.keys(urls)).toEqual(['img-1']) // the second never arrived
    for (const secret of [GM, ADV, 'img-1']) expect(urls['img-1']).not.toContain(secret)
    expect(sent[0].input.Prefix).toBe(imagePrefix(GM, ADV))
    expect(imagePrefix(GM, ADV)).not.toBe(castPrefix(GM, ADV))
    const put = await store.imageUploadUrl(GM, ADV, 'img-1', file)
    expect(put).toContain('content-length')
    await store.imageClear(GM, ADV)
    expect(sent.at(-1)).toEqual({ name: 'DeleteObjectCommand', input: { Bucket: 'bucket', Key: imageKey(GM, ADV, 'img-1') } })
  })

  it('write one image at a time, never past the limit, and never over another', async () => {
    const sent: { UpdateExpression?: string; ConditionExpression?: string }[] = []
    let refuse = true
    const db = { send: async (cmd: { constructor: { name: string }; input: object }) => {
      if (cmd.constructor.name === 'GetCommand') return { Item: { id: `adv#${ADV}`, scenes: [], images: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }] } }
      sent.push(cmd.input)
      if (refuse) throw Object.assign(new Error('no'), { name: 'ConditionalCheckFailedException' })
      return {}
    } }
    const store = new DynamoAdventureStore(db as never, 't')
    expect(await store.addImage(GM, ADV, { id: 'c', name: 'C' }, 2)).toBe(false)
    expect(sent[0].ConditionExpression).toMatch(/attribute_exists\(id\).*size\(#images\) < :max/)
    refuse = false
    expect(await store.addImage(GM, ADV, { id: 'c', name: 'C' }, 3)).toBe(true)
    await store.removeImage(GM, ADV, 'b')
    expect(sent.at(-1)).toMatchObject({ UpdateExpression: 'REMOVE #images[1]', ConditionExpression: '#images[1].#id = :id' })
    const writes = sent.length
    await store.removeImage(GM, ADV, 'gone')
    expect(sent).toHaveLength(writes)
  })

  it('keep the deck on the live item, and read it back', async () => {
    let item: Record<string, unknown> = {}
    const db = { send: async (cmd: { input: { ExpressionAttributeValues?: Record<string, unknown> } }) => {
      const v = cmd.input.ExpressionAttributeValues
      if (v?.[':stage']) item = { rev: v[':rev'], runId: v[':run'], table: v[':table'], stage: v[':stage'], heroes: {} }
      return { Item: item }
    } }
    const store = new DynamoLiveStore(db as never, 't')
    const state: LiveState = { rev: 1, runId: 'r', table: {}, stage: { sceneId: 'dock', mapId: null, rev: 1, slides: { ids: ['a', 'b'], at: 1, shown: true } }, characters: {}, lastChange: null, updatedAt: '' }
    await store.save(GM, GAME, state)
    expect((await store.get(GM, GAME))?.stage).toEqual(state.stage)
  })
})
