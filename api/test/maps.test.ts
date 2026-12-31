import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import emberreach from '../../data/gamesets/emberreach/map.json'
import { registerGameSet } from '../src/gameset.ts'
import mapData from '../../data/map.json'
import { handle, MapLimitReached, type MapStore } from '../src/handler.ts'
import { MAPS_PER_USER, migrateMap, parseMap, playerViewOfMap, type MapDraft, type MapRecord, type MapUse } from '../src/map.ts'
import { ValidationError } from '../src/sheet.ts'
import { MemoryPortraits } from './portraits-helper.ts'

const ORIGIN = 'https://emberreach.morris-heap.com'
const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const MAP = '55555555-5555-4555-8555-555555555555'
const uuid = (n: number) => `55555555-5555-4555-8555-${String(n).padStart(12, '0')}`

type RawObject = {
  id: string; kind: string; type: string; at: number[]; name?: string; on?: string; line?: string; ends?: number[]
  links?: string[]; covers?: string[]; props?: Record<string, unknown>; gmOnly?: boolean; note?: string; ref?: object
  variant?: unknown; size?: unknown; shape?: unknown; shapes?: unknown
}
type RawMap = { schemaVersion?: number; name: string; size: string; width: number; height: number; objects: RawObject[] }

/** The Forge corridor from docs/map-model/data-model.md, the reference example. */
const forge = (): RawMap => ({
  schemaVersion: 1,
  name: 'Forge corridor',
  size: 'small',
  width: 30,
  height: 30,
  objects: [
    { id: 'o1', kind: 'enclosure', type: 'cavern', name: 'The Forge vent', at: [0, 900] },
    { id: 'o2', kind: 'space', type: 'rock-floor', on: 'o1', at: [0, 900] },
    { id: 'o3', kind: 'enclosure', type: 'corridor', name: 'Forge corridor', on: 'o1', at: [310, 8, 340, 8, 370, 8] },
    { id: 'o4', kind: 'route', type: 'wall', line: 'edge', on: 'o3',
      at: [310, 8, 400, 8, 1217, 1, 1247, 1, 1277, 1, 2117, 1, 2147, 1, 2177, 1], props: { blocks: 'move+sight' } },
    { id: 'o5', kind: 'portal', type: 'door', on: 'o3', links: ['o4'], at: [1247, 1], props: { blocks: 'move+sight' } },
    { id: 'o6', kind: 'space', type: 'steam-vents', name: 'Steam vents', on: 'o3', at: [342, 3], gmOnly: true,
      props: { hidden: 12, hazard: { damage: '2d6', dodge: 12, on: 'enter', every: 'each' } },
      note: 'Notice DC 12 to spot. Dodge DC 12 or 2d6.' },
    { id: 'o7', kind: 'entity', type: 'foe', on: 'o3', at: [377, 1], ref: { foe: 'Unwoken Sentry' }, gmOnly: true },
  ],
})

/** In memory, with the same cap rule as DynamoMapStore. */
class MemoryMaps implements MapStore {
  rows = new Map<string, MapRecord & { ownerId: string }>()
  private key = (o: string, id: string) => `${o}/${id}`
  async list(ownerId: string) {
    return [...this.rows.values()].filter(r => r.ownerId === ownerId)
      .map(({ id, name, size, width, height, updatedAt, gameSet, mythosId }) => ({ id, name, size, width, height, updatedAt, gameSet, mythosId: mythosId ?? null }))
  }
  async get(ownerId: string, id: string) {
    const r = this.rows.get(this.key(ownerId, id))
    if (!r) return null
    const { ownerId: _o, ...rest } = r
    return rest
  }
  async save(ownerId: string, id: string, draft: MapDraft) {
    const old = this.rows.get(this.key(ownerId, id))
    if (!old && (await this.list(ownerId)).length >= MAPS_PER_USER) throw new MapLimitReached()
    const now = new Date().toISOString()
    this.rows.set(this.key(ownerId, id), { mythosId: old?.mythosId ?? null, ...draft, id, ownerId, createdAt: old?.createdAt ?? now, updatedAt: now })
    return (await this.get(ownerId, id))!
  }
  async delete(ownerId: string, id: string) {
    return this.rows.delete(this.key(ownerId, id))
  }
}

/** Two Mythoi of A's: one for each game. */
const MYTHOI = [{ id: uuid(901), title: 'The Shelf', gameSet: 'emberreach' }, { id: uuid(902), title: 'The Belt', gameSet: 'fissionbreak' }]

const verifyToken = async (token: string) => (token.startsWith('token-') ? token.slice('token-'.length) : null)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Reply = Omit<Response, 'json'> & { json(): Promise<any> }

function world(uses = new Map<string, MapUse[]>()) {
  const maps = new MemoryMaps()
  const mythos = { refs: async (o: string, ids: string[]) => new Map(o === A ? MYTHOI.filter(m => ids.includes(m.id)).map(m => [m.id, m]) : []) } as never
  const call = (method: string, path: string, opts: { owner?: string; body?: unknown; raw?: string } = {}): Promise<Reply> => {
    const headers: Record<string, string> = { Origin: ORIGIN }
    if (opts.owner) headers.Authorization = `Bearer token-${opts.owner}`
    const body = opts.raw ?? (opts.body === undefined ? undefined : JSON.stringify(opts.body))
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    return handle(new Request(`https://api.test${path}`, { method, headers, body }), {
      store: {} as never, profiles: {} as never, adventures: { mapUses: async () => uses } as never, maps, mythos, games: {} as never, friends: {} as never,
      chat: {} as never, presence: {} as never, portraits: new MemoryPortraits(), allowedOrigins: [ORIGIN], verifyToken,
    }) as unknown as Promise<Reply>
  }
  return { maps, call }
}

describe('/maps', () => {
  it('requires sign-in', async () => {
    const { call } = world()
    expect((await call('GET', '/maps')).status).toBe(401)
    expect((await call('PUT', `/maps/${MAP}`, { body: forge() })).status).toBe(401)
  })

  it('saves, reads, lists, renames and deletes a map', async () => {
    const { call } = world()
    const saved = await call('PUT', `/maps/${MAP}`, { owner: A, body: forge() })
    expect(saved.status).toBe(200)
    const m = await saved.json()
    expect(m).toMatchObject({ id: MAP, name: 'Forge corridor', schemaVersion: 3, gameSet: 'emberreach', width: 30 })
    expect(m.objects).toHaveLength(7)

    const got = await (await call('GET', `/maps/${MAP}`, { owner: A })).json()
    expect(got.objects).toEqual(m.objects)

    const renamed = await (await call('PUT', `/maps/${MAP}`, { owner: A, body: { ...forge(), name: 'The vent' } })).json()
    expect(renamed.name).toBe('The vent')

    const list = await (await call('GET', '/maps', { owner: A })).json()
    expect(list.limit).toBe(MAPS_PER_USER)
    expect(list.maps).toEqual([expect.objectContaining({ id: MAP, name: 'The vent', size: 'small' })])
    expect(list.maps[0]).not.toHaveProperty('objects')

    expect((await call('DELETE', `/maps/${MAP}`, { owner: A })).status).toBe(204)
    expect((await call('GET', `/maps/${MAP}`, { owner: A })).status).toBe(404)
    expect((await call('DELETE', `/maps/${MAP}`, { owner: A })).status).toBe(404)
  })

  it("never shows one author's map to another", async () => {
    const { call } = world()
    await call('PUT', `/maps/${MAP}`, { owner: A, body: forge() })
    expect((await call('GET', `/maps/${MAP}`, { owner: B })).status).toBe(404)
    expect((await (await call('GET', '/maps', { owner: B })).json()).maps).toEqual([])
    expect((await call('DELETE', `/maps/${MAP}`, { owner: B })).status).toBe(404)
  })

  it('never returns the owner id or the storage prefix', async () => {
    const { call } = world()
    const text = await (await call('PUT', `/maps/${MAP}`, { owner: A, body: forge() })).text()
    expect(text).not.toContain(A)
    expect(text).not.toContain('map#')
    expect(await (await call('GET', `/maps/${MAP}`, { owner: A })).text()).not.toContain(A)
  })

  it(`refuses a map past the ${MAPS_PER_USER}-map cap with a clear 409, and allows one again after a delete`, async () => {
    const { call } = world()
    for (let k = 1; k <= MAPS_PER_USER; k++) expect((await call('PUT', `/maps/${uuid(k)}`, { owner: A, body: forge() })).status).toBe(200)
    const over = await call('PUT', `/maps/${uuid(99)}`, { owner: A, body: forge() })
    expect(over.status).toBe(409)
    expect((await over.json()).error).toBe(`You can have ${MAPS_PER_USER} maps. Delete one to make another.`)
    // Saving one you already have is not a new map.
    expect((await call('PUT', `/maps/${uuid(1)}`, { owner: A, body: forge() })).status).toBe(200)
    // Someone else's maps don't count against you.
    expect((await call('PUT', `/maps/${uuid(99)}`, { owner: B, body: forge() })).status).toBe(200)
    await call('DELETE', `/maps/${uuid(2)}`, { owner: A })
    expect((await call('PUT', `/maps/${uuid(99)}`, { owner: A, body: forge() })).status).toBe(200)
  })

  it('rejects an id that is not a UUID, and bad JSON', async () => {
    const { call } = world()
    expect((await call('GET', '/maps/forge', { owner: A })).status).toBe(400)
    expect((await call('PUT', `/maps/${MAP}`, { owner: A, raw: '{' })).status).toBe(400)
    expect((await call('GET', `/maps/${MAP}/extra`, { owner: A })).status).toBe(404)
  })

  it('takes a map body bigger than other routes allow, up to the map limit', async () => {
    const { call } = world()
    // Past the general 256 KB body cap, a map is still read and refused for its name length (400), not its body (413).
    const big = forge()
    big.objects[0] = { ...big.objects[0], name: 'x'.repeat(300 * 1024) }
    expect((await call('PUT', `/maps/${MAP}`, { owner: A, body: big })).status).toBe(400)
    big.objects[0] = { ...big.objects[0], name: 'x'.repeat(500 * 1024) }
    expect((await call('PUT', `/maps/${MAP}`, { owner: A, body: big })).status).toBe(413)
  })
})

describe('the Mythos a map belongs to (VTTER-340)', () => {
  const [mine, otherGame] = MYTHOI.map(m => m.id)

  it('is saved, listed, kept by a save that leaves it out, and cleared by null', async () => {
    const { call } = world()
    expect((await (await call('PUT', `/maps/${MAP}`, { owner: A, body: { ...forge(), mythosId: mine } })).json()).mythosId).toBe(mine)
    expect((await (await call('PUT', `/maps/${MAP}`, { owner: A, body: forge() })).json()).mythosId).toBe(mine)
    expect((await (await call('GET', '/maps', { owner: A })).json()).maps[0].mythosId).toBe(mine)
    expect((await (await call('PUT', `/maps/${MAP}`, { owner: A, body: { ...forge(), mythosId: null } })).json()).mythosId).toBeNull()
  })

  it("must be the author's own and for the map's game, checked only when it changes", async () => {
    const { call, maps } = world()
    const save = (owner: string, mythosId: unknown) => call('PUT', `/maps/${MAP}`, { owner, body: { ...forge(), mythosId } })
    expect((await save(B, mine)).status).toBe(400)
    expect((await save(A, 'the-shelf')).status).toBe(400)
    expect((await (await save(A, otherGame)).json()).error).toMatch(/different game than this map/)
    // One deleted since it was picked never stops a save.
    await maps.save(A, MAP, { ...parseMap(forge()), mythosId: uuid(903) })
    expect((await save(A, uuid(903))).status).toBe(200)
  })

  it('never reaches a player', () => {
    expect(playerViewOfMap(parseMap({ ...forge(), mythosId: mine }))).not.toHaveProperty('mythosId')
  })
})

describe('where a map is used (VTTER-340)', () => {
  it('is listed only when asked for, and stops a delete', async () => {
    const { call } = world(new Map([[MAP, [{ id: uuid(7), title: 'What the Goose Knew' }]]]))
    await call('PUT', `/maps/${MAP}`, { owner: A, body: forge() })
    await call('PUT', `/maps/${uuid(2)}`, { owner: A, body: forge() })
    const list = async (q: string) => (await (await call('GET', `/maps${q}`, { owner: A })).json()).maps as { id: string; usedIn?: MapUse[] }[]
    expect((await list('')).every(m => m.usedIn === undefined)).toBe(true)
    const used = await list('?uses=1')
    expect(used.find(m => m.id === MAP)!.usedIn).toEqual([{ id: uuid(7), title: 'What the Goose Knew' }])
    expect(used.find(m => m.id === uuid(2))!.usedIn).toEqual([])
    const refused = await call('DELETE', `/maps/${MAP}`, { owner: A })
    expect(refused.status).toBe(409)
    expect((await refused.json()).error).toContain('"What the Goose Knew"')
  })
})

describe('parseMap: every kind, type and property is checked against data/map.json', () => {
  const bad = (patch: (m: ReturnType<typeof forge>) => void) => {
    const m = forge()
    patch(m)
    return () => parseMap(m)
  }

  it('accepts the reference example, rebuilt field by field', () => {
    const m = parseMap({ ...forge(), extra: 'dropped', objects: [{ ...forge().objects[0], sneaky: 1 }] })
    expect(m).not.toHaveProperty('extra')
    expect(m.objects[0]).not.toHaveProperty('sneaky')
  })

  it('refuses unknown kinds, types and properties, and a type on the wrong kind', () => {
    expect(bad(m => { m.objects[0].kind = 'portal-gun' })).toThrow(ValidationError)
    expect(bad(m => { m.objects[0].type = 'lava-lamp' })).toThrow(/not a known map type/)
    expect(bad(m => { m.objects[0].type = 'forest' })).toThrow(/is a space type, not enclosure/)
    expect(bad(m => { (m.objects[1] as { props?: object }).props = { gravitas: true } })).toThrow(/not a known property/)
    expect(bad(m => { m.objects[4].props = { blocks: 'everything' } })).toThrow(/must be one of/)
    expect(bad(m => { (m.objects[5].props as { hazard: object }).hazard = { damage: '2d6', poison: true } })).toThrow(/unknown field/)
    expect(bad(m => { (m.objects[1] as { covers?: string[] }).covers = ['gravitas'] })).toThrow(/not a known property/)
  })

  it('refuses sizes outside the tiers and the minimum side', () => {
    expect(bad(m => { m.size = 'huge' })).toThrow(/size/)
    expect(bad(m => { m.width = 31 })).toThrow(/width/)
    expect(bad(m => { m.height = mapData.minSide - 1 })).toThrow(/height/)
    expect(() => parseMap({ ...forge(), size: 'large', width: 100, height: 100, objects: [] })).not.toThrow()
  })

  it('refuses indexes outside the grid: hexes for areas, edges for edge Routes and Portals', () => {
    expect(bad(m => { m.objects[0].at = [0, 901] })).toThrow(/outside the map/)
    expect(bad(m => { m.objects[0].at = [-1, 1] })).toThrow(/outside the map/)
    expect(bad(m => { m.objects[0].at = [0] })).toThrow(/pairs/)
    expect(bad(m => { m.objects[3].at = [2699, 1] })).not.toThrow()
    expect(bad(m => { m.objects[3].at = [2700, 1] })).toThrow(/outside the map/)
    expect(bad(m => { m.objects[2].at = [1217, 1] })).toThrow(/outside the map/)
  })

  it('refuses ids that are unknown or reused, on loops, and chains deeper than the limit', () => {
    expect(bad(m => { m.objects[1].id = 'o1' })).toThrow(/used twice/)
    expect(bad(m => { m.objects[1].on = 'o99' })).toThrow(/isn't on this map/)
    expect(bad(m => { m.objects[4].links = ['o99'] })).toThrow(/isn't on this map/)
    expect(bad(m => { (m.objects[0] as { on?: string }).on = 'o3' })).toThrow(/itself/)
    const deep = { ...forge(), objects: Array.from({ length: mapData.limits.onDepth + 1 }, (_, k) => ({
      id: `o${k}`, kind: 'enclosure', type: 'room', at: [], ...(k ? { on: `o${k - 1}` } : {}),
    })) }
    expect(() => parseMap(deep)).toThrow(/layers deep/)
  })

  it('keeps line and ends to Routes and ref to Entities', () => {
    expect(bad(m => { (m.objects[0] as { line?: string }).line = 'fill' })).toThrow(/only for a Route/)
    expect(bad(m => { (m.objects[0] as { ends?: number[] }).ends = [0, 1] })).toThrow(/only for a Route/)
    expect(bad(m => { (m.objects[0] as { ref?: object }).ref = { foe: 'x' } })).toThrow(/only for an Entity/)
  })

  it('caps objects, properties per object, names and notes', () => {
    const many = { ...forge(), objects: Array.from({ length: mapData.limits.objects + 1 }, (_, k) => ({ id: `o${k}`, kind: 'space', type: 'mud', at: [] })) }
    expect(() => parseMap(many)).toThrow(/at most 500/)
    expect(bad(m => { m.objects[0].name = 'x'.repeat(mapData.limits.nameMax + 1) })).toThrow(/name/)
    expect(bad(m => { m.objects[5].note = 'x'.repeat(mapData.limits.noteMax + 1) })).toThrow(/note/)
  })

  it('refuses a map whose stored size would pass the item limit', () => {
    // 500 objects, each with the longest runs allowed: far past 350 KB.
    const objects = Array.from({ length: 200 }, (_, k) => ({
      id: `o${k}`, kind: 'space', type: 'mud', at: Array.from({ length: 1000 }, (_, j) => (j % 2 ? 1 : j * 4)),
    }))
    expect(() => parseMap({ ...forge(), size: 'large', width: 100, height: 100, objects })).toThrow(/too big to save/)
  })
})

describe('migrate on read', () => {
  it('brings schema version 1, and a map with no version, up to date as an Emberreach map', () => {
    expect(migrateMap({ schemaVersion: 1 })).toMatchObject({ schemaVersion: 3, gameSet: 'emberreach' })
    const { schemaVersion: _v, ...unversioned } = forge()
    expect(parseMap(unversioned)).toMatchObject({ schemaVersion: 3, gameSet: 'emberreach' })
  })

  it('makes the Start and Exit of an older map Portals', () => {
    const m = parseMap({ ...forge(), objects: [{ id: 's', kind: 'static', type: 'start', at: [0, 1] }] })
    expect(m.objects[0].kind).toBe('portal')
  })

  it('refuses a map from a newer app with "update the app"', () => {
    expect(() => parseMap({ ...forge(), schemaVersion: mapData.schemaVersion + 1 })).toThrow(/Update the app/)
  })
})

describe('materials and GameSets (VTTER-127)', () => {
  const withMaterial = (material: unknown) => {
    const m = forge()
    return { ...m, objects: m.objects.map(o => (o.id === 'o4' ? { ...o, material } : o)) }
  }

  it('round-trips a picked material, and drops the type\'s own', async () => {
    const { call } = world()
    const saved = await (await call('PUT', `/maps/${MAP}`, { owner: A, body: withMaterial('ice') })).json()
    expect(saved.objects[3].material).toBe('ice')
    expect((await (await call('GET', `/maps/${MAP}`, { owner: A })).json()).objects[3].material).toBe('ice')
    expect(parseMap(withMaterial('stone')).objects[3]).not.toHaveProperty('material')
  })

  it('drops a material from a Surface or an Entity', () => {
    const m = forge()
    const out = parseMap({ ...m, objects: m.objects.map(o => ({ ...o, material: 'ice' })) })
    expect(out.objects.filter(o => o.material).map(o => o.kind)).toEqual(['enclosure', 'enclosure', 'route', 'portal'])
  })

  it('refuses a material it does not know', async () => {
    const { call } = world()
    for (const bad of ['cheese', '', 7, '__proto__', 'constructor']) {
      expect((await call('PUT', `/maps/${MAP}`, { owner: A, body: withMaterial(bad) })).status, String(bad)).toBe(400)
    }
  })

  it('refuses a GameSet it does not know, and a version 2 map that names none', () => {
    expect(() => parseMap({ ...forge(), schemaVersion: 2, gameSet: 'nowhere' })).toThrow(/not a known game/)
    expect(() => parseMap({ ...forge(), schemaVersion: 2 })).toThrow(/not a known game/)
  })

  it('keeps the GameSet a map was made for, and checks properties against it', async () => {
    const remove = registerGameSet({ id: 'test-set', types: [{ id: 'mud', kind: 'space', material: 'mud' }], properties: [{ name: 'slick', value: { type: 'flag' } }], materials: {} })
    try {
      const { call } = world()
      const other = { schemaVersion: 2, gameSet: 'test-set', name: 'Yard', size: 'small', width: 30, height: 30,
        objects: [{ id: 'o1', kind: 'space', type: 'mud', at: [0, 1], props: { slick: true } }] }
      expect((await call('PUT', `/maps/${MAP}`, { owner: A, body: forge() })).status).toBe(200)
      const changed = await call('PUT', `/maps/${MAP}`, { owner: A, body: other })
      expect(changed.status).toBe(400)
      expect((await changed.json()).error).toMatch(/can't be changed/)
      expect(parseMap(other).objects[0].props).toEqual({ slick: true })
      expect(() => parseMap({ ...other, gameSet: 'emberreach' })).toThrow(/not a known property/)
      expect(() => parseMap({ ...other, objects: forge().objects })).toThrow(/not a known map type/)
    } finally {
      remove()
    }
  })

  it("checks the unit and scale against the map's GameSet, and measured values in that unit (VTTER-273)", () => {
    const undo = registerGameSet({
      id: 'test-set', types: [{ id: 'mud', kind: 'space', material: 'mud' }], materials: {}, properties: [{ name: 'deep', value: { type: 'number', measured: true, min: 1, max: 50 } }],
      units: [{ id: 'pace', one: 'pace', label: 'paces', size: 1, start: 2, max: 9 }, { id: 'day', one: 'day', label: 'days', size: 1000, start: 1, max: 3 }],
    })
    try {
      const body = (more: object, deep = 20) => ({ schemaVersion: 3, gameSet: 'test-set', name: 'Yard', size: 'small', width: 30, height: 30,
        objects: [{ id: 'o1', kind: 'space', type: 'mud', at: [0, 1], props: { deep } }], ...more })
      expect(parseMap(body({ unit: 'pace', scale: 9 }))).toMatchObject({ unit: 'pace', scale: 9 })
      expect(parseMap(body({ unit: 'day', scale: 3 }, 0.02)).objects[0].props).toEqual({ deep: 0.02 })
      // Left out, the stored ones stay: nothing is written over them.
      expect(parseMap(body({}))).not.toHaveProperty('unit')
      for (const bad of [{ unit: 'ft', scale: 5 }, { unit: 'pace', scale: 10 }, { unit: 'pace', scale: 1.5 }, { unit: 'pace', scale: '2' }, { unit: 'pace' }, { scale: 2 }, { unit: null, scale: 2 }, { unit: '__proto__', scale: 1 }]) {
        expect(() => parseMap(body(bad)), JSON.stringify(bad)).toThrow(ValidationError)
      }
      expect(() => parseMap(body({ unit: 'day', scale: 1 }, 20))).toThrow(/must be a number from 0.001 to 0.05/)
      for (const deep of ['20', NaN, Infinity, 0]) expect(() => parseMap(body({}, deep as number)), String(deep)).toThrow(/must be a number/)
    } finally {
      undo()
    }
    expect(() => parseMap({ ...forge(), unit: 'pace', scale: 1 })).toThrow(/unit must be one of/)
  })

  it("sends a player the map's unit and scale", () => {
    const [unit] = emberreach.units
    expect(playerViewOfMap(parseMap({ ...forge(), unit: unit.id, scale: 7 }))).toMatchObject({ unit: unit.id, scale: 7 })
  })

  it('only ships GameSet materials that give properties marked for materials', () => {
    for (const [id, rules] of Object.entries(emberreach.materials)) {
      for (const props of Object.values(rules)) {
        for (const name of Object.keys(props)) {
          expect(emberreach.properties.find(p => p.name === name), `${id} ${name}`).toMatchObject({ material: true })
        }
      }
    }
  })
})

describe("a player's view of a map (ADR 0011 §4)", () => {
  const view = () => playerViewOfMap({ ...parseMap(forge()), id: MAP, createdAt: '', updatedAt: '' })

  it('contains no GM-only object and no note', () => {
    const v = view()
    expect(v.objects.map(o => o.id)).toEqual(['o1', 'o2', 'o3', 'o4', 'o5'])
    const text = JSON.stringify(v)
    expect(text).not.toContain('gmOnly')
    expect(text).not.toContain('"note"')
    expect(text).not.toContain('Steam vents')
    expect(text).not.toContain('Notice DC')
  })

  it('also hides everything layered on a GM-only object, and every Entity', () => {
    const m = parseMap({
      ...forge(),
      objects: [
        { id: 'o1', kind: 'enclosure', type: 'cavern', at: [0, 900] },
        { id: 's', kind: 'enclosure', type: 'room', name: 'Secret room', on: 'o1', at: [10, 3], gmOnly: true },
        { id: 'f', kind: 'space', type: 'stone', name: 'Its floor', on: 's', at: [10, 3] },
        { id: 'd', kind: 'portal', type: 'door', on: 'o1', links: ['s'], at: [910, 1], note: 'Locked' },
        { id: 'e', kind: 'entity', type: 'npc', on: 'o1', at: [5, 1], ref: { npc: 'Maren' } },
      ],
    })
    const v = playerViewOfMap(m)
    expect(v.objects.map(o => o.id)).toEqual(['o1', 'd'])
    expect(v.objects[1]).not.toHaveProperty('links')
    expect(v.objects[1]).not.toHaveProperty('note')
    expect(JSON.stringify(v)).not.toMatch(/Secret room|Its floor|Maren|Locked/)
  })

  it('leaves the author their whole map', () => {
    expect(parseMap(forge()).objects).toHaveLength(7)
  })

  it('hides every Hidden object, by its own Notice DC or its type\'s, and everything on one (VTTER-129)', () => {
    const m = parseMap({
      ...forge(),
      objects: [
        { id: 'o1', kind: 'enclosure', type: 'cavern', at: [0, 900] },
        { id: 't', kind: 'static', type: 'spike-pit', name: 'The pit', on: 'o1', at: [40, 1] }, // Hidden from its type
        { id: 'x', kind: 'static', type: 'statue', name: 'Hollow statue', on: 'o1', at: [50, 1], props: { hidden: 14 } },
        { id: 'y', kind: 'static', type: 'chest', name: 'Its key', on: 'x', at: [50, 1] },
        { id: 'sd', kind: 'portal', type: 'secret-door', on: 'o1', at: [960, 1] },
        { id: 'c', kind: 'static', type: 'chest', on: 'o1', at: [70, 1], links: ['t'] },
      ],
    })
    const v = playerViewOfMap(m)
    expect(v.objects.map(o => o.id)).toEqual(['o1', 'c'])
    expect(v.objects[1]).not.toHaveProperty('links') // its only link pointed at the hidden pit
    expect(JSON.stringify(v)).not.toMatch(/The pit|Hollow statue|Its key|spike-pit|secret-door/)
  })
})

describe('traps and a starting open or closed state (VTTER-129)', () => {
  const at = { door: 900 + 31, wall: 900 + 32 } // two edges (direction 1, hexes 31 and 32)

  it('saves a trap with its type, and keeps any value the author changes', () => {
    const m = parseMap({ ...forge(), objects: [
      { id: 't', kind: 'static', type: 'falling-block', at: [40, 1] },
      { id: 'u', kind: 'static', type: 'dart-trap', at: [41, 1], props: { hidden: 8 } },
    ] })
    expect(m.objects.map(o => o.type)).toEqual(['falling-block', 'dart-trap'])
    expect(m.objects[1].props).toEqual({ hidden: 8 })
  })

  it('accepts Starts open on things that open', () => {
    for (const [kind, type, place] of [['portal', 'door', at.door], ['portal', 'gate', at.door], ['portal', 'portcullis', at.door], ['static', 'chest', 40]] as const) {
      const m = parseMap({ ...forge(), objects: [{ id: 'p', kind, type, at: [place, 1], props: { open: true } }] })
      expect(m.objects[0].props, type).toEqual({ open: true })
    }
  })

  it('refuses Starts open on anything that does not open', () => {
    for (const [kind, type, place, line] of [['route', 'wall', at.wall, 'edge'], ['portal', 'window', at.door, undefined], ['static', 'statue', 40, undefined]] as const) {
      const raw = { id: 'p', kind, type, at: [place, 1], props: { open: true }, ...(line ? { line } : {}) }
      expect(() => parseMap({ ...forge(), objects: [raw] }), type).toThrow(/only goes on something that opens/)
    }
  })

  it('refuses a value for Starts open that is not a flag', () => {
    expect(() => parseMap({ ...forge(), objects: [{ id: 'p', kind: 'portal', type: 'door', at: [at.door, 1], props: { open: 'yes' } }] })).toThrow()
  })

  it('knows every trap type the app offers', () => {
    const traps = emberreach.types.filter(t => t.kind === 'static' && (t as { props?: Record<string, unknown> }).props?.hazard)
    expect(traps.map(t => t.id).sort()).toEqual(['dart-trap', 'falling-block', 'pressure-plate', 'snare', 'spike-pit'])
  })
})

describe('audio links (VTTER-290)', () => {
  // A made-up game, so nothing here depends on what a shipped one calls its property.
  const SET = {
    id: 'loud', materials: {}, types: [{ id: 'hall', kind: 'enclosure' }],
    properties: [
      { name: 'theme', value: { type: 'audio', max: 60 } },
      { name: 'cue', value: { type: 'object', fields: { file: { type: 'audio', max: 60 }, label: { type: 'text' } } } },
      { name: 'dim', value: { type: 'flag' } },
    ],
  }
  let remove = () => {}
  beforeEach(() => { remove = registerGameSet(SET) })
  afterEach(() => remove())
  const map = (props: Record<string, unknown>) =>
    ({ schemaVersion: 2, gameSet: 'loud', name: 'Hall', size: 'small', width: 10, height: 10, objects: [{ id: 'h', kind: 'enclosure', type: 'hall', at: [0, 4], props }] })

  it('keeps an https link, trimmed, or a blank one', () => {
    expect(parseMap(map({ theme: ' https://example.com/rain.mp3 ' })).objects[0].props).toEqual({ theme: 'https://example.com/rain.mp3' })
    expect(parseMap(map({ theme: '' })).objects[0].props).toEqual({ theme: '' })
  })

  it.each(['http://example.com/a.mp3', 'javascript:alert(1)', 'data:audio/mp3;base64,AAAA', 'rain.mp3', 'https://me:secret@example.com/a.mp3', `https://example.com/${'a'.repeat(60)}`, 7, true])(
    'refuses %s', v => { expect(() => parseMap(map({ theme: v }))).toThrow(/theme/) })

  it('never sends one to a player, and leaves the other properties', () => {
    const link = 'https://example.com/boss.mp3'
    const view = playerViewOfMap(parseMap(map({ theme: link, cue: { file: link, label: 'Reveal' }, dim: true })))
    expect(view.objects[0].props).toEqual({ dim: true })
    expect(playerViewOfMap(parseMap(map({ theme: link }))).objects[0]).not.toHaveProperty('props')
  })

  it.each([['emberreach', 'village'], ['fissionbreak', 'factory']])('%s has one, and its players never receive it', (gameSet, type) => {
    const m = parseMap({ ...map({ 'audio-file': 'https://example.com/boss.mp3' }), gameSet, objects: [{ id: 'd', kind: 'enclosure', type, at: [0, 4], props: { 'audio-file': 'https://example.com/boss.mp3' } }] })
    expect(m.objects[0].props).toEqual({ 'audio-file': 'https://example.com/boss.mp3' })
    const view = playerViewOfMap(m)
    expect(view.objects).toHaveLength(1)
    expect(JSON.stringify(view)).not.toContain('boss.mp3')
  })
})

describe("each GameSet's own types (VTTER-141)", () => {
  // A made-up game: what a map can hold, what fights and what is secret are its own.
  const TUGS = {
    id: 'tugs', materials: {},
    properties: [{ name: 'sunken', value: { type: 'flag' }, effect: 'secret' }],
    types: [
      { id: 'lagoon', kind: 'space', material: 'water' },
      { id: 'reef', kind: 'static', material: 'rock', props: { sunken: true } },
      { id: 'tug', kind: 'entity', ref: { field: 'tug' } },
      { id: 'gull', kind: 'entity', combat: false },
    ],
  }
  const tugMap = (objects: RawObject[]) => ({ schemaVersion: 2, gameSet: 'tugs', name: 'Bay', size: 'small', width: 10, height: 10, objects })
  let remove = () => {}
  beforeEach(() => { remove = registerGameSet(TUGS) })
  afterEach(() => remove())
  const lagoon: RawObject = { id: 'l', kind: 'space', type: 'lagoon', at: [0, 100] }

  it('refuses an Emberreach type on its map, and its type on an Emberreach map', () => {
    expect(parseMap(tugMap([lagoon])).objects[0].type).toBe('lagoon')
    expect(() => parseMap(tugMap([{ id: 'v', kind: 'enclosure', type: 'village', at: [0, 4] }]))).toThrow(/not a known map type/)
    expect(() => parseMap({ ...tugMap([lagoon]), gameSet: 'emberreach' })).toThrow(/not a known map type/)
  })

  it('keeps what an Entity points at only under a field the game uses, on a type that points', () => {
    const tug: RawObject = { id: 't', kind: 'entity', type: 'tug', at: [5, 1], ref: { tug: 'Marigold', foe: 'Unwoken Sentry' } }
    expect(parseMap(tugMap([tug])).objects[0].ref).toEqual({ tug: 'Marigold' })
    expect(() => parseMap(tugMap([{ ...tug, type: 'gull' }]))).toThrow(/points at something/)
  })

  it('shows a player what its own types say: no fighting Entity, nothing secret by type, no note', () => {
    const view = playerViewOfMap(parseMap(tugMap([
      { ...lagoon, note: 'Shallow at noon' },
      { id: 't', kind: 'entity', type: 'tug', on: 'l', at: [5, 1], ref: { tug: 'Marigold' } },
      { id: 'g', kind: 'entity', type: 'gull', on: 'l', at: [6, 1] },
      { id: 'r', kind: 'static', type: 'reef', on: 'l', at: [7, 1] },
    ])))
    expect(view.objects.map(o => o.id)).toEqual(['l', 'g'])
    expect(JSON.stringify(view)).not.toMatch(/Marigold|noon|reef/)
  })

  it('keeps an object of a type the GameSet no longer has from players, with everything on it', () => {
    const stored = parseMap(tugMap([lagoon])) as MapRecord
    stored.objects.push({ id: 'x', kind: 'static', type: 'lost-type', at: [3, 1] }, { id: 'y', kind: 'space', type: 'lagoon', on: 'x', at: [4, 1] })
    expect(playerViewOfMap(stored).objects.map(o => o.id)).toEqual(['l'])
  })

  it('saves a Fissionbreak map with a Factory and a Frame, and hides the Frame from players', () => {
    const m = parseMap({ ...tugMap([
      { id: 'f', kind: 'enclosure', type: 'factory', at: [0, 4] },
      { id: 'm', kind: 'entity', type: 'frame', at: [9, 1], ref: { frame: 'Cadmium' } },
      { id: 'd', kind: 'space', type: 'concrete', at: [20, 5] },
    ]), gameSet: 'fissionbreak' })
    expect(m.objects[1].ref).toEqual({ frame: 'Cadmium' })
    expect(playerViewOfMap(m).objects.map(o => o.id)).toEqual(['f', 'd'])
  })
})

describe('map editor refinements (VTTER-207)', () => {
  const door = 900 + 31 // an edge: direction 1 of hex 31
  const objects = (list: RawObject[]): RawMap => ({ ...forge(), objects: list })
  const deer: RawObject = { id: 'w', kind: 'entity', type: 'wildlife', name: 'Doe', at: [40, 1], variant: 'deer' }

  it('saves a Deer and reads it back, and players see it while NPCs and foes stay out', async () => {
    const { call } = world()
    const body = objects([
      { id: 'o1', kind: 'enclosure', type: 'cavern', at: [0, 900] },
      { ...deer, on: 'o1' },
      { id: 'f', kind: 'entity', type: 'foe', on: 'o1', at: [41, 1], ref: { foe: 'Unwoken Sentry' } },
      { id: 'n', kind: 'entity', type: 'npc', on: 'o1', at: [42, 1], ref: { npc: 'Maren' } },
    ])
    const saved = await (await call('PUT', `/maps/${MAP}`, { owner: A, body })).json()
    const got = await (await call('GET', `/maps/${MAP}`, { owner: A })).json()
    expect(got.objects).toEqual(saved.objects)
    expect(got.objects.find((o: RawObject) => o.id === 'w')).toMatchObject({ type: 'wildlife', variant: 'deer', name: 'Doe' })
    expect(playerViewOfMap(got as MapRecord).objects.map(o => o.id)).toEqual(['o1', 'w'])
  })

  it('still hides a GM-only or Hidden Deer from players', () => {
    for (const extra of [{ gmOnly: true }, { props: { hidden: 12 } }]) {
      const v = playerViewOfMap(parseMap(objects([{ ...deer, ...extra }])))
      expect(v.objects, JSON.stringify(extra)).toEqual([])
    }
  })

  it('refuses a foe or NPC reference on Wildlife, since it has no stats', () => {
    expect(() => parseMap(objects([{ ...deer, ref: { foe: 'Unwoken Sentry' } }]))).toThrow(/only for an Entity that points at something/)
  })

  it('accepts a variant of what the object is made of, not of its type: a stone altar can be marble', () => {
    const thing = (type: string, variant: unknown, material?: string): RawObject =>
      ({ id: 't', kind: 'static', type, at: [40, 1], variant, ...(material ? { material } : {}) } as RawObject)
    expect(parseMap(objects([thing('tree', 'black-walnut')])).objects[0].variant).toBe('black-walnut')
    expect(parseMap(objects([thing('altar', 'marble')])).objects[0].variant).toBe('marble') // Altar: stone
    expect(parseMap(objects([thing('altar', 'oak', 'wood')])).objects[0]).toMatchObject({ material: 'wood', variant: 'oak' })
    expect(() => parseMap(objects([thing('altar', 'oak')]))).toThrow(/not a known rock variant/)
    expect(() => parseMap(objects([thing('tree', 'granite')]))).toThrow(/not a known tree variant/)
    expect(() => parseMap(objects([thing('tree', 7)]))).toThrow(/not a known tree variant/)
    expect(() => parseMap(objects([thing('chest', 'oak', 'iron')]))).toThrow(/made of a material with variants/)
    expect(() => parseMap(objects([{ ...deer, variant: 'wolf' }]))).toThrow(/not a known animal variant/)
  })

  it('accepts a size only on a Static Object, from data/map.json', () => {
    for (const size of mapData.staticSizes.map(s => s.id)) {
      expect(parseMap(objects([{ id: 't', kind: 'static', type: 'tree', at: [40, 1], size }])).objects[0].size).toBe(size)
    }
    expect(() => parseMap(objects([{ id: 't', kind: 'static', type: 'tree', at: [40, 1], size: 'colossal' }]))).toThrow(/size must be one of/)
    expect(() => parseMap(objects([{ ...deer, size: 'giant' }]))).toThrow(/only for a Static Object/)
  })

  it('accepts a lock on something that opens, with a skill and DC, and refuses it elsewhere', () => {
    const lock = { attribute: 'Grace', skill: 'Sleight', dc: 12 }
    const m = parseMap(objects([{ id: 'd', kind: 'portal', type: 'door', at: [door, 1], props: { locked: lock } }]))
    expect(m.objects[0].props).toEqual({ locked: lock })
    expect(() => parseMap(objects([{ id: 's', kind: 'static', type: 'statue', at: [40, 1], props: { locked: lock } }]))).toThrow(/only goes on something that opens/)
    expect(() => parseMap(objects([{ id: 'd', kind: 'portal', type: 'door', at: [door, 1], props: { locked: { ...lock, skill: 'Lockpicking' } } }])))
      .toThrow(/skill must be one of/)
  })

  it('links a Magic portal only to one other Magic portal', () => {
    const portal = (id: string, at: number, links?: string[]): RawObject => ({ id, kind: 'portal', type: 'magic-portal', at: [at, 1], ...(links ? { links } : {}) })
    expect(parseMap(objects([portal('a', 40, ['b']), portal('b', 80, ['a'])])).objects.map(o => o.links)).toEqual([['b'], ['a']])
    expect(() => parseMap(objects([portal('a', 40, ['b', 'c']), portal('b', 80), portal('c', 90)]))).toThrow(/only one other portal/)
    expect(() => parseMap(objects([portal('a', 40, ['x']), { id: 'x', kind: 'static', type: 'chest', at: [50, 1] }]))).toThrow(/only lead to another magic-portal/)
  })

  it("keeps a hazard's name and damage type, and refuses a damage type the rules don't name", () => {
    const hazard = { name: 'Rigged lid', type: 'poison', damage: '1d6', dodge: 12, on: 'touch', every: 'once' }
    const m = parseMap(objects([{ id: 'c', kind: 'static', type: 'chest', at: [40, 1], props: { hazard } }]))
    expect(m.objects[0].props).toEqual({ hazard })
    expect(() => parseMap(objects([{ id: 'c', kind: 'static', type: 'chest', at: [40, 1], props: { hazard: { ...hazard, type: 'acid' } } }])))
      .toThrow(/type must be one of/)
  })

  it('reads a map saved before VTTER-207 unchanged', () => {
    expect(parseMap(forge()).objects.every(o => !('variant' in o) && !('size' in o))).toBe(true)
  })
})

describe('drawn shapes (VTTER-216)', () => {
  const withShape = (k: number, shape: unknown) => {
    const m = forge()
    m.schemaVersion = 3
    m.objects[k].shapes = Array.isArray(shape) ? shape : [shape]
    return { ...m, gameSet: 'emberreach' }
  }
  const ROOM = 2 // the corridor Enclosure
  const WALL = 3
  const rect = { t: 'rect', x: 15.25, y: 17.84, w: 12, h: 5.2 }
  const line = { t: 'line', parts: [[15.25, 17.84, 27.25, 17.84], [27.25, 17.84, 27.25, 23.04]] }

  it('keeps an area on an Enclosure and a wall line on a wall, rebuilt field by field and rounded', () => {
    expect(parseMap(withShape(ROOM, rect)).objects[ROOM].shapes).toEqual([rect])
    expect(parseMap(withShape(ROOM, { t: 'ellipse', cx: 20.123, cy: 20, rx: 3, ry: 2 })).objects[ROOM].shapes)
      .toEqual([{ t: 'ellipse', cx: 20.12, cy: 20, rx: 3, ry: 2 }])
    expect(parseMap(withShape(ROOM, { t: 'poly', pts: [10, 10, 20, 10, 20, 20, 15, 25] })).objects[ROOM].shapes?.[0].t).toBe('poly')
    expect(parseMap(withShape(WALL, line)).objects[WALL].shapes).toEqual([line])
  })

  it('refuses a shape on a kind that cannot carry it', () => {
    expect(() => parseMap(withShape(WALL, rect))).toThrow(/doesn't go on this object/)
    expect(() => parseMap(withShape(ROOM, line))).toThrow(/doesn't go on this object/)
    expect(() => parseMap(withShape(4, rect))).toThrow(/doesn't go on this object/) // a door
    expect(() => parseMap(withShape(6, rect))).toThrow(/doesn't go on this object/) // an Entity
  })

  it('refuses an unknown sort, extra fields, numbers that are not finite, and anything outside the map', () => {
    expect(() => parseMap(withShape(ROOM, { t: 'star', x: 1 }))).toThrow(/must be one of/)
    expect(() => parseMap(withShape(ROOM, { ...rect, z: 1 }))).toThrow(/unknown field "z"/)
    expect(() => parseMap(withShape(ROOM, { ...rect, x: Number.NaN }))).toThrow(/x must be a number/)
    expect(() => parseMap(withShape(ROOM, { ...rect, x: '3' }))).toThrow(/x must be a number/)
    expect(() => parseMap(withShape(ROOM, { ...rect, x: -1 }))).toThrow(/x must be a number/)
    expect(() => parseMap(withShape(ROOM, { ...rect, w: 0 }))).toThrow(/w must be a number above 0/)
    // 30 columns of flat-topped hexes are 1.5 × 30 + 0.5 = 45.5 hex radii wide.
    expect(() => parseMap(withShape(ROOM, { ...rect, x: 40, w: 6 }))).toThrow(/outside the map/)
    expect(() => parseMap(withShape(ROOM, { ...rect, x: 39.5, w: 6 }))).not.toThrow()
    expect(() => parseMap(withShape(ROOM, { t: 'poly', pts: [10, 10, 60, 10, 20, 20] }))).toThrow(/must be a number/)
  })

  it('refuses too few points, an odd count, an empty line and more than the point limit', () => {
    const max = mapData.limits.shapePointsMax
    expect(() => parseMap(withShape(ROOM, { t: 'poly', pts: [10, 10, 20, 10] }))).toThrow(/at least 3 points/)
    expect(() => parseMap(withShape(ROOM, { t: 'poly', pts: [10, 10, 20, 10, 20, 20, 5] }))).toThrow(/x, y pairs/)
    expect(() => parseMap(withShape(WALL, { t: 'line', parts: [] }))).toThrow(/at least one piece/)
    expect(() => parseMap(withShape(WALL, { t: 'line', parts: [[1, 1]] }))).toThrow(/at least 2 points/)
    const points = (n: number) => Array.from({ length: 2 * n }, (_, k) => 5 + (k % 9))
    expect(() => parseMap(withShape(ROOM, { t: 'poly', pts: points(max) }))).not.toThrow()
    expect(() => parseMap(withShape(ROOM, { t: 'poly', pts: points(max + 1) }))).toThrow(/at most/)
    // The limit counts every piece of a wall line together.
    expect(() => parseMap(withShape(WALL, { t: 'line', parts: [points(max / 2), points(max / 2 + 1)] }))).toThrow(/at most/)
  })

  it("passes a shape to a player only on an object they may see", () => {
    const m = parseMap(withShape(ROOM, rect))
    m.objects[5] = { ...m.objects[5], shapes: [{ t: 'rect', x: 20, y: 20, w: 2, h: 2 }] } // the GM-only steam vents
    const view = playerViewOfMap(m)
    expect(view.objects.find(o => o.id === 'o3')?.shapes).toEqual([rect])
    expect(view.objects.some(o => o.id === 'o6')).toBe(false)
  })

  it('keeps several shapes on a layer, in order, and checks each one (VTTER-269)', () => {
    const more = [rect, { t: 'ellipse', cx: 20, cy: 20, rx: 3, ry: 2 }, { t: 'poly', pts: [10, 10, 20, 10, 20, 20] }]
    expect(parseMap(withShape(ROOM, more)).objects[ROOM].shapes).toEqual(more)
    expect(() => parseMap(withShape(ROOM, [rect, line]))).toThrow(/shapes\[1\]: a line shape doesn't go on this object/)
    expect(() => parseMap(withShape(ROOM, [rect, { ...rect, ownerId: 'x' }]))).toThrow(/shapes\[1\] has an unknown field "ownerId"/)
    expect(() => parseMap(withShape(ROOM, [rect, null]))).toThrow(/shapes\[1\]/)
    expect(() => parseMap(withShape(ROOM, [rect, { ...rect, x: 40, w: 6 }]))).toThrow(/shapes\[1\] reaches outside the map/)
    // No shapes is the same as leaving the field out.
    expect(parseMap(withShape(ROOM, [])).objects[ROOM]).not.toHaveProperty('shapes')
  })

  it('counts the points of every shape on a layer against one limit (VTTER-269)', () => {
    const max = mapData.limits.shapePointsMax
    const rects = (n: number) => Array.from({ length: n }, () => rect)
    const triangle = { t: 'poly', pts: [10, 10, 20, 10, 20, 20] }
    expect(parseMap(withShape(ROOM, rects(max / 2))).objects[ROOM].shapes).toHaveLength(max / 2)
    expect(() => parseMap(withShape(ROOM, rects(max / 2 + 1)))).toThrow(/at most/)
    expect(() => parseMap(withShape(ROOM, [...rects(max / 2 - 1), triangle]))).toThrow(/at most/)
    expect(() => parseMap(withShape(ROOM, [triangle, ...rects(max / 2 - 1)]))).toThrow(/at most/)
    expect(() => parseMap(withShape(ROOM, [triangle, ...rects(max / 2 - 2)]))).not.toThrow()
  })

  it('reads a map saved with one shape per object as layers of one shape (v2 to v3, VTTER-269)', () => {
    const old = { ...forge(), schemaVersion: 2, gameSet: 'emberreach' }
    old.objects[ROOM].shape = rect
    const m = parseMap(old)
    expect(m.schemaVersion).toBe(3)
    expect(m.objects[ROOM].shapes).toEqual([rect])
    expect(m.objects[ROOM]).not.toHaveProperty('shape')
    expect(m.objects[WALL]).not.toHaveProperty('shapes')
    // Still checked after it is converted.
    old.objects[ROOM].shape = line
    expect(() => parseMap(old)).toThrow(/doesn't go on this object/)
  })
})
