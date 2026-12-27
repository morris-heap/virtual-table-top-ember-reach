import { describe, expect, it } from 'vitest'
import type { GameMember } from '../api/types.ts'
import { peopleAt } from './people.ts'

const member = (n: number, patch: Partial<GameMember> = {}): GameMember =>
  ({ playerId: `P${n}`, displayName: `Player ${n}`, role: 'player', mine: false, online: true, character: { id: `c${n}`, name: `Character ${n}`, level: 1 } as GameMember['character'], ...patch })
const gm = (patch: Partial<GameMember> = {}) => member(0, { role: 'gm', displayName: 'Morgan', character: null, ...patch })
const keys = (members: GameMember[], solo = false) => peopleAt({ members, solo }).map(p => p.key)

describe('who is at the table (VTTER-348)', () => {
  it('puts the GM first wherever they are among the members, and dims them while they are away', () => {
    expect(peopleAt({ members: [member(1), gm({ online: false })], solo: false })).toEqual([
      { key: 'gm', name: 'Morgan', by: 'Game Master', here: false, acting: false },
      { key: 'c1', name: 'Character 1', by: 'Player 1', characterId: 'c1', here: true, acting: false },
    ])
    expect(peopleAt({ members: [gm()], solo: false })[0].here).toBe(true)
  })

  it('leaves out a player who is away, or who has picked no character', () => {
    expect(keys([gm(), member(1, { online: false }), member(2, { online: undefined }), member(3, { character: null }), member(4)])).toEqual(['gm', 'c4'])
  })

  it('says who was asked for a check and what they rolled, for whoever is given it (VTTER-347)', () => {
    const seats = [{ characterId: 'c1', who: 'x' }, { characterId: 'c2', who: 'y', result: { total: 14 } }] as NonNullable<Parameters<typeof peopleAt>[2]>['seats']
    const members = [gm(), member(1), member(2), member(3)]
    expect(peopleAt({ members, solo: false }, [], { seats }).map(p => p.asked)).toEqual([undefined, {}, { total: 14 }, undefined])
    expect(peopleAt({ members, solo: false }).some(p => 'asked' in p)).toBe(false)
  })

  it('counts you as here before the first heartbeat, and calls you you', () => {
    expect(peopleAt({ members: [gm(), member(1, { mine: true, online: false })], solo: false })[1]).toMatchObject({ key: 'c1', by: 'you' })
    expect(peopleAt({ members: [gm({ mine: true, online: false })], solo: false })[0].here).toBe(true)
  })

  it('shows a GM who brought a character twice, and the character only while they are here', () => {
    const both = { character: member(9).character }
    expect(keys([gm(both), member(1)])).toEqual(['gm', 'c9', 'c1'])
    expect(keys([gm({ ...both, online: false }), member(1)])).toEqual(['gm', 'c1'])
  })

  it('has no GM in a solo Game, and nobody before its player picks a character', () => {
    expect(keys([gm({ mine: true, character: member(1).character })], true)).toEqual(['c1'])
    expect(keys([gm({ mine: true })], true)).toEqual([])
  })

  it('marks everyone whose turn it is', () => {
    expect(peopleAt({ members: [gm(), member(1), member(2), member(3)], solo: false }, ['c1', 'c3', 'a foe']).filter(p => p.acting).map(p => p.key)).toEqual(['c1', 'c3'])
  })
})
