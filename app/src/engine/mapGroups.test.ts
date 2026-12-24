import { describe, expect, it } from 'vitest'
import { mapGroups, usedInLabel } from './mapGroups.ts'

const mythos = (id: string, title: string) => ({ id, title, summary: '', gameSet: 'g', visibility: 'private' as const, entryCount: 0, updatedAt: 'u' })
const map = (id: string, mythosId?: string | null) => ({ id, name: id, size: 'small', width: 5, height: 5, updatedAt: 'u', mythosId })

describe('mapGroups (VTTER-340)', () => {
  it('puts every map in exactly one group, Mythoi by title and the rest last', () => {
    const maps = [map('1', 'b'), map('2'), map('3', 'a'), map('4', 'deleted'), map('5', null)]
    const groups = mapGroups(maps, [mythos('b', 'Zephyr'), mythos('a', 'Atoll'), mythos('c', 'Empty')])
    expect(groups.map(g => [g.mythos?.title ?? null, g.maps.map(m => m.id)])).toEqual([['Atoll', ['3']], ['Zephyr', ['1']], [null, ['2', '4', '5']]])
  })

  it('leaves out the last group when every map has a Mythos', () => {
    expect(mapGroups([map('1', 'a')], [mythos('a', 'Atoll')])).toHaveLength(1)
  })
})

it('says where a map is used', () => {
  expect(usedInLabel(undefined)).toBeNull()
  expect(usedInLabel([])).toBe('Not in an adventure yet')
  expect(usedInLabel([{ id: 'x', title: 'The Heist' }])).toBe('The Heist')
  expect(usedInLabel([{ id: 'x', title: 'The Heist' }, { id: 'y', title: 'The Chase' }])).toBe('Used in 2 adventures')
})
