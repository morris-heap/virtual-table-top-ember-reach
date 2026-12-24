// Sagas by Mythos (VTTER-319): each one exactly once, whatever happened to its Mythos.
import { describe, expect, it } from 'vitest'
import type { MythosSummary, SagaEntry, SagaOnShelf } from '../api/types.ts'
import { DEFAULT_GAME_SET } from './gameSets.ts'
import { levelsCovered, sagaGroups } from './sagaShelf.ts'

const mythos = (id: string, title: string): MythosSummary => ({ id, title, summary: '', gameSet: DEFAULT_GAME_SET, visibility: 'private', entryCount: 0, updatedAt: 'u' })
const saga = (title: string, mythosId: string | null): SagaOnShelf =>
  ({ id: title, title, summary: '', gameSet: DEFAULT_GAME_SET, visibility: 'private', adventureCount: 0, updatedAt: 'u', adventures: [], mythosId })

describe('sagaGroups', () => {
  it('puts every Saga in one group: its Mythos by title, then none, then a deleted one', () => {
    const groups = sagaGroups({
      sagas: [saga('Zed', 'b'), saga('Lost', 'gone'), saga('Loose', null), saga('Ash', 'b'), saga('First', 'a')],
      mythos: [mythos('b', 'Shelf'), mythos('a', 'Fair'), mythos('c', 'Empty')],
    })
    expect(groups.map(g => [g.where, g.mythos?.title, g.sagas.map(s => s.title)])).toEqual([
      ['in', 'Fair', ['First']], ['in', 'Shelf', ['Ash', 'Zed']], ['none', undefined, ['Loose']], ['gone', undefined, ['Lost']],
    ])
  })
  it('is empty with no Sagas', () => {
    expect(sagaGroups({ sagas: [], mythos: [mythos('a', 'Fair')] })).toEqual([])
  })
})

describe('levelsCovered', () => {
  const at = (id: string, levelMin: number, levelMax: number): SagaEntry => ({ source: 'own', id, title: id, summary: '', levelMin, levelMax })
  const gone: SagaEntry = { source: 'own', id: 'x', missing: true }
  it('goes from the lowest to the highest and passes over a deleted adventure', () => {
    expect(levelsCovered([at('a', 2, 3), gone, at('b', 1, 1)], DEFAULT_GAME_SET)).toBe('Levels 1–3')
  })
  it('says nothing when no adventure is left', () => {
    expect(levelsCovered([gone], DEFAULT_GAME_SET)).toBeNull()
    expect(levelsCovered([], DEFAULT_GAME_SET)).toBeNull()
  })
})
