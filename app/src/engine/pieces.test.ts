// Tokens on the stage map (VTTER-112): movement and range, read from the GameSet's map file.
import { describe, expect, it } from 'vitest'
import map from '../../../data/gamesets/emberreach/map.json'
import core from '../../../data/core.json'
import creation from '../../../data/creation.json'
import { registerGameSet, findGameSet } from './gameSets.ts'
import { indexOf, neighbour } from './hex.ts'
import { addObject, newMap } from './mapModel.ts'
import { reachable } from './mapRules.ts'
import { canMove, carriedTo, closedHexes, freeHex, hasGrid, initials, moves, nextNumber, numbered, obstacles, outMark, pieceRulesOf, placeNear, rangeBetween, readPieceRules, startHex } from './pieces.ts'
import { encodeRuns } from './runs.ts'

const rules = pieceRulesOf('emberreach')!
const grid = { width: 12, height: 12 }
const at = (col: number, row: number) => indexOf(grid, col, row)
const empty = (gameSet = 'emberreach') => ({ ...newMap('Test', 'small', 12, 12, gameSet) })
/** A map with a floor all over: a hex with nothing drawn on it is closed to players in Emberreach. */
const blank = () => addObject(empty(), 'earth', { at: encodeRuns(Array.from({ length: 144 }, (_, i) => i)) }).map
const HERE = at(5, 5)
const north = (i: number, steps: number) => { let c = i; for (let k = 0; k < steps; k++) c = neighbour(grid, c, 'n')!; return c }
const speed = creation.speed

describe('whether a map has a grid (VTTER-346)', () => {
  it('has one unless its GameSet moves some other way than by hexes', () => {
    const base = findGameSet('emberreach')!
    const undo = [
      registerGameSet({ ...base, id: 'no-tokens', pieces: undefined }),
      registerGameSet({ ...base, id: 'facing', pieces: { ...map.pieces, movement: 'hex-facing' } }),
      registerGameSet({ ...base, id: 'free', pieces: { ...map.pieces, movement: 'free' } }),
    ]
    expect(['emberreach', 'no-tokens', 'facing', 'free', undefined].map(hasGrid)).toEqual([true, true, true, false, true])
    undo.forEach(u => u())
  })
})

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

describe('a token a rule moves (VTTER-359)', () => {
  const me = { id: 'c:me', kind: 'character' as const, at: HERE }
  const foe = (at: number) => ({ id: 'e:foe', kind: 'entity' as const, tone: 'hostile', at })
  const nobody = { taken: new Set<number>(), blocked: new Set<number>() }
  const wall = (...hexes: number[]) => addObject(blank(), 'chasm', { at: encodeRuns(hexes.sort((a, b) => a - b)) }).map
  const ring = (['n', 'ne', 'nw', 's', 'se', 'sw'] as const).map(d => neighbour(grid, HERE, d)!)

  it('goes as far as it says on open ground, and never stays', () => {
    const got = carriedTo(rules, blank(), HERE, { hexes: 2 }, nobody)
    expect([got.length, got.includes(HERE)]).toEqual([18, false])
  })

  it('goes over what is in the way only by a jump, and never ends in it or on anyone', () => {
    const shut = wall(...ring)
    const over = carriedTo(rules, shut, HERE, { hexes: 2, jumps: true }, { taken: new Set([north(HERE, 2)]), blocked: new Set() })
    expect(carriedTo(rules, shut, HERE, { hexes: 2 }, nobody)).toEqual([])
    expect([over.length, over.some(h => ring.includes(h)), over.includes(north(HERE, 2))]).toEqual([11, false, false])
  })

  it('is held up by slow ground on foot, and not when someone else moves it', () => {
    const type = map.types.find(t => t.kind === 'space' && t.material === 'mud')!
    const mud = addObject(blank(), type.id, { at: encodeRuns([...ring].sort((a, b) => a - b)) }).map
    expect(carriedTo(rules, mud, HERE, { hexes: 1 }, nobody)).toEqual([])
    expect(carriedTo(rules, mud, HERE, { hexes: 1, thrown: true }, nobody).sort()).toEqual([...ring].sort())
    expect(carriedTo(rules, wall(...ring), HERE, { hexes: 2, thrown: true }, nobody)).toEqual([])
  })

  it('ends farther from whoever pushes it than it was', () => {
    const pusher = neighbour(grid, HERE, 's')!
    const got = carriedTo(rules, blank(), HERE, { hexes: 1, thrown: true, away: pusher }, nobody)
    expect(got.sort()).toEqual([neighbour(grid, HERE, 'n')!, neighbour(grid, HERE, 'ne')!, neighbour(grid, HERE, 'nw')!].sort())
  })

  it('passes through foes on its Move only while it may, and still can\'t end on one', () => {
    const around = (passes: boolean) => obstacles(rules, [me, foe(north(HERE, 1))], { ...me, passes })
    expect([around(false).blocked.size, around(true).blocked.size]).toEqual([1, 0])
    expect(canMove(rules, blank(), HERE, north(HERE, 1), speed, around(true))).toBe(false)
  })
})

describe('a token that is out of play (core §6.3, VTTER-306)', () => {
  const me = { id: 'c:me', kind: 'character' as const, at: HERE }
  const foe = { id: 'e:foe', kind: 'entity' as const, tone: 'hostile', at: north(HERE, 1), flags: [outMark(rules)!.id] }
  const held = (r: typeof rules, flags = foe.flags) => {
    const { taken, blocked } = obstacles(r, [me, { ...foe, flags }], me)
    return [taken.has(foe.at), blocked.has(foe.at)]
  }

  it('leaves its hex free in Emberreach, and fills it again once it is back', () => {
    expect(held(rules)).toEqual([false, false])
    expect(held(rules, [])).toEqual([true, true])
    expect(held(rules, ['counter'])).toEqual([true, true])
  })

  it('does to its hex what the GameSet says, and fills it in one that says nothing', () => {
    const { occupancy } = map.pieces
    const say = (out?: string) => readPieceRules({ ...map.pieces, occupancy: { shared: occupancy.shared, pass: occupancy.pass, ...(out ? { out } : {}) } })
    expect(held(say())).toEqual([true, true])
    expect(held(say('fills'))).toEqual([true, true])
    expect(held(say('pass'))).toEqual([true, false])
    expect(held(say('free'))).toEqual([false, false])
    expect(() => say('gone')).toThrow('occupancy.out')
  })

  it('is one flag at most', () => {
    const marks = (...m: object[]) => () => readPieceRules({ ...map.pieces, marks: m })
    const flag = { id: 'a', label: 'A', type: 'flag', out: true }
    expect(marks(flag)).not.toThrow()
    expect(marks(flag, { ...flag, id: 'b' })).toThrow('only one')
    expect(marks({ ...flag, type: 'link' })).toThrow('on a flag')
    expect(marks({ ...flag, out: 'yes' })).toThrow('on a flag')
  })
})

describe('a hex with nothing drawn on it (VTTER-304)', () => {
  // A floor of three hexes in a row, with nothing round it.
  const one = north(HERE, 1)
  const floor = [HERE, one, north(HERE, 2)].sort((a, b) => a - b)
  const room = (gameSet = 'emberreach') => addObject(empty(gameSet), 'earth', { at: encodeRuns(floor) }).map
  const beside = neighbour(grid, HERE, 'se')!

  it('stops a player’s Move in Emberreach, and is never marked as within it', () => {
    expect(canMove(rules, room(), HERE, one, speed)).toBe(true)
    expect(canMove(rules, room(), HERE, beside, speed)).toBe(false)
    expect([...moves(rules, room(), HERE, 9).keys()].sort((a, b) => a - b)).toEqual(floor.filter(h => h !== HERE))
  })

  it('is open in a GameSet that allows it, or doesn’t say', () => {
    const { enterBlank: _closed, ...silent } = map.pieces
    for (const pieces of [silent, { ...silent, enterBlank: true }]) {
      const off = registerGameSet({ ...findGameSet('emberreach')!, id: 'made-up', pieces })
      try {
        const r = pieceRulesOf('made-up')!
        expect(canMove(r, room('made-up'), HERE, beside, speed)).toBe(true)
        expect(closedHexes(r, room('made-up')).size).toBe(0)
      } finally { off() }
    }
    expect(() => readPieceRules({ ...map.pieces, enterBlank: 'no' })).toThrow('enterBlank')
  })

  it('lets a token the GM put there step back onto the floor, and nowhere else', () => {
    expect([...moves(rules, room(), beside, 1).keys()].every(h => floor.includes(h))).toBe(true)
    expect(canMove(rules, room(), beside, HERE, speed)).toBe(true)
    expect(moves(rules, room(), 0, speed).size).toBe(0)
  })

  it('counts neither an Entity, a wall on an edge nor a GM-only floor as ground', () => {
    const { map: foe } = addObject(room(), 'foe', { at: encodeRuns([beside]) })
    expect(closedHexes(rules, foe).has(beside)).toBe(true)
    const { map: wall } = addObject(empty(), 'wall', { at: [0, 5] })
    expect(closedHexes(rules, wall).size).toBe(144)
    const { map: open, id } = addObject(room(), 'earth', { at: encodeRuns([beside]) })
    expect(closedHexes(rules, open).has(beside)).toBe(false)
    const secret = { ...open, objects: open.objects.map(o => (o.id === id ? { ...o, gmOnly: true } : o)) }
    expect(closedHexes(rules, secret).has(beside)).toBe(true)
  })

  it('is never where a party spreads to from the Start', () => {
    const closed = closedHexes(rules, room())
    const taken = new Set<number>()
    for (let i = 0; i < 3; i++) taken.add(freeHex(room(), HERE, taken, closed)!)
    expect([...taken].sort((a, b) => a - b)).toEqual(floor)
    expect(freeHex(room(), HERE, taken, closed)).toBeNull()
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
    // Ranges written in a measure are counted in whole hexes, and say how far they are (VTTER-372).
    expect(readPieceRules({ ...good, measure: { unit: 'm', hex: 2 }, ranges: [{ id: 'hug', label: 'Hugging', max: 5 }] }).ranges).toEqual([{ id: 'hug', label: 'Hugging', max: 2, size: '5 m' }])
    expect(() => readPieceRules({ ...good, measure: { unit: 'm', hex: 0 } })).toThrow(/measure/)
    expect(() => readPieceRules({ ...good, marks: [{ id: 'x', label: 'X', type: 'dial' }] })).toThrow(/flag or link/)
    expect(() => readPieceRules({ ...good, names: { foe: 'monsters' } })).toThrow(/enemies or npcs/)
    expect(() => readPieceRules({ ...good, speed: undefined })).toThrow(/speed/)
  })
})

describe('tokens', () => {
  it('start on the map’s Start, if it has one', () => {
    const none = new Set<number>()
    expect(startHex(blank(), none)).toBeNull()
    expect(startHex(addObject(blank(), 'start', { at: encodeRuns([HERE]) }).map, none)).toBe(HERE)
  })

  it('never start on a hex that can’t be entered, but on the Start’s next one', () => {
    const next = at(6, 5)
    const start = (hexes: number[]) => addObject(addObject(blank(), 'chasm', { at: encodeRuns([HERE]) }).map, 'start', { at: encodeRuns(hexes) }).map
    expect(startHex(start([HERE]), new Set())).toBeNull()
    expect(startHex(start([HERE, next]), new Set())).toBe(next)
    expect(startHex(start([HERE, next]), new Set([next]))).toBeNull()
  })

  it('number twins and shorten names', () => {
    expect(numbered(['Rat', 'Mother', 'Rat'])).toEqual(['Rat 1', 'Mother', 'Rat 2'])
    expect(['Mara Vell', 'Tobin', 'Bilge Rat 2', 'Rat 1'].map(initials)).toEqual(['MV', 'TO', 'BR2', 'R1'])
  })
})

describe('a token the GM adds (VTTER-305)', () => {
  it('goes where the GM taps, on ground or not, else to the nearest free hex, and nowhere on a full map', () => {
    const blank = newMap('Blank', 'small', 6, 6, 'emberreach')
    const all = Array.from({ length: 36 }, (_, i) => i)
    expect(placeNear(blank, 14, new Set())).toBe(14)
    const near = placeNear(blank, 14, new Set([14]), new Set(all))!
    expect(neighbour(blank, 14, 'n') === near || ['ne', 'se', 's', 'sw', 'nw'].some(d => neighbour(blank, 14, d as never) === near)).toBe(true)
    // Cut off from all but the far corner, it goes there.
    expect(placeNear(blank, 0, new Set(all.slice(0, 35)))).toBe(35)
    expect(placeNear(blank, 0, new Set(all))).toBeNull()
  })

  it('takes the next number of its name', () => {
    expect(nextNumber([], 'Rat')).toBe(1)
    expect(nextNumber(['Rat', 'Rats 9', 'Rat King', 'Big Rat 7'], 'Rat')).toBe(2)
    expect(nextNumber(['Rat 1', 'Rat 4'], 'Rat')).toBe(5)
  })
})
