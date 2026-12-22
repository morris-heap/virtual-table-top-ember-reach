// A scene for play (VTTER-222): the editor's helpers, what problems() says before a save, the app side of the migration
// of an old scene's one `text` field, and the import of a file. DCs and kinds come from /data.
import { describe, expect, it } from 'vitest'
import adventureData from '../../../data/adventure.json'
import core from '../../../data/core.json'
import type { Scene } from '../api/types.ts'
import {
  addCheck, addReward, addScene, checkLine, emptyAdventure, LIMITS, moveSlide, normaliseScene, problems, removeCheck, removeReward, rulesOf,
  setStageImages, setStageMap, stageImageIds, stageLabel, stageMapOf, updateCheck, updateReward,
} from './adventure.ts'
import { parseImport } from './adventureImport.ts'

const R = rulesOf()
const DIFFICULTIES = R.checks.difficulties

const MAP = '0b6f6a52-7a51-4f43-9d4c-2f7d1a0c9e11'
/** A different number each call, so two new ids never collide (a fixed one would make newSceneId loop for ever). */
const seq = () => { let n = 0; return () => (n++ % 97) / 97 }
const fixed = seq()
const withScene = () => {
  const d = addScene({ ...emptyAdventure(), title: 'The Cold Bell' }, fixed)
  d.scenes[0].title = 'Under the lake'
  return d
}
const firstId = (d: ReturnType<typeof withScene>) => d.scenes[0].id

describe('checks and rewards in a scene', () => {
  it('adds a Standard check by default and edits and removes it', () => {
    let d = withScene()
    const id = firstId(d)
    d = addCheck(d, id, fixed)
    const standard = core.difficulties.find(x => x.name === 'Standard')!.dc
    expect(d.scenes[0].checks).toEqual([expect.objectContaining({ dc: standard, kind: 'single', label: '' })])
    const checkId = d.scenes[0].checks[0].id
    d = updateCheck(d, id, checkId, { label: 'Find the clapper', kind: 'group' })
    expect(d.scenes[0].checks[0]).toMatchObject({ label: 'Find the clapper', kind: 'group' })
    expect(removeCheck(d, id, checkId).scenes[0].checks).toEqual([])
  })

  it('adds, edits and removes a reward', () => {
    let d = withScene()
    d = addReward(d, firstId(d), fixed)
    const rid = d.scenes[0].rewards[0].id
    expect(d.scenes[0].rewards[0].kind).toBe(adventureData.rewardKinds[0])
    d = updateReward(d, firstId(d), rid, { text: '50 silver each' })
    expect(d.scenes[0].rewards[0].text).toBe('50 silver each')
    expect(removeReward(d, firstId(d), rid).scenes[0].rewards).toEqual([])
  })

  it('reads a check as the GM calls it', () => {
    const hard = DIFFICULTIES.find(x => x.name === 'Hard')!
    expect(checkLine({ id: 'c', label: 'x', attribute: 'Wits', skill: 'Notice', dc: hard.dc, kind: 'group' }, R)).toBe(`Wits + Notice · DC ${hard.dc} Hard · group`)
    expect(checkLine({ id: 'c', label: 'x', attribute: 'Spirit', skill: '', dc: hard.dc, kind: 'single' }, R)).toBe(`Spirit · DC ${hard.dc} Hard`)
  })
})

describe("a scene's stage item", () => {
  it('puts one of my maps on the stage, or nothing', () => {
    let d = withScene()
    d = setStageMap(d, firstId(d), { id: MAP })
    expect(d.scenes[0].stage).toEqual({ kind: 'map', map: { source: 'own', id: MAP } })
    expect(stageMapOf(d.scenes[0])).toBe(MAP)
    expect(stageLabel(d.scenes[0], () => 'The vent')).toBe('Map: The vent')
    expect(stageLabel(d.scenes[0], () => undefined)).toBe('Map: a map no longer available')
    d = setStageMap(d, firstId(d), null)
    expect(d.scenes[0].stage).toEqual({ kind: 'none' })
    expect(stageMapOf(d.scenes[0])).toBeNull()
  })

  it('puts a built-in map on the stage, and says so where its name is not known (VTTER-225)', () => {
    let d = withScene()
    d = setStageMap(d, firstId(d), { id: 'old-forge', builtIn: true })
    expect(d.scenes[0].stage).toEqual({ kind: 'map', map: { source: 'builtin', id: 'old-forge' } })
    expect(stageLabel(d.scenes[0], () => undefined)).toBe('Map: a built-in map')
  })
})

describe('problems() for a scene', () => {
  it('names an unlabelled check, an empty reward and text over the limits, and nothing for a clean scene', () => {
    let d = withScene()
    expect(problems(d)).toEqual([])
    d = addReward(addCheck(d, firstId(d), fixed), firstId(d), fixed)
    expect(problems(d)).toEqual(expect.arrayContaining(['Scene 1 has a check with no label.', 'Scene 1 has an empty reward.']))
    d.scenes[0].gmNotes = 'x'.repeat(LIMITS.gmNotesMax + 1)
    d.scenes[0].readAloud = 'x'.repeat(LIMITS.readAloudMax + 1)
    expect(problems(d)).toContain(`Scene 1's read-aloud text can be at most ${LIMITS.readAloudMax} characters.`)
    expect(problems(d)).toContain(`Scene 1's GM notes can be at most ${LIMITS.gmNotesMax} characters.`)
  })

  it("names a check whose DC isn't one of the difficulties", () => {
    let d = withScene()
    d = addCheck(d, firstId(d), fixed)
    d = updateCheck(d, firstId(d), d.scenes[0].checks[0].id, { label: 'x', dc: DIFFICULTIES[0].dc + 1 })
    expect(problems(d)).toContain("Scene 1 has a check whose DC isn't one of the difficulties.")
  })
})

describe("an old scene's one text field in the app", () => {
  it('opens as GM notes, never as read-aloud text', () => {
    const old = { id: 'bell', title: 'Under', type: 'exploration', text: 'The bell is cursed.', enemies: [], npcs: [] } as unknown as Scene
    const s = normaliseScene(old)
    expect(s).toMatchObject({ gmNotes: 'The bell is cursed.', readAloud: '', checks: [], rewards: [], stage: { kind: 'none' } })
    expect(s).not.toHaveProperty('text')
  })

  it('is read as GM notes from an imported file, which never names a stage map', () => {
    const r = parseImport(JSON.stringify({
      title: 'The Cold Bell',
      scenes: [
        { title: 'Old style', type: 'exploration', text: 'Secret notes' },
        {
          title: 'New style', type: 'social', readAloud: 'Hello.', gmNotes: 'She lies.',
          checks: [{ label: 'Spot the lie', attribute: 'wits', skill: 'insight', dc: 12, kind: 'contest' }],
          rewards: [{ kind: 'item', text: 'A key' }], stage: { kind: 'map', map: { source: 'own', id: MAP } },
        },
      ],
    }), seq())
    if (!r.ok) throw new Error(r.errors.join(' '))
    expect(r.draft.scenes[0]).toMatchObject({ gmNotes: 'Secret notes', readAloud: '' })
    expect(r.draft.scenes[1]).toMatchObject({
      readAloud: 'Hello.', gmNotes: 'She lies.',
      checks: [{ label: 'Spot the lie', attribute: 'Wits', skill: 'Insight', dc: 12, kind: 'contest' }],
      rewards: [{ kind: 'item', text: 'A key' }], stage: { kind: 'none' },
    })
  })
})

describe("a scene's images (VTTER-223)", () => {
  it('are one image or a deck in order, up to the limit, and nothing when there are none', () => {
    const d = withScene()
    const stage = (kind: 'image' | 'slides', ids: string[]) => setStageImages(d, firstId(d), kind, ids).scenes[0]
    expect(stage('image', ['a', 'b']).stage).toEqual({ kind: 'image', imageId: 'a' })
    expect(stageImageIds(stage('image', ['a']))).toEqual(['a'])
    expect(stageImageIds(stage('slides', ['b', 'a']))).toEqual(['b', 'a'])
    expect(stageImageIds(stage('slides', Array(LIMITS.maxSlides + 1).fill('a')))).toHaveLength(LIMITS.maxSlides)
    expect(stage('slides', []).stage).toEqual({ kind: 'none' })
    expect(stageImageIds(d.scenes[0])).toEqual([])
  })

  it('move one place at a time, and stay put at the ends', () => {
    expect(moveSlide(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c'])
    expect(moveSlide(['a', 'b'], 0, -1)).toEqual(['a', 'b'])
    expect(moveSlide(['a', 'b'], 1, 1)).toEqual(['a', 'b'])
  })
})
