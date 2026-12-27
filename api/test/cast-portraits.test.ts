// Portraits of an adventure's NPCs and foes (VTTER-224, ADR 0022): only the author uploads one, and a player at the table is
// sent one only for a token the GM has shown, a foe in the fight, or an NPC the GM has shown in the scene.
import { S3Client } from '@aws-sdk/client-s3'
import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { AdventureDraft, AdventureRecord } from '../src/adventure.ts'
import { findBuiltIn, listBuiltIns } from '../src/built-in.ts'
import { castOf } from '../src/cast.ts'
import { builtInPortrait, castKey } from '../src/cast-portrait.ts'
import type { GameRecord } from '../src/game.ts'
import { playing } from './playing.ts'
import { handle, type AdventureStore, type CharacterStore, type Deps, type GameStore, type LiveStore, type MapStore, type ProfileStore } from '../src/handler.ts'
import type { LiveState } from '../src/live.ts'
import { DynamoLiveStore } from '../src/live-store.ts'
import { parseMap, type MapRecord } from '../src/map.ts'
import { PORTRAIT } from '../src/portrait.ts'
import { S3PortraitStore } from '../src/portrait-store.ts'
import { parseSheet, type CharacterRecord } from '../src/sheet.ts'
import { MemoryPortraits } from './portraits-helper.ts'

const ORIGIN = 'https://emberreach.morris-heap.com'
const GM = 'sub-gm-0001'
const ANA = 'sub-ana-0002'
const EVE = 'sub-eve-0004' // never a member
const GAME = '11111111-1111-4111-8111-111111111111'
const ADV = '33333333-3333-4333-8333-333333333333'
const MAP = '55555555-5555-4555-8555-555555555551'
const CHARACTER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const image = { contentType: PORTRAIT.contentTypes[0], size: 1000 }

const grubbin = findBuiltIn('pocketwarden')!.enemies.find(e => e.id === 'grubbin')!
const draft = (extra: Record<string, unknown> = {}) => ({
  title: 'The Cold Bell',
  enemies: [{ ...grubbin, id: 'rat', name: 'Bilge Rat' }, { ...grubbin, id: 'secret-boss', name: 'The Drowned King' }],
  npcs: [{ id: 'the-traitor', name: 'Mara' }, { id: 'oswin', name: 'Oswin' }, { id: 'elsewhere', name: 'Someone else' }],
  scenes: [
    { id: 'dock', title: 'The dock', type: 'social', npcs: ['the-traitor', 'oswin'], stage: { kind: 'map', map: { source: 'own', id: MAP } } },
    { id: 'lake', title: 'The lake', type: 'social', npcs: ['the-traitor'] },
  ],
  ...extra,
})

function world() {
  const adventures = new Map<string, AdventureRecord>()
  const adventureStore = {
    get: async (o: string, id: string) => adventures.get(`${o}/${id}`) ?? null,
    save: async (o: string, id: string, d: AdventureDraft) => {
      const r = { ...d, id, ownerId: o, createdAt: 'x', updatedAt: 'x' }
      adventures.set(`${o}/${id}`, r)
      return r
    },
    delete: async (o: string, id: string) => adventures.delete(`${o}/${id}`),
  } as unknown as AdventureStore
  const map: MapRecord = {
    ...parseMap({
      schemaVersion: 1, name: 'Dock', size: 'small', width: 30, height: 30,
      objects: [
        { id: 'o1', kind: 'enclosure', type: 'cavern', at: [0, 900] },
        { id: 'rat1', kind: 'entity', type: 'foe', on: 'o1', at: [377, 1], ref: { foe: 'rat' } },
        { id: 'byname', kind: 'entity', type: 'foe', on: 'o1', at: [380, 1], ref: { foe: ' bilge RAT ' } },
        { id: 'boss', kind: 'entity', type: 'foe', on: 'o1', at: [390, 1], ref: { foe: 'secret-boss' } },
        { id: 'lurker', kind: 'entity', type: 'foe', on: 'o1', at: [395, 1], ref: { foe: 'secret-boss' }, gmOnly: true },
      ],
    }), id: MAP, createdAt: 'x', updatedAt: 'x',
  }
  const maps = {
    list: async (o: string) => (o === GM ? [{ id: MAP, name: 'Dock', gameSet: map.gameSet }] : []),
    get: async (o: string, id: string) => (o === GM && id === MAP ? map : null),
  } as unknown as MapStore
  const sheet = parseSheet({ name: 'Ash', level: 1, calling: 'Anchor', ancestry: 'Human', attributes: { might: 2, grace: 0, wits: 0, lore: 0, spirit: 1, presence: 0 } })
  const store = {
    get: async (o: string, id: string) => (o === ANA && id === CHARACTER ? { ...sheet, id, ownerId: o, createdAt: 'x', updatedAt: 'x' } as CharacterRecord : null),
    writeBack: async () => 'missing',
  } as unknown as CharacterStore
  const profile = async (o: string) => ({ displayName: '', gameMaster: true, playerId: 'EMBER-AAAA2', createdAt: 'x', updatedAt: 'x', o })
  const game = { id: GAME, ownerId: GM, name: 'Friday', adventure: { source: 'own', id: ADV }, visibility: 'private', solo: false, listed: false, memberIds: [GM, ANA], createdAt: 'x', updatedAt: 'x' } as GameRecord
  const games = {
    getForMember: async (u: string, id: string) => (id === GAME && game.memberIds.includes(u) ? game : null),
    charactersOf: async () => ({ [ANA]: CHARACTER }),
  } as unknown as GameStore
  let state: LiveState | null = playing()
  const live = {
    get: async () => structuredClone(state),
    save: async (_gm: string, _id: string, next: LiveState) => { state = structuredClone(next); return true },
  } as unknown as LiveStore
  const portraits = new MemoryPortraits()
  const deps: Deps = {
    store, games, maps, portraits, adventures: adventureStore, profiles: { getOrCreate: profile, peek: profile } as unknown as ProfileStore,
    presence: {} as never, friends: {} as never, chat: {} as never,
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
  const change = async (body: Record<string, unknown>, who = GM) => call('POST', `/games/${GAME}/live`, who, { rev: state?.rev ?? 0, ...body })
  const seen = (who = ANA) => call('GET', `/games/${GAME}/portraits`, who)
  const at = (list: string, id: string) => `/adventures/${ADV}/portraits/${list}/${id}`
  /** The adventure saved, and a portrait for everyone in it. */
  const ready = async () => {
    await call('PUT', `/adventures/${ADV}`, GM, draft())
    for (const r of castOf(adventures.get(`${GM}/${ADV}`)!)) expect((await call('POST', at(r.list, r.id), GM, image)).status).toBe(200)
    await change({ stage: { sceneId: 'dock' } })
  }
  return { call, change, seen, at, ready, portraits, game, state: () => state }
}

const link = (list: 'npcs' | 'enemies', id: string) => `https://bucket.test/${castKey(GM, ADV, { list, id })}?sig=get`

describe("an author's portraits", () => {
  it('signs an upload for exactly the approved type and size, and lists it by list and id', async () => {
    const w = world()
    await w.call('PUT', `/adventures/${ADV}`, GM, draft())
    const r = await w.call('POST', w.at('npcs', 'oswin'), GM, { ...image, ownerId: EVE, key: 'other' })
    expect(r.body).toMatchObject({ method: 'PUT', expiresIn: PORTRAIT.urlSeconds, headers: { 'Content-Type': image.contentType, 'Content-Length': '1000' } })
    expect(w.portraits.uploads).toEqual([{ ownerId: GM, characterId: 'npcs/oswin', ...image }])
    expect((await w.call('GET', `/adventures/${ADV}/portraits`, GM)).body.portraits).toEqual({ 'npcs/oswin': link('npcs', 'oswin') })
    expect((await w.call('GET', '/portraits', GM)).body.portraits).toEqual({}) // never among their characters
  })

  it('is the owner\'s alone: anyone else gets a 404, even a player at the table, and no sign-in a 401', async () => {
    const w = world()
    await w.ready()
    const before = w.portraits.objects.size
    for (const who of [ANA, EVE]) {
      expect((await w.call('POST', w.at('npcs', 'oswin'), who, image)).status).toBe(404)
      expect((await w.call('DELETE', w.at('npcs', 'oswin'), who)).status).toBe(404)
      expect((await w.call('GET', `/adventures/${ADV}/portraits`, who)).status).toBe(404)
    }
    expect((await w.call('GET', `/adventures/${ADV}/portraits`, null)).status).toBe(401)
    expect(w.portraits.objects.size).toBe(before)
  })

  it('refuses a wrong type or size, an entry not in the adventure, the wrong list, and any other route', async () => {
    const w = world()
    await w.call('PUT', `/adventures/${ADV}`, GM, draft())
    expect((await w.call('POST', w.at('npcs', 'oswin'), GM, { ...image, contentType: 'image/svg+xml' })).status).toBe(400)
    expect((await w.call('POST', w.at('npcs', 'oswin'), GM, { ...image, size: PORTRAIT.maxBytes + 1 })).status).toBe(400)
    for (const path of [w.at('npcs', 'nobody'), w.at('npcs', 'rat'), w.at('scenes', 'dock'), `/adventures/${ADV}/portraits/npcs`, `/adventures/${ADV}/other`]) {
      expect((await w.call('POST', path, GM, image)).status, path).toBe(404)
    }
    expect((await w.call('PUT', w.at('npcs', 'oswin'), GM, image)).status).toBe(405)
    expect(w.portraits.objects.size).toBe(0)
  })

  it('go when they are removed, when their NPC or foe is, and with the adventure', async () => {
    const w = world()
    await w.ready()
    const has = (list: 'npcs' | 'enemies', id: string) => w.portraits.objects.has(castKey(GM, ADV, { list, id }))
    expect((await w.call('DELETE', w.at('npcs', 'elsewhere'), GM)).status).toBe(204)
    expect(has('npcs', 'elsewhere')).toBe(false)
    await w.call('PUT', `/adventures/${ADV}`, GM, draft({ enemies: draft().enemies.slice(0, 1) }))
    expect([has('enemies', 'secret-boss'), has('enemies', 'rat'), has('npcs', 'oswin')]).toEqual([false, true, true])
    expect((await w.call('DELETE', `/adventures/${ADV}`, GM)).status).toBe(204)
    expect(w.portraits.objects.size).toBe(0)
  })
})

describe('GET /games/:id/portraits', () => {
  it('gives a player nothing until the GM shows someone, and says nothing about who is hidden', async () => {
    const w = world()
    await w.ready()
    const r = await w.seen()
    expect(r.body).toEqual({ pieces: {}, fighters: {}, people: {}, expiresIn: PORTRAIT.urlSeconds })
    expect((await w.call('GET', `/games/${GAME}/live`, ANA)).body.people).toEqual([])
  })

  it('gives a token\'s portrait while it is shown, and takes it away when it is hidden', async () => {
    const w = world()
    await w.ready()
    expect((await w.change({ show: { pieces: ['e:rat1', 'e:byname'], shown: true } })).status).toBe(200)
    expect((await w.seen()).body.pieces).toEqual({ 'e:rat1': link('enemies', 'rat'), 'e:byname': link('enemies', 'rat') })
    await w.change({ show: { pieces: ['e:rat1'], shown: false } })
    expect(Object.keys((await w.seen()).body.pieces)).toEqual(['e:byname'])
    await w.change({ stage: { sceneId: 'dock', mapId: null } })
    expect((await w.seen()).body.pieces).toEqual({})
  })

  it('gives the portraits of the foes in the fight, and of no others', async () => {
    const w = world()
    await w.ready()
    expect((await w.change({ fight: { do: 'start', foes: [{ id: 'rat', count: 2 }] } })).status).toBe(200)
    const view = (await w.call('GET', `/games/${GAME}/live`, ANA)).body.fight
    const foes = view.entities.filter((e: { side: string }) => e.side !== view.sides[0]).map((e: { id: string }) => e.id)
    expect(foes).toHaveLength(2)
    expect((await w.seen()).body.fighters).toEqual(Object.fromEntries(foes.map((id: string) => [id, link('enemies', 'rat')])))
    await w.change({ fight: { do: 'end' } })
    expect((await w.seen()).body.fighters).toEqual({})
  })

  it('gives a shown NPC of the scene by name and a key that isn\'t the adventure\'s id', async () => {
    const w = world()
    await w.ready()
    const gm = await w.change({ person: { id: 'the-traitor', shown: true } })
    expect(gm.body.people).toMatchObject([{ personId: 'the-traitor', name: 'Mara', shown: true }, { personId: 'oswin', name: 'Oswin', shown: false }])
    const live = await w.call('GET', `/games/${GAME}/live`, ANA)
    expect(live.body.people).toEqual([{ key: gm.body.people[0].key, name: 'Mara' }])
    expect(live.text).not.toMatch(/the-traitor|oswin/i)
    expect((await w.seen()).body.people).toEqual({ [gm.body.people[0].key]: link('npcs', 'the-traitor') })
    await w.change({ person: { id: 'the-traitor', shown: false } })
    expect((await w.seen()).body.people).toEqual({})
  })

  it('keeps who is shown when only the map changes, and starts another adventure with nobody', async () => {
    const w = world()
    await w.ready()
    const shown = async () => (await w.call('GET', `/games/${GAME}/live`, ANA)).body.people.length
    await w.change({ person: { id: 'the-traitor', shown: true } })
    await w.change({ stage: { sceneId: 'dock', mapId: null } })
    expect(await shown()).toBe(1)
    await w.change({ stage: { sceneId: 'lake' } })
    await w.change({ person: { id: 'the-traitor', shown: true } })
    expect(await shown()).toBe(1)
    await w.call('POST', `/games/${GAME}/live/end`, GM, { rev: w.state()!.rev })
    expect(await shown()).toBe(0)
  })

  it('keeps someone met in view after the scene, and never says that they, or anyone else, are in the next one (VTTER-350)', async () => {
    const w = world()
    await w.ready()
    const views = async () => [await w.call('GET', `/games/${GAME}/live`, ANA), await w.call('GET', `/games/${GAME}/live?as=player`, GM)]
    const key = (await w.change({ person: { id: 'the-traitor', shown: true } })).body.people[0].key
    // The lake has her in it, and no scene at all has nobody: a player is told the same of both.
    for (const stage of [{ sceneId: 'lake' }, { sceneId: null, mapId: null }, { sceneId: 'dock' }]) {
      await w.change({ stage })
      for (const live of await views()) {
        expect(live.body.people).toEqual([{ key, name: 'Mara', away: true }])
        expect(live.text).not.toMatch(/the-traitor|oswin/i)
      }
      expect((await w.seen()).body.people).toEqual({ [key]: link('npcs', 'the-traitor') })
    }
    const gm = (await w.call('GET', `/games/${GAME}/live`, GM)).body.people
    expect(gm).toMatchObject([{ name: 'Mara', shown: false, met: true }, { name: 'Oswin', shown: false }])
    expect(gm[1].met).toBeUndefined()
    await w.change({ person: { id: 'the-traitor', shown: true } })
    for (const live of await views()) expect(live.body.people).toEqual([{ key, name: 'Mara' }])
  })

  it('lets the GM take back someone met earlier, from any scene, and never show them where they are not', async () => {
    const w = world()
    await w.ready()
    await w.change({ person: { id: 'oswin', shown: true } })
    await w.change({ stage: { sceneId: 'lake' } })
    expect((await w.change({ person: { id: 'oswin', shown: false } }, ANA)).status).toBe(403)
    expect((await w.change({ person: { id: 'oswin', shown: true } })).status).toBe(400)
    expect((await w.change({ person: { id: 'oswin', shown: false } })).status).toBe(200)
    expect((await w.call('GET', `/games/${GAME}/live`, ANA)).body.people).toEqual([])
    expect((await w.seen()).body.people).toEqual({})
    await w.change({ stage: { sceneId: 'dock' } })
    expect((await w.seen()).body.people).toEqual({})
  })

  it('lets only the GM show an NPC, and only one in the current scene', async () => {
    const w = world()
    await w.ready()
    const { rev } = w.state()!
    expect((await w.change({ person: { id: 'oswin', shown: true } }, ANA)).status).toBe(403)
    for (const person of [{ id: 'elsewhere', shown: true }, { id: 'rat', shown: true }, { id: 'oswin' }, { id: 7, shown: true }]) {
      expect((await w.change({ person })).status).toBe(400)
    }
    expect(w.state()!.rev).toBe(rev)
  })

  it('gives the GM every token\'s and scene NPC\'s, the hidden ones too', async () => {
    const w = world()
    await w.ready()
    const { pieces, people } = (await w.seen(GM)).body
    expect(Object.keys(pieces).sort()).toEqual(['e:boss', 'e:byname', 'e:lurker', 'e:rat1'])
    expect(Object.keys(people)).toHaveLength(2)
  })

  it('is a 404 to anyone else, and never holds a Cognito id, an adventure id or an entry\'s id', async () => {
    const w = world()
    await w.ready()
    await w.change({ show: { pieces: ['e:rat1', 'e:boss'], shown: true } })
    await w.change({ person: { id: 'the-traitor', shown: true } })
    expect((await w.seen(EVE)).status).toBe(404)
    expect((await w.call('POST', `/games/${GAME}/portraits`, ANA, {})).status).toBe(405)
    const r = await w.seen()
    expect(Object.keys(r.body.pieces)).toHaveLength(2)
    for (const secret of [GM, ANA, ADV, 'secret-boss', 'the-traitor']) expect(r.text).not.toContain(secret)
  })
})

describe('built-in adventures', () => {
  it('name a file that ships with the app, and only by a plain file name', () => {
    const a = { ...findBuiltIn('pocketwarden')!, npcs: [{ id: 'oswin', portrait: 'oswin.webp' }, { id: 'bad', portrait: '../../x.webp' }, { id: 'none' }] } as never
    expect(builtInPortrait(a, { list: 'npcs', id: 'oswin' })).toBe('portraits/pocketwarden/oswin.webp')
    expect(builtInPortrait(a, { list: 'npcs', id: 'bad' })).toBeNull()
    expect(builtInPortrait(a, { list: 'npcs', id: 'none' })).toBeNull()
  })

  it('have a file for every portrait they name', () => {
    for (const { id } of listBuiltIns()) {
      const a = findBuiltIn(id)!
      for (const ref of castOf(a)) {
        const named = (a[ref.list].find(x => x.id === ref.id) as { portrait?: string }).portrait
        const path = builtInPortrait(a, ref)
        if (named !== undefined) expect(path && existsSync(new URL(`../../app/public/${path}`, import.meta.url)), `${id}: ${named}`).toBe(true)
      }
    }
  })

  it('follow the same rule: nothing for a player until the GM shows them', async () => {
    const w = world()
    w.game.adventure = { source: 'builtin', id: 'pocketwarden' }
    const oswin = findBuiltIn('pocketwarden')!.npcs.find(n => n.id === 'oswin') as unknown as { portrait?: string }
    const had = oswin.portrait
    oswin.portrait = 'oswin.webp'
    try {
      await w.change({ stage: { sceneId: 'cold-village' } })
      expect((await w.seen()).body.people).toEqual({})
      await w.change({ person: { id: 'oswin', shown: true } })
      expect(Object.values((await w.seen()).body.people)).toEqual(['portraits/pocketwarden/oswin.webp'])
    } finally {
      if (had === undefined) delete oswin.portrait
      else oswin.portrait = had
    }
  })
})

describe('the stores', () => {
  it('sign links in S3 whose address shows no id, and only for portraits that are there', async () => {
    const s3 = new S3Client({ region: 'us-east-2', credentials: { accessKeyId: 'test', secretAccessKey: 'test' } })
    const sent: { name: string; input: Record<string, unknown> }[] = []
    const rat = { list: 'enemies', id: 'rat' } as const
    const boss = { list: 'enemies', id: 'secret-boss' } as const
    s3.send = (async (cmd: { constructor: { name: string }; input: Record<string, unknown> }) => {
      sent.push({ name: cmd.constructor.name, input: cmd.input })
      return cmd.constructor.name === 'ListObjectsV2Command' ? { Contents: [{ Key: castKey(GM, ADV, rat) }] } : {}
    }) as never
    const store = new S3PortraitStore(s3, 'bucket')
    const urls = await store.castUrls(GM, ADV, [rat, boss])
    expect(Object.keys(urls)).toEqual(['enemies/rat'])
    expect(urls['enemies/rat']).toContain('X-Amz-Signature')
    for (const secret of [GM, ADV, 'rat?']) expect(urls['enemies/rat']).not.toContain(secret)
    expect(sent[0].input.Prefix).toMatch(/^cast\/[0-9a-f]{32}\/$/)
    await store.castClear(GM, ADV)
    expect(sent.at(-1)).toEqual({ name: 'DeleteObjectCommand', input: { Bucket: 'bucket', Key: castKey(GM, ADV, rat) } })
  })

  it('keep who is shown on the live item, and read it back', async () => {
    let item: Record<string, unknown> = {}
    const db = { send: async (cmd: { input: { ExpressionAttributeValues?: Record<string, unknown> } }) => {
      const v = cmd.input.ExpressionAttributeValues
      if (v?.[':stage']) item = { rev: v[':rev'], runId: v[':run'], table: v[':table'], stage: v[':stage'], heroes: {} }
      return { Item: item }
    } }
    const store = new DynamoLiveStore(db as never, 't')
    const state: LiveState = { rev: 1, runId: 'r', table: {}, stage: { sceneId: 'dock', mapId: null, rev: 1, npcs: ['oswin'] }, characters: {}, lastChange: null, updatedAt: '' }
    await store.save(GM, GAME, state)
    expect((await store.get(GM, GAME))?.stage).toEqual(state.stage)
  })
})
