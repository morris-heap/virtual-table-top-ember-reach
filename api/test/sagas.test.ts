// Sagas (VTTER-236, ADR 0018): an author's ordered series of adventures, and a friend's read-only view of one.
import { describe, expect, it } from 'vitest'
import sagaData from '../../data/saga.json'
import { BUILT_IN_IDS } from '../src/built-in.ts'
import type { FriendEdge, FriendIdentity, FriendStatus } from '../src/friend.ts'
import { handle, type FriendStore, type ProfileStore, type SagaStore } from '../src/handler.ts'
import type { ProfilePatch, ProfileRecord } from '../src/profile.ts'
import type { OwnAdventure, SagaDraft, SagaRecord } from '../src/saga.ts'
import { MemoryPortraits } from './portraits-helper.ts'
import { findInMemory, searchAllowance } from './profile-search-helper.ts'

const ORIGIN = 'https://emberreach.morris-heap.com'
// Cognito ids: these must never appear in any response body.
const ANA = 'sub-ana-0001'
const BEN = 'sub-ben-0002'
const CAL = 'sub-cal-0003'
const SAGA = '11111111-1111-4111-8111-111111111111'
const SAGA_2 = '22222222-2222-4222-8222-222222222222'
const ADV_SHARED = '44444444-4444-4444-8444-444444444444'
const ADV_PRIVATE = '55555555-5555-4555-8555-555555555555'
const ADV_GONE = '66666666-6666-4666-8666-666666666666'
const BUILT_IN = BUILT_IN_IDS[0]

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

/** Each player holds their own side, keyed (me, other), as in DynamoDB. */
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
  async mutualWith() { return [] }
  async identities() { return {} as Record<string, FriendIdentity> }
}

/** Sagas, plus the authors' adventures they read in one batch. Counts the batch reads. */
class MemorySagas implements SagaStore {
  rows = new Map<string, SagaRecord>()
  adventures = new Map<string, OwnAdventure & { ownerId: string }>()
  batches: string[][] = []
  async list(owner: string) {
    return [...this.rows.values()].filter(r => r.ownerId === owner).map(r => ({
      id: r.id, title: r.title, summary: r.summary, gameSet: r.gameSet, visibility: r.visibility,
      adventureCount: r.adventures.length, updatedAt: r.updatedAt,
    }))
  }
  async orders(owner: string) { return [...this.rows.values()].filter(r => r.ownerId === owner) }
  async get(owner: string, id: string) { return this.rows.get(`${owner}/${id}`) ?? null }
  async save(owner: string, id: string, d: SagaDraft) {
    const had = this.rows.get(`${owner}/${id}`)
    const r = { ...d, id, ownerId: owner, createdAt: had?.createdAt ?? 'c', updatedAt: 'u' }
    this.rows.set(`${owner}/${id}`, r)
    return r
  }
  async delete(owner: string, id: string) { return this.rows.delete(`${owner}/${id}`) }
  async adventureSummaries(owner: string, ids: string[]) {
    this.batches.push(ids)
    const out = new Map<string, OwnAdventure>()
    for (const id of ids) {
      const a = this.adventures.get(`${owner}/${id}`)
      if (a) {
        const { ownerId: _o, ...rest } = a
        out.set(id, rest)
      }
    }
    return out
  }
  addAdventure(owner: string, id: string, title: string, visibility: string, levels: [number, number], gameSet?: string) {
    this.adventures.set(`${owner}/${id}`, {
      ownerId: owner, id, title, summary: `${title} summary`, levelMin: levels[0], levelMax: levels[1], visibility, updatedAt: 'u',
      ...(gameSet ? { gameSet } : {}),
    })
  }
}

const verifyToken = async (token: string) => (token.startsWith('token-') ? token.slice('token-'.length) : null)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Reply = Omit<Response, 'json'> & { json(): Promise<any>; text(): Promise<string> }

function world({ withSagas = true } = {}) {
  const profiles = new MemoryProfiles()
  const friends = new MemoryFriends()
  const sagas = new MemorySagas()
  const call = async (method: string, path: string, opts: { as?: string; body?: unknown } = {}) => {
    const headers: Record<string, string> = { Origin: ORIGIN }
    if (opts.as) headers.Authorization = `Bearer token-${opts.as}`
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json'
    const res = await handle(
      new Request(`https://api.test${path}`, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }),
      {
        store: {} as never, games: {} as never, profiles, adventures: {} as never, friends, chat: {} as never, maps: {} as never,
        presence: {} as never, ...(withSagas ? { sagas } : {}), portraits: new MemoryPortraits(), allowedOrigins: [ORIGIN], verifyToken,
      },
    )
    // No Cognito id in any body, ever.
    const body = await res.clone().text()
    for (const sub of [ANA, BEN, CAL]) expect(body).not.toContain(sub)
    expect(body).not.toContain('ownerId')
    return res as unknown as Reply
  }
  const idOf = async (who: string) => (await profiles.getOrCreate(who)).playerId
  const befriend = (a: string, b: string) => {
    friends.sides.set(`${a}/${b}`, 'accepted')
    friends.sides.set(`${b}/${a}`, 'accepted')
  }
  return { sagas, friends, call, idOf, befriend }
}

const own = (id: string) => ({ source: 'own', id })
const builtIn = (id = BUILT_IN) => ({ source: 'builtin', id })
const body = (adventures: unknown[] = [], extra: Record<string, unknown> = {}) => ({ title: 'The Long Dark', summary: 'Three islands', adventures, ...extra })

describe('a Saga for its author', () => {
  it('needs sign-in', async () => {
    const w = world()
    expect((await w.call('GET', '/sagas')).status).toBe(401)
    expect((await w.call('PUT', `/sagas/${SAGA}`, { body: body() })).status).toBe(401)
  })

  it('is created, read, renamed, listed and deleted', async () => {
    const w = world()
    w.sagas.addAdventure(ANA, ADV_SHARED, 'First', 'friends', [1, 3])
    const made = await w.call('PUT', `/sagas/${SAGA}`, { as: ANA, body: body([builtIn(), own(ADV_SHARED)]) })
    expect(made.status).toBe(200)
    const saga = await made.json()
    expect(saga).toMatchObject({ id: SAGA, title: 'The Long Dark', visibility: 'private', gameSet: 'emberreach', adventureCount: 2 })
    expect(saga.adventures[1]).toEqual({ source: 'own', id: ADV_SHARED, title: 'First', summary: 'First summary', levelMin: 1, levelMax: 3, visibility: 'friends' })
    expect(saga.adventures[0]).toMatchObject({ source: 'builtin', id: BUILT_IN })
    expect(typeof saga.adventures[0].levelMin).toBe('number')

    const renamed = await (await w.call('PUT', `/sagas/${SAGA}`, { as: ANA, body: body([own(ADV_SHARED), builtIn()], { title: 'Renamed' }) })).json()
    expect(renamed.title).toBe('Renamed')
    expect(renamed.adventures.map((a: { id: string }) => a.id)).toEqual([ADV_SHARED, BUILT_IN])

    expect((await (await w.call('GET', `/sagas/${SAGA}`, { as: ANA })).json()).title).toBe('Renamed')
    const list = await (await w.call('GET', '/sagas', { as: ANA })).json()
    expect(list.sagas).toEqual([expect.objectContaining({ id: SAGA, title: 'Renamed', adventureCount: 2 })])
    expect(list.sagas[0].adventures).toBeUndefined()

    expect((await w.call('DELETE', `/sagas/${SAGA}`, { as: ANA })).status).toBe(204)
    expect((await w.call('GET', `/sagas/${SAGA}`, { as: ANA })).status).toBe(404)
    expect((await w.call('DELETE', `/sagas/${SAGA}`, { as: ANA })).status).toBe(404)
  })

  it('keeps one adventure in two Sagas', async () => {
    const w = world()
    w.sagas.addAdventure(ANA, ADV_SHARED, 'First', 'private', [1, 3])
    expect((await w.call('PUT', `/sagas/${SAGA}`, { as: ANA, body: body([own(ADV_SHARED)]) })).status).toBe(200)
    expect((await w.call('PUT', `/sagas/${SAGA_2}`, { as: ANA, body: body([own(ADV_SHARED)]) })).status).toBe(200)
    const list = await (await w.call('GET', '/sagas', { as: ANA })).json()
    expect(list.sagas.map((s: { adventureCount: number }) => s.adventureCount)).toEqual([1, 1])
  })

  it('cannot be listed, read, changed or deleted by anyone else', async () => {
    const w = world()
    await w.call('PUT', `/sagas/${SAGA}`, { as: ANA, body: body() })
    expect((await (await w.call('GET', '/sagas', { as: BEN })).json()).sagas).toEqual([])
    expect((await w.call('GET', `/sagas/${SAGA}`, { as: BEN })).status).toBe(404)
    expect((await w.call('DELETE', `/sagas/${SAGA}`, { as: BEN })).status).toBe(404)
    // A PUT from Ben writes his own Saga under the same id; Ana's is untouched.
    await w.call('PUT', `/sagas/${SAGA}`, { as: BEN, body: body([], { title: 'Ben\'s' }) })
    expect((await (await w.call('GET', `/sagas/${SAGA}`, { as: ANA })).json()).title).toBe('The Long Dark')
  })

  it('takes the owner from the token, never from the body', async () => {
    const w = world()
    await w.call('PUT', `/sagas/${SAGA}`, { as: ANA, body: { ...body(), ownerId: BEN, id: SAGA_2 } })
    expect([...w.sagas.rows.keys()]).toEqual([`${ANA}/${SAGA}`])
    expect((await w.call('GET', `/sagas/${SAGA}`, { as: BEN })).status).toBe(404)
  })

  it('refuses public visibility, duplicates, too many adventures and bad ids', async () => {
    const w = world()
    const put = (b: unknown) => w.call('PUT', `/sagas/${SAGA}`, { as: ANA, body: b })
    expect((await put(body([], { visibility: 'public' }))).status).toBe(400)
    expect((await put(body([builtIn(), builtIn()]))).status).toBe(400)
    const many = Array.from({ length: sagaData.limits.maxAdventures + 1 }, (_, i) => own(`00000000-0000-4000-8000-${String(i).padStart(12, '0')}`))
    expect((await put(body(many))).status).toBe(400)
    expect((await put(body([builtIn('no-such-adventure')]))).status).toBe(400)
    expect((await put(body([own('not-a-uuid')]))).status).toBe(400)
    expect((await put(body([], { title: '' }))).status).toBe(400)
    expect((await put(body([], { title: 'x'.repeat(sagaData.limits.titleMax + 1) }))).status).toBe(400)
    expect((await put(body([], { gameSet: 'no-such-game' }))).status).toBe(400)
    expect((await w.call('GET', '/sagas/not-a-uuid', { as: ANA })).status).toBe(400)
    expect((await w.call('POST', '/sagas', { as: ANA })).status).toBe(405)
    expect((await put(body([], { visibility: 'friends' }))).status).toBe(200)
  })

  it('refuses an own adventure that does not exist or belongs to someone else', async () => {
    const w = world()
    w.sagas.addAdventure(BEN, ADV_PRIVATE, 'Ben\'s', 'friends', [1, 2])
    const res = await w.call('PUT', `/sagas/${SAGA}`, { as: ANA, body: body([own(ADV_PRIVATE)]) })
    expect(res.status).toBe(400)
    expect(w.sagas.rows.size).toBe(0)
  })

  it('refuses an adventure from another GameSet', async () => {
    const w = world()
    w.sagas.addAdventure(ANA, ADV_SHARED, 'Mechs', 'private', [1, 2], 'fissionbreak')
    expect((await w.call('PUT', `/sagas/${SAGA}`, { as: ANA, body: body([own(ADV_SHARED)]) })).status).toBe(400)
  })

  it('keeps its GameSet', async () => {
    const w = world()
    await w.call('PUT', `/sagas/${SAGA}`, { as: ANA, body: body() })
    w.sagas.rows.get(`${ANA}/${SAGA}`)!.gameSet = 'something-else'
    expect((await w.call('PUT', `/sagas/${SAGA}`, { as: ANA, body: body() })).status).toBe(400)
  })

  it('still opens and saves after one of its adventures is deleted, checking only the newly added ones in one batch', async () => {
    const w = world()
    w.sagas.addAdventure(ANA, ADV_GONE, 'Doomed', 'private', [2, 4])
    w.sagas.addAdventure(ANA, ADV_SHARED, 'Kept', 'private', [1, 2])
    await w.call('PUT', `/sagas/${SAGA}`, { as: ANA, body: body([own(ADV_GONE)]) })
    w.sagas.adventures.delete(`${ANA}/${ADV_GONE}`)

    const read = await (await w.call('GET', `/sagas/${SAGA}`, { as: ANA })).json()
    expect(read.adventures).toEqual([{ source: 'own', id: ADV_GONE, missing: true }])

    w.sagas.batches = []
    const saved = await w.call('PUT', `/sagas/${SAGA}`, { as: ANA, body: body([own(ADV_GONE), own(ADV_SHARED)]) })
    expect(saved.status).toBe(200)
    // The existence check reads only the new one; the second batch resolves the saved Saga for the reply.
    expect(w.sagas.batches[0]).toEqual([ADV_SHARED])
  })

  it('answers 503 where there is no Saga store', async () => {
    const w = world({ withSagas: false })
    expect((await w.call('GET', '/sagas', { as: ANA })).status).toBe(503)
  })
})

describe("a friend's Saga", () => {
  async function shared() {
    const w = world()
    w.befriend(ANA, BEN)
    w.sagas.addAdventure(ANA, ADV_SHARED, 'Shared one', 'friends', [1, 2])
    w.sagas.addAdventure(ANA, ADV_PRIVATE, 'Secret one', 'private', [3, 4])
    w.sagas.addAdventure(ANA, ADV_GONE, 'Gone one', 'friends', [5, 6])
    await w.call('PUT', `/sagas/${SAGA}`, { as: ANA, body: body([builtIn(), own(ADV_SHARED), own(ADV_PRIVATE), own(ADV_GONE)], { visibility: 'friends' }) })
    await w.call('PUT', `/sagas/${SAGA_2}`, { as: ANA, body: body([], { title: 'Private saga' }) })
    w.sagas.adventures.delete(`${ANA}/${ADV_GONE}`)
    return { w, ana: await w.idOf(ANA) }
  }

  it('lists only the Sagas shared with friends', async () => {
    const { w, ana } = await shared()
    const res = await w.call('GET', `/friends/${ana}/sagas`, { as: BEN })
    expect(res.status).toBe(200)
    expect((await res.json()).sagas).toEqual([expect.objectContaining({ id: SAGA, adventureCount: 4 })])
  })

  it('shows shared adventures and a bare placeholder for the rest', async () => {
    const { w, ana } = await shared()
    const res = await w.call('GET', `/friends/${ana}/sagas/${SAGA}`, { as: BEN })
    expect(res.status).toBe(200)
    const text = await res.clone().text()
    for (const leak of [ADV_PRIVATE, 'Secret one', ADV_GONE, 'Gone one']) expect(text).not.toContain(leak)
    const saga = await res.json()
    expect(saga.adventures[0]).toMatchObject({ source: 'builtin', id: BUILT_IN })
    expect(saga.adventures[1]).toEqual({ source: 'own', id: ADV_SHARED, title: 'Shared one', summary: 'Shared one summary', levelMin: 1, levelMax: 2 })
    expect(saga.adventures[2]).toEqual({ hidden: true })
    expect(saga.adventures[3]).toEqual({ hidden: true })
  })

  it('gives the same 404 for every refusal', async () => {
    const { w, ana } = await shared()
    const cal = await w.idOf(CAL)
    const refusals = [
      w.call('GET', `/friends/${ana}/sagas`, { as: CAL }), // not a friend
      w.call('GET', `/friends/${ana}/sagas/${SAGA}`, { as: CAL }),
      w.call('GET', `/friends/${ana}/sagas/${SAGA_2}`, { as: BEN }), // private Saga
      w.call('GET', `/friends/${ana}/sagas/33333333-3333-4333-8333-333333333333`, { as: BEN }), // no such Saga
      w.call('GET', `/friends/EMBER-ZZZZZ/sagas`, { as: BEN }), // no such player
      w.call('GET', `/friends/${cal}/sagas`, { as: BEN }), // a player who isn't a friend
    ]
    for (const r of await Promise.all(refusals)) {
      expect(r.status).toBe(404)
      expect(await r.json()).toEqual({ error: 'Not found' })
    }
  })

  it('needs both sides of the friendship', async () => {
    const { w, ana } = await shared()
    w.friends.sides.set(`${ANA}/${BEN}`, 'outgoing')
    expect((await w.call('GET', `/friends/${ana}/sagas/${SAGA}`, { as: BEN })).status).toBe(404)
  })

  it('is read-only', async () => {
    const { w, ana } = await shared()
    expect((await w.call('PUT', `/friends/${ana}/sagas/${SAGA}`, { as: BEN, body: body() })).status).toBe(405)
    expect((await w.call('DELETE', `/friends/${ana}/sagas/${SAGA}`, { as: BEN })).status).toBe(405)
  })
})
