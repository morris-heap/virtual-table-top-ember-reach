// Walls that stay on the map (VTTER-372): whom each holds back, how long it stays, and the way round it.
import { describe, expect, it } from 'vitest'
import { difficultCost, gameSetOf } from './gameSets.ts'
import { neighbours } from './hex.ts'
import { addObject, newMap } from './mapModel.ts'
import { canMove, moves, obstacles, pieceRulesOf, type PieceMap } from './pieces.ts'
import { encodeRuns } from './runs.ts'
import { stillUp, wallsAround, wallText } from './walls.ts'

const wall = (more: object = {}) => ({ id: 'w', label: 'Ice', by: 'Ash', cells: [1, 2], does: 'blocks' as const, hostile: false, ...more })

describe('whom a wall holds back', () => {
  it('is everyone, or only those against whoever raised it', () => {
    const all = [wall(), wall({ cells: [5], does: 'slows', only: 'foes' }), wall({ cells: [7], only: 'foes', hostile: true })]
    expect(wallsAround(all, true)).toEqual({ blocked: new Set([1, 2]), slow: new Set([5]) })
    expect(wallsAround(all, false)).toEqual({ blocked: new Set([1, 2, 7]), slow: new Set() })
  })
})

describe('how long a wall stays', () => {
  const [ends, stays] = [wall({ until: 4 }), wall({ id: 'v' })]
  it('goes as the round it stands until starts, or with the fight, and one with no rounds stays', () => {
    expect(stillUp([ends, stays], 3)).toEqual({ up: [ends, stays], gone: [] })
    for (const round of [4, 9, null]) expect(stillUp([ends, stays], round)).toEqual({ up: [stays], gone: [ends] })
  })

  it('says so, with whom it holds back', () => {
    expect(wallText(wall({ left: 1 }))).toBe('nobody can enter it, until this round ends')
    expect(wallText(wall({ only: 'foes', left: 3 }))).toBe('foes can\'t enter it, for 3 rounds')
    expect(wallText(wall({ does: 'slows', only: 'foes', hostile: true }))).toBe('slow to enter for the characters, until the scene ends')
  })
})

describe('moving around a wall', () => {
  const rules = pieceRulesOf('emberreach')!
  const floor = addObject(newMap('Hold', 'small', 12, 12, 'emberreach'), 'earth', { at: encodeRuns(Array.from({ length: 144 }, (_, i) => i)) }).map as PieceMap
  const HERE = 66
  const around = neighbours(floor, HERE)
  const me = { id: 'c:me', kind: 'character' as const, at: HERE, flags: [] }
  const foe = { ...me, id: 'e:foe', kind: 'entity' as const, tone: 'hostile' as const }
  const reach = (piece: object, walls: ReturnType<typeof wall>[], speed = 2) => moves(rules, floor, HERE, speed, obstacles(rules, [], piece as never, walls as never))

  it('never enters one that blocks, and goes round it', () => {
    const got = reach(me, [wall({ cells: around.slice(0, 2) })])
    expect(around.map(h => got.has(h))).toEqual(around.map((_, i) => i > 1))
    // Closed in all round, nobody gets out.
    expect([...reach(me, [wall({ cells: around })], 6).keys()].filter(h => h !== HERE)).toEqual([])
  })

  it('pays for slow ground to enter one that slows, but only those it holds back, and never twice', () => {
    const slow = [wall({ cells: around, does: 'slows', only: 'foes' })]
    const cost = difficultCost(gameSetOf('emberreach'))
    expect(around.map(h => reach(foe, slow).get(h))).toEqual(around.map(() => cost))
    expect(around.map(h => reach(foe, [...slow, ...slow]).get(h))).toEqual(around.map(() => cost))
    expect(around.map(h => reach(me, slow).get(h))).toEqual(around.map(() => 1))
  })

  it('lets someone it was raised on step out, and not back', () => {
    const walls = [wall({ cells: [HERE] })]
    expect(canMove(rules, floor, HERE, around[0]!, 2, obstacles(rules, [], me as never, walls))).toBe(true)
    expect(canMove(rules, floor, around[0]!, HERE, 2, obstacles(rules, [], { ...me, at: around[0]! } as never, walls))).toBe(false)
  })
})
