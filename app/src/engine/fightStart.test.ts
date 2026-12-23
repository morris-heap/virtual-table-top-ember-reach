// Starting a fight from the stage map (VTTER-306): who is in it at first, and nobody counted twice.
import { describe, expect, it } from 'vitest'
import type { FightSetup } from '../api/types.ts'
import { besidesMap, firstChoices, startOf, tickedAtFirst } from './fightStart.ts'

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
