// Built-in maps (VTTER-225): every file in data/maps holds to the rules a saved map does, and the routes that list, copy and
// stage one. The routes run on made-up maps and a made-up built-in adventure, so these tests don't depend on what ships.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'

const { FORGE, OTHER_GAME } = vi.hoisted(() => {
  const base = { schemaVersion: 3, gameSet: 'emberreach', size: 'small', width: 30, height: 30 }
  return {
    /** One of everything a player must never receive: a GM-only object, a foe, a Hidden trap, a note. */
    FORGE: {
      ...base, id: 'old-forge', formerIds: ['first-forge'], name: 'The old forge',
      objects: [
        { id: 'o1', kind: 'enclosure', type: 'cavern', at: [0, 900], name: 'The hall' },
        { id: 'o2', kind: 'space', type: 'steam-vents', at: [342, 3], name: 'Steam vents', note: 'Secret vents.', on: 'o1', gmOnly: true },
        { id: 'o3', kind: 'entity', type: 'foe', at: [377, 1], on: 'o1', ref: { foe: 'Unwoken Sentry' } },
        { id: 'o4', kind: 'static', type: 'spike-pit', at: [40, 1], name: 'The pit', on: 'o1' },
        { id: 'o5', kind: 'static', type: 'statue', at: [50, 1], name: 'Old statue', note: 'The key is inside.', on: 'o1' },
      ],
    },
    OTHER_GAME: { ...base, id: 'mech-yard', gameSet: 'fissionbreak', name: 'The yard', objects: [] },
  }
})
vi.mock('../../data/gamesets/built-in-maps.json', () => ({ default: { maps: [FORGE, OTHER_GAME] } }))
vi.mock('../../data/gamesets/built-ins.json', () => ({
  default: {
    adventures: [{
      id: 'cold-forge', title: 'The Cold Forge', summary: 'A forge went out.', levelMin: 1, levelMax: 2, hours: '2', soloPlayable: true, hooks: [], enemies: [], npcs: [],
      scenes: [
        // Written before the map was renamed.
        { id: 'forge', title: 'The forge', type: 'combat', gmNotes: 'x', stage: { kind: 'map', map: { source: 'builtin', id: 'first-forge' } } },
        { id: 'road', title: 'The road', type: 'exploration', gmNotes: 'x' },
      ],
    }],
  },
}))

const { parseAdventure, isBuiltInMapId, stageMapId } = await import('../src/adventure.ts')
const { findBuiltIn } = await import('../src/built-in.ts')
const { BUILT_IN_MAP_IDS, builtInMapDraft, builtInMapId, findBuiltInMap } = await import('../src/built-in-map.ts')
const { handle, MapLimitReached } = await import('../src/handler.ts')
const { DynamoLiveStore } = await import('../src/live-store.ts')
const { MAPS_PER_USER, parseMap } = await import('../src/map.ts')
const { DynamoAdventureStore } = await import('../src/store.ts')
type Deps = import('../src/handler.ts').Deps
type LiveState = import('../src/live.ts').LiveState
type MapDraft = import('../src/map.ts').MapDraft
type MapRecord = import('../src/map.ts').MapRecord
type AdventureRecord = import('../src/adventure.ts').AdventureRecord

const DATA = new URL('../../data/', import.meta.url)
type File = { $comment?: string; id: string; formerIds?: string[]; gameSet?: string; scenes?: { stage?: { kind: string; map?: { source: string; id: string } } }[] }
const readAll = (folder: string): File[] => {
  const dir = new URL(`${folder}/`, DATA)
  return existsSync(dir) ? readdirSync(dir).filter(f => f.endsWith('.json')).map(f => JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as File) : []
}

/** A built-in map file is exactly what `parseMap` makes of it: within every limit, up to date, and with no unknown field. */
function expectParsed(file: object) {
  const { $comment: _c, id, formerIds, ...draft } = file as File
  expect(parseMap(draft), id).toEqual(draft)
  for (const x of [id, ...(formerIds ?? [])]) expect(isBuiltInMapId(x), x).toBe(true)
}

describe('the files in data/maps', () => {
  it('each parse as a saved map does, with nothing dropped, under an id that is not a UUID', () => {
    for (const file of readAll('maps')) expectParsed(file)
  })

  it('include every map a built-in adventure links, for the same game', () => {
    const maps = new Map(readAll('maps').flatMap(m => [m.id, ...(m.formerIds ?? [])].map(id => [id, m.gameSet] as const)))
    for (const a of readAll('adventures')) {
      for (const s of a.scenes ?? []) {
        if (s.stage?.kind !== 'map') continue
        expect(s.stage.map!.source, a.id).toBe('builtin')
        expect(maps.get(s.stage.map!.id), `${a.id}: ${s.stage.map!.id}`).toBe(a.gameSet ?? 'emberreach')
      }
    }
  })

  it('would be caught if one broke a rule', () => {
    expectParsed(FORGE)
    expect(() => expectParsed({ ...FORGE, extra: 1 })).toThrow()
    expect(() => expectParsed({ ...FORGE, schemaVersion: 1 })).toThrow()
    expect(() => expectParsed({ ...FORGE, width: 31 })).toThrow()
    expect(() => expectParsed({ ...FORGE, id: GAME })).toThrow()
  })
})

const ORIGIN = 'https://emberreach.morris-heap.com'
const GM = 'sub-gm-0001'
const ANA = 'sub-ana-0002'
const GAME = '11111111-1111-4111-8111-111111111111'
const ADV = '33333333-3333-4333-8333-333333333333'
const uuid = (n: number) => `55555555-5555-4555-8555-${String(n).padStart(12, '0')}`

function world(adventure: { source: 'builtin' | 'own'; id: string } = { source: 'builtin', id: 'cold-forge' }) {
  const maps = new Map<string, MapRecord>()
  const adventures = new Map<string, AdventureRecord>()
  const states = new Map<string, LiveState>()
  const own = (o: string) => [...maps.entries()].filter(([k]) => k.startsWith(`${o}/`)).map(([, m]) => m)
  const game = { id: GAME, ownerId: GM, name: 'Friday', adventure, visibility: 'private', solo: false, listed: false, memberIds: [GM, ANA], createdAt: 'x', updatedAt: 'x' }
  const profile = (o: string) => ({ displayName: o === GM ? 'Gil' : 'Ana', gameMaster: true, playerId: 'EMBER-000A1' })
  const deps = {
    store: {}, friends: {}, chat: {}, portraits: {}, presence: { beat: async () => {}, presenceOf: async () => ({}) },
    profiles: { getOrCreate: async (o: string) => profile(o), peek: async (o: string) => profile(o) },
    games: { getForMember: async (u: string, id: string) => (id === GAME && game.memberIds.includes(u) ? game : null), charactersOf: async () => ({}) },
    adventures: {
      get: async (o: string, id: string) => adventures.get(`${o}/${id}`) ?? null,
      save: async (o: string, id: string, d: object) => {
        const r = { ...d, id, ownerId: o, createdAt: 'x', updatedAt: 'x' } as AdventureRecord
        adventures.set(`${o}/${id}`, r)
        return r
      },
    },
    maps: {
      list: async (o: string) => own(o).map(({ id, name, size, width, height, updatedAt, gameSet }) => ({ id, name, size, width, height, updatedAt, gameSet })),
      get: async (o: string, id: string) => maps.get(`${o}/${id}`) ?? null,
      save: async (o: string, id: string, d: MapDraft) => {
        if (!maps.has(`${o}/${id}`) && own(o).length >= MAPS_PER_USER) throw new MapLimitReached()
        const r = { ...d, id, createdAt: 'x', updatedAt: 'x' }
        maps.set(`${o}/${id}`, r)
        return r
      },
    },
    live: {
      store: {
        get: async (gm: string, id: string) => structuredClone(states.get(`${gm}/${id}`) ?? null),
        save: async (gm: string, id: string, s: LiveState) => { states.set(`${gm}/${id}`, structuredClone(s)); return true },
      },
      nudge: async () => {}, socketUrl: null,
    },
    allowedOrigins: [ORIGIN], verifyToken: async (t: string) => t.slice(6),
  } as unknown as Deps
  const call = async (method: string, path: string, who: string, body?: unknown) => {
    const res = await handle(new Request(`https://api.test${path}`, {
      method, headers: { Origin: ORIGIN, Authorization: `Bearer token-${who}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }), deps)
    const text = await res.text()
    return { status: res.status, text, body: text ? JSON.parse(text) : null }
  }
  return { call, maps }
}

const SECRETS = /Steam vents|Secret vents|Unwoken Sentry|The pit|The key is inside|"note"|gmOnly/

describe('listing and copying a built-in map', () => {
  it('lists each by name and size next to your own, with no object, note or former id', async () => {
    const r = await world().call('GET', '/maps', ANA)
    expect(r.body.maps).toEqual([])
    expect(r.body.builtIns).toEqual([
      { id: 'old-forge', name: 'The old forge', size: 'small', width: 30, height: 30, gameSet: 'emberreach' },
      { id: 'mech-yard', name: 'The yard', size: 'small', width: 30, height: 30, gameSet: 'fissionbreak' },
    ])
    expect(BUILT_IN_MAP_IDS).toEqual(['old-forge', 'mech-yard'])
  })

  it('has no route that reads, changes or deletes one', async () => {
    const w = world()
    for (const method of ['GET', 'PUT', 'DELETE']) {
      const r = await w.call(method, '/maps/old-forge', GM, method === 'PUT' ? builtInMapDraft(findBuiltInMap('old-forge')!) : undefined)
      expect(r.status, method).toBe(400)
      expect(r.text).not.toMatch(SECRETS)
    }
  })

  it('copies the whole map into your own, by an old id too, and leaves the built-in alone', async () => {
    const w = world()
    const { id: _id, formerIds: _f, ...draft } = FORGE
    for (const [n, from] of ['old-forge', 'first-forge'].entries()) {
      const r = await w.call('PUT', `/maps/${uuid(n)}`, GM, { copyOf: from })
      expect(r.status).toBe(200)
      expect(r.body).toMatchObject({ ...draft, id: uuid(n) })
      expect(r.body).not.toHaveProperty('formerIds')
    }
    await w.call('PUT', `/maps/${uuid(0)}`, GM, { ...draft, name: 'Mine now' })
    expect(findBuiltInMap('old-forge')!.name).toBe('The old forge')
    expect((await w.call('GET', '/maps', GM)).body.maps).toHaveLength(2)
  })

  it('counts a copy against the cap, while the built-in ones never do', async () => {
    const w = world()
    for (let n = 0; n < MAPS_PER_USER; n++) expect((await w.call('PUT', `/maps/${uuid(n)}`, GM, { copyOf: 'old-forge' })).status).toBe(200)
    expect((await w.call('PUT', `/maps/${uuid(9)}`, GM, { copyOf: 'old-forge' })).status).toBe(409)
  })

  it('refuses an unknown map, a bad id, and a copy over a map you have', async () => {
    const w = world()
    expect((await w.call('PUT', `/maps/${uuid(1)}`, GM, { copyOf: 'nope' })).status).toBe(400)
    expect((await w.call('PUT', `/maps/${uuid(1)}`, GM, { copyOf: 7 })).status).toBe(400)
    await w.call('PUT', `/maps/${uuid(1)}`, GM, { ...builtInMapDraft(findBuiltInMap('old-forge')!), name: 'Mine' })
    expect((await w.call('PUT', `/maps/${uuid(1)}`, GM, { copyOf: 'old-forge' })).status).toBe(409)
    expect(w.maps.get(`${GM}/${uuid(1)}`)!.name).toBe('Mine')
  })
})

describe('a built-in map on the stage', () => {
  it("goes up with a built-in adventure's scene: whole for the GM, the player view for everyone else", async () => {
    const w = world()
    expect((await w.call('GET', `/games/${GAME}/stage/map`, ANA)).status).toBe(404)
    const moved = await w.call('POST', `/games/${GAME}/live`, GM, { rev: 0, stage: { sceneId: 'forge' } })
    expect(moved.body.stage).toMatchObject({ map: true, sceneId: 'forge', mapId: 'old-forge' })

    const gm = await w.call('GET', `/games/${GAME}/stage/map`, GM)
    expect(gm.body.objects).toEqual(FORGE.objects)
    expect(gm.body).not.toHaveProperty('formerIds')

    const ana = await w.call('GET', `/games/${GAME}/stage/map`, ANA)
    expect(ana.body.objects.map((o: { id: string }) => o.id)).toEqual(['o1', 'o5'])
    expect(ana.text).not.toMatch(SECRETS)
    expect((await w.call('GET', `/games/${GAME}/live`, ANA)).body.stage).toEqual({ map: true, rev: 1 })
    expect((await w.call('GET', `/games/${GAME}/stage/map`, 'sub-eve')).status).toBe(404)
  })

  it('has its tokens, with the foe kept from players until the GM shows it', async () => {
    const w = world()
    const gm = await w.call('POST', `/games/${GAME}/live`, GM, { rev: 0, stage: { sceneId: 'forge' } })
    expect(gm.body.pieces.map((p: { id: string }) => p.id)).toContain('e:o3')
    expect((await w.call('GET', `/games/${GAME}/live`, ANA)).body.pieces.map((p: { id: string }) => p.id)).not.toContain('e:o3')
  })

  it('leaves with the scene, and the GM can take it down and put it back only while a scene uses it', async () => {
    const w = world()
    const stage = async (rev: number, s: object) => w.call('POST', `/games/${GAME}/live`, GM, { rev, stage: s })
    await stage(0, { sceneId: 'forge' })
    expect((await stage(1, { sceneId: 'forge', mapId: null })).body.stage.mapId).toBeNull()
    expect((await stage(2, { sceneId: 'forge', mapId: 'first-forge' })).body.stage.mapId).toBe('old-forge')
    expect((await stage(3, { sceneId: 'road' })).body.stage.mapId).toBeNull()
    expect((await w.call('GET', `/games/${GAME}/stage/map`, ANA)).status).toBe(404)
    for (const s of [{ sceneId: 'road', mapId: 'old-forge' }, { sceneId: null, mapId: 'old-forge' }, { sceneId: 'forge', mapId: 'mech-yard' }, { sceneId: 'forge', mapId: 'nope' }]) {
      expect((await stage(4, s)).status, JSON.stringify(s)).toBe(400)
    }
  })
})

describe("a built-in map in an author's own adventure", () => {
  const draft = (map: object) => ({ title: 'Mine', scenes: [{ id: 'one', title: 'One', type: 'combat', stage: { kind: 'map', map } }] })

  it("saves by today's id, and plays", async () => {
    const w = world({ source: 'own', id: ADV })
    const r = await w.call('PUT', `/adventures/${ADV}`, GM, draft({ source: 'builtin', id: 'first-forge' }))
    expect(r.status).toBe(200)
    expect(r.body.scenes[0].stage).toEqual({ kind: 'map', map: { source: 'builtin', id: 'old-forge' } })
    await w.call('POST', `/games/${GAME}/live`, GM, { rev: 0, stage: { sceneId: 'one' } })
    expect((await w.call('GET', `/games/${GAME}/stage/map`, ANA)).body.name).toBe('The old forge')
  })

  it("refuses one that doesn't exist, one for another game, and an id of the wrong sort", async () => {
    const w = world()
    for (const map of [{ source: 'builtin', id: 'nope' }, { source: 'builtin', id: 'mech-yard' }, { source: 'builtin', id: uuid(1) }, { source: 'own', id: 'old-forge' }]) {
      expect((await w.call('PUT', `/adventures/${ADV}`, GM, draft(map))).status, JSON.stringify(map)).toBe(400)
    }
  })
})

describe('a renamed built-in map', () => {
  it('is found by its old id, and any other id stays as it is', () => {
    expect(builtInMapId('first-forge')).toBe('old-forge')
    expect(findBuiltInMap('first-forge')?.id).toBe('old-forge')
    expect(builtInMapId(uuid(1))).toBe(uuid(1))
    expect(builtInMapId('constructor')).toBe('constructor')
    expect(stageMapId(findBuiltIn('cold-forge')!.scenes[0])).toBe('old-forge')
  })

  const db = (Item: object) => ({ send: async () => ({ Item }) }) as never

  it("reads as today's id in a saved adventure", async () => {
    const { scenes } = parseAdventure({ title: 'Mine', scenes: [{ id: 'one', title: 'One', stage: { kind: 'map', map: { source: 'builtin', id: 'first-forge' } } }] })
    const a = await new DynamoAdventureStore(db({ ownerId: GM, id: `adv#${ADV}`, title: 'Mine', scenes, enemies: [], npcs: [] }), 't').get(GM, ADV)
    expect(stageMapId(a!.scenes[0])).toBe('old-forge')
  })

  it("reads as today's id on a live table, and its tokens stay where they were", async () => {
    const places = { 'first-forge': { 'e:o3': { at: 5, shown: true } }, [uuid(1)]: {} }
    const live = await new DynamoLiveStore(db({ rev: 3, stage: { sceneId: 'forge', mapId: 'first-forge', rev: 3 }, places }), 't').get(GM, GAME)
    expect(live!.stage.mapId).toBe('old-forge')
    expect(live!.places).toEqual({ 'old-forge': { 'e:o3': { at: 5, shown: true } }, [uuid(1)]: {} })
  })
})
