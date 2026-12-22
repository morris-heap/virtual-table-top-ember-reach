// The live table's routes (VTTER-87, ADR 0017). The numbered tests are the API tests the 2026-12-06 character live state
// decision lists; #10 and #11 (the write-back) are tested with the end route (VTTER-229).
import tokens from '../../data/gamesets/emberreach/tokens.json'
import { describe, expect, it } from 'vitest'
import core from '../../data/core.json'
import creation from '../../data/creation.json'
import type { GameRecord } from '../src/game.ts'
import { handle, type CharacterStore, type Deps, type GameStore, type LiveStore, type LogStore, type ProfileStore } from '../src/handler.ts'
import { maximaOf, type LiveNudge, type LiveState } from '../src/live.ts'
import type { LogRecord } from '../src/table-log.ts'
import type { ProfileRecord } from '../src/profile.ts'
import { parseSheet, type CharacterRecord } from '../src/sheet.ts'
import type { WriteBackPatch } from '../src/write-back.ts'

const ORIGIN = 'https://emberreach.morris-heap.com'
// Cognito-style ids, so a test can assert none of them ever appears in a response.
const GM = 'sub-gm-0001'
const ANA = 'sub-ana-0002'
const BEN = 'sub-ben-0003'
const EVE = 'sub-eve-0004' // never a member
const G1 = '11111111-1111-4111-8111-111111111111'
const G2 = '22222222-2222-4222-8222-222222222222'
const ANA_CHARACTER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const BEN_CHARACTER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const SOCKET = 'wss://live.example/live'
/** The GM's chips. */
const pile = (white = 0, red = 0, blue = 0) => ({ white, red, blue })

function character(ownerId: string, id: string, name: string, level = 1): CharacterRecord {
  const sheet = parseSheet({ name, level, calling: 'Anchor', ancestry: 'Human', attributes: { might: 2, grace: 0, wits: 0, lore: 0, spirit: 1, presence: 0 } })
  return { ...sheet, id, ownerId, createdAt: 'x', updatedAt: 'x' }
}

function world({ socketUrl = SOCKET as string | null } = {}) {
  const characters = new Map<string, CharacterRecord>([
    [`${ANA}/${ANA_CHARACTER}`, character(ANA, ANA_CHARACTER, 'Ash')],
    [`${BEN}/${BEN_CHARACTER}`, character(BEN, BEN_CHARACTER, 'Bryn')],
  ])
  let characterSaves = 0
  // The write-back (VTTER-229), like DynamoCharacterStore.writeBack: once per key, applied to the record as it is now.
  const marks = new Map<string, string[]>()
  const writeBacks: { ownerId: string; characterId: string; key: string }[] = []
  const store = {
    ping: async () => {}, list: async () => [], delete: async () => false,
    get: async (o: string, id: string) => characters.get(`${o}/${id}`) ?? null,
    save: async () => { characterSaves++; throw new Error('the live table never writes a character record') },
    writeBack: async (o: string, id: string, key: string, apply: (h: CharacterRecord) => WriteBackPatch) => {
      const rec = characters.get(`${o}/${id}`)
      if (!rec) return 'missing'
      const had = marks.get(`${o}/${id}`) ?? []
      if (had.includes(key)) return 'already'
      const p = apply(structuredClone(rec))
      const next = { ...rec, ...p.set, lastWriteBack: p.lastWriteBack } as Record<string, unknown>
      for (const f of p.remove) delete next[f]
      characters.set(`${o}/${id}`, next as unknown as CharacterRecord)
      marks.set(`${o}/${id}`, [...had, key])
      writeBacks.push({ ownerId: o, characterId: id, key })
      return 'written'
    },
  } as unknown as CharacterStore

  const profiles: Record<string, ProfileRecord> = Object.fromEntries([GM, ANA, BEN, EVE].map((id, i) => [
    id, { displayName: id.split('-')[1], gameMaster: id === GM, playerId: `EMBER-${'ABCD'[i]}AAA2`, createdAt: 'x', updatedAt: 'x' },
  ]))
  const profileStore = {
    getOrCreate: async (o: string) => profiles[o], peek: async (o: string) => profiles[o] ?? null,
    ownerOfPlayer: async (playerId: string) => Object.entries(profiles).find(([, p]) => p.playerId === playerId)?.[0] ?? null,
  } as unknown as ProfileStore

  const games = new Map<string, GameRecord>()
  const pointers = new Map<string, string>() // `${member}/${game}` → gm
  const chosen = new Map<string, string>() // `${member}/${game}` → characterId
  const addGame = (id: string, members: string[]) => {
    games.set(id, { id, ownerId: GM, name: id, adventure: { source: 'builtin', id: 'pocketwarden' }, visibility: 'private', solo: false, listed: false, memberIds: [GM, ...members], createdAt: 'x', updatedAt: 'x' } as GameRecord)
    for (const m of [GM, ...members]) pointers.set(`${m}/${id}`, GM)
  }
  addGame(G1, [ANA, BEN])
  chosen.set(`${ANA}/${G1}`, ANA_CHARACTER)
  chosen.set(`${BEN}/${G1}`, BEN_CHARACTER)
  const gameStore = {
    getForMember: async (u: string, id: string) => (pointers.has(`${u}/${id}`) ? games.get(id) ?? null : null),
    charactersOf: async (gameId: string, memberIds: string[]) =>
      Object.fromEntries(memberIds.filter(m => chosen.has(`${m}/${gameId}`)).map(m => [m, chosen.get(`${m}/${gameId}`)!])),
    setCharacter: async (u: string, gameId: string, characterId: string | null) => { if (characterId) chosen.set(`${u}/${gameId}`, characterId); else chosen.delete(`${u}/${gameId}`) },
    removeMember: async (_gm: string, gameId: string, u: string) => {
      pointers.delete(`${u}/${gameId}`)
      chosen.delete(`${u}/${gameId}`)
      const g = games.get(gameId)!
      games.set(gameId, { ...g, memberIds: g.memberIds.filter(m => m !== u) })
    },
  } as unknown as GameStore

  const states = new Map<string, LiveState>() // `${gm}/${game}`
  const tickets: { memberId: string; gameId: string }[] = []
  let raceOnNextSave = false
  const liveStore: LiveStore = {
    get: async (gm, id) => structuredClone(states.get(`${gm}/${id}`) ?? null),
    save: async (gm, id, state) => {
      const had = states.get(`${gm}/${id}`)
      if (raceOnNextSave) { raceOnNextSave = false; states.set(`${gm}/${id}`, { ...state, rev: state.rev, table: { dread: pile(0, 0, 3) } }); return false }
      if ((had?.rev ?? 0) !== state.rev - 1) return false
      states.set(`${gm}/${id}`, structuredClone(state))
      return true
    },
    issueTicket: async (memberId, gameId) => { tickets.push({ memberId, gameId }); return 'f'.repeat(32) },
  }
  const nudges: { gameId: string; memberIds: string[]; message: LiveNudge }[] = []

  // The table log (VTTER-88), kept like DynamoLogStore: by GM and Game, ids that sort by time.
  const logged = new Map<string, LogRecord[]>()
  let logSeq = 0
  let logFull = false
  let logBroken = false
  let logPage = 50
  const entries = (gm: string, id: string) => logged.get(`${gm}/${id}`) ?? []
  const append = async (gm: string, id: string, type: LogRecord['type'], from: string, author: string, text: string, gmOnly = false) => {
    if (logBroken) throw new Error('the log is down')
    const at = new Date(Date.UTC(2026, 11, 19, 12, 0, logSeq++)).toISOString()
    const record = { id: `${at}#abcdef01`, type, from, author, text, createdAt: at, hidden: false, ...(gmOnly ? { gmOnly: true as const } : {}) }
    logged.set(`${gm}/${id}`, [...entries(gm, id), record])
    return record
  }
  const logStore: LogStore = {
    list: async (gm, id, before) => {
      const all = entries(gm, id).filter(e => !before || e.id < before)
      return { entries: all.slice(-logPage), hasMore: all.length > logPage }
    },
    send: async (gm, id, from, author, text) => (logFull ? null : append(gm, id, 'message', from, author, text)),
    add: append,
    setHidden: async (gm, id, entryId, hidden) => {
      const found = entries(gm, id).find(e => e.id === entryId && e.type === 'message')
      if (!found) return null
      found.hidden = hidden
      return found
    },
  }

  const deps: Deps = {
    store, profiles: profileStore, games: gameStore, presence: { beat: async () => {}, presenceOf: async () => ({}) },
    adventures: {} as never, maps: {} as never, friends: {} as never, chat: {} as never, portraits: {} as never,
    live: { store: liveStore, nudge: async (gameId, memberIds, message) => { nudges.push({ gameId, memberIds, message }) }, socketUrl },
    log: logStore,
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
    call, games, states, tickets, nudges, characters, pointers, chosen, addGame, writeBacks, profiles,
    characterSaves: () => characterSaves, race: () => { raceOnNextSave = true },
    logLines: (id = G1) => entries(GM, id).map(e => e.text),
    pageLog: (size: number) => { logPage = size }, fillLog: () => { logFull = true }, breakLog: () => { logBroken = true },
    deps,
  }
}

const anaMax = maximaOf(character(ANA, ANA_CHARACTER, 'Ash'))

describe('GET /games/:id/live', () => {
  it('shows each character at the table starting from its sheet at maximum, and no Dread before the first session', async () => {
    const w = world()
    const r = await w.call('GET', `/games/${G1}/live`, ANA)
    expect(r.status).toBe(200)
    expect(r.body.rev).toBe(0)
    expect(r.body.table.dread).toEqual(pile())
    expect(r.body.canSetTable).toBe(false)
    const ash = r.body.characters.find((h: { characterId: string }) => h.characterId === ANA_CHARACTER)
    expect(ash).toMatchObject({ canEdit: true, max: { grit: anaMax.grit, chips: anaMax.chips }, state: { grit: anaMax.grit, ember: anaMax.ember, down: false } })
    expect(r.body.characters.find((h: { characterId: string }) => h.characterId === BEN_CHARACTER).canEdit).toBe(false)
    expect(w.states.size).toBe(0) // reading writes nothing
  })

  it('lets the GM edit every character and set Dread', async () => {
    const r = await world().call('GET', `/games/${G1}/live`, GM)
    expect(r.body.canSetTable).toBe(true)
    expect(r.body.characters.every((h: { canEdit: boolean }) => h.canEdit)).toBe(true)
  })

  it('lists the characters in the Game’s member order, however the pointers come back', async () => {
    const w = world()
    // BatchGetItem returns items in no particular order: hand them back reversed.
    const charactersOf = w.deps.games.charactersOf.bind(w.deps.games)
    w.deps.games.charactersOf = async (gameId, memberIds) => Object.fromEntries(Object.entries(await charactersOf(gameId, memberIds)).reverse())
    for (const who of [GM, ANA, BEN]) {
      const r = await w.call('GET', `/games/${G1}/live`, who)
      expect(r.body.characters.map((h: { characterId: string }) => h.characterId)).toEqual([ANA_CHARACTER, BEN_CHARACTER])
    }
  })

  it('holds a value to a new maximum when the owner changes the sheet mid-Game', async () => {
    const w = world()
    w.characters.set(`${ANA}/${ANA_CHARACTER}`, character(ANA, ANA_CHARACTER, 'Ash', 3))
    const high = maximaOf(character(ANA, ANA_CHARACTER, 'Ash', 3)).grit!
    expect((await w.call('POST', `/games/${G1}/live`, ANA, { rev: 0, character: { id: ANA_CHARACTER, set: { grit: high } } })).status).toBe(200)
    w.characters.set(`${ANA}/${ANA_CHARACTER}`, character(ANA, ANA_CHARACTER, 'Ash', 1))
    const r = await w.call('GET', `/games/${G1}/live`, ANA)
    expect(r.body.characters.find((h: { characterId: string }) => h.characterId === ANA_CHARACTER).state.grit).toBe(anaMax.grit)
  })
})

describe('POST /games/:id/live: who may change what (decision 2026-12-06)', () => {
  it('#1 a member setting another member’s character gets 403, and nothing changes', async () => {
    const w = world()
    const r = await w.call('POST', `/games/${G1}/live`, BEN, { rev: 0, character: { id: ANA_CHARACTER, set: { grit: 1 } } })
    expect(r.status).toBe(403)
    expect(w.states.size).toBe(0)
    expect(w.nudges).toHaveLength(0)
  })

  it('#2 someone who isn’t a member gets 404 for every live route, the same as a Game that doesn’t exist', async () => {
    const w = world()
    for (const [m, p, b] of [
      ['GET', `/games/${G1}/live`, undefined],
      ['POST', `/games/${G1}/live`, { rev: 0, table: { dread: pile(1) } }],
      ['POST', `/games/${G1}/live/ticket`, undefined],
      ['GET', `/games/${G2}/live`, undefined],
    ] as const) {
      const r = await w.call(m, p, EVE, b)
      expect(r.status).toBe(404)
      expect(r.body.error).toBe('Game not found')
    }
    expect(w.tickets).toHaveLength(0)
  })

  it('#3 a removed member, whose pointer is gone, gets 404 even for their own former character', async () => {
    const w = world()
    w.pointers.delete(`${ANA}/${G1}`)
    expect((await w.call('POST', `/games/${G1}/live`, ANA, { rev: 0, character: { id: ANA_CHARACTER, set: { grit: 1 } } })).status).toBe(404)
  })

  it('#4 only the GM sets Dread: a player gets 403', async () => {
    const w = world()
    expect((await w.call('POST', `/games/${G1}/live`, ANA, { rev: 0, table: { dread: pile(9) } })).status).toBe(403)
    const ok = await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, table: { dread: pile(9) } })
    expect(ok.status).toBe(200)
    expect(ok.body).toMatchObject({ rev: 1, table: { dread: pile(9) } })
  })

  it('#5 an owner id, a sub or a GM flag in the body is ignored', async () => {
    const w = world()
    expect((await w.call('POST', `/games/${G1}/live`, BEN, { rev: 0, table: { dread: pile(3) }, ownerId: GM, sub: GM, gm: true })).status).toBe(403)
    expect((await w.call('POST', `/games/${G1}/live`, BEN, { rev: 0, ownerId: ANA, character: { id: ANA_CHARACTER, set: { grit: 1 } } })).status).toBe(403)
  })

  it('#6 a request naming a result rather than a value is refused with 400', async () => {
    const w = world()
    expect((await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, character: { id: ANA_CHARACTER, set: { damage: 5 } } })).status).toBe(400)
    expect((await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, action: 'deal 5 to Ash' })).status).toBe(400)
  })

  it('#7 the owner sets their own character and the GM sets any, each recorded with who made it', async () => {
    const w = world()
    const own = await w.call('POST', `/games/${G1}/live`, ANA, { rev: 0, character: { id: ANA_CHARACTER, set: { grit: 2, chips: { white: 2, red: 1 } } } })
    expect(own.status).toBe(200)
    expect(own.body.rev).toBe(1)
    expect(own.body.characters.find((h: { characterId: string }) => h.characterId === ANA_CHARACTER).state).toMatchObject({ grit: 2, chips: { white: 2, red: 1, blue: 0, mythic: 0 } })
    expect(own.body.lastChange).toMatchObject({ playerId: 'EMBER-BAAA2', what: 'Ash: Grit, Chips changed' })
    const gm = await w.call('POST', `/games/${G1}/live`, GM, { rev: 1, character: { id: BEN_CHARACTER, set: { down: true } } })
    expect(gm.status).toBe(200)
    expect(gm.body.lastChange.playerId).toBe('EMBER-AAAA2')
    expect(w.states.get(`${GM}/${G1}`)!.characters[ANA_CHARACTER].values.grit).toBe(2) // Ana's change is kept
  })

  it('#8 the same character in two Games has two states, and the character record is never written', async () => {
    const w = world()
    w.addGame(G2, [ANA])
    w.chosen.set(`${ANA}/${G2}`, ANA_CHARACTER)
    await w.call('POST', `/games/${G1}/live`, ANA, { rev: 0, character: { id: ANA_CHARACTER, set: { grit: 1 } } })
    const other = await w.call('GET', `/games/${G2}/live`, ANA)
    expect(other.body.characters[0].state.grit).toBe(anaMax.grit)
    expect(w.characterSaves()).toBe(0)
    expect(w.characters.get(`${ANA}/${ANA_CHARACTER}`)!.grit).toBe(character(ANA, ANA_CHARACTER, 'Ash').grit)
  })

  it('#9 a change sent from an older number gets 409 with the fresh state, and nothing is written', async () => {
    const w = world()
    await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, table: { dread: pile(5) } })
    const stale = await w.call('POST', `/games/${G1}/live`, ANA, { rev: 0, character: { id: ANA_CHARACTER, set: { grit: 1 } } })
    expect(stale.status).toBe(409)
    expect(stale.body.live).toMatchObject({ rev: 1, table: { dread: pile(5) } })
    expect(w.states.get(`${GM}/${G1}`)!.characters[ANA_CHARACTER].values.grit).toBe(anaMax.grit)
  })

  it('#9 a change that loses a race between its read and its write also gets 409', async () => {
    const w = world()
    w.race()
    const r = await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, table: { dread: pile(5) } })
    expect(r.status).toBe(409)
    expect(r.body.live.table.dread).toEqual(pile(0, 0, 3))
    expect(w.nudges).toHaveLength(0)
  })

  it('#12 no response from these routes carries a Cognito id', async () => {
    const w = world()
    const texts = [
      (await w.call('GET', `/games/${G1}/live`, GM)).text,
      (await w.call('POST', `/games/${G1}/live`, ANA, { rev: 0, character: { id: ANA_CHARACTER, set: { grit: 1 } } })).text,
      (await w.call('POST', `/games/${G1}/live`, BEN, { rev: 0, table: { dread: pile(1) } })).text,
      (await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, table: { dread: pile(1) } })).text,
      (await w.call('POST', `/games/${G1}/live/ticket`, BEN)).text,
    ]
    for (const t of texts) for (const sub of [GM, ANA, BEN]) expect(t).not.toContain(sub)
  })
})

describe('a copied character id', () => {
  it('refuses picking a character whose id another member already brought', async () => {
    const w = world()
    w.characters.set(`${BEN}/${ANA_CHARACTER}`, character(BEN, ANA_CHARACTER, 'Copy'))
    const r = await w.call('PUT', `/games/${G1}/character`, BEN, { characterId: ANA_CHARACTER })
    expect(r.status).toBe(409)
    expect(w.chosen.get(`${BEN}/${G1}`)).toBe(BEN_CHARACTER)
  })

  it('leaves a character id two members hold out for both, so neither reaches the other’s state', async () => {
    const w = world()
    w.characters.set(`${BEN}/${ANA_CHARACTER}`, character(BEN, ANA_CHARACTER, 'Copy'))
    w.chosen.set(`${BEN}/${G1}`, ANA_CHARACTER) // a pointer written before the check
    const view = await w.call('GET', `/games/${G1}/live`, BEN)
    expect(view.body.characters).toEqual([])
    expect((await w.call('POST', `/games/${G1}/live`, BEN, { rev: 0, character: { id: ANA_CHARACTER, set: { grit: 1 } } })).status).toBe(404)
  })
})

describe('POST /games/:id/live: limits', () => {
  it('refuses a character who isn’t at the table, Grit above the maximum and chips above the cap', async () => {
    const w = world()
    const other = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
    expect((await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, character: { id: other, set: { grit: 1 } } })).status).toBe(404)
    expect((await w.call('POST', `/games/${G1}/live`, ANA, { rev: 0, character: { id: ANA_CHARACTER, set: { grit: anaMax.grit! + 1 } } })).status).toBe(400)
    expect((await w.call('POST', `/games/${G1}/live`, ANA, { rev: 0, character: { id: ANA_CHARACTER, set: { chips: { white: anaMax.chips! + 1 } } } })).status).toBe(400)
  })

  it('allows only as many Mythic chips across the table as exist', async () => {
    const w = world()
    const total = tokens.apart.tableTotal
    expect((await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, character: { id: ANA_CHARACTER, set: { chips: { mythic: total } } } })).status).toBe(200)
    const r = await w.call('POST', `/games/${G1}/live`, GM, { rev: 1, character: { id: BEN_CHARACTER, set: { chips: { mythic: 1 } } } })
    expect(r.status).toBe(400)
    expect(r.body.error).toMatch(/Mythic/)
  })
})

describe('nudges and tickets', () => {
  it('nudges every member after a change with only the new number, never the state', async () => {
    const w = world()
    await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, table: { dread: pile(4) } })
    expect(w.nudges).toEqual([{ gameId: G1, memberIds: [GM, ANA, BEN], message: { type: 'changed', rev: 1 } }])
  })

  it('nudges the table to reload the Game when a member picks a character', async () => {
    const w = world()
    await w.call('PUT', `/games/${G1}/character`, ANA, { characterId: ANA_CHARACTER })
    expect(w.nudges.at(-1)).toEqual({ gameId: G1, memberIds: [GM, ANA, BEN], message: { type: 'roster' } })
  })

  it('keeps the change when a nudge fails', async () => {
    const w = world()
    w.deps.live!.nudge = async () => { throw new Error('socket API down') }
    const error = console.error
    console.error = () => {}
    try {
      expect((await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, table: { dread: pile(4) } })).status).toBe(200)
    } finally {
      console.error = error
    }
    expect(w.states.get(`${GM}/${G1}`)!.table.dread).toEqual(pile(4))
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

describe('the rest of a character’s live state (VTTER-229)', () => {
  it('starts with no conditions, the Oath unspent, no Oathbreaks and in play', async () => {
    const r = await world().call('GET', `/games/${G1}/live`, ANA)
    expect(r.body.characters[0].state).toMatchObject({ conditions: [], oathSpent: false, oathbreaks: 0, leftPlay: null })
  })

  it('lets the owner set conditions, a spent Oath, Oathbreaks and leaving play, and another player can’t', async () => {
    const w = world()
    const set = { conditions: [core.conditions[0]], oathSpent: true, oathbreaks: core.oathbreaks.max, leftPlay: 'died' }
    expect((await w.call('POST', `/games/${G1}/live`, BEN, { rev: 0, character: { id: ANA_CHARACTER, set } })).status).toBe(403)
    const r = await w.call('POST', `/games/${G1}/live`, ANA, { rev: 0, character: { id: ANA_CHARACTER, set } })
    expect(r.status).toBe(200)
    expect(r.body.characters.find((h: { characterId: string }) => h.characterId === ANA_CHARACTER).state).toMatchObject(set)
  })

  it('never sends the member id or the starting values it keeps for the write-back', async () => {
    const w = world()
    await w.call('POST', `/games/${G1}/live`, ANA, { rev: 0, character: { id: ANA_CHARACTER, set: { grit: 1 } } })
    expect(w.states.get(`${GM}/${G1}`)!.characters[ANA_CHARACTER]).toMatchObject({ memberId: ANA, start: { wounds: [] } })
    for (const who of [GM, ANA, BEN]) {
      const r = await w.call('GET', `/games/${G1}/live`, who)
      for (const id of [GM, ANA, BEN]) expect(r.text).not.toContain(id)
      expect(r.text).not.toContain('"start"')
      expect(r.text).not.toContain('memberId')
    }
  })

  it('refuses a request that tries to set the member id or the starting values', async () => {
    const w = world()
    for (const set of [{ memberId: BEN }, { start: { wounds: [], supplyDie: 'd8' } }]) {
      expect((await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, character: { id: ANA_CHARACTER, set } })).status).toBe(400)
    }
  })
})

describe('POST /games/:id/live/end: the write-back (decision 2026-12-06, point 7)', () => {
  async function wounded(w: ReturnType<typeof world>) {
    // Ash takes a Might Wound and spends a Supply step; Bryn is lost to chaos.
    await w.call('POST', `/games/${G1}/live`, ANA, { rev: 0, character: { id: ANA_CHARACTER, set: { wounds: ['Might'], supplyDie: 'd6', grit: 0, conditions: ['prone'] } } })
    await w.call('POST', `/games/${G1}/live`, GM, { rev: 1, character: { id: BEN_CHARACTER, set: { leftPlay: 'lost-to-chaos' } } })
  }

  it('writes each character’s Wounds, Supply and leaving play to its record as changes, and starts the table fresh', async () => {
    const w = world()
    await wounded(w)
    const r = await w.call('POST', `/games/${G1}/live/end`, GM, { rev: 2 })
    expect(r.status).toBe(200)
    expect(r.body.characters).toEqual([
      { characterId: ANA_CHARACTER, name: 'Ash', changes: [{ property: 'wounds', gained: 1, lost: 0 }, { property: 'supplyDie', steps: 1 }, { property: 'chips', gained: 1, lost: 0 }] },
      { characterId: BEN_CHARACTER, name: 'Bryn', changes: [{ property: 'leftPlay', leftPlay: 'lost-to-chaos' }] },
    ])
    const ash = w.characters.get(`${ANA}/${ANA_CHARACTER}`)!
    expect(ash.wounds).toEqual(['Might'])
    expect(ash.supplyDie).toBe('d6')
    expect(ash.lastWriteBack).toMatchObject({ game: G1, changes: [{ property: 'wounds', gained: 1 }, { property: 'supplyDie', steps: 1 }, { property: 'chips', gained: 1 }] })
    expect(w.characters.get(`${BEN}/${BEN_CHARACTER}`)!.leftPlay).toMatchObject({ cause: 'lost-to-chaos' })
    // The table starts again from the sheets: Grit back to its maximum, conditions gone, the Wound carried on the sheet.
    expect(r.body.live.rev).toBe(3)
    expect(r.body.live.characters.find((h: { characterId: string }) => h.characterId === ANA_CHARACTER).state)
      .toMatchObject({ grit: anaMax.grit, conditions: [], wounds: ['Might'] })
    expect(w.nudges.map(n => n.message)).toContainEqual({ type: 'changed', rev: 3 })
    expect(w.characterSaves()).toBe(0)
  })

  it('applies the changes to the record as it is now, so a Wound from another Game stays (#8)', async () => {
    const w = world()
    await wounded(w)
    // Meanwhile, in another Game, Ash took a Wits Wound: it's on the record now.
    w.characters.set(`${ANA}/${ANA_CHARACTER}`, { ...w.characters.get(`${ANA}/${ANA_CHARACTER}`)!, wounds: ['Wits'] })
    await w.call('POST', `/games/${G1}/live/end`, GM, { rev: 2 })
    expect(w.characters.get(`${ANA}/${ANA_CHARACTER}`)!.wounds).toEqual(['Wits', 'Might'])
  })

  it('#10 a player who isn’t the GM gets 403, and nothing is written back', async () => {
    const w = world()
    await wounded(w)
    const r = await w.call('POST', `/games/${G1}/live/end`, ANA, { rev: 2 })
    expect(r.status).toBe(403)
    expect(w.writeBacks).toHaveLength(0)
    expect(w.states.get(`${GM}/${G1}`)!.rev).toBe(2)
  })

  it('someone who isn’t a member gets the same 404 as for a Game that doesn’t exist', async () => {
    const w = world()
    expect((await w.call('POST', `/games/${G1}/live/end`, EVE, { rev: 0 })).status).toBe(404)
    expect(w.writeBacks).toHaveLength(0)
  })

  it('#11 ending twice changes nothing the second time', async () => {
    const w = world()
    await wounded(w)
    await w.call('POST', `/games/${G1}/live/end`, GM, { rev: 2 })
    const after = structuredClone(w.characters.get(`${ANA}/${ANA_CHARACTER}`))
    const again = await w.call('POST', `/games/${G1}/live/end`, GM, { rev: 3 })
    expect(again.status).toBe(200)
    expect(again.body.characters).toEqual([])
    expect(w.writeBacks).toHaveLength(2)
    expect(w.characters.get(`${ANA}/${ANA_CHARACTER}`)).toEqual(after)
  })

  it('a write-back repeated for the same run (an end retried after the table reset was lost) changes nothing', async () => {
    const w = world()
    await wounded(w)
    const before = structuredClone(w.states.get(`${GM}/${G1}`)!)
    await w.call('POST', `/games/${G1}/live/end`, GM, { rev: 2 })
    const after = structuredClone(w.characters.get(`${ANA}/${ANA_CHARACTER}`))
    // As if the reset after the write-backs never landed: the same run, the same characters, ended again.
    w.states.set(`${GM}/${G1}`, { ...before, rev: 3 })
    const again = await w.call('POST', `/games/${G1}/live/end`, GM, { rev: 3 })
    expect(again.status).toBe(200)
    expect(again.body.characters).toEqual([])
    expect(w.writeBacks).toHaveLength(2)
    expect(w.characters.get(`${ANA}/${ANA_CHARACTER}`)).toEqual(after)
  })

  it('a lost race after the write-backs is a 409, and what was written stays written once', async () => {
    const w = world()
    await wounded(w)
    w.race()
    expect((await w.call('POST', `/games/${G1}/live/end`, GM, { rev: 2 })).status).toBe(409)
    expect(w.writeBacks).toHaveLength(2)
  })

  it('writes nothing for a character whose adventure changed nothing on the sheet', async () => {
    const w = world()
    await w.call('POST', `/games/${G1}/live`, ANA, { rev: 0, character: { id: ANA_CHARACTER, set: { grit: 1, conditions: ['prone'] } } })
    const r = await w.call('POST', `/games/${G1}/live/end`, GM, { rev: 1 })
    expect(r.body.characters).toEqual([])
    expect(w.writeBacks).toHaveLength(0)
  })

  it('#9 an end sent from an older number gets 409, and nothing is written', async () => {
    const w = world()
    await wounded(w)
    expect((await w.call('POST', `/games/${G1}/live/end`, GM, { rev: 1 })).status).toBe(409)
    expect(w.writeBacks).toHaveLength(0)
  })

  it('refuses an end with no change number', async () => {
    expect((await world().call('POST', `/games/${G1}/live/end`, GM, {})).status).toBe(400)
  })

  it('writes back a character swapped out mid-adventure too, from the member who brought it', async () => {
    const w = world()
    await wounded(w)
    w.chosen.delete(`${ANA}/${G1}`) // Ana withdrew Ash; the Game keeps Ash's state
    const r = await w.call('POST', `/games/${G1}/live/end`, GM, { rev: 2 })
    expect(r.body.characters.map((h: { characterId: string }) => h.characterId)).toContain(ANA_CHARACTER)
    expect(w.characters.get(`${ANA}/${ANA_CHARACTER}`)!.wounds).toEqual(['Might'])
  })

  it('skips a character deleted mid-Game: it takes its state with it', async () => {
    const w = world()
    await wounded(w)
    w.characters.delete(`${BEN}/${BEN_CHARACTER}`)
    const r = await w.call('POST', `/games/${G1}/live/end`, GM, { rev: 2 })
    expect(r.status).toBe(200)
    expect(r.body.characters.map((h: { characterId: string }) => h.characterId)).toEqual([ANA_CHARACTER])
  })

  it('#12 carries no Cognito id in the response', async () => {
    const w = world()
    await wounded(w)
    const r = await w.call('POST', `/games/${G1}/live/end`, GM, { rev: 2 })
    for (const id of [GM, ANA, BEN]) expect(r.text).not.toContain(id)
  })
})

describe('leaving or being removed writes the character back (decision 2026-12-06, point 7)', () => {
  it('writes back a player who leaves, and drops their character from the table', async () => {
    const w = world()
    await w.call('POST', `/games/${G1}/live`, ANA, { rev: 0, character: { id: ANA_CHARACTER, set: { wounds: ['Grace'] } } })
    const r = await w.call('DELETE', `/games/${G1}/members/${w.profiles[ANA].playerId}`, ANA)
    expect(r.status).toBe(204)
    expect(w.characters.get(`${ANA}/${ANA_CHARACTER}`)!.wounds).toEqual(['Grace'])
    expect(Object.keys(w.states.get(`${GM}/${G1}`)!.characters)).toEqual([BEN_CHARACTER])
    expect(w.writeBacks.map(x => x.characterId)).toEqual([ANA_CHARACTER])
  })

  it('writes back a player the GM removes, and nobody else', async () => {
    const w = world()
    await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, character: { id: BEN_CHARACTER, set: { supplyDie: 'd4' } } })
    await w.call('DELETE', `/games/${G1}/members/${w.profiles[BEN].playerId}`, GM)
    expect(w.characters.get(`${BEN}/${BEN_CHARACTER}`)!.supplyDie).toBe('d4')
    expect(w.writeBacks.map(x => x.characterId)).toEqual([BEN_CHARACTER])
  })

  it('writes nothing when nothing has happened at the table yet', async () => {
    const w = world()
    expect((await w.call('DELETE', `/games/${G1}/members/${w.profiles[ANA].playerId}`, ANA)).status).toBe(204)
    expect(w.writeBacks).toHaveLength(0)
  })
})

describe('POST /games/:id/live: tokens (VTTER-217)', () => {
  const stateOf = (body: { characters: { characterId: string; state: { chips: Record<string, number> } }[] }, id: string) =>
    body.characters.find(h => h.characterId === id)!.state.chips
  const post = (w: ReturnType<typeof world>, who: string, rev: number, tokens: object) => w.call('POST', `/games/${G1}/live`, who, { rev, tokens })

  it('draws for the whole table at a session start, by the GM only', async () => {
    const w = world()
    w.deps.live!.rng = () => 0
    expect((await post(w, ANA, 0, { action: 'session' })).status).toBe(403)
    const r = await post(w, GM, 0, { action: 'session' })
    expect(r.status).toBe(200)
    expect(stateOf(r.body, ANA_CHARACTER).white).toBe(tokens.sessionDraw)
    expect(r.body.tokens.bag.white).toBe(tokens.bag.white - 2 * tokens.sessionDraw - 1)
    // Two characters: the GM draws one chip, which everyone sees (VTTER-281).
    expect(r.body.table.dread).toEqual(pile(1))
    expect((await w.call('GET', `/games/${G1}/live`, ANA)).body.table.dread).toEqual(pile(1))
    for (const id of [GM, ANA, BEN]) expect(r.text).not.toContain(id)
  })

  it('keeps what the pot holds through a change that has nothing to do with it', async () => {
    const w = world()
    const chips = { white: 1, red: 0, blue: 0, mythic: 1 }
    await w.call('POST', `/games/${G1}/live`, ANA, { rev: 0, character: { id: ANA_CHARACTER, set: { chips } } })
    await w.call('POST', `/games/${G1}/live`, ANA, { rev: 1, tokens: { action: 'bet', characterId: ANA_CHARACTER, colour: 'white', result: 'lost' } })
    const lost = await w.call('POST', `/games/${G1}/live`, ANA, { rev: 2, tokens: { action: 'bet', characterId: ANA_CHARACTER, colour: 'mythic', result: 'lost' } })
    const later = await w.call('POST', `/games/${G1}/live`, ANA, { rev: 3, character: { id: ANA_CHARACTER, set: { grit: 1 } } })
    expect(later.status).toBe(200)
    expect(later.body.tokens).toEqual(lost.body.tokens)
    expect(later.body.tokens.apart).toBe(1)
  })

  it('lets a player bet their own and not another’s, and shows the pot by colour', async () => {
    const w = world()
    w.deps.live!.rng = () => 0
    await post(w, GM, 0, { action: 'session' })
    expect((await post(w, BEN, 1, { action: 'bet', characterId: ANA_CHARACTER, colour: 'white', result: 'lost' })).status).toBe(403)
    const r = await post(w, ANA, 1, { action: 'bet', characterId: ANA_CHARACTER, colour: 'white', result: 'lost' })
    expect(r.status).toBe(200)
    expect(r.body.table.dread).toEqual(pile(2))
    expect(r.body.lastChange.what).toBe('Ash: Bet (white) lost to Dread')
  })

  it('keeps every move of the GM’s chips from a player, who still sees them (VTTER-281)', async () => {
    const w = world()
    await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, table: { dread: pile(2, 1) } })
    for (const action of [
      { action: 'award' }, { action: 'award', characterId: ANA_CHARACTER }, { action: 'potGain', colour: 'white' },
      { action: 'potSpend', id: tokens.potRules.spend.items[0]!.id }, { action: 'crewAllIn', characterId: ANA_CHARACTER, result: 'won' },
      { action: 'gamble', colour: 'white', result: 'missed', characterId: ANA_CHARACTER }, { action: 'loot' }, { action: 'session' },
    ]) expect((await post(w, ANA, 1, action)).status, action.action).toBe(403)
    expect((await w.call('POST', `/games/${G1}/live`, ANA, { rev: 1, table: { dread: pile() } })).status).toBe(403)
    const seen = await w.call('GET', `/games/${G1}/live`, ANA)
    expect(seen.body).toMatchObject({ rev: 1, canSetTable: false, table: { dread: pile(2, 1) } })
  })

  it('awards, spends and gains by the GM, and refuses a price with no chip for it', async () => {
    const w = world()
    w.deps.live!.rng = () => 0
    const red = tokens.potRules.spend.items.find(i => i.colour === 'red')!.id
    expect((await post(w, GM, 0, { action: 'award' })).body.table.dread).toEqual(pile(1))
    const given = await post(w, GM, 1, { action: 'award', characterId: BEN_CHARACTER })
    expect(stateOf(given.body, BEN_CHARACTER).white).toBe(1)
    const refused = await post(w, GM, 2, { action: 'potSpend', id: red })
    expect([refused.status, refused.body.error]).toEqual([400, 'Dread has no red or better'])
    expect((await post(w, GM, 2, { action: 'potGain', colour: 'red' })).body.table.dread).toEqual(pile(1, 1))
    expect((await post(w, GM, 3, { action: 'potSpend', id: red })).body.table.dread).toEqual(pile(1))
  })

  it('has the crew go all in once an adventure, and draws and allows it again in the next', async () => {
    const w = world()
    w.deps.live!.rng = () => 0
    const crew = { action: 'crewAllIn', characterId: ANA_CHARACTER, result: 'lost' }
    expect((await post(w, GM, 0, crew)).status).toBe(400)
    await post(w, GM, 0, { action: 'session' })
    const lost = await post(w, GM, 1, crew)
    expect(lost.body.table.dread).toEqual(pile(1 + 2 * tokens.sessionDraw))
    expect(lost.body.tokens.used).toEqual(['draw', 'crewAllIn'])
    // A second session draws for the players only.
    const again = await post(w, GM, 2, { action: 'session' })
    expect(again.body.table.dread).toEqual(lost.body.table.dread)
    expect((await post(w, GM, 3, crew)).status).toBe(400)
    // The end sends the GM's chips back to the bag.
    const end = await w.call('POST', `/games/${G1}/live/end`, GM, { rev: 3 })
    expect(end.body.live.table.dread).toEqual(pile())
    expect(end.body.live.tokens.used ?? []).toEqual([])
    const next = await post(w, GM, 4, { action: 'session' })
    expect(next.body.table.dread).toEqual(pile(1))
  })

  it('holds the GM’s own correction to what the bag has', async () => {
    const w = world()
    const r = await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, table: { dread: pile(0, 0, tokens.bag.blue + 1) } })
    expect([r.status, r.body.error]).toEqual([400, `The bag has only ${tokens.bag.blue} blue for Dread`])
    expect((await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, table: { dread: 5 } })).status).toBe(400)
  })

  it('reads a Game saved with Dread as a number, already drawn, and keeps it as chips from the next change', async () => {
    const w = world()
    await w.call('POST', `/games/${G1}/live`, ANA, { rev: 0, character: { id: ANA_CHARACTER, set: { grit: 1 } } })
    const key = `${GM}/${G1}`
    const saved = w.states.get(key)!
    w.states.set(key, { ...saved, table: { dread: 5 }, pot: { lost: { [ANA_CHARACTER]: { red: 1 } }, apart: 1 } } as LiveState)
    const seen = await w.call('GET', `/games/${G1}/live`, BEN)
    expect(seen.body).toMatchObject({ table: { dread: pile(0, 1, 1) }, tokens: { apart: 1, used: ['draw'] } })
    const r = await post(w, GM, 1, { action: 'session' })
    expect(r.status).toBe(200)
    expect(r.body.table.dread).toEqual(pile(0, 1, 1))
    expect(w.states.get(key)!.table.dread).toEqual(pile(0, 1, 1))
  })

  it('refuses what can’t be done with 400, a stranger with 404 and a stale number with 409', async () => {
    const w = world()
    expect((await post(w, ANA, 0, { action: 'allIn', characterId: ANA_CHARACTER, result: 'won' })).status).toBe(400)
    expect((await post(w, EVE, 0, { action: 'loot' })).status).toBe(404)
    expect((await post(w, GM, 7, { action: 'session' })).status).toBe(409)
    expect(w.states.size).toBe(0)
  })
})

describe('a Wound Stokes Heat at the table (VTTER-185, §6.6)', () => {
  const set = (w: ReturnType<typeof world>, rev: number, values: object) =>
    w.call('POST', `/games/${G1}/live`, ANA, { rev, character: { id: ANA_CHARACTER, set: values } })
  const chips = (body: { characters: { characterId: string; state: { chips: Record<string, number> } }[] }) =>
    body.characters.find(h => h.characterId === ANA_CHARACTER)!.state.chips
  const [rule] = tokens.onGain

  it('gives one token of the GameSet’s colour for each Wound taken, a blank one included, and logs it', async () => {
    const w = world()
    const r = await set(w, 0, { wounds: ['', 'Might'] })
    expect(chips(r.body)[rule!.colour]).toBe(2)
    expect(w.logLines()).toEqual(['Ash took a Wound', 'Ash: Stoke 1', 'Ash: Stoke 1'])
    // Filling in the blank is no new Wound, and healing takes nothing back.
    expect(chips((await set(w, 1, { wounds: ['Grace', 'Might'] })).body)[rule!.colour]).toBe(2)
    expect(chips((await set(w, 2, { wounds: [] })).body)[rule!.colour]).toBe(2)
  })

  it('stops at the chip cap', async () => {
    const w = world()
    const cap = tokens.cap.base + tokens.cap.perLevel
    await set(w, 0, { chips: { [rule!.colour]: cap } })
    const r = await set(w, 1, { wounds: ['Might'] })
    expect(r.status).toBe(200)
    expect(chips(r.body)[rule!.colour]).toBe(cap)
    expect(w.logLines()).toEqual(['Ash took a Wound'])
  })
})

describe('the table log (VTTER-88)', () => {
  const post = (w: ReturnType<typeof world>, who: string, rev: number, tokens: object) => w.call('POST', `/games/${G1}/live`, who, { rev, tokens })
  const say = (w: ReturnType<typeof world>, who: string, text: unknown, game = G1) => w.call('POST', `/games/${game}/log`, who, { text })
  const read = (w: ReturnType<typeof world>, who: string) => w.call('GET', `/games/${G1}/log`, who)
  const hide = (w: ReturnType<typeof world>, who: string, id: string, hidden: unknown = true) =>
    w.call('PUT', `/games/${G1}/log`, who, { id, hidden })

  it('lets members read each other’s messages, and says nothing of who they are but their name', async () => {
    const w = world()
    expect((await say(w, ANA, '  hello  ')).status).toBe(201)
    const r = await read(w, BEN)
    expect(r.body.entries).toEqual([expect.objectContaining({ type: 'message', mine: false, author: 'ana', text: 'hello' })])
    expect(Object.keys(r.body.entries[0]).sort()).toEqual(['author', 'createdAt', 'id', 'mine', 'text', 'type'])
    expect(r.text).not.toMatch(/sub-|table#/)
    expect(w.nudges.at(-1)!.message).toEqual({ type: 'log' })
  })

  it('answers someone who isn’t a member the same 404 for every log route', async () => {
    const w = world()
    const { body } = await say(w, ANA, 'secret plan')
    for (const res of [await read(w, EVE), await say(w, EVE, 'hi'), await hide(w, EVE, body.id), await say(w, ANA, 'hi', G2)]) {
      expect(res.status).toBe(404)
      expect(res.body).toEqual({ error: 'Game not found' })
    }
    expect(w.logLines()).toEqual(['secret plan'])
  })

  it('lets only the GM hide a message, and keeps its text from players', async () => {
    const w = world()
    const { body } = await say(w, ANA, 'rude words')
    expect((await hide(w, ANA, body.id)).status).toBe(403)
    expect((await hide(w, GM, body.id)).body).toMatchObject({ hidden: true, text: 'rude words' })
    for (const who of [ANA, BEN]) {
      const r = await read(w, who)
      expect(r.body.entries[0]).toMatchObject({ hidden: true, text: '' })
      expect(r.text).not.toContain('rude words')
    }
    expect((await read(w, GM)).body.entries[0].text).toBe('rude words')
    expect((await hide(w, GM, body.id, false)).status).toBe(200)
    expect((await read(w, BEN)).body.entries[0].text).toBe('rude words')
  })

  it('refuses bad text, ids and flags, too many messages and unknown entries', async () => {
    const w = world()
    expect((await say(w, ANA, '   ')).status).toBe(400)
    expect((await say(w, ANA, 7)).status).toBe(400)
    expect((await hide(w, GM, 'nope')).status).toBe(400)
    expect((await hide(w, GM, '2026-12-19T12:00:00.000Z#00000000', 'yes')).status).toBe(400)
    expect((await hide(w, GM, '2026-12-19T12:00:00.000Z#00000000')).status).toBe(404)
    expect((await w.call('GET', `/games/${G1}/log?before=x`, ANA)).status).toBe(400)
    expect((await w.call('DELETE', `/games/${G1}/log`, ANA)).status).toBe(405)
    w.fillLog()
    expect((await say(w, ANA, 'again')).status).toBe(429)
  })

  it('records the session’s draw, a lost bet going to Dread, the stage and the end, and names no scene', async () => {
    const w = world()
    await post(w, GM, 0, { action: 'session' })
    expect(w.logLines()[0]).toMatch(/Ash drew \d.*Bryn drew \d/)
    // The draw is random and may deal Ash no white, so hand Ash the one to bet.
    await w.call('POST', `/games/${G1}/live`, ANA, { rev: 1, character: { id: ANA_CHARACTER, set: { chips: { white: 1 } } } })
    await post(w, ANA, 2, { action: 'bet', characterId: ANA_CHARACTER, colour: 'white', result: 'lost' })
    expect(w.logLines()[1]).toBe('Ash: Bet (white) lost to Dread')
    const staged = await w.call('POST', `/games/${G1}/live`, GM, { rev: 3, stage: { sceneId: 'caught-in-the-drift', mapId: null } })
    expect(staged.status).toBe(200)
    expect(w.logLines().at(-1)).toBe('The stage changed')
    expect(w.logLines().join()).not.toContain('caught-in-the-drift')
  })

  it('logs a Wound taken, but not one healed or another value changing', async () => {
    const w = world()
    const set = (rev: number, values: object) => w.call('POST', `/games/${G1}/live`, ANA, { rev, character: { id: ANA_CHARACTER, set: values } })
    await set(0, { grit: 1 })
    await set(1, { wounds: ['Might'] })
    await set(2, { wounds: [] })
    expect(w.logLines()).toEqual(['Ash took a Wound', 'Ash: Stoke 1'])
  })

  it('records the end of the adventure', async () => {
    const w = world()
    expect((await w.call('POST', `/games/${G1}/live/end`, GM, { rev: 0 })).status).toBe(200)
    expect(w.logLines()).toEqual(['The adventure ended'])
  })

  it('keeps a saved change when the log can’t be written', async () => {
    const w = world()
    w.breakLog()
    expect((await post(w, GM, 0, { action: 'session' })).status).toBe(200)
  })
})

// Tokens on the stage map (VTTER-112): who may move, show and mark them, and what each member is sent.
describe('tokens on the stage map', () => {
  const MAP = '33333333-3333-4333-8333-333333333333'
  const hex = (col: number, row: number) => row * 12 + col
  const START = hex(2, 8)
  const object = (id: string, kind: string, type: string, at: number, extra: object = {}) => ({ id, kind, type, at: [at, 1], ...extra })
  const table = async () => {
    const w = world()
    const map = {
      id: MAP, schemaVersion: 2, gameSet: 'emberreach', name: 'Vent', size: 'small', width: 12, height: 12, createdAt: 'x', updatedAt: 'x',
      objects: [
        object('s', 'portal', 'start', START),
        object('rat', 'entity', 'foe', hex(8, 2), { name: 'Bilge Rat', note: 'ambush' }),
        object('rat2', 'entity', 'foe', hex(9, 2), { name: 'Bilge Rat' }),
        object('spy', 'entity', 'foe', hex(5, 5), { name: 'The Spy', gmOnly: true }),
      ],
    }
    w.deps.maps = { get: async (o: string, id: string) => (o === GM && id === MAP ? map : null), list: async () => [map] } as never
    await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, stage: { sceneId: null, mapId: MAP } })
    const view = async (who: string) => (await w.call('GET', `/games/${G1}/live`, who))
    const send = async (who: string, change: object) => w.call('POST', `/games/${G1}/live`, who, { rev: (await view(who)).body.rev, ...change })
    return { w, view, send }
  }
  const ANA_PIECE = `c:${ANA_CHARACTER}`
  const piece = (body: { pieces: { id: string }[] }, id: string) => body.pieces.find(p => p.id === id) as Record<string, unknown> | undefined

  it('sends a player the characters on the Start hex and no foe until the GM shows it', async () => {
    const t = await table()
    const r = await t.view(ANA)
    expect(r.body.pieces.map((p: { id: string }) => p.id)).toEqual([ANA_PIECE, `c:${BEN_CHARACTER}`])
    expect(piece(r.body, ANA_PIECE)).toMatchObject({ at: START, speed: creation.speed, mine: true, canMove: true })
    // One creature a hex: the second character starts beside the first.
    expect(piece(r.body, `c:${BEN_CHARACTER}`)!.at).not.toBe(START)
    expect(piece(r.body, `c:${BEN_CHARACTER}`)).toMatchObject({ mine: false, canMove: false })
    for (const secret of ['Bilge', 'Spy', 'e:rat', 'ambush', GM, ANA, BEN]) expect(r.text).not.toContain(secret)

    expect((await t.send(GM, { show: { pieces: ['e:rat'], shown: true } })).status).toBe(200)
    const after = await t.view(ANA)
    expect(piece(after.body, 'e:rat')).toMatchObject({ name: 'Bilge Rat 1', canMove: false })
    expect(piece(after.body, 'e:rat2')).toBeUndefined()
    expect(after.text).not.toContain('Spy')
  })

  it('never shows a GM-only Entity', async () => {
    const t = await table()
    expect((await t.send(GM, { show: { pieces: ['e:spy'], shown: true } })).status).toBe(400)
    expect(piece((await t.view(GM)).body, 'e:spy')).toMatchObject({ concealed: true, shown: false })
  })

  it('lets a player move only their own character, and only within Speed', async () => {
    const t = await table()
    const two = hex(2, 8 - creation.speed)
    expect((await t.send(ANA, { move: { piece: ANA_PIECE, to: hex(2, 8 - creation.speed - 1) } })).status).toBe(400)
    const moved = await t.send(ANA, { move: { piece: ANA_PIECE, to: two } })
    expect(moved.status).toBe(200)
    expect(piece(moved.body, ANA_PIECE)!.at).toBe(two)
    expect(piece((await t.view(BEN)).body, ANA_PIECE)!.at).toBe(two)
    // Another's character, a foe and a token that doesn't exist are all refused alike.
    for (const id of [`c:${BEN_CHARACTER}`, 'e:rat', 'e:spy', 'e:nothing']) {
      const no = await t.send(ANA, { move: { piece: id, to: two } })
      expect([no.status, no.body.error]).toEqual([403, 'You can only move your own character'])
    }
  })

  it('refuses a Move into a taken hex, for the player and the GM alike', async () => {
    const t = await table()
    const ben = piece((await t.view(ANA)).body, `c:${BEN_CHARACTER}`)!.at
    for (const who of [ANA, GM]) {
      const no = await t.send(who, { move: { piece: ANA_PIECE, to: ben } })
      expect([no.status, no.body.error]).toEqual([400, 'Someone is already in that hex'])
    }
    // Ben's character stays put when Ana's leaves the Start.
    expect((await t.send(ANA, { move: { piece: ANA_PIECE, to: hex(2, 9) } })).status).toBe(200)
    expect(piece((await t.view(BEN)).body, `c:${BEN_CHARACTER}`)!.at).toBe(ben)
  })

  it('holds a hidden foe’s hex without telling a player one is there', async () => {
    const t = await table()
    await t.send(GM, { move: { piece: 'e:rat', to: hex(2, 9) } })
    const no = await t.send(ANA, { move: { piece: ANA_PIECE, to: hex(2, 9) } })
    expect(no.status).toBe(400)
    expect(no.body.error).toMatch(/farther than one Move/)
  })

  it('lets the GM move anything anywhere, and only on the map', async () => {
    const t = await table()
    expect((await t.send(GM, { move: { piece: 'e:spy', to: hex(0, 0) } })).status).toBe(200)
    expect((await t.send(GM, { move: { piece: ANA_PIECE, to: hex(11, 11) } })).status).toBe(200)
    expect((await t.send(GM, { move: { piece: ANA_PIECE, to: 144 } })).status).toBe(400)
  })

  it('keeps show and marks for the GM, and drops a link to a hidden token from a player', async () => {
    const t = await table()
    for (const change of [{ show: { pieces: ['e:rat'], shown: true } }, { mark: { piece: ANA_PIECE, mark: 'counter', value: true } }]) {
      expect((await t.send(ANA, change)).status).toBe(403)
    }
    expect((await t.send(GM, { mark: { piece: ANA_PIECE, mark: 'clash', value: 'e:rat' } })).status).toBe(200)
    expect(piece((await t.view(GM)).body, 'e:rat')!.links).toEqual({ clash: ANA_PIECE })
    const hidden = await t.view(ANA)
    expect(piece(hidden.body, ANA_PIECE)!.links).toEqual({})
    expect(hidden.text).not.toContain('e:rat')
    // Linking another lets the first go.
    await t.send(GM, { mark: { piece: ANA_PIECE, mark: 'clash', value: `c:${BEN_CHARACTER}` } })
    expect(piece((await t.view(GM)).body, 'e:rat')!.links).toEqual({})
    expect((await t.send(GM, { mark: { piece: ANA_PIECE, mark: 'nothing', value: true } })).status).toBe(400)
  })

  it('refuses a stale change, names no hidden token to the table, and clears places at the end', async () => {
    const t = await table()
    expect((await t.w.call('POST', `/games/${G1}/live`, GM, { rev: 0, move: { piece: ANA_PIECE, to: 0 } })).status).toBe(409)
    await t.send(GM, { move: { piece: 'e:rat', to: 0 } })
    expect((await t.view(ANA)).body.lastChange.what).toBe('The tokens on the map changed')
    await t.send(ANA, { move: { piece: ANA_PIECE, to: hex(2, 9) } })
    expect((await t.view(BEN)).body.lastChange.what).toBe('Ash moved')
    const { rev } = (await t.view(GM)).body
    expect((await t.w.call('POST', `/games/${G1}/live/end`, GM, { rev })).status).toBe(200)
    expect(t.w.states.get(`${GM}/${G1}`)!.places).toEqual({})
  })
})

describe('POST /games/:id/live: dice thrown freely (VTTER-266)', () => {
  const post = (w: ReturnType<typeof world>, who: string, rev: number, dice: object) => w.call('POST', `/games/${G1}/live`, who, { rev, dice })
  const throws = async (w: ReturnType<typeof world>, who: string) => (await w.call('GET', `/games/${G1}/live`, who)).body.throws

  it('rolls here, shows every member the same faces and writes the throw in the log', async () => {
    const w = world()
    w.deps.live!.rng = () => 0.5
    // What a page says they show is never read.
    const r = await post(w, ANA, 0, { throw: { d6: 2 }, faces: [6, 6], total: 12 })
    expect(r.status, r.text).toBe(200)
    const rolls = [{ n: 1, who: 'Ash', label: '', sides: 6, dice: [{ face: 4, wave: 0 }, { face: 4, wave: 0 }], total: 8 }]
    expect(await throws(w, ANA)).toEqual([{ n: 1, mine: true, total: 8, rolls }])
    for (const who of [BEN, GM]) expect(await throws(w, who)).toEqual([{ n: 1, mine: false, total: 8, rolls }])
    expect(w.logLines()).toEqual(['Ash: free roll, 2d6: 4, 4 = 8'])
    expect(r.body.characters).toEqual((await w.call('GET', `/games/${G1}/live`, ANA)).body.characters)
    for (const id of [GM, ANA, BEN]) expect(r.text).not.toContain(id)
    expect((await post(w, EVE, 1, { throw: { d6: 1 } })).status).toBe(404)
    expect((await post(w, ANA, 1, { throw: { d7: 1 } })).status).toBe(400)
  })

  it('keeps the GM\'s throw to the GM, with no word to the players, until the GM shows it', async () => {
    const w = world()
    w.deps.live!.rng = () => 0
    expect((await post(w, GM, 0, { throw: { d20: 1 } })).body.throws).toMatchObject([{ n: 1, secret: true, mine: true }])
    const ana = await w.call('GET', `/games/${G1}/live`, ANA)
    expect(ana.body.throws).toEqual([])
    expect(ana.body.lastChange.what).toBe('Dice were thrown')
    // It is in the GM's own log at once, and nobody else is sent it or told that the log changed.
    const log = async (who: string) => (await w.call('GET', `/games/${G1}/log`, who)).body.entries
    expect(await log(GM)).toMatchObject([{ text: 'The GM: free roll, 1d20: 1', gmOnly: true }])
    for (const who of [ANA, BEN]) expect(await log(who)).toEqual([])
    expect(w.nudges.filter(n => n.message.type === 'log').map(n => n.memberIds)).toEqual([[GM]])
    expect((await post(w, ANA, 1, { share: 1 })).status).toBe(403)
    expect((await post(w, GM, 1, { share: 1 })).status).toBe(200)
    expect(await throws(w, ANA)).toMatchObject([{ n: 1, total: 1, rolls: [{ who: 'The GM' }] }])
    for (const who of [ANA, BEN]) expect(await log(who)).toMatchObject([{ text: 'The GM: free roll, 1d20: 1' }])
    expect((await log(ANA))[0].gmOnly).toBeUndefined()
    expect((await post(w, GM, 2, { share: 1 })).status).toBe(400)
  })

  it('gives a player the page before when the newest holds only the GM\'s own rolls', async () => {
    const w = world()
    w.pageLog(2)
    await w.call('POST', `/games/${G1}/log`, ANA, { text: 'hello' })
    for (let rev = 0; rev < 5; rev++) await post(w, GM, rev, { throw: { d6: 1 } })
    const { body } = await w.call('GET', `/games/${G1}/log`, ANA)
    expect(body.entries.map((e: { text: string }) => e.text)).toEqual(['hello'])
    expect(body.hasMore).toBe(false)
    expect((await w.call('GET', `/games/${G1}/log`, GM)).body.entries).toHaveLength(2)
  })

  it('keeps only the newest throws, through changes that have nothing to do with them', async () => {
    const w = world()
    for (let rev = 0; rev < 7; rev++) expect((await post(w, ANA, rev, { throw: { d6: 1 } })).status).toBe(200)
    await w.call('POST', `/games/${G1}/live`, ANA, { rev: 7, character: { id: ANA_CHARACTER, set: { grit: 1 } } })
    expect((await throws(w, BEN)).map((t: { n: number }) => t.n)).toEqual([3, 4, 5, 6, 7])
  })

  it('has no secrets from the one player of a solo Game', async () => {
    const w = world()
    w.games.set(G1, { ...w.games.get(G1)!, solo: true, memberIds: [GM] })
    expect((await post(w, GM, 0, { throw: { d6: 1 } })).body.throws[0].secret).toBeUndefined()
    expect(w.logLines()).toHaveLength(1)
  })
})
