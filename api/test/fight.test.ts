// A fight at the live table (VTTER-36, ADR 0020): the GM and two players run the Pocketwarden fight through the API, each
// re-reading the table between changes as a reload would. Who may do what, what each sees, and the live values the fight
// keeps in step are checked on the way.
import { describe, expect, it } from 'vitest'
import pregens from '../../data/pregens.json'
import type { GameRecord } from '../src/game.ts'
import { handle, type CharacterStore, type Deps, type GameStore, type LiveStore, type LogStore, type ProfileStore } from '../src/handler.ts'
import type { LiveState } from '../src/live.ts'
import { settlePot } from '../src/fight.ts'
import type { LogRecord } from '../src/table-log.ts'
import type { ProfileRecord } from '../src/profile.ts'
import { parseSheet, type CharacterRecord } from '../src/sheet.ts'

const ORIGIN = 'https://emberreach.morris-heap.com'
const GM = 'sub-gm-0001'
const ANA = 'sub-ana-0002'
const BEN = 'sub-ben-0003'
const EVE = 'sub-eve-0004' // never a member
const CAL = 'sub-cal-0005'
const DEE = 'sub-dee-0006'
const G1 = '11111111-1111-4111-8111-111111111111'
const ANA_CHARACTER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const BEN_CHARACTER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const CAL_CHARACTER = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const DEE_CHARACTER = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'

/** A playtest character, saved as the API stores one. */
function character(ownerId: string, id: string, name: string): CharacterRecord {
  const sheet = parseSheet(pregens.heroes.find(h => h.name === name))
  return { ...sheet, id, ownerId, createdAt: 'x', updatedAt: 'x' }
}

function seeded(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

function world(seed = 1, { four = false } = {}) {
  const characters = new Map<string, CharacterRecord>([
    [`${ANA}/${ANA_CHARACTER}`, character(ANA, ANA_CHARACTER, 'Bram Ashguard')],
    [`${BEN}/${BEN_CHARACTER}`, character(BEN, BEN_CHARACTER, 'Tally Brasswick')],
    [`${CAL}/${CAL_CHARACTER}`, character(CAL, CAL_CHARACTER, 'Corrin Thistlewhit')],
    [`${DEE}/${DEE_CHARACTER}`, character(DEE, DEE_CHARACTER, 'Tamsin Hale')],
  ])
  const store = {
    get: async (o: string, id: string) => characters.get(`${o}/${id}`) ?? null,
    save: async () => { throw new Error('a fight never writes a character record') },
  } as unknown as CharacterStore
  const profiles: Record<string, ProfileRecord> = Object.fromEntries([GM, ANA, BEN, EVE, CAL, DEE].map((id, i) => [
    id, { displayName: id.split('-')[1], gameMaster: id === GM, playerId: `EMBER-${'ABCDEF'[i]}AAA2`, createdAt: 'x', updatedAt: 'x' },
  ]))
  const profileStore = { getOrCreate: async (o: string) => profiles[o], peek: async (o: string) => profiles[o] ?? null } as unknown as ProfileStore
  const game = {
    id: G1, ownerId: GM, name: 'Table', adventure: { source: 'builtin', id: 'pocketwarden' }, visibility: 'private', solo: false,
    listed: false, memberIds: four ? [GM, ANA, BEN, CAL, DEE] : [GM, ANA, BEN], createdAt: 'x', updatedAt: 'x',
  } as GameRecord
  const chosen: Record<string, string> = { [ANA]: ANA_CHARACTER, [BEN]: BEN_CHARACTER, [CAL]: CAL_CHARACTER, [DEE]: DEE_CHARACTER }
  const gameStore = {
    getForMember: async (u: string, id: string) => (id === G1 && game.memberIds.includes(u) ? game : null),
    charactersOf: async (_g: string, memberIds: string[]) => Object.fromEntries(memberIds.filter(m => chosen[m]).map(m => [m, chosen[m]])),
  } as unknown as GameStore
  const states = new Map<string, LiveState>()
  const liveStore: LiveStore = {
    get: async (gm, id) => structuredClone(states.get(`${gm}/${id}`) ?? null),
    save: async (gm, id, state) => {
      if ((states.get(`${gm}/${id}`)?.rev ?? 0) !== state.rev - 1) return false
      states.set(`${gm}/${id}`, structuredClone(state))
      return true
    },
    issueTicket: async () => 'f'.repeat(32),
  }
  const logged: LogRecord[] = []
  const logStore = {
    add: async (_gm: string, _id: string, type: LogRecord['type'], from: string, author: string, text: string) => {
      const record = { id: `${logged.length}`, type, from, author, text, createdAt: 'x', hidden: false }
      logged.push(record)
      return record
    },
  } as unknown as LogStore
  const deps: Deps = {
    store, profiles: profileStore, games: gameStore, presence: { beat: async () => {}, presenceOf: async () => ({}) },
    adventures: {} as never, maps: {} as never, friends: {} as never, chat: {} as never, portraits: {} as never,
    live: { store: liveStore, nudge: async () => {}, socketUrl: null, rng: seeded(seed) },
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
  const live = (who: string) => call('GET', `/games/${G1}/live`, who)
  /** Sends a fight change from the table's current number. */
  const fight = async (who: string, change: unknown) => {
    const rev = (await live(who)).body.rev
    return call('POST', `/games/${G1}/live`, who, { rev, fight: change })
  }
  return { call, live, fight, states, logged, game }
}

const START = { do: 'start', foes: [{ id: 'pocketwarden', count: 1 }], setup: { gmStyle: 'storyteller' } }

describe('starting a fight', () => {
  it('offers the GM the adventure\'s foes and the setup choices, and nobody else', async () => {
    const w = world()
    const gm = await w.live(GM)
    expect(gm.body.fight).toBeNull()
    expect(gm.body.fightSetup.foes.map((f: { id: string }) => f.id)).toContain('pocketwarden')
    expect(gm.body.fightSetup.setup[0].options.length).toBeGreaterThan(1)
    expect((await w.live(ANA)).body.fightSetup).toBeUndefined()
  })

  it('is the GM\'s alone, and a stranger learns nothing', async () => {
    const w = world()
    const refused = await w.fight(ANA, START)
    expect(refused.status, refused.text).toBe(403)
    expect((await w.call('POST', `/games/${G1}/live`, EVE, { rev: 0, fight: START })).status).toBe(404)
    const r = await w.fight(GM, START)
    expect(r.status).toBe(200)
    expect(r.body.fight.entities.map((e: { name: string }) => e.name)).toEqual(['Bram Ashguard', 'Tally Brasswick', 'The Pocketwarden'])
    expect((await w.fight(GM, START)).status).toBe(409)
  })

  it('refuses a foe the adventure doesn\'t have and a request it can\'t read', async () => {
    const w = world()
    expect((await w.fight(GM, { ...START, foes: [{ id: 'nobody-here', count: 1 }] })).status).toBe(400)
    expect((await w.fight(GM, { do: 'start', foes: [{ id: 'pocketwarden', count: 99 }] })).status).toBe(400)
    expect((await w.fight(GM, { do: 'conjure' })).status).toBe(400)
    const horde = Array.from({ length: 3 }, (_, i) => ({ id: ['grubbin', 'bloatmice', 'mistmimic'][i], count: 15 }))
    expect((await w.fight(GM, { do: 'start', foes: horde })).status).toBe(400)
  })

  it('refuses a change from an older number', async () => {
    const w = world()
    await w.fight(GM, START)
    const r = await w.call('POST', `/games/${G1}/live`, GM, { rev: 0, fight: { do: 'endRound' } })
    expect(r.status).toBe(409)
  })
})

describe('the live table beside a fight', () => {
  it('takes a value set by hand into the fight, so the two agree', async () => {
    const w = world()
    await w.fight(GM, START)
    const rev = (await w.live(GM)).body.rev
    const r = await w.call('POST', `/games/${G1}/live`, GM, { rev, character: { id: ANA_CHARACTER, set: { grit: 5 } } })
    expect(r.status).toBe(200)
    const bram = r.body.fight.entities.find((e: { id: string }) => e.id === ANA_CHARACTER)
    expect(bram.values.find((v: { label: string }) => v.label === 'Grit').text).toMatch(/^5 \//)
  })
})

describe('what each member sees', () => {
  it('never sends a player the foe\'s cards, values or target numbers, nor anyone a Cognito id', async () => {
    const w = world()
    await w.fight(GM, START)
    for (const who of [GM, ANA, BEN]) {
      for (const hand of (await w.live(who)).body.fight.can.draw) await w.fight(who, { do: 'draw', hand })
    }
    const player = (await w.live(ANA)).body.fight
    const foeHand = player.hands.find((h: { side: string }) => h.side === player.sides[1])
    expect(foeHand.cards.every((c: unknown) => c === null)).toBe(true)
    expect(player.entities.find((e: { id: string }) => e.id === 'pocketwarden').values).toEqual([])
    expect(JSON.stringify(player.log)).not.toMatch(/against/)
    const gm = (await w.live(GM)).body.fight
    expect(gm.hands.find((h: { side: string }) => h.side === gm.sides[1]).cards.every((c: unknown) => typeof c === 'string')).toBe(true)
    for (const who of [GM, ANA, BEN]) {
      const text = (await w.live(who)).text
      for (const sub of [GM, ANA, BEN, CAL, DEE]) expect(text).not.toContain(sub)
    }
  })

  it('lets a player draw only their own hand', async () => {
    const w = world()
    await w.fight(GM, START)
    expect((await w.fight(ANA, { do: 'draw', hand: BEN_CHARACTER })).status).toBe(403)
    expect((await w.fight(ANA, { do: 'draw', hand: ANA_CHARACTER })).status).toBe(200)
  })
})

/** One request someone at the table would make now, by what their view offers them. */
function nextMove(view: Record<string, any>): unknown | undefined {
  const w = view.waiting
  if (w?.kind === 'question') return { do: 'answer', value: w.options ? w.options[0] : w.min }
  if (w?.kind === 'roll') return { do: 'roll' }
  if (w) return undefined
  const can = view.can
  if (can.draw.length) return { do: 'draw', hand: can.draw[0] }
  if (can.play.length) return { do: 'play', hand: can.play[0].hand, card: can.play[0].card }
  if (can.begin.length) return { do: 'begin', entity: can.begin[0] }
  if (view.active && can.endTurn) {
    const attack = can.actions.find((a: any) => a.entity === view.active && !a.anyTime && a.targets?.length && /attack/.test(a.action) && !/spark|all-in|land/.test(a.action))
    return attack ? { do: 'act', entity: attack.entity, action: attack.action, target: attack.targets[0] } : { do: 'endTurn' }
  }
  if (can.finish) return { do: 'finish' }
  if (can.endRound) return { do: 'endRound' }
  return undefined
}

describe('a whole fight across five devices', () => {
  it('runs the boss fight to its end, the players rolling their own dodges, the table in step all along', async () => {
    const w = world(21, { four: true })
    await w.fight(GM, START)
    let playerRolls = 0
    let refusedRoll = false
    const phases = new Set<string>()
    for (let i = 0; i < 3000; i++) {
      let moved = false
      for (const who of [GM, ANA, BEN, CAL, DEE]) {
        const view = (await w.live(who)).body.fight
        if (view.over) break
        const move = nextMove(view) as { do: string } | undefined
        if (!move) continue
        if (move.do === 'roll') {
          playerRolls++
          // The other player can't roll it for them.
          if (!refusedRoll) {
            const other = who === ANA ? BEN : ANA
            expect((await w.fight(other, { do: 'roll' })).status).toBe(403)
            refusedRoll = true
          }
        }
        const r = await w.fight(who, move)
        expect(r.status, `${who} ${JSON.stringify(move)}: ${r.text}`).toBe(200)
        moved = true
        break
      }
      const gmView = (await w.live(GM)).body
      phases.add(gmView.fight.entities.find((e: { id: string }) => e.id === 'pocketwarden').values.find((v: { label: string }) => v.label === 'Phase').text)
      if (gmView.fight.over) break
      expect(moved, JSON.stringify(gmView.fight.can)).toBe(true)
      // Every character's Grit on the live table is the fight's.
      for (const c of gmView.characters) {
        const inFight = gmView.fight.entities.find((e: { id: string }) => e.id === c.characterId)
        expect(inFight.values.find((v: { label: string }) => v.label === 'Grit').text.split(' / ')[0]).toBe(String(c.state.grit))
      }
    }
    const end = (await w.live(GM)).body
    expect(end.fight.over).not.toBeNull()
    expect(end.fight.over.winner).toBe(end.fight.sides[0])
    // The boss's second phase came at half Grit, run by the engine.
    expect([...phases]).toContain('2')
    expect(playerRolls).toBeGreaterThan(0)
    // A fight fits easily in one item.
    expect(JSON.stringify(w.states.get(`${GM}/${G1}`)).length).toBeLessThan(200_000)
    // The table log tells everyone what happened, and never a target number.
    expect(w.logged.length).toBeGreaterThan(5)
    expect(w.logged.map(l => l.text).join('\n')).not.toMatch(/against/)

    const ended = await w.fight(GM, { do: 'end' })
    expect(ended.status).toBe(200)
    expect(ended.body.fight).toBeNull()
    expect(w.states.get(`${GM}/${G1}`)!.fight).toBeUndefined()
  }, 120_000)
})

describe('the pot', () => {
  it('puts what the pot gained on whoever lost those tokens, and takes what left it off whoever lost the most', () => {
    const gained = settlePot({ lost: {}, apart: 0 }, { white: 1, red: 0 }, 0, { a: { white: 2 }, b: { white: 1 } }, { a: { white: 2 }, b: { white: 0 } })
    expect(gained.lost).toEqual({ b: { white: 1 } })
    const taken = settlePot({ lost: { a: { white: 2 }, b: { white: 1 } }, apart: 0 }, { white: 1 }, 1, {}, { a: {}, b: {} })
    expect(taken.lost).toEqual({ a: { white: 0 }, b: { white: 1 } })
    expect(taken.apart).toBe(1)
  })
})
