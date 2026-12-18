// The live table's routes (VTTER-87, ADR 0017). The numbered tests are the API tests the 2026-12-06 hero live state
// decision lists; #10 and #11 (the write-back) come with ending an adventure, VTTER-230.
import { describe, expect, it } from 'vitest'
import core from '../../data/core.json'
import type { GameRecord } from '../src/game.ts'
import { handle, type CharacterStore, type Deps, type GameStore, type LiveStore, type ProfileStore } from '../src/handler.ts'
import { maximaOf, type LiveNudge, type LiveState } from '../src/live.ts'
import type { ProfileRecord } from '../src/profile.ts'
import { parseSheet, type CharacterRecord } from '../src/sheet.ts'

const ORIGIN = 'https://emberreach.morris-heap.com'
// Cognito-style ids, so a test can assert none of them ever appears in a response.
const GM = 'sub-gm-0001'
const ANA = 'sub-ana-0002'
const BEN = 'sub-ben-0003'
const EVE = 'sub-eve-0004' // never a member
const G1 = '11111111-1111-4111-8111-111111111111'
const G2 = '22222222-2222-4222-8222-222222222222'
const ANA_HERO = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const BEN_HERO = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const SOCKET = 'wss://live.example/live'

function hero(ownerId: string, id: string, name: string, level = 1): CharacterRecord {
  const sheet = parseSheet({ name, level, calling: 'Anchor', ancestry: 'Human', attributes: { might: 2, grace: 0, wits: 0, lore: 0, spirit: 1, presence: 0 } })
  return { ...sheet, id, ownerId, createdAt: 'x', updatedAt: 'x' }
}

function world({ socketUrl = SOCKET as string | null } = {}) {
  const heroes = new Map<string, CharacterRecord>([
    [`${ANA}/${ANA_HERO}`, hero(ANA, ANA_HERO, 'Ash')],
    [`${BEN}/${BEN_HERO}`, hero(BEN, BEN_HERO, 'Bryn')],
  ])
  let heroSaves = 0
  const store = {
    ping: async () => {}, list: async () => [], delete: async () => false,
    get: async (o: string, id: string) => heroes.get(`${o}/${id}`) ?? null,
    save: async () => { heroSaves++; throw new Error('the live table never writes a hero record') },
  } as unknown as CharacterStore

  const profiles: Record<string, ProfileRecord> = Object.fromEntries([GM, ANA, BEN, EVE].map((id, i) => [
    id, { displayName: id.split('-')[1], gameMaster: id === GM, playerId: `EMBER-00${i}A1`, createdAt: 'x', updatedAt: 'x' },
  ]))
  const profileStore = {
    getOrCreate: async (o: string) => profiles[o], peek: async (o: string) => profiles[o] ?? null,
  } as unknown as ProfileStore

  const games = new Map<string, GameRecord>()
  const pointers = new Map<string, string>() // `${member}/${game}` → gm
  const chosen = new Map<string, string>() // `${member}/${game}` → heroId
  const addGame = (id: string, members: string[]) => {
    games.set(id, { id, ownerId: GM, name: id, adventure: { source: 'builtin', id: 'pocketwarden' }, visibility: 'private', solo: false, listed: false, memberIds: [GM, ...members], createdAt: 'x', updatedAt: 'x' } as GameRecord)
    for (const m of [GM, ...members]) pointers.set(`${m}/${id}`, GM)
  }
  addGame(G1, [ANA, BEN])
  chosen.set(`${ANA}/${G1}`, ANA_HERO)
  chosen.set(`${BEN}/${G1}`, BEN_HERO)
  const gameStore = {
    getForMember: async (u: string, id: string) => (pointers.has(`${u}/${id}`) ? games.get(id) ?? null : null),
    heroesOf: async (gameId: string, memberIds: string[]) =>
      Object.fromEntries(memberIds.filter(m => chosen.has(`${m}/${gameId}`)).map(m => [m, chosen.get(`${m}/${gameId}`)!])),
    setHero: async (u: string, gameId: string, heroId: string | null) => { if (heroId) chosen.set(`${u}/${gameId}`, heroId) },
  } as unknown as GameStore

  const states = new Map<string, LiveState>() // `${gm}/${game}`
  const tickets: { memberId: string; gameId: string }[] = []
  let raceOnNextSave = false
  const liveStore: LiveStore = {
    get: async (gm, id) => structuredClone(states.get(`${gm}/${id}`) ?? null),
    save: async (gm, id, state) => {
      const had = states.get(`${gm}/${id}`)
      if (raceOnNextSave) { raceOnNextSave = false; states.set(`${gm}/${id}`, { ...state, rev: state.rev, dread: 42 }); return false }
      if ((had?.rev ?? 0) !== state.rev - 1) return false
      states.set(`${gm}/${id}`, structuredClone(state))
      return true
    },
    issueTicket: async (memberId, gameId) => { tickets.push({ memberId, gameId }); return 'f'.repeat(32) },
  }
  const nudges: { gameId: string; memberIds: string[]; message: LiveNudge }[] = []

  const deps: Deps = {
    store, profiles: profileStore, games: gameStore, presence: { beat: async () => {}, presenceOf: async () => ({}) },
    adventures: {} as never, maps: {} as never, friends: {} as never, chat: {} as never, portraits: {} as never,
    live: { store: liveStore, nudge: async (gameId, memberIds, message) => { nudges.push({ gameId, memberIds, message }) }, socketUrl },
    allowedOrigins: [ORIGIN],
    verifyToken: async t => (t.startsWith('token-') ? t.slice(6) : null),
  }
  const call = async (method: string, path: string, who: string, body?: unknown) => {
    const res = await handle(new Request(`https://api.test${path}`, {
      method, headers: { Origin: ORIGIN, Authorization: `Bearer token-${who}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }), deps)
    const text = await res.text()
    return { status: res.status, text, body: text ? JSON.parse(text) : null }
  }
  return {
    call, states, tickets, nudges, heroes, pointers, chosen, addGame,
    heroSaves: () => heroSaves, race: () => { raceOnNextSave = true },
    deps,
  }
}

const anaMax = maximaOf(hero(ANA, ANA_HERO, 'Ash'))

describe('GET /games/:id/live', () => {
  it('shows each hero at the table starting from its sheet at maximum, and Dread at the number of players', async () => {
    const w = world()
    const r = await w.call('GET', `/games/${G1}/live`, ANA)
    expect(r.status).toBe(200)
    expect(r.body.rev).toBe(0)
    expect(r.body.dread).toBe(2 * core.dread.startPerPlayer)
    expect(r.body.canSetDread).toBe(false)
    const ash = r.body.heroes.find((h: { heroId: string }) => h.heroId === ANA_HERO)
    expect(ash).toMatchObject({ canEdit: true, max: { grit: anaMax.grit, chipCap: anaMax.chipCap }, state: { grit: anaMax.grit, ember: anaMax.ember, down: false } })
    expect(r.body.heroes.find((h: { heroId: string }) => h.heroId === BEN_HERO).canEdit).toBe(false)
    expect(w.states.size).toBe(0) // reading writes nothing
  })

  it('lets the GM edit every hero and set Dread', async () => {
    const r = await world().call('GET', `/games/${G1}/live`, GM)
    expect(r.body.canSetDread).toBe(true)
    expect(r.body.heroes.every((h: { canEdit: boolean }) => h.canEdit)).toBe(true)
  })

  it('lists the heroes in the Game’s member order, however the pointers come back', async () => {
    const w = world()
    // BatchGetItem returns items in no particular order: hand them back reversed.
    const heroesOf = w.deps.games.heroesOf.bind(w.deps.games)
    w.deps.games.heroesOf = async (gameId, memberIds) => Object.fromEntries(Object.entries(await heroesOf(gameId, memberIds)).reverse())
    for (const who of [GM, ANA, BEN]) {
      const r = await w.call('GET', `/games/${G1}/live`, who)
      expect(r.body.heroes.map((h: { heroId: string }) => h.heroId)).toEqual([ANA_HERO, BEN_HERO])
    }
  })

  it('holds a value to a new maximum when the owner changes the sheet mid-Game', async () => {
    const w = world()
    w.heroes.set(`${ANA}/${ANA_HERO}`, hero(ANA, ANA_HERO, 'Ash', 3))
    const high = maximaOf(hero(ANA, ANA_HERO, 'Ash', 3)).grit!
    expect((await w.call('POST', `/games/${G1}/live`, ANA, { rev: 0, hero: { id: ANA_HERO, set: { grit: high } } })).status).toBe(200)
    w.heroes.set(`${ANA}/${ANA_HERO}`, hero(ANA, ANA_HERO, 'Ash', 1))
    const r = await w.call('GET', `/games/${G1}/live`, ANA)
    expect(r.body.heroes.find((h: { heroId: string }) => h.heroId === ANA_HERO).state.grit).toBe(anaMax.grit)
  })
})

describe('POST /games/:id/live: who may change what (decision 2026-12-06)', () => {
  it('#1 a member setting another member’s hero gets 403, and nothing changes', async () => {
    const w = world()
    const r = await w.call('POST', `/games/${G1}/live`, BEN, { rev: 0, hero: { id: ANA_HERO, set: { grit: 1 } } })
    expect(r.status).toBe(403)
    expect(w.states.size).toBe(0)
    expect(w.nudges).toHaveLength(0)
  })

  it('#2 someone who isn’t a member gets 404 for every live route, the same as a Game that doesn’t exist', async () => {
    const w = world()
    for (const [m, p, b] of [
      ['GET', `/games/${G1}/live`, undefined],
      ['POST', `/games/${G1}/live`, { rev: 0, dread: 1 }],
      ['POST', `/games/${G1}/live/ticket`, undefined],
      ['GET', `/games/${G2}/live`, undefined],
    ] as const) {
      const r = await w.call(m, p, EVE, b)
      expect(r.status).toBe(404)
      expect(r.body.error).toBe('Game not found')
    }
    expect(w.tickets).toHaveLength(0)
  })

  it('#3 a removed member, whose pointer is gone, gets 404 even for their own former hero', async () => {
    const w = world()
    w.pointers.delete(`${ANA}/${G1}`)
    expect((await w.call('POST', `/games/${G1}/live`, ANA, { rev: 0, hero: { id: ANA_HERO, set: { grit: 1 } } })).status).toBe(404)
  })

  it('#4 only the GM sets Dread: a player gets 403', async () => {
    const w = world()
    expect((await w.call('POST', `/games/${G1}/live`, ANA, { rev: 0, dread: 9 })).status).toBe(403)
    const ok = await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, dread: 9 })
    expect(ok.status).toBe(200)
    expect(ok.body).toMatchObject({ rev: 1, dread: 9 })
  })

  it('#5 an owner id, a sub or a GM flag in the body is ignored', async () => {
    const w = world()
    expect((await w.call('POST', `/games/${G1}/live`, BEN, { rev: 0, dread: 3, ownerId: GM, sub: GM, gm: true })).status).toBe(403)
    expect((await w.call('POST', `/games/${G1}/live`, BEN, { rev: 0, ownerId: ANA, hero: { id: ANA_HERO, set: { grit: 1 } } })).status).toBe(403)
  })

  it('#6 a request naming a result rather than a value is refused with 400', async () => {
    const w = world()
    expect((await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, hero: { id: ANA_HERO, set: { damage: 5 } } })).status).toBe(400)
    expect((await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, action: 'deal 5 to Ash' })).status).toBe(400)
  })

  it('#7 the owner sets their own hero and the GM sets any, each recorded with who made it', async () => {
    const w = world()
    const own = await w.call('POST', `/games/${G1}/live`, ANA, { rev: 0, hero: { id: ANA_HERO, set: { grit: 2, chips: { white: 2, red: 1 } } } })
    expect(own.status).toBe(200)
    expect(own.body.rev).toBe(1)
    expect(own.body.heroes.find((h: { heroId: string }) => h.heroId === ANA_HERO).state).toMatchObject({ grit: 2, chips: { white: 2, red: 1, blue: 0, mythic: 0 } })
    expect(own.body.lastChange).toMatchObject({ playerId: 'EMBER-001A1', what: 'Ash: grit, chips changed' })
    const gm = await w.call('POST', `/games/${G1}/live`, GM, { rev: 1, hero: { id: BEN_HERO, set: { down: true } } })
    expect(gm.status).toBe(200)
    expect(gm.body.lastChange.playerId).toBe('EMBER-000A1')
    expect(w.states.get(`${GM}/${G1}`)!.heroes[ANA_HERO].grit).toBe(2) // Ana's change is kept
  })

  it('#8 the same hero in two Games has two states, and the hero record is never written', async () => {
    const w = world()
    w.addGame(G2, [ANA])
    w.chosen.set(`${ANA}/${G2}`, ANA_HERO)
    await w.call('POST', `/games/${G1}/live`, ANA, { rev: 0, hero: { id: ANA_HERO, set: { grit: 1 } } })
    const other = await w.call('GET', `/games/${G2}/live`, ANA)
    expect(other.body.heroes[0].state.grit).toBe(anaMax.grit)
    expect(w.heroSaves()).toBe(0)
    expect(w.heroes.get(`${ANA}/${ANA_HERO}`)!.grit).toBe(hero(ANA, ANA_HERO, 'Ash').grit)
  })

  it('#9 a change sent from an older number gets 409 with the fresh state, and nothing is written', async () => {
    const w = world()
    await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, dread: 5 })
    const stale = await w.call('POST', `/games/${G1}/live`, ANA, { rev: 0, hero: { id: ANA_HERO, set: { grit: 1 } } })
    expect(stale.status).toBe(409)
    expect(stale.body.live).toMatchObject({ rev: 1, dread: 5 })
    expect(w.states.get(`${GM}/${G1}`)!.heroes[ANA_HERO].grit).toBe(anaMax.grit)
  })

  it('#9 a change that loses a race between its read and its write also gets 409', async () => {
    const w = world()
    w.race()
    const r = await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, dread: 5 })
    expect(r.status).toBe(409)
    expect(r.body.live.dread).toBe(42)
    expect(w.nudges).toHaveLength(0)
  })

  it('#12 no response from these routes carries a Cognito id', async () => {
    const w = world()
    const texts = [
      (await w.call('GET', `/games/${G1}/live`, GM)).text,
      (await w.call('POST', `/games/${G1}/live`, ANA, { rev: 0, hero: { id: ANA_HERO, set: { grit: 1 } } })).text,
      (await w.call('POST', `/games/${G1}/live`, BEN, { rev: 0, dread: 1 })).text,
      (await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, dread: 1 })).text,
      (await w.call('POST', `/games/${G1}/live/ticket`, BEN)).text,
    ]
    for (const t of texts) for (const sub of [GM, ANA, BEN]) expect(t).not.toContain(sub)
  })
})

describe('a copied hero id', () => {
  it('refuses picking a hero whose id another member already brought', async () => {
    const w = world()
    w.heroes.set(`${BEN}/${ANA_HERO}`, hero(BEN, ANA_HERO, 'Copy'))
    const r = await w.call('PUT', `/games/${G1}/hero`, BEN, { heroId: ANA_HERO })
    expect(r.status).toBe(409)
    expect(w.chosen.get(`${BEN}/${G1}`)).toBe(BEN_HERO)
  })

  it('leaves a hero id two members hold out for both, so neither reaches the other’s state', async () => {
    const w = world()
    w.heroes.set(`${BEN}/${ANA_HERO}`, hero(BEN, ANA_HERO, 'Copy'))
    w.chosen.set(`${BEN}/${G1}`, ANA_HERO) // a pointer written before the check
    const view = await w.call('GET', `/games/${G1}/live`, BEN)
    expect(view.body.heroes).toEqual([])
    expect((await w.call('POST', `/games/${G1}/live`, BEN, { rev: 0, hero: { id: ANA_HERO, set: { grit: 1 } } })).status).toBe(404)
  })
})

describe('POST /games/:id/live: limits', () => {
  it('refuses a hero who isn’t at the table, Grit above the maximum and chips above the cap', async () => {
    const w = world()
    const other = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
    expect((await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, hero: { id: other, set: { grit: 1 } } })).status).toBe(404)
    expect((await w.call('POST', `/games/${G1}/live`, ANA, { rev: 0, hero: { id: ANA_HERO, set: { grit: anaMax.grit! + 1 } } })).status).toBe(400)
    expect((await w.call('POST', `/games/${G1}/live`, ANA, { rev: 0, hero: { id: ANA_HERO, set: { chips: { white: anaMax.chipCap + 1 } } } })).status).toBe(400)
  })

  it('allows only as many Mythic chips across the table as exist', async () => {
    const w = world()
    const total = core.chips.mythicTotal
    expect((await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, hero: { id: ANA_HERO, set: { chips: { mythic: total } } } })).status).toBe(200)
    const r = await w.call('POST', `/games/${G1}/live`, GM, { rev: 1, hero: { id: BEN_HERO, set: { chips: { mythic: 1 } } } })
    expect(r.status).toBe(400)
    expect(r.body.error).toMatch(/Mythic/)
  })
})

describe('nudges and tickets', () => {
  it('nudges every member after a change with only the new number, never the state', async () => {
    const w = world()
    await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, dread: 4 })
    expect(w.nudges).toEqual([{ gameId: G1, memberIds: [GM, ANA, BEN], message: { type: 'changed', rev: 1 } }])
  })

  it('nudges the table to reload the Game when a member picks a hero', async () => {
    const w = world()
    await w.call('PUT', `/games/${G1}/hero`, ANA, { heroId: ANA_HERO })
    expect(w.nudges.at(-1)).toEqual({ gameId: G1, memberIds: [GM, ANA, BEN], message: { type: 'roster' } })
  })

  it('keeps the change when a nudge fails', async () => {
    const w = world()
    w.deps.live!.nudge = async () => { throw new Error('socket API down') }
    const error = console.error
    console.error = () => {}
    try {
      expect((await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, dread: 4 })).status).toBe(200)
    } finally {
      console.error = error
    }
    expect(w.states.get(`${GM}/${G1}`)!.dread).toBe(4)
  })

  it('gives a member a ticket for their own Game, with the socket address', async () => {
    const w = world()
    const r = await w.call('POST', `/games/${G1}/live/ticket`, ANA)
    expect(r.status).toBe(200)
    expect(r.body).toEqual({ ticket: 'f'.repeat(32), url: SOCKET, expiresIn: 30 })
    expect(w.tickets).toEqual([{ memberId: ANA, gameId: G1 }])
    expect((await w.call('GET', `/games/${G1}/live/ticket`, ANA)).status).toBe(405)
  })

  it('answers 503 for a ticket where there is no socket, so the page falls back to re-reading', async () => {
    const r = await world({ socketUrl: null }).call('POST', `/games/${G1}/live/ticket`, ANA)
    expect(r.status).toBe(503)
  })

  it('answers 503 for every live route when the live table is not wired up', async () => {
    const w = world()
    delete w.deps.live
    expect((await w.call('GET', `/games/${G1}/live`, ANA)).status).toBe(503)
  })

  it('refuses any other path under live', async () => {
    expect((await world().call('GET', `/games/${G1}/live/other`, ANA)).status).toBe(404)
  })
})
