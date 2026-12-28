import { describe, expect, it } from 'vitest'
import adventureData from '../../../data/adventure.json'
import {
  addScene, DEFAULT_ADVENTURE_GAMESET, emptyAdventure, problems, removeEnemy, removeNpc, rulesOf, setSceneEnemyCount, toggleSceneEnemy, toggleSceneNpc, updateScene,
} from './adventure.ts'
import { enemyFromLibrary, libraryOf, npcFromLibrary, registerLibrary, searchEnemies, searchNpcs, type LibraryEnemy } from './library.ts'

const LIBRARY = libraryOf(DEFAULT_ADVENTURE_GAMESET)!
const BESTIARY = LIBRARY.enemies.entries
const NPC_LIBRARY = LIBRARY.npcs.entries
const R = rulesOf()

const any = { text: '', tier: '', level: null }

describe('the libraries', () => {
  it('have unique ids and original content', () => {
    expect(new Set(BESTIARY.map(e => e.id)).size).toBe(BESTIARY.length)
    expect(new Set(NPC_LIBRARY.map(n => n.id)).size).toBe(NPC_LIBRARY.length)
    const text = JSON.stringify([BESTIARY, NPC_LIBRARY]).toLowerCase()
    for (const banned of ['beholder', 'dungeons', 'd&d', 'mind flayer', 'owlbear', 'goblin king']) expect(text).not.toContain(banned)
  })
  it('fit the adventure limits and tiers', () => {
    expect(BESTIARY.length).toBeLessThanOrEqual(80)
    for (const e of BESTIARY) {
      expect(adventureData.enemyTiers).toContain(e.tier)
      expect(e.levelMin).toBeLessThanOrEqual(e.levelMax)
      expect((e.traits as string[]).length).toBeLessThanOrEqual(adventureData.limits.maxTraits)
      expect(e.name.length).toBeLessThanOrEqual(adventureData.limits.nameMax)
    }
    for (const n of NPC_LIBRARY) expect(R.attitudes!.options.map(o => o.id)).toContain(n.attitude)
  })
  it('give a minion 1 Grit and a boss 60 or more', () => {
    for (const e of BESTIARY.filter(x => x.tier === 'minion')) expect(e.grit).toBe(1)
    for (const e of BESTIARY.filter(x => x.tier === 'boss')) expect(e.grit).toBeGreaterThanOrEqual(60)
  })
  it('cover every level band and tier', () => {
    for (let l = 1; l <= 10; l++) expect(searchEnemies({ ...any, level: l }, BESTIARY, R).length).toBeGreaterThan(0)
    for (const t of adventureData.enemyTiers) expect(searchEnemies({ ...any, tier: t }, BESTIARY, R).length).toBeGreaterThan(0)
  })
})

describe('search', () => {
  it('finds by name, tag and ability, ignoring case, needing every word', () => {
    expect(searchEnemies({ ...any, text: 'HOUND' }, BESTIARY, R).map(e => e.id)).toContain('skiphound')
    expect(searchEnemies({ ...any, text: 'soulless fear' }, BESTIARY, R).length).toBeGreaterThan(0)
    expect(searchEnemies({ ...any, text: 'hound zzzz' }, BESTIARY, R)).toEqual([])
  })
  it('filters by tier and by level', () => {
    expect(searchEnemies({ ...any, tier: 'boss' }, BESTIARY, R).every(e => e.tier === 'boss')).toBe(true)
    expect(searchEnemies({ ...any, level: 10 }, BESTIARY, R).every(e => e.levelMin <= 10 && e.levelMax >= 10)).toBe(true)
  })
  it('finds NPCs by role and attitude', () => {
    expect(searchNpcs({ text: 'innkeeper', attitude: '' }, NPC_LIBRARY).length).toBe(1)
    expect(searchNpcs({ text: '', attitude: 'hostile' }, NPC_LIBRARY).every(n => n.attitude === 'hostile')).toBe(true)
  })
})

describe('adding to an adventure', () => {
  it('copies an enemy without the search fields', () => {
    const copy = enemyFromLibrary(BESTIARY[0])
    expect(copy).not.toHaveProperty('tags')
    expect(copy).not.toHaveProperty('levelMin')
    ;(copy.traits as string[]).push('edited')
    expect(BESTIARY[0].traits).not.toContain('edited')
    expect(npcFromLibrary(NPC_LIBRARY[0])).not.toHaveProperty('tags')
  })
  it('puts enemies and NPCs in a scene, with a count between 1 and the limit', () => {
    let d = addScene({ ...emptyAdventure(), title: 'T', enemies: [enemyFromLibrary(BESTIARY[0])], npcs: [npcFromLibrary(NPC_LIBRARY[0])] })
    const [scene] = d.scenes
    d = toggleSceneEnemy(d, scene.id, BESTIARY[0].id)
    d = toggleSceneNpc(d, scene.id, NPC_LIBRARY[0].id)
    expect(d.scenes[0].enemies).toEqual([{ id: BESTIARY[0].id, count: 1 }])
    d = setSceneEnemyCount(d, scene.id, BESTIARY[0].id, 999)
    expect(d.scenes[0].enemies[0].count).toBe(adventureData.limits.maxCount)
    d = setSceneEnemyCount(d, scene.id, BESTIARY[0].id, 0)
    expect(d.scenes[0].enemies[0].count).toBe(1)
    d = toggleSceneEnemy(d, scene.id, BESTIARY[0].id)
    expect(d.scenes[0].enemies).toEqual([])
  })
  it('removing an enemy or NPC removes it from every scene', () => {
    let d = addScene({ ...emptyAdventure(), title: 'T', enemies: [enemyFromLibrary(BESTIARY[0])], npcs: [npcFromLibrary(NPC_LIBRARY[0])] })
    d = updateScene(d, d.scenes[0].id, { title: 'S', enemies: [{ id: BESTIARY[0].id, count: 2 }], npcs: [NPC_LIBRARY[0].id] })
    expect(problems(d)).toEqual([])
    d = removeNpc(removeEnemy(d, BESTIARY[0].id), NPC_LIBRARY[0].id)
    expect(d.scenes[0]).toMatchObject({ enemies: [], npcs: [] })
    expect(problems(d)).toEqual([])
  })
  it('flags a scene that points at something missing', () => {
    const d = updateScene(addScene({ ...emptyAdventure(), title: 'T' }), 'x', {})
    const bad = { ...d, scenes: [{ ...d.scenes[0], title: 'S', enemies: [{ id: 'ghost', count: 1 }] }] }
    expect(problems(bad).join(' ')).toMatch(/not in the adventure/)
  })
})

describe("a library is its GameSet's (VTTER-252)", () => {
  it('reads a made-up GameSet\'s foes, searches its own line fields, and copies them whole', () => {
    const foe = { id: 'a', name: 'Crane', tier: 'big', attributes: { brawn: 1 }, quirks: ['Swings wide'], notes: 'secret', levelMin: 1, levelMax: 2, tags: ['yard'] } as LibraryEnemy
    const rules = { ...R, foe: { ...R.foe, fields: [{ id: 'quirks', label: 'Quirks', type: 'lines' as const }, { id: 'notes', label: 'Notes', type: 'text' as const }] } }
    const remove = registerLibrary('testset', { enemies: { hint: 'crane', entries: [foe] }, npcs: { hint: '', entries: [] } })
    const { entries } = libraryOf('testset')!.enemies
    expect(searchEnemies({ ...any, text: 'yard swings' }, entries, rules)).toEqual([foe])
    expect(searchEnemies({ ...any, text: 'secret' }, entries, rules)).toEqual([])
    const copy = enemyFromLibrary(foe)
    expect(copy).toEqual({ id: 'a', name: 'Crane', tier: 'big', attributes: { brawn: 1 }, quirks: ['Swings wide'], notes: 'secret' })
    expect(copy.quirks).not.toBe(foe.quirks)
    remove()
    expect(libraryOf('testset')).toBeUndefined()
  })
})

describe('counters in the library (VTTER-370)', () => {
  it('gives every Boss a counter, the skills that study it and three clues, and nobody else an empty one', () => {
    const { enemies } = LIBRARY
    const bosses = enemies.entries.filter(e => e.tier === 'boss')
    expect(bosses.length).toBeGreaterThan(0)
    for (const b of bosses as unknown as Record<string, unknown>[]) {
      expect([b.id, !!b.counter, !!b.studiedWith, (b.clues as string[] | undefined)?.length]).toEqual([b.id, true, true, 3])
    }
    expect(enemies).not.toHaveProperty('adds')
  })
})
