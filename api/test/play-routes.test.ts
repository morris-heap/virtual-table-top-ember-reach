// Starting an adventure, its sessions, its end and the next one (VTTER-230, decision 2026-12-15 "a Game moves on").
import { describe, expect, it } from 'vitest'
import party from '../../data/gamesets/emberreach/tokens.json'
import { findBuiltIn } from '../src/built-in.ts'
import type { AdventureRecord } from '../src/adventure.ts'
import type { LiveState } from '../src/live.ts'
import { KEPT_PLAYED, playOf, type Play } from '../src/play.ts'
import type { SagaOrder } from '../src/saga.ts'
import { registerTokensDefinition, tokensDefinition } from '../src/tokens.ts'
import { ANA, ANA_CHARACTER, anaMax, BEN, BEN_CHARACTER, EVE, G1, GM, world } from './live-world.ts'

const BUILT_IN = findBuiltIn('pocketwarden')!
const FIRST = BUILT_IN.scenes[0]!.id
const OWN = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
const KEY = `${GM}/${G1}`
type World = ReturnType<typeof world>
const step = (w: World, name: string, rev: number, who = GM, body: object = {}) => w.call('POST', `/games/${G1}/live/${name}`, who, { rev, ...body })
const change = (w: World, who: string, rev: number, body: object) => w.call('POST', `/games/${G1}/live`, who, { rev, ...body })
const see = (w: World, who = ANA) => w.call('GET', `/games/${G1}/live`, who)
const count = (chips: Record<string, number>) => Object.values(chips).reduce((n, x) => n + x, 0)
const row = (body: { characters: { characterId: string; state: Record<string, unknown> }[] }, id: string) => body.characters.find(c => c.characterId === id)!.state

/** The GM's own adventures and Sagas. */
function library(w: World, { sagas = [] as SagaOrder[], gameSet = undefined as string | undefined } = {}) {
  const own = { id: OWN, ownerId: GM, title: 'The long way down', summary: '', levelMin: 1, levelMax: 2, scenes: [], npcs: [], enemies: [], hooks: [], ...(gameSet ? { gameSet } : {}) } as unknown as AdventureRecord
  w.deps.adventures = { get: async (o: string, id: string) => (o === GM && id === OWN ? own : null) } as never
  w.deps.sagas = { orders: async (o: string) => (o === GM ? sagas : []) } as never
}

/** What the GM draws for each character, once an adventure. */
const potDraw = tokensDefinition()!.potRules!.draw!.each!

describe('POST /games/:id/live/start', () => {
  it('starts every character from its sheet, opens the first scene and deals the first session', async () => {
    const w = world({ status: 'new' })
    const r = await step(w, 'start', 0)
    expect(r.status).toBe(200)
    expect(r.body).toMatchObject({ rev: 1, play: { status: 'running', session: 1, played: [] }, stage: { sceneId: FIRST } })
    expect(row(r.body, ANA_CHARACTER)).toMatchObject({ grit: anaMax.grit, wounds: [] })
    for (const id of [ANA_CHARACTER, BEN_CHARACTER]) expect(count(row(r.body, id).chips as Record<string, number>)).toBe(party.sessionDraw)
    expect(count(r.body.table.dread)).toBe(2 * potDraw)
    expect(w.logLines()[0]).toBe('The adventure started')
    expect(w.logLines()[1]).toMatch(/^Session 1 started\. The GM draws: \d.*\. Ash drew \d.*Bryn drew \d/)
    // Every member learns where the Game is, and no player which scene.
    const seen = await see(w)
    expect(seen.body.play).toEqual(r.body.play)
    expect(seen.text + w.logLines().join()).not.toContain(FIRST)
    expect(w.nudges.map(n => n.message)).toContainEqual({ type: 'changed', rev: 1 })
    for (const id of [GM, ANA, BEN]) expect(r.text + seen.text).not.toContain(id)
  })

  it('counts characters, so a player who brought none adds no Dread', async () => {
    // Three players and two characters: counting players would give more.
    const w = world({ status: 'new' })
    w.games.set(G1, { ...w.games.get(G1)!, memberIds: [GM, ANA, BEN, EVE] })
    w.pointers.set(`${EVE}/${G1}`, GM)
    expect(count((await step(w, 'start', 0)).body.table.dread)).toBe(2 * potDraw)
  })

  it('takes what is counted, and how many each token covers, from the GameSet', async () => {
    const own = tokensDefinition()!
    registerTokensDefinition({ ...own, potRules: { ...own.potRules, draw: { of: 'players', per: 1, label: 'The GM draws' } } })
    try {
      const w = world({ status: 'new' })
      w.games.set(G1, { ...w.games.get(G1)!, memberIds: [GM, ANA, BEN, EVE] })
      expect(count((await step(w, 'start', 0)).body.table.dread)).toBe(3)
    } finally {
      registerTokensDefinition(own)
    }
  })

  it('is the GM’s alone, once, and numbered; each refusal writes nothing', async () => {
    const w = world({ status: 'new' })
    expect((await step(w, 'start', 0, ANA)).status).toBe(403)
    expect((await step(w, 'start', 0, EVE)).status).toBe(404)
    expect((await step(w, 'start', 3)).status).toBe(409)
    expect((await w.call('POST', `/games/${G1}/live/start`, GM, {})).status).toBe(400)
    expect((await w.call('GET', `/games/${G1}/live/start`, GM)).status).toBe(405)
    expect(w.states.size).toBe(0)
    await step(w, 'start', 0)
    expect((await step(w, 'start', 1)).status).toBe(400)
    expect(w.states.get(KEY)!.rev).toBe(1)
  })

  it('refuses when the adventure is gone', async () => {
    const w = world({ status: 'new' })
    library(w)
    w.games.set(G1, { ...w.games.get(G1)!, adventure: { source: 'own', id: ANA_CHARACTER } })
    expect((await step(w, 'start', 0)).status).toBe(400)
  })
})

describe('sessions', () => {
  it('keeps the whole table through a pause, a fight included, and only deals again on resume', async () => {
    const w = world({ status: 'new' })
    await step(w, 'start', 0)
    await change(w, ANA, 1, { character: { id: ANA_CHARACTER, set: { grit: 2, chips: { white: 0, red: 0, blue: 0 } } } })
    const cast = (await see(w, GM)).body.fightSetup
    const started = await change(w, GM, 2, { fight: { do: 'start', foes: [{ id: cast.foes[0].id, count: 1 }], setup: Object.fromEntries(cast.setup.map((s: { game: string; options: { id: string }[] }) => [s.game, s.options[0]!.id])) } })
    expect(started.status, started.text).toBe(200)
    const before = structuredClone(w.states.get(KEY)!)
    const paused = await step(w, 'pause', before.rev)
    expect(paused.body.play).toMatchObject({ status: 'paused', session: 1 })
    const { play: _p, rev: _r, lastChange: _l, updatedAt: _u, ...kept } = w.states.get(KEY)!
    const { play: _p2, rev: _r2, lastChange: _l2, updatedAt: _u2, ...was } = before
    expect(kept).toEqual(was)

    const back = await step(w, 'resume', before.rev + 1)
    expect(back.body.play).toMatchObject({ status: 'running', session: 2 })
    expect(back.body.stage.sceneId).toBe(FIRST)
    expect(row(back.body, ANA_CHARACTER).grit).toBe(2)
    expect(count(row(back.body, ANA_CHARACTER).chips as Record<string, number>)).toBe(party.sessionDraw)
    // Dread carries over: the GM draws once an adventure.
    expect(back.body.table.dread).toEqual(before.table.dread)
    expect(back.body.fight).toBeTruthy()
    expect(w.logLines().at(-1)).toMatch(/^Session 2 started\. Ash drew/)
  })

  it('is the GM’s alone to pause and resume, and only the other way round', async () => {
    const w = world()
    expect((await step(w, 'pause', 0, ANA)).status).toBe(403)
    expect((await step(w, 'resume', 0)).status).toBe(400)
    await step(w, 'pause', 0)
    expect((await step(w, 'pause', 1)).status).toBe(400)
    expect((await step(w, 'resume', 1, ANA)).status).toBe(403)
    expect((await step(w, 'resume', 0)).status).toBe(409)
  })

  it('locks the table for players while paused, but not their free dice, and lets the GM put things right', async () => {
    const w = world({ status: 'paused' })
    const mine = { character: { id: ANA_CHARACTER, set: { grit: 1 } } }
    const refused = await change(w, ANA, 0, mine)
    expect([refused.status, refused.body.error]).toEqual([403, 'Paused until the Game Master resumes.'])
    expect(w.states.size).toBe(0)
    expect((await change(w, GM, 0, mine)).status).toBe(200)
    expect((await change(w, ANA, 1, { dice: { throw: { d6: 1 } } })).status).toBe(200)
    expect((await change(w, GM, 2, { fight: { do: 'end' } })).status).toBe(400)
  })

  it('lets the GM only set the stage before the adventure starts', async () => {
    const w = world({ status: 'new' })
    expect((await change(w, ANA, 0, { character: { id: ANA_CHARACTER, set: { grit: 1 } } })).status).toBe(403)
    expect((await change(w, GM, 0, { character: { id: ANA_CHARACTER, set: { grit: 1 } } })).status).toBe(400)
    expect((await change(w, GM, 0, { stage: { sceneId: FIRST } })).status).toBe(200)
  })

  it('writes back both stays of a player who leaves and joins again', async () => {
    const w = world()
    const wounds = () => (w.characters.get(`${ANA}/${ANA_CHARACTER}`) as unknown as { wounds: string[] }).wounds
    await change(w, ANA, 0, { character: { id: ANA_CHARACTER, set: { wounds: ['Might'] } } })
    await w.call('DELETE', `/games/${G1}/members/EMBER-BAAA2`, ANA)
    expect(wounds()).toEqual(['Might'])
    w.pointers.set(`${ANA}/${G1}`, GM)
    w.chosen.set(`${ANA}/${G1}`, ANA_CHARACTER)
    w.games.set(G1, { ...w.games.get(G1)!, memberIds: [GM, BEN, ANA] })
    const rev = (await see(w)).body.rev
    expect((await change(w, ANA, rev, { character: { id: ANA_CHARACTER, set: { wounds: ['Might', 'Grace'] } } })).status).toBe(200)
    await step(w, 'end', rev + 1)
    expect(wounds()).toEqual(['Might', 'Grace'])
  })
})

describe('the end, and the next adventure', () => {
  it('finishes the Game and keeps what it played, for every member', async () => {
    const w = world({ status: 'new' })
    await step(w, 'start', 0)
    expect((await step(w, 'end', 1)).body.live.play).toMatchObject({ status: 'finished' })
    const { play } = (await see(w)).body
    expect(play.played).toEqual([{ title: BUILT_IN.title, startedAt: expect.any(String), endedAt: expect.any(String) }])
    expect((await step(w, 'end', 2)).status).toBe(400)
    expect((await change(w, ANA, 2, { character: { id: ANA_CHARACTER, set: { grit: 1 } } })).status).toBe(403)
  })

  it('moves on to the GM’s next adventure with the same members, the log and the history', async () => {
    const w = world()
    library(w)
    await step(w, 'end', 0)
    const r = await step(w, 'next', 1, GM, { adventure: { source: 'own', id: OWN } })
    expect(r.status, r.text).toBe(200)
    expect(r.body).toMatchObject({ play: { status: 'new', session: 0, played: [{ title: BUILT_IN.title }] }, stage: { sceneId: null, map: false } })
    expect(w.games.get(G1)).toMatchObject({ adventure: { source: 'own', id: OWN }, memberIds: [GM, ANA, BEN] })
    expect(w.nudges.map(n => n.message)).toContainEqual({ type: 'roster' })
    expect(w.logLines()).toEqual(['The adventure ended', 'Next adventure: The long way down'])
    // It starts with a draw of its own.
    expect(count((await step(w, 'start', 2)).body.table.dread)).toBe(2 * potDraw)
  })

  it('refuses a player, a stranger, a running adventure, one it can’t find and another GameSet’s', async () => {
    const w = world()
    library(w, { gameSet: 'fissionbreak' })
    const builtIn = { adventure: { source: 'builtin', id: BUILT_IN.id } }
    expect((await step(w, 'next', 0, GM, builtIn)).status).toBe(400)
    await step(w, 'end', 0)
    expect((await step(w, 'next', 1, ANA, builtIn)).status).toBe(403)
    expect((await step(w, 'next', 1, EVE, builtIn)).status).toBe(404)
    expect((await step(w, 'next', 0, GM, builtIn)).status).toBe(409)
    for (const adventure of [{ source: 'own', id: ANA_CHARACTER }, { source: 'own', id: OWN }, { source: 'builtin', id: 'nope' }, undefined]) {
      expect((await step(w, 'next', 1, GM, { adventure })).status).toBe(400)
    }
    expect(w.games.get(G1)!.adventure.id).toBe(BUILT_IN.id)
  })

  it('keeps a solo Game to built-in adventures', async () => {
    const w = world({ status: 'finished' })
    library(w)
    w.games.set(G1, { ...w.games.get(G1)!, solo: true, memberIds: [GM] })
    expect((await step(w, 'next', 0, GM, { adventure: { source: 'own', id: OWN } })).status).toBe(400)
    expect((await step(w, 'next', 0, GM, { adventure: { source: 'builtin', id: BUILT_IN.id } })).status).toBe(200)
  })

  it('offers the GM alone the next adventure of each Saga, past one that is gone', async () => {
    const w = world({ status: 'finished' })
    const now = { source: 'builtin' as const, id: BUILT_IN.id }
    library(w, { sagas: [
      { id: 's1', visibility: 'private', mythosId: null, summary: '', updatedAt: 'u', title: 'The Drift', gameSet: 'emberreach', adventures: [now, { source: 'own', id: ANA_CHARACTER }, { source: 'own', id: OWN }] },
      { id: 's2', visibility: 'private', mythosId: null, summary: '', updatedAt: 'u', title: 'Already over', gameSet: 'emberreach', adventures: [{ source: 'own', id: OWN }, now] },
      { id: 's3', visibility: 'private', mythosId: null, summary: '', updatedAt: 'u', title: 'Another game', gameSet: 'fissionbreak', adventures: [now, { source: 'own', id: OWN }] },
    ] })
    const r = await w.call('GET', `/games/${G1}/live/next`, GM)
    expect(r.body).toEqual({ sagas: [{ saga: 'The Drift', adventure: { source: 'own', id: OWN }, title: 'The long way down' }] })
    expect((await w.call('GET', `/games/${G1}/live/next`, ANA)).status).toBe(403)
    expect((await w.call('GET', `/games/${G1}/live/next`, EVE)).status).toBe(404)
  })

  it('changes the adventure from the settings only before it starts', async () => {
    const w = world()
    library(w)
    const draft = { name: 'Friday', adventure: { source: 'own', id: OWN }, visibility: 'private', solo: false }
    expect((await w.call('PUT', `/games/${G1}`, GM, draft)).status).toBe(409)
    expect((await w.call('PUT', `/games/${G1}`, GM, { ...draft, adventure: { source: 'builtin', id: BUILT_IN.id } })).status).toBe(200)
  })
})

describe('playOf', () => {
  it('reads a table saved before as under way once it has characters, and not started without', () => {
    expect(playOf(null).status).toBe('new')
    expect(playOf({ characters: {} }).status).toBe('new')
    expect(playOf({ characters: { a: {} } } as unknown as LiveState)).toMatchObject({ status: 'running', session: 1 })
  })

  it('keeps only the newest adventures played', async () => {
    const w = world()
    const played = Array.from({ length: KEPT_PLAYED }, (_, i) => ({ title: `${i}`, startedAt: null, endedAt: 'x' }))
    w.states.set(KEY, { rev: 1, runId: 'r', table: {}, stage: { sceneId: null, mapId: null, rev: 0 }, characters: {}, lastChange: null, updatedAt: 'x', play: { status: 'running', session: 1, startedAt: null, played } satisfies Play })
    const list = (await step(w, 'end', 1)).body.live.play.played
    expect(list).toHaveLength(KEPT_PLAYED)
    expect(list.at(-1).title).toBe(BUILT_IN.title)
  })
})
