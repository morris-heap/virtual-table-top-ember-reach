// Players' tokens stay on the ground of the maps that ship (VTTER-304). The files are read as they are, so a new or changed
// built-in map is held to it too.
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { hexCount, neighbours } from '../../app/src/engine/hex.ts'
import { canCross, hexCost } from '../../app/src/engine/mapRules.ts'
import { closedHexes, moves, obstacles, pieceRulesOf, startHex, type PieceMap } from '../../app/src/engine/pieces.ts'
import { allPieces, applyPieceChange, type PieceCharacter } from '../src/live-pieces.ts'
import { playerViewOfMap, type MapDraft } from '../src/map.ts'
import { ANA, BEN, character, GM } from './live-world.ts'

const dir = new URL('../../data/maps/', import.meta.url)
const maps = readdirSync(dir).filter(f => f.endsWith('.json')).map(f => JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as PieceMap & { id: string })
  .filter(m => pieceRulesOf(m.gameSet))

const PARTY = 5
const characters: PieceCharacter[] = Array.from({ length: PARTY }, (_, i) => {
  const [memberId, characterId] = [i ? BEN : ANA, `character-${i}`]
  return { memberId, characterId, sheet: character(memberId, characterId, `Hero ${i}`) }
})

/** Every hex one can walk to from `start`, worked out apart from the code under test. */
function ground(map: PieceMap, start: number): Set<number> {
  const seen = new Set([start])
  for (const cur of seen) for (const n of neighbours(map, cur)) if (canCross(map, cur, n) && hexCost(map, n) !== null) seen.add(n)
  return seen
}

describe('the built-in maps keep a player inside the ground their Start can reach', () => {
  it('has the four Pocketwarden maps', () => {
    expect(maps.filter(m => m.id.startsWith('brindlecross-'))).toHaveLength(4)
  })

  it.each(maps.map(m => [m.id, m] as const))('%s', (_id, map) => {
    const rules = pieceRulesOf(map.gameSet)!
    const start = startHex(map, closedHexes(rules, map))!
    const inside = ground(map, start)
    // There is somewhere to go, and somewhere not to.
    expect(inside.size).toBeGreaterThan(PARTY)
    expect(inside.size).toBeLessThan(hexCount(map))

    const pieces = allPieces(rules, map, {}, characters, null, map.gameSet)
    const mine = pieces[0]
    for (const p of pieces.slice(0, PARTY)) expect(inside.has(p.at!), p.name).toBe(true)

    const alone = [{ ...mine }]
    for (const from of inside) {
      const token = { ...mine, at: from }
      for (let to = 0; to < hexCount(map); to++) {
        if (inside.has(to)) continue
        expect(() => applyPieceChange(rules, map, {}, [token], { rev: 0, kind: 'move', piece: token.id, to }, false, ANA), `${from} to ${to}`).toThrow(/the way is blocked/)
      }
      // What a player's page marks, from their own view of the map, is never refused.
      for (const to of moves(rules, playerViewOfMap(map as unknown as MapDraft) as unknown as PieceMap, from, token.speed!, obstacles(rules, alone, token)).keys()) {
        expect(applyPieceChange(rules, map, {}, [token], { rev: 0, kind: 'move', piece: token.id, to }, false, ANA)[token.id].at).toBe(to)
      }
    }
    // The GM may put it anywhere at all.
    for (let to = 0; to < hexCount(map); to++) {
      expect(applyPieceChange(rules, map, {}, alone, { rev: 0, kind: 'move', piece: mine.id, to }, true, GM)[mine.id].at).toBe(to)
    }
  })
})
