import bestiary from '../../data/bestiary.json'
import npcLibrary from '../../data/npc-library.json'
import { MemoryPortraits } from './portraits-helper.ts'
import { afterEach, describe, expect, it } from 'vitest'
import adventureData from '../../data/adventure.json'
import character from '../../data/character.json'
import core from '../../data/core.json'
import pocketwarden from '../../data/adventures/pocketwarden.json'
import { parseAdventure, stageMapId, type AdventureDraft, type AdventureRecord } from '../src/adventure.ts'
import { adventureRulesOf, registerAdventureRules, type AdventureRules } from '../src/gameset.ts'
import { handle, type AdventureStore, type CharacterStore, type GameStore, type ProfileStore } from '../src/handler.ts'
import { isPlayerId, newPlayerId, parseProfilePatch, type ProfilePatch, type ProfileRecord } from '../src/profile.ts'
import { findInMemory, searchAllowance } from './profile-search-helper.ts'

const ORIGIN = 'https://emberreach.morris-heap.com'
const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const ADV = '44444444-4444-4444-8444-444444444444'

class MemoryProfiles implements ProfileStore {
  rows = new Map<string, ProfileRecord>()
  private n = 0
  async getOrCreate(ownerId: string) {
    let r = this.rows.get(ownerId)
    if (!r) {
      const now = new Date().toISOString()
      r = { displayName: '', gameMaster: false, playerId: `EMBER-${String(++this.n).padStart(5, '2')}`, createdAt: now, updatedAt: now }
      this.rows.set(ownerId, r)
    }
    return r
  }
  async update(ownerId: string, patch: ProfilePatch) {
    const r = { ...(await this.getOrCreate(ownerId)), ...patch, updatedAt: new Date().toISOString() }
    this.rows.set(ownerId, r)
    return r
  }
  async peek(ownerId: string) {
    return this.rows.get(ownerId) ?? null
  }
  async ownerOfPlayer(playerId: string) {
    return [...this.rows].find(([, r]) => r.playerId === playerId)?.[0] ?? null
  }
  async findByName(name: string, except: string, limit: number) { return findInMemory(this.rows, name, except, limit) }
  allowSearch = searchAllowance(3)
}

// The Games routes have their own tests (games.test.ts); these tests never reach them.
const noGames: GameStore = {
  getForMember: async () => null, listFor: async () => [], countOwned: async () => 0, countJoined: async () => 0,
  save: async () => { throw new Error('unused') }, delete: async () => false, gmOf: async () => null, getByGm: async () => null,
  addMember: async () => null, removeMember: async () => {},
  charactersOf: async () => ({}), charactersFor: async () => ({}), setCharacter: async () => {}, listPublic: async () => ({ games: [], cursor: null }),
}

class MemoryAdventures implements AdventureStore {
  rows = new Map<string, AdventureRecord>()
  private key = (o: string, id: string) => `${o}/${id}`
  async list(ownerId: string) {
    return [...this.rows.values()].filter(r => r.ownerId === ownerId)
      .map(({ id, title, summary, levelMin, levelMax, visibility, updatedAt }) => ({ id, title, summary, levelMin, levelMax, visibility, updatedAt }))
  }
  async get(ownerId: string, id: string) {
    return this.rows.get(this.key(ownerId, id)) ?? null
  }
  async save(ownerId: string, id: string, draft: AdventureDraft) {
    const now = new Date().toISOString()
    const r = { ...draft, id, ownerId, createdAt: this.rows.get(this.key(ownerId, id))?.createdAt ?? now, updatedAt: now }
    this.rows.set(this.key(ownerId, id), r)
    return r
  }
  async delete(ownerId: string, id: string) {
    return this.rows.delete(this.key(ownerId, id))
  }
  async addImage() { return false }
  async removeImage() {}
  async mapUses(ownerId: string) {
    return new Map([...this.rows.values()]
      .filter(a => a.ownerId === ownerId).flatMap(a => a.scenes.map(s => [stageMapId(s) ?? '', [{ id: a.id, title: a.title }]] as [string, { id: string; title: string }[]])))
  }
}

const noCharacters: CharacterStore = {
  ping: async () => {}, list: async () => [], get: async () => null, delete: async () => false,
  save: async () => { throw new Error('unused') },
  writeBack: async () => 'missing',
}
const verifyToken = async (token: string) => (token.startsWith('token-') ? token.slice('token-'.length) : null)

// A Response whose body is read as untyped JSON, like the `body()` helper in handler.test.ts.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Reply = Omit<Response, 'json'> & { json(): Promise<any> }

function world() {
  const profiles = new MemoryProfiles()
  const adventures = new MemoryAdventures()
  const call = (method: string, path: string, opts: { owner?: string; body?: unknown } = {}): Promise<Reply> => {
    const headers: Record<string, string> = { Origin: ORIGIN }
    if (opts.owner) headers.Authorization = `Bearer token-${opts.owner}`
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json'
    return handle(
      new Request(`https://api.test${path}`, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }),
      { store: noCharacters, profiles, adventures, games: noGames, friends: {} as never, chat: {} as never, maps: {} as never, presence: { presenceOf: async () => ({}), beat: async () => {} } as never, portraits: new MemoryPortraits(), allowedOrigins: [ORIGIN], verifyToken },
    ) as unknown as Promise<Reply>
  }
  return { profiles, adventures, call }
}

const hearth = {
  title: 'The Cold Hearth',
  summary: 'A village loses its ember.',
  levelMin: 1,
  levelMax: 2,
  scenes: [
    { id: 'village', title: 'The village', type: 'social', text: 'Talk to the elder.', enemies: [], npcs: ['maren'] },
    { id: 'vent', title: 'The vent', type: 'exploration', text: 'Climb down.', enemies: [{ id: 'rat', count: 2 }], npcs: [] },
  ],
  enemies: [{ id: 'rat', name: 'Ash Rat Swarm', tier: 'minion', defense: 10, grit: 1, attackDc: 11, damage: '3', moves: '2', traits: [], dread: [] }],
  npcs: [{ id: 'maren', name: 'Maren', role: 'Elder', attitude: 'friendly', description: '', secret: '' }],
  hooks: ['A letter signed by the Ashen Choir.'],
}

describe('profile', () => {
  it('requires sign-in', async () => {
    const { call } = world()
    expect((await call('GET', '/profile')).status).toBe(401)
    expect((await call('PUT', '/profile', { body: { gameMaster: true } })).status).toBe(401)
  })

  it('creates a profile with a stable player ID on first read', async () => {
    const { call } = world()
    const first = await (await call('GET', '/profile', { owner: A })).json()
    expect(first).toMatchObject({ displayName: '', gameMaster: false })
    expect(first.playerId).toMatch(/^EMBER-/)
    expect(await (await call('GET', '/profile', { owner: A })).json()).toEqual(first)
    expect((await (await call('GET', '/profile', { owner: B })).json()).playerId).not.toBe(first.playerId)
  })

  it('sets the display name and Game Master flag, and never changes the player ID', async () => {
    const { call } = world()
    const before = await (await call('GET', '/profile', { owner: A })).json()
    const put = await call('PUT', '/profile', { owner: A, body: { displayName: ' Heath ', gameMaster: true, playerId: 'EMBER-HACKS' } })
    expect(put.status).toBe(200)
    expect(await put.json()).toMatchObject({ displayName: 'Heath', gameMaster: true, playerId: before.playerId })
    // Only the caller's own profile changed.
    expect((await (await call('GET', '/profile', { owner: B })).json()).gameMaster).toBe(false)
  })

  it('remembers the game someone is looking at, one the app has, and nothing else about it (VTTER-343)', async () => {
    const { call } = world()
    const put = await call('PUT', '/profile', { owner: A, body: { gameSet: 'fissionbreak' } })
    expect(await put.json()).toMatchObject({ gameSet: 'fissionbreak' })
    expect((await (await call('GET', '/profile', { owner: A })).json()).gameSet).toBe('fissionbreak')
    expect((await (await call('GET', '/profile', { owner: B })).json()).gameSet).toBeUndefined()
    for (const gameSet of ['no-such-game', '__proto__', 'toString', 7, null, '']) {
      expect((await call('PUT', '/profile', { owner: A, body: { gameSet } })).status).toBe(400)
    }
  })

  it('creates the profile when the first request is a PUT', async () => {
    const { call, profiles } = world()
    expect((await call('PUT', '/profile', { owner: A, body: { gameMaster: true } })).status).toBe(200)
    expect(profiles.rows.get(A)?.playerId).toMatch(/^EMBER-/)
  })

  it('rejects bad bodies, bad methods and sub-paths', async () => {
    const { call } = world()
    expect((await call('PUT', '/profile', { owner: A, body: {} })).status).toBe(400)
    expect((await call('PUT', '/profile', { owner: A, body: { gameMaster: 'yes' } })).status).toBe(400)
    expect((await call('PUT', '/profile', { owner: A, body: { displayName: 'x'.repeat(41) } })).status).toBe(400)
    expect((await call('DELETE', '/profile', { owner: A })).status).toBe(405)
    expect((await call('GET', '/profile/extra', { owner: A })).status).toBe(404)
  })
})

describe('player IDs', () => {
  it('look like EMBER-XXXXXX from an unambiguous alphabet', () => {
    for (let i = 0; i < 200; i++) {
      const id = newPlayerId()
      expect(isPlayerId(id)).toBe(true)
      expect(id.slice('EMBER-'.length)).not.toMatch(/[01OIL]/) // no look-alikes after the prefix
    }
    expect(newPlayerId(() => 0)).toBe('EMBER-AAAAAA')
  })
  it('still accept the 5-character IDs handed out before', () => {
    expect(isPlayerId('EMBER-7K2Q9')).toBe(true)
    expect(isPlayerId('EMBER-7K2Q9F')).toBe(true)
  })
  it('rejects look-alike characters', () => {
    expect(isPlayerId('EMBER-0O1IL')).toBe(false)
    expect(isPlayerId('EMBER-ABCD')).toBe(false)
    expect(isPlayerId('EMBER-ABCDEFG')).toBe(false) // 7 is too long
  })
  it('parseProfilePatch needs at least one field', () => {
    expect(() => parseProfilePatch({})).toThrow()
    expect(parseProfilePatch({ gameMaster: false })).toEqual({ gameMaster: false })
  })
})

describe('adventures', () => {
  it('requires sign-in', async () => {
    const { call } = world()
    expect((await call('GET', '/adventures')).status).toBe(401)
    expect((await call('PUT', `/adventures/${ADV}`, { body: hearth })).status).toBe(401)
  })

  it('lets anyone create, read, list, update and delete their own adventure, private by default', async () => {
    const { call } = world() // owner A is not a Game Master
    const put = await call('PUT', `/adventures/${ADV}`, { owner: A, body: hearth })
    expect(put.status).toBe(200)
    expect(await put.json()).toMatchObject({ id: ADV, ownerId: A, title: 'The Cold Hearth', visibility: 'private' })

    expect((await (await call('GET', `/adventures/${ADV}`, { owner: A })).json()).scenes).toHaveLength(2)
    expect((await (await call('GET', '/adventures', { owner: A })).json()).adventures).toEqual([
      expect.objectContaining({ id: ADV, title: 'The Cold Hearth', visibility: 'private', levelMax: 2 }),
    ])

    await call('PUT', `/adventures/${ADV}`, { owner: A, body: { ...hearth, title: 'Renamed' } })
    expect((await (await call('GET', `/adventures/${ADV}`, { owner: A })).json()).title).toBe('Renamed')

    expect((await call('DELETE', `/adventures/${ADV}`, { owner: A })).status).toBe(204)
    expect((await call('GET', `/adventures/${ADV}`, { owner: A })).status).toBe(404)
  })

  it("keeps adventures private: B can't read, list, overwrite or delete A's", async () => {
    const { call } = world()
    await call('PUT', `/adventures/${ADV}`, { owner: A, body: hearth })
    expect((await call('GET', `/adventures/${ADV}`, { owner: B })).status).toBe(404)
    expect((await call('DELETE', `/adventures/${ADV}`, { owner: B })).status).toBe(404)
    expect((await (await call('GET', '/adventures', { owner: B })).json()).adventures).toHaveLength(0)
    await call('PUT', `/adventures/${ADV}`, { owner: B, body: { ...hearth, title: 'Copy' } })
    expect((await (await call('GET', `/adventures/${ADV}`, { owner: A })).json()).title).toBe('The Cold Hearth')
  })

  it('rejects bad ids, unknown routes and bad methods', async () => {
    const { call } = world()
    expect((await call('GET', '/adventures/123', { owner: A })).status).toBe(400)
    expect((await call('POST', '/adventures', { owner: A })).status).toBe(405)
    expect((await call('GET', `/adventures/${ADV}/scenes`, { owner: A })).status).toBe(404)
  })

  it('accepts private and friends, and rejects public (not live yet) and unknown values', async () => {
    const { call } = world()
    for (const visibility of ['private', 'friends']) {
      expect((await call('PUT', `/adventures/${ADV}`, { owner: A, body: { ...hearth, visibility } })).status).toBe(200)
    }
    for (const visibility of ['public', 'secret']) {
      expect((await call('PUT', `/adventures/${ADV}`, { owner: A, body: { ...hearth, visibility } })).status).toBe(400)
    }
  })
})

describe('parseAdventure (values from /data)', () => {
  it('fills defaults for a minimal adventure', () => {
    expect(parseAdventure({ title: 'Tiny' })).toEqual({
      gameSet: 'emberreach', title: 'Tiny', summary: '', levelMin: 1, levelMax: 10, visibility: 'private', scenes: [], hooks: [], enemies: [], npcs: [],
    })
  })

  const scene = hearth.scenes[0]
  it.each([
    ['no title', { title: '' }],
    ['level below 1', { levelMin: 0 }],
    ['level above 10', { levelMax: 11 }],
    ['min above max', { levelMin: 5, levelMax: 2 }],
    ['unknown scene type', { scenes: [{ ...scene, type: 'shopping' }] }],
    ['scene without a title', { scenes: [{ ...scene, title: '' }] }],
    ['bad scene id', { scenes: [{ ...scene, id: 'Not Valid' }] }],
    ['duplicate scene ids', { scenes: [scene, { ...scene, title: 'Again' }] }],
    ['too many scenes', { scenes: Array.from({ length: 51 }, (_, i) => ({ ...scene, id: `s${i}` })) }],
    ['scenes not a list', { scenes: 'one' }],
    ['scene enemy not in the adventure', { scenes: [{ ...scene, enemies: [{ id: 'dragon', count: 1 }] }] }],
    ['scene enemy listed twice', { scenes: [{ ...scene, enemies: [{ id: 'rat', count: 1 }, { id: 'rat', count: 2 }] }] }],
    ['scene enemy count of zero', { scenes: [{ ...scene, enemies: [{ id: 'rat', count: 0 }] }] }],
    ['scene npc not in the adventure', { scenes: [{ ...scene, npcs: ['nobody'] }] }],
    ['too many hooks', { hooks: Array.from({ length: 21 }, () => 'x') }],
    ['empty hook', { hooks: [''] }],
  ])('rejects %s', (_label, patch) => {
    expect(() => parseAdventure({ ...hearth, ...patch })).toThrow()
  })

  const enemy = { id: 'rat', name: 'Ash Rat', tier: 'minion', defense: 10, grit: 1, attackDc: 11, damage: '3', moves: '2', traits: ['Swarm'], dread: [] }
  const npc = { id: 'maren', name: 'Maren', role: 'Elder', attitude: 'friendly', description: 'Kind.', secret: '' }

  it('parses enemies and NPCs, with willDc and resolve optional', () => {
    const a = parseAdventure({ ...hearth, enemies: [enemy], npcs: [npc] })
    expect(a.enemies[0]).toMatchObject({ id: 'rat', tier: 'minion', willDc: null, resolve: null })
    expect(a.npcs[0].attitude).toBe('friendly')
  })

  it.each([
    ['enemy without a name', { enemies: [{ ...enemy, name: '' }] }],
    ['unknown tier', { enemies: [{ ...enemy, tier: 'legend' }] }],
    ['defense not a number', { enemies: [{ ...enemy, defense: 'high' }] }],
    ['zero grit', { enemies: [{ ...enemy, grit: 0 }] }],
    ['duplicate enemy ids', { enemies: [enemy, enemy] }],
    ['too many traits', { enemies: [{ ...enemy, traits: Array.from({ length: 11 }, () => 'x') }] }],
    ['too many enemies', { enemies: Array.from({ length: 41 }, (_, i) => ({ ...enemy, id: i === 0 ? 'rat' : `e${i}` })) }],
    ['unknown attitude', { npcs: [{ ...npc, attitude: 'smitten' }] }],
    ['NPC without a name', { npcs: [{ ...npc, name: '' }] }],
    ['duplicate NPC ids', { npcs: [npc, npc] }],
  ])('rejects %s', (_label, patch) => {
    expect(() => parseAdventure({ ...hearth, ...patch })).toThrow()
  })

  it('accepts every enemy and NPC in the libraries', () => {
    const entries = <T extends { id: string }>(xs: T[]) => xs.map(x => ({ ...x }))
    expect(() => parseAdventure({ title: 'Library', enemies: entries(bestiary.enemies), npcs: entries(npcLibrary.npcs) })).not.toThrow()
  })

  it('trims text and keeps scene order', () => {
    const a = parseAdventure({ ...hearth, title: '  Padded  ' })
    expect(a.title).toBe('Padded')
    expect(a.scenes.map(s => s.id)).toEqual(['village', 'vent'])
  })
})

// A made-up GameSet with its own Attributes, skills, DCs, tiers and foe fields (VTTER-248). Nothing in it is
// Emberreach's, so a save that passes proves the checks are read from the GameSet, not from fixed code.
const SKY = 'skyreach-test'
const skyRules: AdventureRules = {
  levels: { min: 1, max: 5 },
  attributes: ['Brawn', 'Nerve'],
  checks: {
    skillLists: [['Piloting'], ['Gunnery']],
    attributeOnly: false,
    difficulties: [{ name: 'Routine', dc: 6 }, { name: 'Tough', dc: 11 }],
    default: { attribute: 'Nerve', skill: 'Piloting', difficulty: 'Routine' },
  },
  foe: {
    tiers: ['grunt', 'ace'],
    defaultTier: 'grunt',
    attributeCaps: { min: 0, max: { grunt: 2, ace: 4 }, npcMax: 3 },
    fields: [
      { id: 'hull', label: 'Hull', type: 'number', min: 1, max: 50 },
      { id: 'shields', label: 'Shields', type: 'number', min: 0, max: 9, optional: true },
      { id: 'callsign', label: 'Callsign', type: 'text', max: 12 },
      { id: 'quirks', label: 'Quirks', item: 'Quirk', type: 'lines' },
    ],
  },
}

const skyAdventure = (patch: Record<string, unknown> = {}) => ({
  gameSet: SKY,
  title: 'Dogfight over the Spire',
  levelMin: 1,
  levelMax: 5,
  scenes: [{ id: 'spire', title: 'The spire', type: 'combat', checks: [{ id: 'roll', label: 'Barrel roll', attribute: 'Nerve', skill: 'Piloting', dc: 11 }], enemies: [{ id: 'ace', count: 1 }] }],
  enemies: [{ id: 'ace', name: 'Red Kite', tier: 'ace', attributes: { brawn: 1, nerve: 4 }, hull: 30, callsign: 'Kite', quirks: ['Never retreats'] }],
  npcs: [{ id: 'mech', name: 'Oil', attributes: { nerve: 3 } }],
  ...patch,
})

describe('an adventure is written for one GameSet (VTTER-248)', () => {
  let unregister = () => {}
  afterEach(() => unregister())

  it("saves an adventure for a made-up GameSet whose checks and foes use its own names", async () => {
    unregister = registerAdventureRules(SKY, skyRules)
    const { call } = world()
    const put = await call('PUT', `/adventures/${ADV}`, { owner: A, body: skyAdventure() })
    expect(put.status).toBe(200)
    const saved = await put.json()
    expect(saved.gameSet).toBe(SKY)
    expect(saved.scenes[0].checks[0]).toMatchObject({ attribute: 'Nerve', skill: 'Piloting', dc: 11 })
    // Its own fields, in its own order, and nothing of Emberreach's stat block.
    expect(saved.enemies[0]).toEqual({
      id: 'ace', name: 'Red Kite', tier: 'ace', attributes: { brawn: 1, nerve: 4 }, hull: 30, shields: null, callsign: 'Kite', quirks: ['Never retreats'],
    })
    expect(saved.npcs[0].attributes).toEqual({ brawn: 0, nerve: 3 })
    expect((await (await call('GET', '/adventures', { owner: A })).json()).adventures[0]).toMatchObject({ id: ADV })
  })

  it("refuses what the made-up GameSet doesn't have, even where Emberreach has it", () => {
    unregister = registerAdventureRules(SKY, skyRules)
    const check = (c: Record<string, unknown>) => skyAdventure({ scenes: [{ id: 's', title: 'S', type: 'combat', checks: [{ id: 'c', label: 'x', attribute: 'Nerve', skill: 'Piloting', dc: 6, ...c }] }] })
    expect(() => parseAdventure(check({}))).not.toThrow()
    expect(() => parseAdventure(check({ attribute: 'Wits' }))).toThrow(/attribute must be one of: Brawn, Nerve/)
    expect(() => parseAdventure(check({ skill: 'Notice' }))).toThrow(/skill/)
    expect(() => parseAdventure(check({ skill: '' }))).toThrow(/skill/) // no Attribute-only Tests in this GameSet
    expect(() => parseAdventure(check({ dc: 7 }))).toThrow(/must be one of 6, 11/)
    expect(() => parseAdventure(check({ dc: 12 }))).toThrow(/from 6 to 11/)
    expect(() => parseAdventure(skyAdventure({ levelMax: 6 }))).toThrow(/levelMax/)
    const foe = (e: Record<string, unknown>) => skyAdventure({ scenes: [], enemies: [{ id: 'x', name: 'X', hull: 5, ...e }] })
    expect(parseAdventure(foe({})).enemies[0].tier).toBe('grunt')
    expect(() => parseAdventure(foe({ hull: undefined }))).toThrow(/hull/)
    expect(() => parseAdventure(foe({ hull: 51 }))).toThrow(/hull/)
    expect(() => parseAdventure(foe({ tier: 'boss' }))).toThrow(/tier/)
    expect(() => parseAdventure(foe({ callsign: 'x'.repeat(13) }))).toThrow(/callsign/)
    expect(() => parseAdventure(foe({ attributes: { nerve: 5 } }))).toThrow(/nerve/)
    expect(() => parseAdventure(foe({ attributes: { brawn: -1 } }))).toThrow(/brawn/)
    // Emberreach's foe fields mean nothing here: they are dropped, never stored.
    expect(parseAdventure(foe({ grit: 9, dread: ['x'] })).enemies[0]).not.toHaveProperty('grit')
  })

  it('refuses a GameSet it has no adventure rules for', async () => {
    expect(() => parseAdventure({ title: 'T', gameSet: 'no-such-game' })).toThrow(/not a game you can write adventures for/)
    // Fissionbreak plays from Scenarios, not Adventures: it ships no adventure.json.
    expect(adventureRulesOf('fissionbreak')).toBeUndefined()
    const { call } = world()
    expect((await call('PUT', `/adventures/${ADV}`, { owner: A, body: { ...hearth, gameSet: 'fissionbreak' } })).status).toBe(400)
  })

  it("keeps an adventure's GameSet: a save naming another is refused, and one saved before reads as the default", async () => {
    unregister = registerAdventureRules(SKY, skyRules)
    const { call, adventures } = world()
    expect((await (await call('PUT', `/adventures/${ADV}`, { owner: A, body: hearth })).json()).gameSet).toBe('emberreach')
    const moved = await call('PUT', `/adventures/${ADV}`, { owner: A, body: skyAdventure() })
    expect(moved.status).toBe(400)
    expect((await moved.json()).error).toMatch(/can't be changed/)
    // Saved before VTTER-248: no gameSet at all. It is the default GameSet's, so a save in it goes through.
    const { gameSet: _g, ...legacy } = adventures.rows.get(`${A}/${ADV}`)!
    adventures.rows.set(`${A}/${ADV}`, legacy as AdventureRecord)
    expect((await call('PUT', `/adventures/${ADV}`, { owner: A, body: { ...hearth, title: 'Again' } })).status).toBe(200)
    expect((await call('PUT', `/adventures/${ADV}`, { owner: A, body: skyAdventure() })).status).toBe(400)
  })

  it('parses an Emberreach adventure exactly as before: same stat block keys, order and values', () => {
    const d = parseAdventure({ ...pocketwarden, visibility: 'private' })
    expect(d.gameSet).toBe('emberreach')
    // `portrait` names a file that ships with the app, so only a built-in has one: a saved adventure's are uploaded. A foe with no
    // counter (VTTER-370) leaves its fields out of the file, and is saved with them empty.
    const noCounter = { counter: '', studiedWith: '', clues: [] }
    expect(d.enemies).toEqual(pocketwarden.enemies.map(({ portrait: _p, ...e }) => ({ ...noCounter, ...e })))
    for (const e of d.enemies) {
      expect(Object.keys(e)).toEqual(['id', 'name', 'tier', 'attributes', 'defense', 'grit', 'attackDc', 'damage', 'willDc', 'resolve', 'moves', 'counter', 'studiedWith', 'clues', 'traits', 'dread'])
    }
    expect(d.scenes.flatMap(s => s.checks)).toEqual(pocketwarden.scenes.flatMap(s => (s as { checks?: unknown[] }).checks ?? []))
    // A minimal foe gets the same blanks it always did, and an old foe name is still renamed (VTTER-200).
    const rat = parseAdventure(hearth).enemies[0]
    expect(rat).toEqual({
      id: 'rat', name: 'Bloatmice', tier: 'minion', attributes: { might: 0, grace: 0, wits: 0, lore: 0, spirit: 0, presence: 0 },
      defense: 10, grit: 1, attackDc: 11, damage: '3', willDc: null, resolve: null, moves: '2', ...noCounter, traits: [], dread: [],
    })
  })
})

describe("Emberreach's adventure rules point at the same /data numbers", () => {
  const rules = adventureRulesOf('emberreach')!
  it('names the Attributes, skills, DCs, levels, tiers and caps of /data', () => {
    expect(rules.attributes).toEqual(core.attributes)
    expect(rules.checks.skillLists.flat()).toEqual([...character.skills, ...character.weaponSkills])
    expect(rules.checks.attributeOnly).toBe(true)
    expect(rules.checks.difficulties).toEqual(core.difficulties)
    expect(rules.levels).toEqual(character.levels)
    expect(rules.foe.tiers).toEqual(adventureData.enemyTiers)
    expect(rules.foe.tiers).toContain(rules.foe.defaultTier)
    expect(rules.foe.attributeCaps).toEqual(adventureData.foeAttributes)
    expect(rules.attributes).toContain(rules.checks.default.attribute)
    expect(rules.checks.skillLists.flat()).toContain(rules.checks.default.skill)
    expect(rules.checks.difficulties.map(d => d.name)).toContain(rules.checks.default.difficulty)
  })
  it("gives each foe field the maximum data/adventure.json's limits gave it (Grit: statMax × 5)", () => {
    const { statMax, lineMax } = adventureData.limits
    const max = Object.fromEntries(rules.foe.fields.map(f => [f.id, f.max]))
    // A counter is a sentence or two, so it has a length of its own (VTTER-370).
    expect(max).toEqual({ counter: 300, studiedWith: lineMax, clues: undefined, defense: statMax, grit: statMax * 5, attackDc: statMax, damage: lineMax, willDc: statMax, resolve: statMax, moves: lineMax, traits: undefined, dread: undefined })
  })
})
