// A character who has left play (VTTER-159, decision 2026-12-18). Labels come from the GameSet's data, never this file.
import { describe, expect, it } from 'vitest'
import emberreach from '../../../data/gamesets/emberreach/character.json'
import { inPlay, leftPlayLabel, splitInPlay } from './leftPlay.ts'

const AT = '2026-12-18T19:00:00.000Z'

describe('leftPlayLabel', () => {
  it("reads each cause's label from the character's GameSet", () => {
    for (const { id, label } of emberreach.leftPlay.causes) {
      expect(leftPlayLabel({ cause: id, at: AT })).toBe(label)
      expect(leftPlayLabel({ cause: id, at: AT }, 'emberreach')).toBe(label)
    }
    expect(emberreach.leftPlay.causes.map(c => c.label)).toEqual(['Died', 'Lost to chaos'])
  })

  it('shows an unknown cause as stored rather than hiding it', () => {
    expect(leftPlayLabel({ cause: 'mystery', at: AT })).toBe('mystery')
    expect(leftPlayLabel({ cause: 'died', at: AT }, 'no-such-game')).toBe('died')
  })
})

describe('splitInPlay', () => {
  it('puts characters out of play after those in play, keeping the order of each', () => {
    const out = { cause: 'died', at: AT }
    const characters = [{ n: 'a' }, { n: 'b', leftPlay: out }, { n: 'c', leftPlay: null }, { n: 'd', leftPlay: out }]
    const { active, gone } = splitInPlay(characters)
    expect(active.map(h => h.n)).toEqual(['a', 'c'])
    expect(gone.map(h => h.n)).toEqual(['b', 'd'])
    expect(inPlay({})).toBe(true)
    expect(inPlay({ leftPlay: out })).toBe(false)
  })
})
