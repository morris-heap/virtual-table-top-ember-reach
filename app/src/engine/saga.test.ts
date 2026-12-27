import { describe, expect, it } from 'vitest'
import character from '../../../data/character.json'
import sagaData from '../../../data/saga.json'
import type { AdventureSummary, BuiltInSummary, SagaEntry } from '../api/types.ts'
import {
  addableAdventures, draftOfSaga, emptySaga, isAnyLevel, isFull, withOwnAdventure, levelDrops, moveEntry, removeAt, SAGA_VISIBILITIES, sagaProblems, sortByLevel,
  unsharedWithFriends, worldChoices, worldMissing,
} from './saga.ts'

const { min, max } = character.levels
const own = (id: string, levelMin: number, levelMax: number, visibility: 'private' | 'friends' = 'private'): SagaEntry =>
  ({ source: 'own', id, title: id, summary: '', levelMin, levelMax, visibility })
const missing = (id: string): SagaEntry => ({ source: 'own', id, missing: true })
const ids = (list: SagaEntry[]) => list.map(e => e.id)

describe('moveEntry and removeAt', () => {
  const list = ['a', 'b', 'c']
  it('moves one entry and keeps the rest in order', () => {
    expect(moveEntry(list, 0, 2)).toEqual(['b', 'c', 'a'])
    expect(moveEntry(list, 2, 1)).toEqual(['a', 'c', 'b'])
  })
  it('does nothing out of range', () => {
    expect(moveEntry(list, 0, -1)).toBe(list)
    expect(moveEntry(list, 2, 3)).toBe(list)
  })
  it('removes one entry', () => expect(removeAt(list, 1)).toEqual(['a', 'c']))
})

describe('isAnyLevel', () => {
  it('is the full range from /data, the default for a new adventure', () => {
    expect(isAnyLevel({ levelMin: min, levelMax: max })).toBe(true)
    expect(isAnyLevel({ levelMin: min, levelMax: max - 1 })).toBe(false)
    expect(isAnyLevel({ levelMin: min + 1, levelMax: max })).toBe(false)
  })
})

describe('sortByLevel', () => {
  it('sorts by lowest level, then highest, keeping equal ranges in the author\'s order', () => {
    const list = [own('c', 3, 4), own('a', 1, 3), own('b', 1, 2), own('a2', 1, 3)]
    expect(ids(sortByLevel(list))).toEqual(['b', 'a', 'a2', 'c'])
  })
  it('puts "Any level" and deleted adventures at the end, in their order', () => {
    const list = [own('any', min, max), missing('gone'), own('x', 5, 6), own('y', 2, 3)]
    expect(ids(sortByLevel(list))).toEqual(['y', 'x', 'any', 'gone'])
  })
})

describe('levelDrops', () => {
  it('marks an adventure that starts below the one before it', () => {
    expect(levelDrops([own('a', 3, 4), own('b', 1, 2), own('c', 5, 6), own('d', 5, 6)])).toEqual([1])
  })
  it('skips "Any level" and deleted adventures when comparing', () => {
    expect(levelDrops([own('a', 4, 5), own('any', min, max), missing('gone'), own('b', 2, 3)])).toEqual([3])
    expect(levelDrops([own('any', min, max), own('a', 2, 3)])).toEqual([])
  })
  it('finds nothing in a sorted list', () => {
    const list = [own('c', 3, 4), own('a', 1, 3), own('any', min, max)]
    expect(levelDrops(sortByLevel(list))).toEqual([])
  })
})

describe('unsharedWithFriends', () => {
  const adventures = [own('shared', 1, 2, 'friends'), own('secret', 2, 3), missing('gone'), { source: 'builtin', id: 'b', title: 'B', summary: '', levelMin: 1, levelMax: 2 } as SagaEntry]
  it('names own adventures friends cannot open while the Saga is shared', () => {
    expect(ids(unsharedWithFriends({ visibility: 'friends', adventures }))).toEqual(['secret'])
  })
  it('says nothing while the Saga is private', () => {
    expect(unsharedWithFriends({ visibility: 'private', adventures })).toEqual([])
  })
})

describe('addableAdventures', () => {
  const builtIns = [{ id: 'pocketwarden', title: 'P', summary: '', levelMin: 1, levelMax: 2, hours: '3', soloPlayable: true }] as BuiltInSummary[]
  const mine = [
    { id: 'a', title: 'A', summary: '', levelMin: 1, levelMax: 2, visibility: 'private', updatedAt: 'x' },
    { id: 'b', title: 'B', summary: '', levelMin: 1, levelMax: 2, visibility: 'friends', updatedAt: 'x' },
    { id: 'm', title: 'Mechs', summary: '', levelMin: 1, levelMax: 2, visibility: 'private', updatedAt: 'x', gameSet: 'fissionbreak' },
  ] as AdventureSummary[]
  it('offers built-ins and own adventures in the Saga\'s GameSet that are not in it yet', () => {
    const saga = { ...emptySaga(), adventures: [own('a', 1, 2)] }
    expect(addableAdventures(saga, mine, builtIns).map(e => `${e.source}:${e.id}`)).toEqual(['builtin:pocketwarden', 'own:b'])
  })
  it('lets one adventure be added to a second Saga', () => {
    const other = { ...emptySaga(), adventures: [] }
    expect(addableAdventures(other, mine, builtIns).map(e => e.id)).toContain('a')
  })
})

describe('the draft and its checks', () => {
  it('sends references only, in order', () => {
    const s = { ...emptySaga(), title: 'T', adventures: [own('a', 1, 2), missing('gone')] }
    expect(draftOfSaga(s).adventures).toEqual([{ source: 'own', id: 'a' }, { source: 'own', id: 'gone' }])
  })
  it('needs a title and keeps to the limits in /data', () => {
    expect(sagaProblems(emptySaga())).toHaveLength(1)
    const many = Array.from({ length: sagaData.limits.maxAdventures + 1 }, (_, i) => own(`a${i}`, 1, 2))
    expect(sagaProblems({ ...emptySaga(), title: 'T', adventures: many })).toHaveLength(1)
    expect(sagaProblems({ ...emptySaga(), title: 'T' })).toEqual([])
  })
  it('offers only the live visibilities: never public', () => {
    expect(SAGA_VISIBILITIES).toEqual(sagaData.liveVisibilities)
    expect(SAGA_VISIBILITIES).not.toContain('public')
  })
})

describe('adding an adventure written for a Saga (VTTER-318)', () => {
  const saga = { ...emptySaga('some-game'), title: 'T', summary: 'S', adventures: [own('a', 1, 2), missing('gone')] }
  it('puts it last, as a reference, and changes nothing else', () => {
    expect(withOwnAdventure(saga, 'new')).toEqual({
      ...draftOfSaga(saga), adventures: [{ source: 'own', id: 'a' }, { source: 'own', id: 'gone' }, { source: 'own', id: 'new' }],
    })
  })
  it('leaves one already in it where it is', () => expect(withOwnAdventure(saga, 'a')).toEqual(draftOfSaga(saga)))
  it('is full at the limit in /data', () => {
    const n = (count: number) => ({ adventures: Array.from({ length: count }, (_, i) => own(`a${i}`, 1, 2)) })
    expect(isFull(n(sagaData.limits.maxAdventures - 1))).toBe(false)
    expect(isFull(n(sagaData.limits.maxAdventures))).toBe(true)
  })
})

describe('the world a Saga is set in (VTTER-239)', () => {
  const W = '22222222-2222-4222-8222-222222222222'
  const m = (id: string, title: string, gameSet = 'emberreach') => ({ id, title, summary: '', gameSet, visibility: 'private' as const, entryCount: 0, updatedAt: 'u' })

  it('starts with none and sends the chosen one', () => {
    expect(emptySaga()).toMatchObject({ mythosId: null, mythos: null })
    expect(draftOfSaga({ ...emptySaga(), title: 'T', mythosId: W }).mythosId).toBe(W)
  })
  it("offers only the author's Mythoi in the Saga's GameSet, by title", () => {
    const choices = worldChoices(emptySaga(), [m('b', 'Zed'), m('c', 'Mechs', 'fissionbreak'), m('a', 'Ash')])
    expect(choices.map(x => x.title)).toEqual(['Ash', 'Zed'])
  })
  it('knows when the picked Mythos was deleted, and forgets it once another is picked', () => {
    const gone = { ...emptySaga(), mythosId: W, mythos: { id: W, missing: true as const } }
    expect(worldMissing(gone)).toBe(true)
    expect(worldMissing({ ...gone, mythos: { id: W, title: 'Isles' } })).toBe(false)
    expect(worldMissing({ ...gone, mythosId: 'other' })).toBe(false)
    expect(worldMissing(emptySaga())).toBe(false)
  })
})
