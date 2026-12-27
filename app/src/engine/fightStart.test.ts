// Starting a fight from the stage map (VTTER-306): who is in it at first, and nobody counted twice.
import { describe, expect, it } from 'vitest'
import type { FightSetup } from '../api/types.ts'
import { registerLibrary } from './library.ts'
import { atOnce, besidesMap, canPick, countedFoes, firstChoices, readyFoes, sceneSide, startOf, tickedAtFirst, toChoose } from './fightStart.ts'

const token = (id: string, entry: string, skip?: 'out' | 'concealed' | 'ally') => ({ id, entry, name: id, shown: false, ...(skip ? { skip } : {}) })
const setup: FightSetup = {
  setup: [{ game: 'mood', label: 'Mood', options: [{ id: 'calm', label: 'Calm' }, { id: 'wild', label: 'Wild' }] }],
  foes: [{ id: 'rat', name: 'Rat' }, { id: 'eel', name: 'Eel' }],
  scene: [{ id: 'rat', count: 3 }, { id: 'eel', count: 1 }],
  tokens: [token('e:a', 'rat'), token('e:b', 'rat', 'out'), token('e:c', 'eel')],
}

describe('a fight started from the map', () => {
  it('takes those standing there, and only what the scene brings besides', () => {
    // One rat of three isn't on the map. The one that is out already is neither in it nor counted again.
    expect(besidesMap(setup)).toEqual([{ id: 'rat', count: 1 }])
    expect(startOf(setup, besidesMap(setup), tickedAtFirst, firstChoices(setup)))
      .toEqual({ do: 'start', foes: [{ id: 'rat', count: 1 }], tokens: ['e:a', 'e:c'], setup: { mood: 'calm' } })
  })

  it('leaves out who is out, GM-only or an ally until the GM ticks them', () => {
    expect((['out', 'concealed', 'ally', undefined] as const).map(skip => tickedAtFirst(token('x', 'rat', skip)))).toEqual([false, false, false, true])
  })

  it('names no tokens with no map up, or none on it', () => {
    for (const tokens of [undefined, []]) {
      expect(startOf({ ...setup, tokens }, besidesMap({ ...setup, tokens }), tickedAtFirst, {})).toEqual({ do: 'start', foes: setup.scene, setup: {} })
    }
  })
})

describe('one button (VTTER-352)', () => {
  const plain: FightSetup = { ...setup, setup: [] }

  it('starts with the scene\'s own enemies at once, shows their tokens, and leaves everyone else out', () => {
    const tokens = [...setup.tokens!, token('e:crab', 'crab'), token('e:spy', 'eel', 'concealed')]
    expect(atOnce({ ...plain, scene: [{ id: 'rat', count: 3 }, { id: 'eel', count: 2 }], tokens }))
      .toEqual({ do: 'start', foes: [{ id: 'rat', count: 1 }], tokens: ['e:a', 'e:c'], show: true, setup: {} })
  })

  it('starts by count with no map up, and has nothing to show', () => {
    expect(atOnce({ ...plain, tokens: undefined })).toEqual({ do: 'start', foes: setup.scene, setup: {} })
  })

  it('has the GM pick when the map has more than the scene lists, and picks none of those', () => {
    const more = { ...plain, scene: [{ id: 'rat', count: 1 }, { id: 'eel', count: 1 }], tokens: [token('e:a', 'rat'), token('e:b', 'rat'), token('e:c', 'eel')] }
    expect(atOnce(more)).toBeNull()
    expect(sceneSide(more)).toEqual({ tokens: ['e:c'], foes: [], crowded: [{ id: 'rat', count: 1, there: 2 }] })
    // One that is out already isn't one too many.
    expect(atOnce({ ...more, tokens: [token('e:a', 'rat'), token('e:b', 'rat', 'out'), token('e:c', 'eel')] })?.tokens).toEqual(['e:a', 'e:c'])
  })

  it('has the GM pick with nobody in the scene, or only someone who stays out', () => {
    expect(atOnce({ ...plain, scene: [] })).toBeNull()
    expect(atOnce({ ...plain, scene: [{ id: 'eel', count: 1 }], tokens: [token('e:c', 'eel', 'concealed')] })).toBeNull()
  })

  it('asks for a choice only when there is one to make', () => {
    expect(atOnce(setup)).toBeNull()
    const one = [{ ...setup.setup[0]!, options: [{ id: 'calm', label: 'Calm' }] }]
    expect(toChoose({ setup: one })).toEqual([])
    expect(atOnce({ ...setup, setup: one })?.setup).toEqual({ mood: 'calm' })
  })

  it('lets the GM pick one that is out, never one that is GM only or an ally', () => {
    expect((['out', 'concealed', 'ally', undefined] as const).map(skip => canPick(token('x', 'rat', skip)))).toEqual([true, false, false, true])
  })

  it('counts out only those asked for, and offers the game\'s other ready-made foes', () => {
    registerLibrary('made-up-fights', { enemies: { hint: '', entries: [{ id: 'eel', name: 'Eel' }, { id: 'crab', name: 'Crab' }] as never }, npcs: { hint: '', entries: [] } })
    expect(countedFoes({ rat: 2, eel: 0 })).toEqual([{ id: 'rat', count: 2 }])
    expect(readyFoes('made-up-fights', setup.foes).map(e => e.id)).toEqual(['crab'])
    expect(readyFoes('no-such-game', setup.foes)).toEqual([])
  })
})
