// Mythos (VTTER-239, ADR 0019): the world a Saga takes place in. The author's routes, a friend's read-only view (never
// with GM notes), and the Saga's optional link to one.
import { describe, expect, it } from 'vitest'
import mythosData from '../../data/mythos.json'
import type { FriendEdge, FriendIdentity, FriendStatus } from '../src/friend.ts'
import { handle, type FriendStore, type MythosStore, type ProfileStore, type SagaStore } from '../src/handler.ts'
import type { MythosDraft, MythosRecord, MythosRef } from '../src/mythos.ts'
import type { ProfilePatch, ProfileRecord } from '../src/profile.ts'
import type { OwnAdventure, SagaDraft, SagaRecord } from '../src/saga.ts'
import { MemoryPortraits } from './portraits-helper.ts'
import { listBuiltIns } from '../src/built-in.ts'
import { findInMemory, searchAllowance } from './profile-search-helper.ts'

const ORIGIN = 'https://emberreach.morris-heap.com'
// Cognito ids: these must never appear in any response body.
const ANA = 'sub-ana-0001'
const BEN = 'sub-ben-0002'
const CAL = 'sub-cal-0003'
const WORLD = '11111111-1111-4111-8111-111111111111'
const WORLD_2 = '22222222-2222-4222-8222-222222222222'
const SAGA = '33333333-3333-4333-8333-333333333333'
const SAGA_2 = '44444444-4444-4444-8444-444444444444'
const NOWHERE = '99999999-9999-4999-8999-999999999999'
const SECRET = 'The lighthouse keeper is the villain'

class MemoryProfiles implements ProfileStore {
  rows = new Map<string, ProfileRecord>()
  private n = 0
  async getOrCreate(ownerId: string) {
    let r = this.rows.get(ownerId)
    if (!r) {
      const now = new Date().toISOString()
      r = { displayName: ownerId.split('-')[1], gameMaster: false, playerId: `EMBER-AAAA${'ABCDEFGHJK'[this.n++]}`, createdAt: now, updatedAt: now }
      this.rows.set(ownerId, r)
    }
    return r
  }
  async update(ownerId: string, patch: ProfilePatch) {
    const r = { ...(await this.getOrCreate(ownerId)), ...patch }
    this.rows.set(ownerId, r)
    return r
  }
  async peek(ownerId: string) { return this.rows.get(ownerId) ?? null }
  async ownerOfPlayer(playerId: string) { return [...this.rows].find(([, r]) => r.playerId === playerId)?.[0] ?? null }
  async findByName(name: string, except: string, limit: number) { return findInMemory(this.rows, name, except, limit) }
  allowSearch = searchAllowance(3)
}

class MemoryFriends implements FriendStore {
  sides = new Map<string, FriendStatus>()
  async list(me: string): Promise<FriendEdge[]> {
    return [...this.sides].filter(([k]) => k.startsWith(`${me}/`)).map(([k, status]) => ({ userId: k.split('/')[1], status }))
  }
  async get(me: string, other: string) {
    const status = this.sides.get(`${me}/${other}`)
    return status ? { userId: other, status } : null
  }
  async request() {}
  async accept() {}
  async remove() {}
  async areFriends(a: string, b: string) {
    return this.sides.get(`${a}/${b}`) === 'accepted' && this.sides.get(`${b}/${a}`) === 'accepted'
  }
  constructor(private profiles: MemoryProfiles) {}
  async mutualWith(me: string, ids: string[]) { return ids.filter(id => this.sides.get(`${id}/${me}`) === 'accepted') }
  async identities(ids: string[]) {
    const out: Record<string, FriendIdentity> = {}
    for (const id of ids) {
      const { playerId, displayName } = await this.profiles.getOrCreate(id)
      out[id] = { playerId, displayName }
    }
    return out
  }
}

/** Mythoi as DynamoDB holds them: whole records, `gmNotes` included, keyed (owner, id). Counts the ref reads. */
class MemoryMythos implements MythosStore {
  rows = new Map<string, MythosRecord>()
  refReads: string[][] = []
  async list(owner: string) {
    return [...this.rows.values()].filter(r => r.ownerId === owner).map(r => ({
      id: r.id, title: r.title, summary: r.summary, gameSet: r.gameSet, visibility: r.visibility,
      entryCount: r.entries.length, updatedAt: r.updatedAt,
    }))
  }
  async get(owner: string, id: string) { return this.rows.get(`${owner}/${id}`) ?? null }
  async save(owner: string, id: string, d: MythosDraft) {
    const had = this.rows.get(`${owner}/${id}`)
    const r = { ...d, id, ownerId: owner, createdAt: had?.createdAt ?? 'c', updatedAt: 'u' }
    this.rows.set(`${owner}/${id}`, r)
    return r
  }
  async delete(owner: string, id: string) { return this.rows.delete(`${owner}/${id}`) }
  async refs(owner: string, ids: string[]) {
    this.refReads.push(ids)
    const out = new Map<string, MythosRef>()
    for (const id of ids) {
      const r = this.rows.get(`${owner}/${id}`)
      if (r) out.set(id, { id, title: r.title, gameSet: r.gameSet, visibility: r.visibility })
    }
    return out
  }
}

class MemorySagas implements SagaStore {
  rows = new Map<string, SagaRecord>()
  async list(owner: string) {
    return [...this.rows.values()].filter(r => r.ownerId === owner).map(r => ({
      id: r.id, title: r.title, summary: r.summary, gameSet: r.gameSet, visibility: r.visibility,
      adventureCount: r.adventures.length, updatedAt: r.updatedAt,
    }))
  }
  async orders(owner: string) { return [...this.rows.values()].filter(r => r.ownerId === owner) }
  async get(owner: string, id: string) { return this.rows.get(`${owner}/${id}`) ?? null }
  async save(owner: string, id: string, d: SagaDraft) {
    const r = { ...d, id, ownerId: owner, createdAt: 'c', updatedAt: 'u' }
    this.rows.set(`${owner}/${id}`, r)
    return r
  }
  async delete(owner: string, id: string) { return this.rows.delete(`${owner}/${id}`) }
  /** `${owner}/${id}` */
  adventures = new Map<string, OwnAdventure>()
  async adventureSummaries(owner: string, ids: string[]) {
    return new Map(ids.flatMap(id => { const a = this.adventures.get(`${owner}/${id}`); return a ? [[id, a] as const] : [] }))
  }
}

const verifyToken = async (token: string) => (token.startsWith('token-') ? token.slice('token-'.length) : null)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Reply = Omit<Response, 'json'> & { json(): Promise<any>; text(): Promise<string> }

function world({ withMythos = true } = {}) {
  const profiles = new MemoryProfiles()
  const friends = new MemoryFriends(profiles)
  const mythos = new MemoryMythos()
  const sagas = new MemorySagas()
  /** The author's maps, newest first: `list` alone is read here. */
  const maps: Record<string, { id: string; mythosId: string | null }[]> = {}
  const call = async (method: string, path: string, opts: { as?: string; body?: unknown } = {}) => {
    const headers: Record<string, string> = { Origin: ORIGIN }
    if (opts.as) headers.Authorization = `Bearer token-${opts.as}`
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json'
    const res = await handle(
      new Request(`https://api.test${path}`, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }),
      {
        store: {} as never, games: {} as never, profiles, friends, chat: {} as never, maps: { list: async (o: string) => maps[o] ?? [] } as never,
        adventures: { list: async (o: string) => [...sagas.adventures].filter(([k]) => k.startsWith(`${o}/`)).map(([, a]) => a) } as never,
        presence: {} as never, sagas, ...(withMythos ? { mythos } : {}), portraits: new MemoryPortraits(), allowedOrigins: [ORIGIN], verifyToken,
      },
    )
    // No Cognito id in any body, ever.
    const text = await res.clone().text()
    for (const sub of [ANA, BEN, CAL]) expect(text).not.toContain(sub)
    expect(text).not.toContain('ownerId')
    return res as unknown as Reply
  }
  const idOf = async (who: string) => (await profiles.getOrCreate(who)).playerId
  const befriend = (a: string, b: string) => {
    friends.sides.set(`${a}/${b}`, 'accepted')
    friends.sides.set(`${b}/${a}`, 'accepted')
  }
  return { mythos, sagas, maps, friends, call, idOf, befriend }
}

const entry = (id: string, extra: Record<string, unknown> = {}) => ({ id, type: 'region', name: `Name ${id}`, text: `About ${id}`, gmNotes: '', ...extra })
const body = (entries: unknown[] = [], extra: Record<string, unknown> = {}) => ({ title: 'The Shattered Isles', summary: 'Islands adrift', entries, ...extra })
const sagaBody = (extra: Record<string, unknown> = {}) => ({ title: 'The Long Dark', summary: '', adventures: [], ...extra })

describe('a Mythos for its author', () => {
  it('needs sign-in', async () => {
    const w = world()
    expect((await w.call('GET', '/mythos')).status).toBe(401)
    expect((await w.call('PUT', `/mythos/${WORLD}`, { body: body() })).status).toBe(401)
  })

  it('is created, read, edited, listed and deleted, GM notes and all', async () => {
    const w = world()
    const made = await w.call('PUT', `/mythos/${WORLD}`, { as: ANA, body: body([entry('ashfall', { gmNotes: SECRET }), entry('the-tide-court', { type: 'faction' })]) })
    expect(made.status).toBe(200)
    const m = await made.json()
    expect(m).toMatchObject({ id: WORLD, title: 'The Shattered Isles', visibility: 'private', gameSet: 'emberreach', entryCount: 2 })
    expect(m.entries[0]).toEqual({ id: 'ashfall', type: 'region', name: 'Name ashfall', text: 'About ashfall', gmNotes: SECRET })

    const edited = await (await w.call('PUT', `/mythos/${WORLD}`, { as: ANA, body: body([entry('ashfall', { name: 'Ashfall Reach' })], { title: 'Renamed' }) })).json()
    expect(edited.title).toBe('Renamed')
    expect(edited.entries).toEqual([expect.objectContaining({ id: 'ashfall', name: 'Ashfall Reach' })])

    expect((await (await w.call('GET', `/mythos/${WORLD}`, { as: ANA })).json()).title).toBe('Renamed')
    const list = await (await w.call('GET', '/mythos', { as: ANA })).json()
    expect(list.mythos).toEqual([expect.objectContaining({ id: WORLD, title: 'Renamed', entryCount: 1 })])
    expect(list.mythos[0].entries).toBeUndefined()

    expect((await w.call('DELETE', `/mythos/${WORLD}`, { as: ANA })).status).toBe(204)
    expect((await w.call('GET', `/mythos/${WORLD}`, { as: ANA })).status).toBe(404)
    expect((await w.call('DELETE', `/mythos/${WORLD}`, { as: ANA })).status).toBe(404)
  })

  it('cannot be listed, read, changed or deleted by anyone else', async () => {
    const w = world()
    await w.call('PUT', `/mythos/${WORLD}`, { as: ANA, body: body([entry('ashfall', { gmNotes: SECRET })]) })
    expect((await (await w.call('GET', '/mythos', { as: BEN })).json()).mythos).toEqual([])
    expect((await w.call('GET', `/mythos/${WORLD}`, { as: BEN })).status).toBe(404)
    expect((await w.call('DELETE', `/mythos/${WORLD}`, { as: BEN })).status).toBe(404)
    // A PUT from Ben writes his own Mythos under the same id; Ana's is untouched.
    await w.call('PUT', `/mythos/${WORLD}`, { as: BEN, body: body([], { title: "Ben's" }) })
    const ana = await (await w.call('GET', `/mythos/${WORLD}`, { as: ANA })).json()
    expect(ana.title).toBe('The Shattered Isles')
    expect(ana.entries[0].gmNotes).toBe(SECRET)
  })

  it('takes the owner from the token, never from the body', async () => {
    const w = world()
    await w.call('PUT', `/mythos/${WORLD}`, { as: ANA, body: { ...body(), ownerId: BEN, id: WORLD_2 } })
    expect([...w.mythos.rows.keys()]).toEqual([`${ANA}/${WORLD}`])
  })

  it('refuses public visibility, bad entries and anything over the limits', async () => {
    const w = world()
    const put = (b: unknown) => w.call('PUT', `/mythos/${WORLD}`, { as: ANA, body: b })
    const { limits } = mythosData
    expect((await put(body([], { visibility: 'public' }))).status).toBe(400)
    expect((await put(body([entry('same'), entry('same')]))).status).toBe(400)
    expect((await put(body([entry('Not A Slug')]))).status).toBe(400)
    expect((await put(body([entry('x', { type: 'dragon' })]))).status).toBe(400)
    expect((await put(body([entry('x', { name: '' })]))).status).toBe(400)
    expect((await put(body([entry('x', { text: 'x'.repeat(limits.textMax + 1) })]))).status).toBe(400)
    expect((await put(body([entry('x', { gmNotes: 'x'.repeat(limits.gmNotesMax + 1) })]))).status).toBe(400)
    expect((await put(body([entry('x', { name: 'x'.repeat(limits.entryNameMax + 1) })]))).status).toBe(400)
    expect((await put(body(Array.from({ length: limits.maxEntries + 1 }, (_, i) => entry(`e${i}`))))).status).toBe(400)
    expect((await put(body([], { title: '' }))).status).toBe(400)
    expect((await put(body([], { title: 'x'.repeat(limits.titleMax + 1) }))).status).toBe(400)
    expect((await put(body([], { summary: 'x'.repeat(limits.summaryMax + 1) }))).status).toBe(400)
    expect((await put(body([], { gameSet: 'no-such-game' }))).status).toBe(400)
    expect((await w.call('GET', '/mythos/not-a-uuid', { as: ANA })).status).toBe(400)
    expect((await w.call('POST', '/mythos', { as: ANA })).status).toBe(405)
    expect(w.mythos.rows.size).toBe(0)
    // Every entry type in data/mythos.json is accepted, and so is the friends visibility.
    const all = mythosData.entryTypes.map(t => entry(t.id, { type: t.id }))
    expect((await put(body(all, { visibility: 'friends' }))).status).toBe(200)
  })

  it('keeps its GameSet', async () => {
    const w = world()
    await w.call('PUT', `/mythos/${WORLD}`, { as: ANA, body: body() })
    w.mythos.rows.get(`${ANA}/${WORLD}`)!.gameSet = 'something-else'
    expect((await w.call('PUT', `/mythos/${WORLD}`, { as: ANA, body: body() })).status).toBe(400)
  })

  it('answers 503 where there is no Mythos store', async () => {
    const w = world({ withMythos: false })
    expect((await w.call('GET', '/mythos', { as: ANA })).status).toBe(503)
  })
})

describe("a friend's Mythos", () => {
  async function shared() {
    const w = world()
    w.befriend(ANA, BEN)
    await w.call('PUT', `/mythos/${WORLD}`, { as: ANA, body: body([entry('ashfall', { gmNotes: SECRET })], { visibility: 'friends' }) })
    await w.call('PUT', `/mythos/${WORLD_2}`, { as: ANA, body: body([], { title: 'Private world' }) })
    return { w, ana: await w.idOf(ANA) }
  }

  it('lists only the Mythoi shared with friends', async () => {
    const { w, ana } = await shared()
    const res = await w.call('GET', `/friends/${ana}/mythos`, { as: BEN })
    expect(res.status).toBe(200)
    expect((await res.json()).mythos).toEqual([expect.objectContaining({ id: WORLD, entryCount: 1 })])
  })

  it('never holds GM notes', async () => {
    const { w, ana } = await shared()
    const res = await w.call('GET', `/friends/${ana}/mythos/${WORLD}`, { as: BEN })
    expect(res.status).toBe(200)
    const text = await res.clone().text()
    expect(text).not.toContain(SECRET)
    expect(text).not.toContain('gmNotes')
    expect((await res.json()).entries).toEqual([{ id: 'ashfall', type: 'region', name: 'Name ashfall', text: 'About ashfall' }])
  })

  it('gives the same 404 for every refusal', async () => {
    const { w, ana } = await shared()
    const cal = await w.idOf(CAL)
    const refusals = [
      w.call('GET', `/friends/${ana}/mythos`, { as: CAL }), // not a friend
      w.call('GET', `/friends/${ana}/mythos/${WORLD}`, { as: CAL }),
      w.call('GET', `/friends/${ana}/mythos/${WORLD_2}`, { as: BEN }), // private Mythos
      w.call('GET', `/friends/${ana}/mythos/${NOWHERE}`, { as: BEN }), // no such Mythos
      w.call('GET', '/friends/EMBER-ZZZZZ/mythos', { as: BEN }), // no such player
      w.call('GET', `/friends/${cal}/mythos`, { as: BEN }), // a player who isn't a friend
    ]
    for (const r of await Promise.all(refusals)) {
      expect(r.status).toBe(404)
      expect(await r.json()).toEqual({ error: 'Not found' })
    }
  })

  it('needs both sides of the friendship', async () => {
    const { w, ana } = await shared()
    w.friends.sides.set(`${ANA}/${BEN}`, 'outgoing')
    expect((await w.call('GET', `/friends/${ana}/mythos/${WORLD}`, { as: BEN })).status).toBe(404)
  })

  it('is read-only', async () => {
    const { w, ana } = await shared()
    expect((await w.call('PUT', `/friends/${ana}/mythos/${WORLD}`, { as: BEN, body: body() })).status).toBe(405)
    expect((await w.call('DELETE', `/friends/${ana}/mythos/${WORLD}`, { as: BEN })).status).toBe(405)
  })
})

describe("a Saga's Mythos", () => {
  async function withWorld() {
    const w = world()
    await w.call('PUT', `/mythos/${WORLD}`, { as: ANA, body: body([], { title: 'Isles' }) })
    await w.call('PUT', `/mythos/${WORLD_2}`, { as: ANA, body: body([], { title: 'Second world' }) })
    return w
  }

  it('is optional, and a Saga saved before Mythos reads null', async () => {
    const w = await withWorld()
    const saved = await (await w.call('PUT', `/sagas/${SAGA}`, { as: ANA, body: sagaBody() })).json()
    expect(saved).toMatchObject({ mythosId: null, mythos: null })
    // As DynamoDB holds a Saga written before VTTER-239: no mythosId attribute at all.
    const old = w.sagas.rows.get(`${ANA}/${SAGA}`)! as Partial<SagaRecord>
    delete old.mythosId
    expect((await w.call('GET', `/sagas/${SAGA}`, { as: ANA })).status).toBe(200)
  })

  it('can be picked, changed and cleared, and one Mythos serves several Sagas', async () => {
    const w = await withWorld()
    const picked = await (await w.call('PUT', `/sagas/${SAGA}`, { as: ANA, body: sagaBody({ mythosId: WORLD }) })).json()
    expect(picked).toMatchObject({ mythosId: WORLD, mythos: { id: WORLD, title: 'Isles' } })
    expect((await w.call('PUT', `/sagas/${SAGA_2}`, { as: ANA, body: sagaBody({ mythosId: WORLD }) })).status).toBe(200)

    const changed = await (await w.call('PUT', `/sagas/${SAGA}`, { as: ANA, body: sagaBody({ mythosId: WORLD_2 }) })).json()
    expect(changed.mythos).toEqual({ id: WORLD_2, title: 'Second world' })
    const cleared = await (await w.call('PUT', `/sagas/${SAGA}`, { as: ANA, body: sagaBody({ mythosId: null }) })).json()
    expect(cleared).toMatchObject({ mythosId: null, mythos: null })
  })

  it("refuses someone else's Mythos, one that doesn't exist, one from another GameSet, and a bad id", async () => {
    const w = await withWorld()
    await w.call('PUT', `/mythos/${WORLD}`, { as: BEN, body: body() })
    const put = (mythosId: unknown) => w.call('PUT', `/sagas/${SAGA_2}`, { as: BEN, body: sagaBody({ mythosId }) })
    // Ben has his own WORLD now, so test Ana's WORLD_2 from Ben's side.
    expect((await put(WORLD_2)).status).toBe(400)
    expect((await put(NOWHERE)).status).toBe(400)
    expect((await put('not-a-uuid')).status).toBe(400)
    w.mythos.rows.get(`${BEN}/${WORLD}`)!.gameSet = 'fissionbreak'
    expect((await put(WORLD)).status).toBe(400)
    expect(w.sagas.rows.size).toBe(0)
  })

  it('still opens and saves after its Mythos is deleted, and checks the Mythos only when it changes', async () => {
    const w = await withWorld()
    await w.call('PUT', `/sagas/${SAGA}`, { as: ANA, body: sagaBody({ mythosId: WORLD }) })
    await w.call('DELETE', `/mythos/${WORLD}`, { as: ANA })

    const read = await w.call('GET', `/sagas/${SAGA}`, { as: ANA })
    expect(read.status).toBe(200)
    expect((await read.json()).mythos).toEqual({ id: WORLD, missing: true })

    const saved = await w.call('PUT', `/sagas/${SAGA}`, { as: ANA, body: sagaBody({ mythosId: WORLD, title: 'Still here' }) })
    expect(saved.status).toBe(200)
    expect((await saved.json()).title).toBe('Still here')
  })

  it('reads nothing extra for a Saga with no Mythos', async () => {
    const w = await withWorld()
    w.mythos.refReads = []
    await w.call('PUT', `/sagas/${SAGA}`, { as: ANA, body: sagaBody() })
    await w.call('GET', `/sagas/${SAGA}`, { as: ANA })
    expect(w.mythos.refReads).toEqual([])
  })

  it('is null for a friend who can read the Saga but not its Mythos', async () => {
    const w = await withWorld()
    w.befriend(ANA, BEN)
    const ana = await w.idOf(ANA)
    await w.call('PUT', `/sagas/${SAGA}`, { as: ANA, body: sagaBody({ mythosId: WORLD, visibility: 'friends' }) })

    const hidden = await w.call('GET', `/friends/${ana}/sagas/${SAGA}`, { as: BEN })
    const text = await hidden.clone().text()
    expect(text).not.toContain(WORLD)
    expect(text).not.toContain('Isles')
    expect(await hidden.json()).toMatchObject({ mythosId: null, mythos: null })

    await w.call('PUT', `/mythos/${WORLD}`, { as: ANA, body: body([], { title: 'Isles', visibility: 'friends' }) })
    expect(await (await w.call('GET', `/friends/${ana}/sagas/${SAGA}`, { as: BEN })).json())
      .toMatchObject({ mythosId: WORLD, mythos: { id: WORLD, title: 'Isles' } })

    await w.call('DELETE', `/mythos/${WORLD}`, { as: ANA })
    expect((await (await w.call('GET', `/friends/${ana}/sagas/${SAGA}`, { as: BEN })).json()).mythosId).toBeNull()
  })
})

describe('the Mythos page (VTTER-341)', () => {
  const A1 = '55555555-5555-4555-8555-555555555551'
  const A2 = '55555555-5555-4555-8555-555555555552'
  const A3 = '55555555-5555-4555-8555-555555555554'
  const GONE = '55555555-5555-4555-8555-555555555553'
  const BUILT_IN = listBuiltIns()[0]
  const adventure = (id: string, visibility: string, levelMin: number, levelMax: number): OwnAdventure =>
    ({ id, title: `Adventure ${id}`, summary: '', levelMin, levelMax, visibility, updatedAt: 'u' }) as OwnAdventure
  const own = (id: string) => ({ source: 'own' as const, id })
  const saga = (id: string, title: string, visibility: string, mythosId: string | null, adventures: SagaRecord['adventures']): SagaRecord =>
    ({ id, ownerId: ANA, title, summary: 'A summary', gameSet: 'emberreach', visibility, adventures, mythosId, createdAt: 'c', updatedAt: 'u' })

  /** Ana has a shared Mythos with a shared Saga and a private one, and a private Mythos. */
  async function shelves() {
    const w = world()
    await w.call('PUT', `/mythos/${WORLD}`, { as: ANA, body: body([entry('ashfall', { gmNotes: SECRET })], { visibility: 'friends' }) })
    await w.call('PUT', `/mythos/${WORLD_2}`, { as: ANA, body: body([], { title: 'The hidden one' }) })
    w.sagas.adventures.set(`${ANA}/${A1}`, adventure(A1, 'friends', 1, 2)).set(`${ANA}/${A2}`, adventure(A2, 'private', 3, 4))
    w.sagas.rows.set(`${ANA}/${SAGA}`, saga(SAGA, 'Shared Saga', 'friends', WORLD, [own(A1), own(A2), own(GONE), { source: 'builtin', id: BUILT_IN.id }]))
    w.sagas.rows.set(`${ANA}/${SAGA_2}`, saga(SAGA_2, 'Private Saga', 'private', WORLD, [own(A2)]))
    w.sagas.rows.set(`${ANA}/${NOWHERE}`, saga(NOWHERE, 'Placeless', 'friends', null, [own(A1)]))
    w.maps[ANA] = [{ id: 'map-new', mythosId: WORLD }, { id: 'map-old', mythosId: WORLD }, { id: 'map-none', mythosId: null }]
    return w
  }
  const builtInLevels = { levelMin: BUILT_IN.levelMin, levelMax: BUILT_IN.levelMax }

  it('gives the author every Mythos once, with its Sagas, counts and newest map', async () => {
    const w = await shelves()
    const { mythos } = await (await w.call('GET', '/mythos?shelf=1', { as: ANA })).json()
    expect(mythos).toHaveLength(2)
    expect(mythos[0]).toEqual({
      id: WORLD, title: 'The Shattered Isles', summary: 'Islands adrift', gameSet: 'emberreach', visibility: 'friends', entryCount: 1, updatedAt: 'u',
      // An adventure in both Sagas counts once, and a deleted one not at all.
      adventureCount: 3, mapCount: 2, mapId: 'map-new',
      sagas: [
        { id: SAGA_2, title: 'Private Saga', levels: [{ levelMin: 3, levelMax: 4 }], adventures: [{ source: 'own', id: A2, title: `Adventure ${A2}`, levelMin: 3, levelMax: 4 }] },
        {
          id: SAGA, title: 'Shared Saga', levels: [{ levelMin: 1, levelMax: 2 }, { levelMin: 3, levelMax: 4 }, builtInLevels],
          // In the Saga's order, for the numbered list on Home (VTTER-320).
          adventures: [
            { source: 'own', id: A1, title: `Adventure ${A1}`, levelMin: 1, levelMax: 2 }, { source: 'own', id: A2, title: `Adventure ${A2}`, levelMin: 3, levelMax: 4 },
            { source: 'builtin', id: BUILT_IN.id, title: BUILT_IN.title, ...builtInLevels },
          ],
        },
      ],
    })
    expect(mythos[1]).toMatchObject({ id: WORLD_2, sagas: [], adventureCount: 0, mapCount: 0, mapId: null })
  })

  it('counts what no Mythos leads to: Sagas in none, and adventures in no Saga (VTTER-320)', async () => {
    const w = await shelves()
    const read = async () => (await (await w.call('GET', '/mythos?shelf=1', { as: ANA })).json()).loose
    expect(await read()).toEqual({ sagas: 1, adventures: 0, byGameSet: { emberreach: { sagas: 1, adventures: 0 } } })
    w.sagas.adventures.set(`${ANA}/${A3}`, adventure(A3, 'private', 1, 1))
    // A Saga whose Mythos was deleted is in none.
    w.sagas.rows.set(`${ANA}/${SAGA_2}`, saga(SAGA_2, 'Private Saga', 'private', GONE, [own(A2)]))
    expect(await read()).toEqual({ sagas: 2, adventures: 1, byGameSet: { emberreach: { sagas: 2, adventures: 1 } } })
    // Each by its own GameSet (VTTER-343).
    w.sagas.rows.set(`${ANA}/${SAGA_2}`, { ...saga(SAGA_2, 'Private Saga', 'private', GONE, [own(A2)]), gameSet: 'fissionbreak' })
    expect((await read()).byGameSet).toEqual({ emberreach: { sagas: 1, adventures: 1 }, fissionbreak: { sagas: 1, adventures: 0 } })
  })

  it('leaves the plain list as it was', async () => {
    const w = await shelves()
    const { mythos } = await (await w.call('GET', '/mythos', { as: ANA })).json()
    expect(mythos[0]).not.toHaveProperty('sagas')
  })

  it('gives the author every Saga once with its adventures, and the Mythoi to group them by (VTTER-319)', async () => {
    const w = await shelves()
    w.sagas.rows.set(`${ANA}/${SAGA_2}`, saga(SAGA_2, 'Private Saga', 'private', GONE, [own(A2)]))
    const { sagas, mythos } = await (await w.call('GET', '/sagas?shelf=1', { as: ANA })).json()
    expect(mythos.map((m: { id: string }) => m.id)).toEqual([WORLD, WORLD_2])
    expect(sagas.map((s: { id: string; mythosId: string | null }) => [s.id, s.mythosId]).sort()).toEqual([[SAGA, WORLD], [SAGA_2, GONE], [NOWHERE, null]].sort())
    const shared = sagas.find((s: { id: string }) => s.id === SAGA)
    expect(shared).toMatchObject({ title: 'Shared Saga', summary: 'A summary', gameSet: 'emberreach', visibility: 'friends', adventureCount: 4 })
    // In the author's order, a deleted one in its place.
    expect(shared.adventures.map((a: { id: string; missing?: true }) => [a.id, a.missing ?? false])).toEqual([[A1, false], [A2, false], [GONE, true], [BUILT_IN.id, false]])
    expect(JSON.stringify({ sagas, mythos })).not.toContain(SECRET)
  })

  it("keeps the Sagas page to its author, and never says which Mythos a friend's Saga is in (VTTER-319)", async () => {
    const w = await shelves()
    w.befriend(ANA, BEN)
    expect((await w.call('GET', '/sagas?shelf=1')).status).toBe(401)
    expect(await (await w.call('GET', '/sagas?shelf=1', { as: BEN })).json()).toEqual({ sagas: [], mythos: [] })
    const listed = await (await w.call('GET', `/friends/${await w.idOf(ANA)}/sagas?shelf=1`, { as: BEN })).json()
    expect(listed.sagas.map((s: { title: string }) => s.title)).toEqual(['Shared Saga', 'Placeless'])
    for (const s of listed.sagas) { expect(s).not.toHaveProperty('mythosId'); expect(s).not.toHaveProperty('adventures') }
    // A friend's Mythos says nothing of the Sagas set in it.
    expect(await (await w.call('GET', `/friends/${await w.idOf(ANA)}/mythos/${WORLD}`, { as: BEN })).json()).not.toHaveProperty('sagas')
  })

  it('sends a friend only what was shared, and no sign of the rest', async () => {
    const w = await shelves()
    w.befriend(ANA, BEN)
    const res = await w.call('GET', '/mythos/friends', { as: BEN })
    const text = await res.clone().text()
    for (const hidden of [SECRET, 'The hidden one', 'Private Saga', 'Placeless', SAGA_2, WORLD_2, A2, GONE, 'map']) expect(text).not.toContain(hidden)
    expect((await res.json()).mythos).toEqual([{
      id: WORLD, title: 'The Shattered Isles', summary: 'Islands adrift', gameSet: 'emberreach', visibility: 'friends', entryCount: 1, updatedAt: 'u',
      adventureCount: 2, sagas: [{ id: SAGA, title: 'Shared Saga', levels: [{ levelMin: 1, levelMax: 2 }, builtInLevels] }],
      by: { playerId: await w.idOf(ANA), displayName: 'ana' },
    }])
  })

  it('sends nothing to a stranger, or across a friendship only one side holds', async () => {
    const w = await shelves()
    w.friends.sides.set(`${BEN}/${ANA}`, 'accepted')
    w.friends.sides.set(`${CAL}/${ANA}`, 'outgoing')
    w.friends.sides.set(`${ANA}/${CAL}`, 'incoming')
    for (const as of [BEN, CAL]) expect(await (await w.call('GET', '/mythos/friends', { as })).json()).toEqual({ mythos: [] })
    expect((await w.call('GET', '/mythos/friends')).status).toBe(401)
    expect((await w.call('PUT', '/mythos/friends', { as: BEN, body: body() })).status).toBe(405)
  })
})
