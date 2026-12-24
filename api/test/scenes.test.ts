// Scenes for play and the stage (VTTER-222, decision 2026-12-18): the scene parser and the migration of an old scene's one
// `text` field, the map checks on save and delete, the GM-only stage change on the live table, and the Game map route that
// serves the stage map, whole to the GM and through playerViewOfMap to everyone else.
import { describe, expect, it } from 'vitest'
import adventureData from '../../data/adventure.json'
import character from '../../data/character.json'
import core from '../../data/core.json'
import pocketwarden from '../../data/adventures/pocketwarden.json'
import { parseAdventure, type AdventureDraft, type AdventureRecord } from '../src/adventure.ts'
import { findBuiltIn, fullBuiltIn } from '../src/built-in.ts'
import type { GameRecord } from '../src/game.ts'
import { handle, type AdventureStore, type Deps, type GameStore, type LiveStore, type MapStore, type ProfileStore } from '../src/handler.ts'
import type { LiveNudge, LiveState } from '../src/live.ts'
import { parseMap, type MapRecord } from '../src/map.ts'
import { migrateAdventure, migrateScene } from '../src/migrate.ts'
import { stageMapId } from '../src/adventure.ts'

const ORIGIN = 'https://emberreach.morris-heap.com'
// Cognito-style ids, so a test can assert none of them ever appears in a response.
const GM = 'sub-gm-0001'
const ANA = 'sub-ana-0002'
const EVE = 'sub-eve-0004' // never a member
const GAME = '11111111-1111-4111-8111-111111111111'
const ADV = '33333333-3333-4333-8333-333333333333'
const VENT = '55555555-5555-4555-8555-555555555551'
const LAIR = '55555555-5555-4555-8555-555555555552'
const EVES_MAP = '55555555-5555-4555-8555-555555555559'

const STANDARD = core.difficulties.find(d => d.name === 'Standard')!.dc

const scene = (extra: Record<string, unknown> = {}) => ({ id: 'the-vent', title: 'The vent', type: 'exploration', ...extra })
const adventure = (scenes: unknown[], extra: Record<string, unknown> = {}) => ({ title: 'The Cold Bell', scenes, ...extra })

/** A map with one of everything a player must never receive: a GM-only object with a note, a foe, a Hidden trap, a note. */
const ventMap = (name = 'The vent') => parseMap({
  schemaVersion: 1, name, size: 'small', width: 30, height: 30,
  objects: [
    { id: 'o1', kind: 'enclosure', type: 'cavern', name: 'The Forge vent', at: [0, 900] },
    { id: 'o2', kind: 'space', type: 'rock-floor', on: 'o1', at: [0, 900] },
    { id: 'o6', kind: 'space', type: 'steam-vents', name: 'Steam vents', on: 'o1', at: [342, 3], gmOnly: true, note: 'Notice DC 12 to spot.' },
    { id: 'o7', kind: 'entity', type: 'foe', on: 'o1', at: [377, 1], ref: { foe: 'Unwoken Sentry' } },
    { id: 'o8', kind: 'static', type: 'spike-pit', name: 'The pit', on: 'o1', at: [40, 1] },
    { id: 'o9', kind: 'static', type: 'statue', name: 'Old statue', on: 'o1', at: [50, 1], note: 'The key is inside.' },
  ],
})

describe('the scene parser (VTTER-222)', () => {
  it('reads read-aloud text, GM notes, checks, rewards and a stage map, field by field', () => {
    const d = parseAdventure(adventure([scene({
      readAloud: ' Cold air rises. ', gmNotes: 'Gravity flips in patches.', extra: 'dropped',
      checks: [{ id: 'climb', label: 'Climb down', attribute: 'Might', skill: 'Athletics', dc: STANDARD, kind: 'group', ownerId: 'x' }],
      rewards: [{ id: 'silver', kind: 'treasure', text: '50 silver each' }],
      stage: { kind: 'map', map: { source: 'own', id: VENT.toUpperCase() }, note: 'dropped' },
    })]))
    expect(d.scenes[0]).toEqual({
      id: 'the-vent', title: 'The vent', type: 'exploration', readAloud: 'Cold air rises.', gmNotes: 'Gravity flips in patches.',
      checks: [{ id: 'climb', label: 'Climb down', attribute: 'Might', skill: 'Athletics', dc: STANDARD, kind: 'group' }],
      rewards: [{ id: 'silver', kind: 'treasure', text: '50 silver each' }],
      enemies: [], npcs: [], stage: { kind: 'map', map: { source: 'own', id: VENT } },
    })
  })

  it('gives a new scene empty lists and nothing on the stage', () => {
    expect(parseAdventure(adventure([scene()])).scenes[0]).toMatchObject({ readAloud: '', gmNotes: '', checks: [], rewards: [], stage: { kind: 'none' } })
  })

  it('accepts every listed difficulty and refuses a DC between them', () => {
    for (const { dc } of core.difficulties) {
      expect(parseAdventure(adventure([scene({ checks: [{ id: 'c', label: 'x', attribute: 'Wits', dc }] })])).scenes[0].checks[0].dc).toBe(dc)
    }
    expect(() => parseAdventure(adventure([scene({ checks: [{ id: 'c', label: 'x', attribute: 'Wits', dc: STANDARD + 2 }] })]))).toThrow(/must be one of/)
  })

  it('takes an Attribute and a skill only from /data, and no skill for an Attribute-only Test', () => {
    const check = (extra: Record<string, unknown>) => parseAdventure(adventure([scene({ checks: [{ id: 'c', label: 'x', dc: STANDARD, ...extra }] })]))
    expect(check({ attribute: core.attributes[5], skill: character.skills[0] }).scenes[0].checks[0]).toMatchObject({ attribute: core.attributes[5], skill: character.skills[0] })
    expect(check({ attribute: 'Wits' }).scenes[0].checks[0].skill).toBe('')
    expect(() => check({ attribute: 'Luck' })).toThrow(/attribute must be one of/)
    expect(() => check({ attribute: 'Wits', skill: 'Lockpicking' })).toThrow(/skill must be one of/)
    expect(() => check({ attribute: 'Wits', kind: 'opposed' })).toThrow(/kind must be one of/)
    expect(() => check({ attribute: 'Wits', label: '' })).toThrow(/label/)
  })

  it('holds checks and rewards to their limits and their ids to one each per scene', () => {
    const many = (n: number, f: (i: number) => object) => Array.from({ length: n }, (_, i) => f(i))
    const check = (i: number) => ({ id: `c${i}`, label: 'x', attribute: 'Wits', dc: STANDARD })
    const reward = (i: number) => ({ id: `r${i}`, text: 'x' })
    expect(parseAdventure(adventure([scene({ checks: many(adventureData.limits.maxSceneChecks, check) })])).scenes[0].checks).toHaveLength(adventureData.limits.maxSceneChecks)
    expect(() => parseAdventure(adventure([scene({ checks: many(adventureData.limits.maxSceneChecks + 1, check) })]))).toThrow(/at most/)
    expect(() => parseAdventure(adventure([scene({ rewards: many(adventureData.limits.maxSceneRewards + 1, reward) })]))).toThrow(/at most/)
    expect(() => parseAdventure(adventure([scene({ checks: [check(1), check(1)] })]))).toThrow(/used twice/)
    expect(() => parseAdventure(adventure([scene({ rewards: [{ id: 'r', kind: 'gold', text: 'x' }] })]))).toThrow(/kind must be one of/)
  })

  it('holds read-aloud text and GM notes to their own limits', () => {
    const { readAloudMax, gmNotesMax } = adventureData.limits
    expect(parseAdventure(adventure([scene({ gmNotes: 'x'.repeat(gmNotesMax) })])).scenes[0].gmNotes).toHaveLength(gmNotesMax)
    expect(() => parseAdventure(adventure([scene({ gmNotes: 'x'.repeat(gmNotesMax + 1) })]))).toThrow(/gmNotes/)
    expect(() => parseAdventure(adventure([scene({ readAloud: 'x'.repeat(readAloudMax + 1) })]))).toThrow(/readAloud/)
  })

  it('takes one stage item: a map by UUID, an image, slides or nothing', () => {
    const stage = (s: unknown) => parseAdventure(adventure([scene({ stage: s })])).scenes[0].stage
    expect(stage({ kind: 'none' })).toEqual({ kind: 'none' })
    expect(stage({ kind: 'image', imageId: 'bell-tower' })).toEqual({ kind: 'image', imageId: 'bell-tower' })
    expect(stage({ kind: 'slides', imageIds: ['one', 'two'] })).toEqual({ kind: 'slides', imageIds: ['one', 'two'] })
    expect(() => stage({ kind: 'map', map: { source: 'own', id: 'not-a-uuid' } })).toThrow(/UUID/)
    expect(() => stage({ kind: 'map', map: { source: 'theirs', id: VENT } })).toThrow(/source must be one of/)
    expect(() => stage({ kind: 'map', map: { source: 'builtin', id: VENT } })).toThrow(/built-in map's id/)
    expect(() => stage({ kind: 'slides', imageIds: [] })).toThrow(/at least one/)
    expect(() => stage({ kind: 'slides', imageIds: Array(adventureData.limits.maxSlides + 1).fill('x') })).toThrow(/at most/)
    expect(() => stage({ kind: 'video' })).toThrow(/kind must be one of/)
  })
})

describe("an old scene's one text field (VTTER-222)", () => {
  const old = { id: 'bell', title: 'Under the lake', type: 'exploration', text: 'The bell is cursed.', enemies: [], npcs: [] }

  it('becomes GM notes, never read-aloud text, and `text` is gone', () => {
    const s = migrateScene(old)
    expect(s).toMatchObject({ gmNotes: 'The bell is cursed.', readAloud: '', checks: [], rewards: [], stage: { kind: 'none' } })
    expect(s).not.toHaveProperty('text')
  })

  it('is safe to run twice, and never overwrites GM notes already there', () => {
    expect(migrateScene(migrateScene(old))).toEqual(migrateScene(old))
    expect(migrateScene({ ...old, gmNotes: 'Newer notes' })).toMatchObject({ gmNotes: 'Newer notes' })
  })

  it('is migrated when a tab running the old app saves it', () => {
    expect(parseAdventure(adventure([old])).scenes[0]).toMatchObject({ gmNotes: 'The bell is cursed.', readAloud: '' })
  })

  it('is migrated when an adventure is read', () => {
    expect(migrateAdventure({ scenes: [old] }).scenes[0]).toMatchObject({ gmNotes: 'The bell is cursed.', readAloud: '' })
  })

  it('is not in a built-in file any more: the full adventure is sent with the text it was written with', () => {
    const full = fullBuiltIn(findBuiltIn('pocketwarden')!)
    expect(full.scenes.map(s => [s.readAloud, s.gmNotes])).toEqual(pocketwarden.scenes.map(s => [s.readAloud, s.gmNotes]))
    expect(full.scenes.every(s => !('text' in s))).toBe(true)
  })
})

function world() {
  const adventures = new Map<string, AdventureRecord>()
  const adventureStore: AdventureStore = {
    list: async () => [],
    get: async (o, id) => adventures.get(`${o}/${id}`) ?? null,
    save: async (o, id, d: AdventureDraft) => {
      const r = { ...d, images: adventures.get(`${o}/${id}`)?.images, id, ownerId: o, createdAt: 'x', updatedAt: 'x' }
      adventures.set(`${o}/${id}`, r)
      return r
    },
    delete: async (o, id) => adventures.delete(`${o}/${id}`),
    mapUses: async o => new Map([...adventures.values()]
      .filter(a => a.ownerId === o).flatMap(a => a.scenes.map(s => [stageMapId(s) ?? '', [{ id: a.id, title: a.title }]] as [string, { id: string; title: string }[]]))),
    addImage: async () => false,
    removeImage: async () => {},
  }
  const maps = new Map<string, MapRecord>()
  const addMap = (o: string, id: string, name: string) => maps.set(`${o}/${id}`, { ...ventMap(name), id, createdAt: 'x', updatedAt: 'x' })
  addMap(GM, VENT, 'The vent')
  addMap(GM, LAIR, 'The lair')
  addMap(EVE, EVES_MAP, "Eve's map")
  const mapStore = {
    list: async (o: string) => [...maps.entries()].filter(([k]) => k.startsWith(`${o}/`)).map(([, m]) => ({ id: m.id, name: m.name, size: m.size, width: m.width, height: m.height, updatedAt: m.updatedAt, gameSet: m.gameSet })),
    get: async (o: string, id: string) => maps.get(`${o}/${id}`) ?? null,
    save: async () => { throw new Error('unused') },
    delete: async (o: string, id: string) => maps.delete(`${o}/${id}`),
  } as unknown as MapStore

  const profiles = Object.fromEntries([GM, ANA, EVE].map((id, i) => [id, { displayName: id, gameMaster: id === GM, playerId: `EMBER-00${i}A1`, createdAt: 'x', updatedAt: 'x' }]))
  const profileStore = { getOrCreate: async (o: string) => profiles[o], peek: async (o: string) => profiles[o] ?? null } as unknown as ProfileStore
  const game = { id: GAME, ownerId: GM, name: 'Friday', adventure: { source: 'own', id: ADV }, visibility: 'private', solo: false, listed: false, memberIds: [GM, ANA], createdAt: 'x', updatedAt: 'x' } as GameRecord
  const gameStore = {
    getForMember: async (u: string, id: string) => (id === GAME && game.memberIds.includes(u) ? game : null),
    charactersOf: async () => ({}),
  } as unknown as GameStore

  const states = new Map<string, LiveState>()
  const liveStore = {
    get: async (gm: string, id: string) => structuredClone(states.get(`${gm}/${id}`) ?? null),
    save: async (gm: string, id: string, state: LiveState) => {
      if ((states.get(`${gm}/${id}`)?.rev ?? 0) !== state.rev - 1) return false
      states.set(`${gm}/${id}`, structuredClone(state))
      return true
    },
  } as unknown as LiveStore
  const nudges: LiveNudge[] = []

  const deps: Deps = {
    store: {} as never, profiles: profileStore, games: gameStore, adventures: adventureStore, maps: mapStore,
    presence: { beat: async () => {}, presenceOf: async () => ({}) }, friends: {} as never, chat: {} as never, portraits: {} as never,
    live: { store: liveStore, nudge: async (_g, _m, message) => { nudges.push(message) }, socketUrl: null },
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
  return { call, adventures, maps, states, nudges, game }
}

const mapStage = (id: string) => ({ kind: 'map', map: { source: 'own', id } })
/** The GM's adventure: a scene with the vent map on its stage, and one with nothing. */
const gmAdventure = () => adventure([
  scene({ stage: mapStage(VENT), gmNotes: 'Gravity flips.' }),
  scene({ id: 'cold-village', title: 'The cold village', type: 'social' }),
])

describe('saving an adventure and deleting a map (VTTER-222)', () => {
  it("saves a scene that puts one of the author's own maps on the stage", async () => {
    const w = world()
    const r = await w.call('PUT', `/adventures/${ADV}`, GM, gmAdventure())
    expect(r.status).toBe(200)
    expect(r.body.scenes[0].stage).toEqual(mapStage(VENT))
  })

  it("refuses a scene that names someone else's map, or a map that doesn't exist", async () => {
    const w = world()
    for (const id of [EVES_MAP, '55555555-5555-4555-8555-000000000000']) {
      const r = await w.call('PUT', `/adventures/${ADV}`, GM, adventure([scene({ stage: mapStage(id) })]))
      expect(r.status).toBe(400)
      expect(r.body.error).toMatch(/map for scene "The vent" was not found/)
    }
    expect(w.adventures.size).toBe(0)
  })

  it('refuses a map made for another game, in a scene and on the stage (VTTER-141)', async () => {
    const w = world()
    const lair = w.maps.get(`${GM}/${LAIR}`)!
    w.maps.set(`${GM}/${LAIR}`, { ...lair, gameSet: 'fissionbreak', objects: [] })
    const inScene = await w.call('PUT', `/adventures/${ADV}`, GM, adventure([scene({ stage: mapStage(LAIR) })]))
    expect(inScene.status).toBe(400)
    expect(inScene.body.error).toMatch(/different game than this adventure/)
    const onStage = await w.call('POST', `/games/${GAME}/live`, GM, { rev: 0, stage: { sceneId: null, mapId: LAIR } })
    expect(onStage.status).toBe(400)
    expect(onStage.body.error).toMatch(/different game than this Game/)
    expect(w.states.size).toBe(0)
  })

  it('refuses to delete a map a scene uses, naming the adventure, and deletes it once no scene does', async () => {
    const w = world()
    await w.call('PUT', `/adventures/${ADV}`, GM, gmAdventure())
    const refused = await w.call('DELETE', `/maps/${VENT}`, GM)
    expect(refused.status).toBe(409)
    expect(refused.body.error).toContain('"The Cold Bell"')
    expect(w.maps.has(`${GM}/${VENT}`)).toBe(true)

    expect((await w.call('DELETE', `/maps/${LAIR}`, GM)).status).toBe(204)
    await w.call('PUT', `/adventures/${ADV}`, GM, adventure([scene()]))
    expect((await w.call('DELETE', `/maps/${VENT}`, GM)).status).toBe(204)
  })
})

describe('the stage on the live table (VTTER-222)', () => {
  const ready = async () => {
    const w = world()
    await w.call('PUT', `/adventures/${ADV}`, GM, gmAdventure())
    return w
  }

  it("moving to a scene puts up that scene's map; the GM sees the scene, a player only that a map is up", async () => {
    const w = await ready()
    const r = await w.call('POST', `/games/${GAME}/live`, GM, { rev: 0, stage: { sceneId: 'the-vent' } })
    expect(r.status).toBe(200)
    expect(r.body.stage).toEqual({ map: true, rev: 1, sceneId: 'the-vent', mapId: VENT })
    expect(w.nudges).toContainEqual({ type: 'changed', rev: 1 })

    const ana = await w.call('GET', `/games/${GAME}/live`, ANA)
    expect(ana.body.stage).toEqual({ map: true, rev: 1 })
    expect(ana.text).not.toContain('the-vent')
    expect(ana.text).not.toContain(VENT)
    expect(ana.body.lastChange.what).toBe('The stage changed')
  })

  it('moving to a scene with no map clears the stage', async () => {
    const w = await ready()
    await w.call('POST', `/games/${GAME}/live`, GM, { rev: 0, stage: { sceneId: 'the-vent' } })
    const r = await w.call('POST', `/games/${GAME}/live`, GM, { rev: 1, stage: { sceneId: 'cold-village' } })
    expect(r.body.stage).toMatchObject({ map: false, sceneId: 'cold-village', mapId: null, rev: 2 })
  })

  it("lets the GM put another of their maps up off-script, or none, but never someone else's", async () => {
    const w = await ready()
    const other = await w.call('POST', `/games/${GAME}/live`, GM, { rev: 0, stage: { sceneId: 'cold-village', mapId: LAIR } })
    expect(other.body.stage).toMatchObject({ sceneId: 'cold-village', mapId: LAIR })
    const none = await w.call('POST', `/games/${GAME}/live`, GM, { rev: 1, stage: { sceneId: 'cold-village', mapId: null } })
    expect(none.body.stage).toMatchObject({ map: false, mapId: null })
    const eves = await w.call('POST', `/games/${GAME}/live`, GM, { rev: 2, stage: { sceneId: null, mapId: EVES_MAP } })
    expect(eves.status).toBe(400)
  })

  it('refuses a stage change from a player, a scene not in the adventure, and a stale change', async () => {
    const w = await ready()
    expect((await w.call('POST', `/games/${GAME}/live`, ANA, { rev: 0, stage: { sceneId: 'the-vent' } })).status).toBe(403)
    expect((await w.call('POST', `/games/${GAME}/live`, GM, { rev: 0, stage: { sceneId: 'no-such-scene' } })).status).toBe(400)
    expect(w.states.size).toBe(0)
    await w.call('POST', `/games/${GAME}/live`, GM, { rev: 0, stage: { sceneId: 'the-vent' } })
    expect((await w.call('POST', `/games/${GAME}/live`, GM, { rev: 0, stage: { sceneId: 'cold-village' } })).status).toBe(409)
    expect(w.states.get(`${GM}/${GAME}`)?.stage.sceneId).toBe('the-vent')
  })
})

describe('players see the stage, never the scene (VTTER-221)', () => {
  /** Move to every scene in turn, and gather all a member is sent of the Game and its live table after each move. */
  const playThrough = async (w: ReturnType<typeof world>, sceneIds: string[], who: string) => {
    const sent: string[] = []
    for (const [rev, sceneId] of sceneIds.entries()) {
      expect((await w.call('POST', `/games/${GAME}/live`, GM, { rev, stage: { sceneId } })).status).toBe(200)
      for (const path of [`/games/${GAME}`, `/games/${GAME}/live`]) {
        const r = await w.call('GET', path, who)
        expect(r.status).toBe(200)
        sent.push(r.text)
      }
    }
    return sent.join('\n')
  }

  it("sends a player no scene's title, id, text, check, reward or stage item, whatever scene the GM moves to", async () => {
    const w = world()
    const full = (id: string, stage: object) => scene({
      id: `id-${id}`, title: `TITLE-${id}`, readAloud: `ALOUD-${id}`, gmNotes: `NOTES-${id}`, stage,
      checks: [{ id: 'spot', label: `CHECK-${id}`, attribute: 'Wits', skill: '', dc: 16, kind: 'single' }],
      rewards: [{ id: 'purse', kind: 'treasure', text: `REWARD-${id}` }],
    })
    const scenes = [
      full('map', mapStage(VENT)), full('image', { kind: 'image', imageId: 'picture-one' }),
      full('slides', { kind: 'slides', imageIds: ['picture-two', 'picture-three'] }), full('nothing', { kind: 'none' }),
    ]
    await w.call('PUT', `/adventures/${ADV}`, GM, adventure([]))
    w.adventures.get(`${GM}/${ADV}`)!.images = ['picture-one', 'picture-two', 'picture-three'].map(id => ({ id, name: id }))
    expect((await w.call('PUT', `/adventures/${ADV}`, GM, adventure(scenes))).status).toBe(200)
    const player = await playThrough(w, scenes.map(s => String((s as { id: string }).id)), ANA)
    expect(player).not.toMatch(/TITLE-|ALOUD-|NOTES-|CHECK-|REWARD-|id-(map|image|slides|nothing)|picture-|"dc"|"scenes"|"sceneId"/)
    expect(player).not.toContain(VENT)
    // The GM has it all.
    const gm = (await w.call('GET', `/games/${GAME}`, GM)).text
    for (const id of ['map', 'image', 'slides', 'nothing']) for (const k of ['TITLE', 'ALOUD', 'NOTES', 'CHECK', 'REWARD']) expect(gm).toContain(`${k}-${id}`)
  })

  it('sends a player of the Pocketwarden no secret and no DC, and the GM the full adventure', async () => {
    const w = world()
    w.game.adventure = { source: 'builtin', id: 'pocketwarden' }
    const full = fullBuiltIn(findBuiltIn('pocketwarden')!)
    const player = await playThrough(w, full.scenes.map(s => s.id), ANA)
    expect(player).not.toMatch(/\bDC\b|"(dc|gmNotes|readAloud|checks|rewards|enemies|npcs|secret|scenes|hooks)"/)
    // The last scene is named for the adventure, whose own title players do see.
    const titles = full.scenes.map(s => s.title).filter(t => t !== full.title)
    expect(titles.length).toBeGreaterThan(0)
    const secrets = [...titles, ...full.scenes.map(s => s.gmNotes), ...full.npcs.flatMap(n => [n.name, n.secret]), ...full.enemies.map(e => e.name).filter(n => n !== full.title), ...full.hooks]
    for (const text of secrets.filter(Boolean)) expect(player).not.toContain(JSON.stringify(text).slice(1, -1))

    const gm = await w.call('GET', `/games/${GAME}`, GM)
    expect(gm.body.adventureContent.scenes).toEqual(JSON.parse(JSON.stringify(full.scenes)))
    expect(gm.body.adventureContent.npcs[0].secret).toBe(full.npcs[0].secret)
  })

  it('sends a solo player the read-aloud text, since no GM is there to read it', async () => {
    const w = world()
    await w.call('PUT', `/adventures/${ADV}`, GM, adventure([scene({ readAloud: 'Steam hisses.' })]))
    w.game.solo = true
    w.game.memberIds = [GM]
    expect((await w.call('GET', `/games/${GAME}`, GM)).body.adventureContent.scenes[0].readAloud).toBe('Steam hisses.')
  })
})

describe('GET /games/:id/stage/map (VTTER-222)', () => {
  const staged = async () => {
    const w = world()
    await w.call('PUT', `/adventures/${ADV}`, GM, gmAdventure())
    await w.call('POST', `/games/${GAME}/live`, GM, { rev: 0, stage: { sceneId: 'the-vent' } })
    return w
  }

  it('gives the GM the whole map', async () => {
    const r = await (await staged()).call('GET', `/games/${GAME}/stage/map`, GM)
    expect(r.status).toBe(200)
    expect(r.body.objects.map((o: { id: string }) => o.id)).toEqual(['o1', 'o2', 'o6', 'o7', 'o8', 'o9'])
    expect(r.text).toContain('Notice DC 12')
  })

  it('gives a player the player view: no GM-only object, no foe, no Hidden trap, no note', async () => {
    const r = await (await staged()).call('GET', `/games/${GAME}/stage/map`, ANA)
    expect(r.status).toBe(200)
    expect(r.body.objects.map((o: { id: string }) => o.id)).toEqual(['o1', 'o2', 'o9'])
    expect(r.text).not.toMatch(/Steam vents|Notice DC|Unwoken Sentry|The pit|The key is inside|"note"|gmOnly/)
  })

  it('never sends a Cognito id', async () => {
    const w = await staged()
    for (const who of [GM, ANA]) {
      const r = await w.call('GET', `/games/${GAME}/stage/map`, who)
      for (const sub of [GM, ANA, EVE]) expect(r.text).not.toContain(sub)
    }
  })

  it('is the same 404 for a non-member, an empty stage and a deleted map', async () => {
    const w = await staged()
    expect((await w.call('GET', `/games/${GAME}/stage/map`, EVE)).status).toBe(404)

    const empty = world()
    expect((await empty.call('GET', `/games/${GAME}/stage/map`, ANA)).status).toBe(404)

    w.maps.delete(`${GM}/${VENT}`)
    expect((await w.call('GET', `/games/${GAME}/stage/map`, ANA)).status).toBe(404)
  })
})
