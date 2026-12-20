// Tokens on the stage map (VTTER-112): movement and range, read from the GameSet's map file.
import { describe, expect, it } from 'vitest'
import map from '../../../data/gamesets/emberreach/map.json'
import core from '../../../data/core.json'
import creation from '../../../data/creation.json'
import { registerGameSet, findGameSet } from './gameSets.ts'
import { indexOf, neighbour } from './hex.ts'
import { addObject, newMap } from './mapModel.ts'
import { reachable } from './mapRules.ts'
import { canMove, freeHex, initials, numbered, obstacles, pieceRulesOf, rangeBetween, readPieceRules, startHex } from './pieces.ts'
import { encodeRuns } from './runs.ts'

const rules = pieceRulesOf('emberreach')!
const grid = { width: 12, height: 12 }
const at = (col: number, row: number) => indexOf(grid, col, row)
const blank = () => ({ ...newMap('Test', 'small', 12, 12, 'emberreach') })
const HERE = at(5, 5)
const north = (i: number, steps: number) => { let c = i; for (let k = 0; k < steps; k++) c = neighbour(grid, c, 'n')!; return c }
const speed = creation.speed

describe('one Move (core §6.3)', () => {
  it('covers two open hexes and no more at Speed 2', () => {
    const m = blank()
    expect(speed).toBe(2)
    expect(canMove(rules, m, HERE, north(HERE, 2), speed)).toBe(true)
    expect(canMove(rules, m, HERE, north(HERE, 3), speed)).toBe(false)
  })

  it('covers one Difficult hex', () => {
    const type = map.types.find(t => t.kind === 'space' && t.material === 'mud')!
    const ground = [1, 2].map(k => north(HERE, k)).sort((a, b) => a - b)
    const { map: m } = addObject(blank(), type.id, { at: encodeRuns(ground) })
    expect(canMove(rules, m, HERE, north(HERE, 1), speed)).toBe(true)
    expect(canMove(rules, m, HERE, north(HERE, 2), speed)).toBe(false)
    expect(reachable(m, HERE, speed).get(north(HERE, 1))).toBe(core.movement.difficultCost)
  })

  it('never lists the hex stood on, or one past the budget', () => {
    const got = reachable(blank(), HERE, speed)
    expect(got.has(HERE)).toBe(false)
    expect(Math.max(...got.values())).toBe(speed)
    // Two rings of hexes: 6 and 12.
    expect(got.size).toBe(18)
  })

  it('lets nobody move in a GameSet whose movement the app has not built', () => {
    expect(canMove({ ...rules, movement: 'hex-facing' }, blank(), HERE, north(HERE, 1), speed)).toBe(false)
  })
})

describe('one creature a hex (core §6.3)', () => {
  const me = { id: 'c:me', kind: 'character' as const, at: HERE }
  const one = north(HERE, 1)
  const two = north(HERE, 2)
  // A hallway: walls of rock beside the two hexes ahead, so the only short way is straight on.
  const sides = [one, two, HERE].flatMap(h => (['ne', 'nw', 'se', 'sw'] as const).map(d => neighbour(grid, h, d)!))
    .filter(h => h !== one && h !== two && h !== HERE)
  const hall = () => addObject(blank(), 'chasm', { at: encodeRuns([...new Set(sides)].sort((a, b) => a - b)) }).map

  it('never lets a Move end on another token', () => {
    const ally = { id: 'c:ally', kind: 'character' as const, at: one }
    expect(canMove(rules, blank(), HERE, one, speed, obstacles(rules, [me, ally], me))).toBe(false)
  })

  it('passes through an ally, not a foe', () => {
    const ally = { id: 'e:friend', kind: 'entity' as const, tone: 'other', at: one }
    const foe = { id: 'e:rat', kind: 'entity' as const, tone: 'hostile', at: one }
    expect(canMove(rules, hall(), HERE, two, speed, obstacles(rules, [me, ally], me))).toBe(true)
    expect(canMove(rules, hall(), HERE, two, speed, obstacles(rules, [me, foe], me))).toBe(false)
  })

  it('finds the nearest free hex, and lets another GameSet share', () => {
    expect(freeHex(blank(), HERE, new Set())).toBe(HERE)
    expect(neighbour(grid, HERE, 'n')).toBe(freeHex(blank(), HERE, new Set([HERE])))
    const { occupancy: _none, ...rest } = map.pieces
    expect(obstacles(readPieceRules(rest), [me, { ...me, id: 'c:b' }], me).taken.size).toBe(0)
  })
})

describe('range', () => {
  it('names Emberreach’s bands by distance (core §6.3, hex map)', () => {
    const label = (steps: number) => rangeBetween(rules, grid, at(5, 11), north(at(5, 11), steps))?.label ?? null
    expect([1, 2, 3, 4, 5, 7, 8].map(label)).toEqual(['Reach', 'Near', 'Far', 'Far', 'Extreme', 'Extreme', null])
  })

  it('carries a band’s note, and refuses one that isn’t a word', () => {
    expect(rules.ranges.filter(b => b.note).map(b => b.id)).toEqual(['extreme'])
    const bad = { movement: 'hex', speed: 'pace', ranges: [{ id: 'hug', label: 'Hugging', max: 0, note: 3 }] }
    expect(() => readPieceRules(bad)).toThrow('ranges.hug.note')
  })

  it('uses whatever bands another GameSet names', () => {
    const made = { ...findGameSet('emberreach')!, id: 'made-up', pieces: { movement: 'hex', speed: 'pace', ranges: [{ id: 'hug', label: 'Hugging', max: 0 }, { id: 'yell', label: 'Shouting', max: 5 }] } }
    const off = registerGameSet(made)
    try {
      const r = pieceRulesOf('made-up')!
      expect(rangeBetween(r, grid, HERE, HERE)?.label).toBe('Hugging')
      expect(rangeBetween(r, grid, HERE, north(HERE, 5))?.label).toBe('Shouting')
      expect(rangeBetween(r, grid, at(5, 11), north(at(5, 11), 6))).toBeNull()
    } finally { off() }
  })

  it('has no tokens for a GameSet with no block', () => {
    expect(pieceRulesOf('fissionbreak')).toBeNull()
    expect(pieceRulesOf('nothing')).toBeNull()
  })

  it('refuses a block the app could not use', () => {
    const good = map.pieces
    expect(() => readPieceRules({ ...good, ranges: [...good.ranges].reverse() })).toThrow(/nearest/)
    expect(() => readPieceRules({ ...good, marks: [{ id: 'x', label: 'X', type: 'dial' }] })).toThrow(/flag or link/)
    expect(() => readPieceRules({ ...good, names: { foe: 'monsters' } })).toThrow(/enemies or npcs/)
    expect(() => readPieceRules({ ...good, speed: undefined })).toThrow(/speed/)
  })
})

describe('tokens', () => {
  it('start on the map’s Start, if it has one', () => {
    expect(startHex(blank())).toBeNull()
    expect(startHex(addObject(blank(), 'start', { at: encodeRuns([HERE]) }).map)).toBe(HERE)
  })

  it('number twins and shorten names', () => {
    expect(numbered(['Rat', 'Mother', 'Rat'])).toEqual(['Rat 1', 'Mother', 'Rat 2'])
    expect(['Mara Vell', 'Tobin', 'Bilge Rat 2', 'Rat 1'].map(initials)).toEqual(['MV', 'TO', 'BR2', 'R1'])
  })
})
