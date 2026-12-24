import { MemoryPortraits } from './portraits-helper.ts'
import { describe, expect, it } from 'vitest'
import { handle, MAX_BODY_BYTES, type CharacterStore } from '../src/handler.ts'
import { parseSheet, type CharacterRecord, type CharacterSheet } from '../src/sheet.ts'
import core from '../../data/core.json'
import emberreach from '../../data/gamesets/emberreach/character.json'

const ORIGIN = 'https://emberreach.morris-heap.com'
const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const CHARACTER = '33333333-3333-4333-8333-333333333333'

class MemoryStore implements CharacterStore {
  // Keyed like the DynamoDB table: (owner, id).
  rows = new Map<string, CharacterRecord>()
  down = false
  private key = (ownerId: string, id: string) => `${ownerId}/${id}`
  async ping() {
    if (this.down) throw new Error('down')
  }
  async list(ownerId: string) {
    return [...this.rows.values()].filter(r => r.ownerId === ownerId)
      .map(({ id, name, level, ancestry, calling, updatedAt, leftPlay }) => ({ id, name, level, ancestry, calling, updatedAt, leftPlay }))
  }
  async get(ownerId: string, id: string) {
    return this.rows.get(this.key(ownerId, id)) ?? null
  }
  async save(ownerId: string, id: string, sheet: CharacterSheet) {
    const existing = this.rows.get(this.key(ownerId, id))
    const now = new Date().toISOString()
    // Like DynamoCharacterStore: a value sets leftPlay, null removes it, undefined leaves what's stored.
    const { leftPlay, ...rest } = sheet
    const kept = leftPlay === undefined ? existing?.leftPlay : leftPlay
    const r = { ...rest, ...(kept ? { leftPlay: kept } : {}), id, ownerId, createdAt: existing?.createdAt ?? now, updatedAt: now }
    this.rows.set(this.key(ownerId, id), r)
    return r
  }
  async delete(ownerId: string, id: string) {
    return this.rows.delete(this.key(ownerId, id))
  }
  async writeBack(): Promise<never> { throw new Error('unused') }
}

// Profile and adventure routes have their own tests (profile-adventures.test.ts); these tests never reach them.
const unusedStores = {
  portraits: new MemoryPortraits(),
  profiles: {
    getOrCreate: async () => { throw new Error('unused') }, update: async () => { throw new Error('unused') },
    peek: async () => null, ownerOfPlayer: async () => null, findByName: async () => [], allowSearch: async () => true,
  },
  games: {
    getForMember: async () => null, listFor: async () => [], countOwned: async () => 0, countJoined: async () => 0,
    save: async () => { throw new Error('unused') }, delete: async () => false, gmOf: async () => null, getByGm: async () => null,
    addMember: async () => null, removeMember: async () => {},
    charactersOf: async () => ({}), charactersFor: async () => ({}), setCharacter: async () => {}, listPublic: async () => ({ games: [], cursor: null }),
  },
  friends: {} as never,
  chat: {} as never, maps: {} as never, presence: { presenceOf: async () => ({}), beat: async () => {} } as never,
  adventures: {
    list: async () => [], get: async () => null, delete: async () => false, mapUses: async () => new Map(), addImage: async () => false, removeImage: async () => {},
    save: async () => { throw new Error('unused') },
  },
}

// Sample level 1 Emberkin Rifter (matches docs/mockups).
const kestrel = {
  name: 'Kestrel Ashvane', player: 'Player 1', level: 1, ancestry: 'Emberkin', calling: 'Rifter',
  background: 'Reach scholar', oath: 'I will learn what fell from the sky above Cindermere.',
  attributes: { might: -1, grace: 1, wits: 2, lore: 3, spirit: 2, presence: 0 },
  grit: 6, ember: 4, deathFails: 0, wounds: ['Grace'],
  skills: { Arcana: 2, History: 1, Insight: 1, Notice: 1, Spellcraft: 2 },
  attacks: [{ name: 'Ember Bolt', toHit: '+5', damage: '1d10', properties: 'Fire, far', notes: '' }],
  signature: 'Arcane Casting', talents: ['Ember Shield', 'Familiar'],
  spells: [{ name: 'Ember Bolt', ember: 0, target: '1 foe, Defense', effect: '1d10 fire' }],
  armor: 'none', shield: false, silver: 20, supplyDie: 'd8', gear: 'Focus, dagger, spellbook, ink',
  contacts: 'A rival scholar with a competing theory of the Reach', notes: '',
}

// Stand-in for the Cognito verifier: "token-<id>" is a valid token for user <id>, anything else is rejected.
const verifyToken = async (token: string) => (token.startsWith('token-') ? token.slice('token-'.length) : null)

function call(store: CharacterStore, method: string, path: string,
  opts: { owner?: string; auth?: string; body?: unknown; origin?: string } = {}) {
  const headers: Record<string, string> = { Origin: opts.origin ?? ORIGIN }
  if (opts.owner) headers.Authorization = `Bearer token-${opts.owner}`
  if (opts.auth) headers.Authorization = opts.auth
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json'
  const req = new Request(`https://api.test${path}`, {
    method,
    headers,
    body: opts.body === undefined ? undefined : typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body),
  })
  return handle(req, { store, ...unusedStores, allowedOrigins: [ORIGIN, 'http://localhost:5173'], verifyToken })
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function body(res: Response | Promise<Response>): Promise<any> {
  return (await res).json()
}

describe('health', () => {
  it('reports db ok', async () => {
    const res = await call(new MemoryStore(), 'GET', '/health')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, db: 'ok' })
  })
  it('reports 503 when the db is down', async () => {
    const s = new MemoryStore()
    s.down = true
    expect((await call(s, 'GET', '/health')).status).toBe(503)
  })
})

describe('CORS', () => {
  it('echoes an allowed origin', async () => {
    const res = await call(new MemoryStore(), 'OPTIONS', '/characters')
    expect(res.status).toBe(204)
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN)
    expect(res.headers.get('Access-Control-Allow-Headers')).toContain('Authorization')
    expect(res.headers.get('Access-Control-Expose-Headers')).toContain('Retry-After')
  })
  it('sends no CORS headers to other origins', async () => {
    const res = await call(new MemoryStore(), 'GET', '/health', { origin: 'https://evil.example' })
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull()
  })
})

describe('characters', () => {
  it('requires a valid bearer token', async () => {
    const s = new MemoryStore()
    const missing = await call(s, 'GET', '/characters')
    expect(missing.status).toBe(401)
    expect(missing.headers.get('WWW-Authenticate')).toBe('Bearer')
    expect(missing.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN)
    const bad = await call(s, 'GET', '/characters', { auth: 'Bearer forged' })
    expect(bad.status).toBe(401)
    expect(bad.headers.get('WWW-Authenticate')).toContain('invalid_token')
    expect((await call(s, 'GET', '/characters', { auth: `token-${A}` })).status).toBe(401) // no "Bearer"
    expect((await call(s, 'PUT', `/characters/${CHARACTER}`, { auth: 'Bearer nope', body: kestrel })).status).toBe(401)
    expect(s.rows.size).toBe(0)
  })

  it('ignores the old X-Owner-Id header', async () => {
    const req = new Request('https://api.test/characters', { headers: { 'X-Owner-Id': A } })
    expect((await handle(req, { store: new MemoryStore(), ...unusedStores, allowedOrigins: [], verifyToken })).status).toBe(401)
  })

  it('uses the verified user id as the owner', async () => {
    const s = new MemoryStore()
    await call(s, 'PUT', `/characters/${CHARACTER}`, { auth: `Bearer token-${A.toUpperCase()}`, body: kestrel })
    expect([...s.rows.values()][0].ownerId).toBe(A)
  })

  it('creates, reads, lists, updates and deletes', async () => {
    const s = new MemoryStore()
    const put = await call(s, 'PUT', `/characters/${CHARACTER}`, { owner: A, body: kestrel })
    expect(put.status).toBe(200)
    expect(await put.json()).toMatchObject({ id: CHARACTER, ownerId: A, name: 'Kestrel Ashvane', rulesVersion: core.version })

    const got = await body(call(s, 'GET', `/characters/${CHARACTER}`, { owner: A }))
    expect(got.attributes.lore).toBe(3)
    expect(got.skills.Arcana).toBe(2)
    expect(got.wounds).toEqual(['Grace'])

    expect((await body(call(s, 'GET', '/characters', { owner: A }))).characters).toEqual([
      expect.objectContaining({ id: CHARACTER, name: 'Kestrel Ashvane', level: 1, calling: 'Rifter' }),
    ])

    await call(s, 'PUT', `/characters/${CHARACTER}`, { owner: A, body: { ...kestrel, name: 'Kestrel', grit: 10 } })
    expect((await body(call(s, 'GET', `/characters/${CHARACTER}`, { owner: A }))).grit).toBe(10)

    expect((await call(s, 'DELETE', `/characters/${CHARACTER}`, { owner: A })).status).toBe(204)
    expect((await call(s, 'GET', `/characters/${CHARACTER}`, { owner: A })).status).toBe(404)
  })

  it("keeps owners apart: B can't read, overwrite or delete A's character", async () => {
    const s = new MemoryStore()
    await call(s, 'PUT', `/characters/${CHARACTER}`, { owner: A, body: kestrel })
    expect((await call(s, 'GET', `/characters/${CHARACTER}`, { owner: B })).status).toBe(404)
    expect((await call(s, 'DELETE', `/characters/${CHARACTER}`, { owner: B })).status).toBe(404)
    expect((await body(call(s, 'GET', '/characters', { owner: B }))).characters).toHaveLength(0)
    // Saving under A's id only creates B's own character; A's is untouched.
    await call(s, 'PUT', `/characters/${CHARACTER}`, { owner: B, body: { ...kestrel, name: 'Copy' } })
    expect((await body(call(s, 'GET', `/characters/${CHARACTER}`, { owner: A }))).name).toBe('Kestrel Ashvane')
    expect((await body(call(s, 'GET', `/characters/${CHARACTER}`, { owner: B }))).name).toBe('Copy')
  })

  it('rejects bad bodies with 400 / 413', async () => {
    const s = new MemoryStore()
    const status = async (b: unknown) => (await call(s, 'PUT', `/characters/${CHARACTER}`, { owner: A, body: b })).status
    expect(await status('not json')).toBe(400)
    expect(await status([])).toBe(400)
    expect(await status({ ...kestrel, name: '' })).toBe(400)
    expect(await status({ ...kestrel, notes: 'x'.repeat(MAX_BODY_BYTES) })).toBe(413)
  })

  it('rejects bad ids and unknown routes', async () => {
    const s = new MemoryStore()
    expect((await call(s, 'GET', '/characters/123', { owner: A })).status).toBe(400)
    expect((await call(s, 'GET', '/nope', { owner: A })).status).toBe(404)
    expect((await call(s, 'POST', '/characters', { owner: A })).status).toBe(405)
  })
})

// VTTER-159, decision 2026-12-18. The rule itself is tested in left-play.test.ts; these test the route uses it.
describe('a character who has left play', () => {
  const [CAUSE] = emberreach.leftPlay.causes.map(c => c.id)
  const OUT = { cause: CAUSE, at: '2026-12-18T19:00:00.000Z' }
  /** The write-back (VTTER-229) is the only writer of the mark, so the test puts it straight in the store. */
  async function outOfPlay(store: MemoryStore, owner = A) {
    await MemoryStore.prototype.save.call(store, owner, CHARACTER, { ...parseSheet(kestrel), leftPlay: OUT })
  }

  it('is still read and listed, with the mark', async () => {
    const store = new MemoryStore()
    await outOfPlay(store)
    expect((await body(call(store, 'GET', `/characters/${CHARACTER}`, { owner: A }))).leftPlay).toEqual(OUT)
    expect((await body(call(store, 'GET', '/characters', { owner: A }))).characters[0].leftPlay).toEqual(OUT)
  })

  it('keeps the mark when a save leaves the field out', async () => {
    const store = new MemoryStore()
    await outOfPlay(store)
    const res = await call(store, 'PUT', `/characters/${CHARACTER}`, { owner: A, body: { ...kestrel, notes: 'Remembered' } })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ notes: 'Remembered', leftPlay: OUT })
  })

  it('never undoes a write-back that lands while a save without the field is in flight', async () => {
    const store = new MemoryStore()
    await call(store, 'PUT', `/characters/${CHARACTER}`, { owner: A, body: kestrel })
    // The write-back marks the character after the owner's save has been read but before it is written.
    const save = store.save.bind(store)
    store.save = async (owner, id, sheet) => { await outOfPlay(store); return save(owner, id, sheet) }
    expect((await call(store, 'PUT', `/characters/${CHARACTER}`, { owner: A, body: kestrel })).status).toBe(200)
    expect((await store.get(A, CHARACTER))?.leftPlay).toEqual(OUT)
  })

  it('lets the owner clear it, which puts the character back in play', async () => {
    const store = new MemoryStore()
    await outOfPlay(store)
    const res = await call(store, 'PUT', `/characters/${CHARACTER}`, { owner: A, body: { ...kestrel, leftPlay: null } })
    expect(res.status).toBe(200)
    expect(await res.json()).not.toHaveProperty('leftPlay')
    expect((await store.get(A, CHARACTER))?.leftPlay).toBeUndefined()
  })

  it('never lets the owner set it, on a new or an existing character', async () => {
    const store = new MemoryStore()
    expect((await call(store, 'PUT', `/characters/${CHARACTER}`, { owner: A, body: { ...kestrel, leftPlay: OUT } })).status).toBe(400)
    expect(await store.get(A, CHARACTER)).toBeNull()
    await call(store, 'PUT', `/characters/${CHARACTER}`, { owner: A, body: kestrel })
    expect((await call(store, 'PUT', `/characters/${CHARACTER}`, { owner: A, body: { ...kestrel, leftPlay: OUT } })).status).toBe(400)
    expect((await store.get(A, CHARACTER))?.leftPlay).toBeUndefined()
  })

  it("can't be cleared by anyone but its owner", async () => {
    const store = new MemoryStore()
    await outOfPlay(store)
    // B's request is keyed to B's own partition, so it makes B a character and never touches A's.
    await call(store, 'PUT', `/characters/${CHARACTER}`, { owner: B, body: { ...kestrel, leftPlay: null } })
    expect((await store.get(A, CHARACTER))?.leftPlay).toEqual(OUT)
  })
})

describe('parseSheet (values from /data)', () => {
  it('fills defaults for a minimal sheet', () => {
    const s = parseSheet({ name: 'New character' })
    expect(s).toMatchObject({ level: 1, armor: 'none', supplyDie: 'd8', rulesVersion: core.version, wounds: [], skills: {}, minerals: [] })
    expect(s.attributes).toEqual({ might: 0, grace: 0, wits: 0, lore: 0, spirit: 0, presence: 0 })
  })

  it.each([
    ['level out of range', { level: 11 }],
    ['attribute above max', { attributes: { lore: 6 } }],
    ['attribute below min', { attributes: { might: -2 } }],
    ['unknown skill', { skills: { Juggling: 1 } }],
    ['rank 4 before level 7', { level: 6, skills: { Arcana: 4 } }],
    ['unknown armor', { armor: 'mithril' }],
    ['unknown supply die', { supplyDie: 'd12' }],
    ['wound on a non-attribute', { wounds: ['Luck'] }],
    ['more than 4 wounds', { wounds: ['Might', 'Might', 'Might', 'Might', 'Might'] }],
    ['too many death fails', { deathFails: 4 }],
    ['negative grit', { grit: -1 }],
    ['shield not boolean', { shield: 'yes' }],
  ])('rejects %s', (_label, patch) => {
    expect(() => parseSheet({ ...kestrel, ...patch })).toThrow()
  })

  it('allows rank 4 from level 7', () => {
    expect(parseSheet({ ...kestrel, calling: 'Kilnheart', minerals: [' Slate '] }).minerals).toEqual(['Slate'])
    expect(() => parseSheet({ ...kestrel, minerals: [''] })).toThrow()
    expect(parseSheet({ ...kestrel, level: 7, skills: { Arcana: 4 } }).skills.Arcana).toBe(4)
  })
})
