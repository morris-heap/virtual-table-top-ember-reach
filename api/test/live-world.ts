// A Game with a GM and two players who each brought a character, kept in memory, for tests of the live table's routes.
import type { GameDraft, GameRecord } from '../src/game.ts'
import type { PlayStatus } from '../src/play.ts'
import { playing } from './playing.ts'
import { handle, type CharacterStore, type Deps, type GameStore, type LiveStore, type LogStore, type ProfileStore } from '../src/handler.ts'
import { maximaOf, type LiveNudge, type LiveState } from '../src/live.ts'
import type { LogRecord } from '../src/table-log.ts'
import type { ProfileRecord } from '../src/profile.ts'
import { parseSheet, type CharacterRecord } from '../src/sheet.ts'
import type { WriteBackPatch } from '../src/write-back.ts'

export const ORIGIN = 'https://emberreach.morris-heap.com'
// Cognito-style ids, so a test can assert none of them ever appears in a response.
export const GM = 'sub-gm-0001'
export const ANA = 'sub-ana-0002'
export const BEN = 'sub-ben-0003'
export const EVE = 'sub-eve-0004' // never a member
export const G1 = '11111111-1111-4111-8111-111111111111'
export const G2 = '22222222-2222-4222-8222-222222222222'
export const ANA_CHARACTER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
export const BEN_CHARACTER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
export const SOCKET = 'wss://live.example/live'
/** The GM's chips. */
export const pile = (white = 0, red = 0, blue = 0) => ({ white, red, blue })

export function character(ownerId: string, id: string, name: string, level = 1): CharacterRecord {
  const sheet = parseSheet({ name, level, calling: 'Anchor', ancestry: 'Human', attributes: { might: 2, grace: 0, wits: 0, lore: 0, spirit: 1, presence: 0 } })
  return { ...sheet, id, ownerId, createdAt: 'x', updatedAt: 'x' }
}

export function world({ socketUrl = SOCKET as string | null, status = 'running' as PlayStatus } = {}) {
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
    listFor: async (u: string) => [...games.values()].filter(g => pointers.has(`${u}/${g.id}`)),
    charactersFor: async (u: string) => Object.fromEntries([...chosen].filter(([k]) => k.startsWith(`${u}/`)).map(([k, c]) => [k.split('/')[1], c])),
    charactersOf: async (gameId: string, memberIds: string[]) =>
      Object.fromEntries(memberIds.filter(m => chosen.has(`${m}/${gameId}`)).map(m => [m, chosen.get(`${m}/${gameId}`)!])),
    setCharacter: async (u: string, gameId: string, characterId: string | null) => { if (characterId) chosen.set(`${u}/${gameId}`, characterId); else chosen.delete(`${u}/${gameId}`) },
    save: async (_gm: string, id: string, draft: GameDraft) => { games.set(id, { ...games.get(id)!, ...draft }); return games.get(id)! },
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
    get: async (gm, id) => structuredClone(states.get(`${gm}/${id}`) ?? playing(status)),
    save: async (gm, id, state) => {
      const had = states.get(`${gm}/${id}`)
      if (raceOnNextSave) { raceOnNextSave = false; states.set(`${gm}/${id}`, { ...state, rev: state.rev, table: { dread: pile(0, 0, 3) } }); return false }
      if ((had?.rev ?? 0) !== state.rev - 1) return false
      states.set(`${gm}/${id}`, structuredClone(state))
      return true
    },
    glimpses: async list => Object.fromEntries(list.filter(g => states.has(`${g.gmId}/${g.gameId}`)).map(g => [g.gameId, structuredClone(states.get(`${g.gmId}/${g.gameId}`)!)])),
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
  const append = async (gm: string, id: string, type: LogRecord['type'], from: string, author: string, text: string, gmOnly = false, roll?: LogRecord['roll']) => {
    if (logBroken) throw new Error('the log is down')
    const at = new Date(Date.UTC(2026, 11, 19, 12, 0, logSeq++)).toISOString()
    const record = { id: `${at}#abcdef01`, type, from, author, text, createdAt: at, hidden: false, ...(gmOnly ? { gmOnly: true as const } : {}), ...(roll ? { roll: structuredClone(roll) } : {}) }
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
    adventures: {} as never, maps: {} as never, friends: { identities: async (ids: string[]) => Object.fromEntries(ids.filter(id => profiles[id]).map(id => [id, { playerId: profiles[id].playerId, displayName: profiles[id].displayName }])) } as never, chat: {} as never, portraits: {} as never,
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

export const anaMax = maximaOf(character(ANA, ANA_CHARACTER, 'Ash'))
