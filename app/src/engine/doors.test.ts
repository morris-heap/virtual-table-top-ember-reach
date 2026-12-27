// Doors in play (VTTER-209): what a Game remembers of them, laid over a map that never changes.
import { describe, expect, it } from 'vitest'
import map from '../../../data/gamesets/emberreach/map.json'
import { besideDoor, comesOutAt, doorAt, lockTest, openDoor, playedMap, withDoors } from './doors.ts'
import { findGameSet, registerGameSet } from './gameSets.ts'
import { edgeBetween, edgeSegment, hexCenter, indexOf } from './hex.ts'
import { isLocked, isSecret, newMap, startsOpen, type MapObject } from './mapModel.ts'
import { canCross } from './mapRules.ts'
import { concealed, pieceRulesOf, readPieceRules } from './pieces.ts'

const grid = { width: 12, height: 12 }
const at = (col: number, row: number) => indexOf(grid, col, row)
const A = at(5, 5)
const B = at(5, 4)
const E = edgeBetween(grid, A, B)!
const floor: MapObject = { id: 'floor', kind: 'space', type: 'earth', at: [0, 144] }
const door = (more: Partial<MapObject> = {}): MapObject => ({ id: 'd', kind: 'portal', type: 'door', at: [E, 1], ...more })
const made = (...objects: MapObject[]) => ({ ...newMap('Test', 'small', 12, 12, 'emberreach'), objects: [floor, ...objects] })
const of = (m: { objects: MapObject[] }, id = 'd') => m.objects.find(o => o.id === id)!
const LOCK = { attribute: 'Grace', skill: 'Sleight', dc: 12 }

describe('a door in play', () => {
  it('stands as the Game left it, and the saved map stays as it was', () => {
    const m = made(door())
    const before = JSON.stringify(m)
    expect(canCross(m, A, B)).toBe(false)
    const open = withDoors(m, openDoor(m, {}, 'd'))
    expect(startsOpen(of(open), 'emberreach')).toBe(true)
    expect(canCross(open, A, B)).toBe(true)
    expect(canCross(withDoors(made(door({ props: { open: true } })), { d: { open: false } }), A, B)).toBe(false)
    expect(JSON.stringify(m)).toBe(before)
    expect(withDoors(m, {})).toBe(m)
  })

  it('keeps its own lock until it is unlocked, and takes one back', () => {
    const m = made(door({ props: { locked: LOCK } }))
    expect(lockTest(of(m), 'emberreach')).toEqual(LOCK)
    expect(of(withDoors(m, { d: { barred: true } })).props).toMatchObject({ locked: LOCK })
    const unlocked = withDoors(m, { d: { barred: false } })
    expect(isLocked(of(unlocked), 'emberreach')).toBe(false)
    expect(isLocked(of(withDoors(unlocked, { d: { barred: true } })), 'emberreach')).toBe(true)
  })

  it('has no Test to ask for where a lock names none', () => {
    expect(lockTest(door(), 'emberreach')).toBeNull()
    expect(lockTest(door({ props: { locked: true } }), 'emberreach')).toBeNull()
  })

  it('is reached from either side of its edge, and never through a wall', () => {
    const m = made(door(), { id: 'c', kind: 'static', type: 'chest', at: [B, 1] })
    for (const [from, reach, can] of [[A, 1, true], [B, 1, true], [at(5, 6), 1, false], [at(5, 6), 2, true]] as const) expect(besideDoor(m, of(m), from, reach)).toBe(can)
    // The chest is one hex away, on the far side of the shut door.
    expect(besideDoor(m, of(m, 'c'), A, 1)).toBe(false)
    expect(besideDoor(withDoors(m, { d: { open: true } }), of(m, 'c'), A, 1)).toBe(true)
  })

  it('is what a tap beside its edge means, and a chest what a tap in its hex does', () => {
    const m = made(door(), { id: 'c', kind: 'static', type: 'chest', at: [B, 1] })
    const [[x1, y1], [x2, y2]] = edgeSegment(grid, E, 1)
    const middle = [(x1 + x2) / 2, (y1 + y2) / 2] as const
    const centre = hexCenter(grid, B, 1)
    expect(doorAt(m, new Set(['d', 'c']), B, middle)?.id).toBe('d')
    expect(doorAt(m, new Set(['d', 'c']), B, [centre.x, centre.y])?.id).toBe('c')
    expect(doorAt(m, new Set(['c']), B, middle)?.id).toBe('c')
    expect(doorAt(m, new Set(), B, middle)).toBeUndefined()
  })

  it('takes a tap near a door for the door when the map is drawn small, but never from a chest in the hex tapped', () => {
    const m = made(door(), { id: 'c', kind: 'static', type: 'chest', at: [B, 1] })
    const centre = hexCenter(grid, B, 1)
    const off: [number, number] = [centre.x, centre.y]
    expect(doorAt(m, new Set(['d']), B, off)).toBeUndefined()
    expect(doorAt(m, new Set(['d']), B, off, 5)?.id).toBe('d')
    expect(doorAt(m, new Set(['d', 'c']), B, off, 5)?.id).toBe('c')
    const far = hexCenter(grid, at(5, 1), 1)
    expect(doorAt(m, new Set(['d']), at(5, 1), [far.x, far.y], 5)).toBeUndefined()
  })
})

describe('a secret door in the wall of a secret room', () => {
  const m = made(
    { id: 'room', kind: 'enclosure', type: 'room', at: [B, 1], props: { hidden: 12 } },
    { id: 'trap', kind: 'static', type: 'spike-pit', on: 'room', at: [B, 1] },
    { id: 'd', kind: 'portal', type: 'secret-door', on: 'room', at: [E, 1] },
  )

  it('shows without its room once found, and with it once open, but never the trap inside', () => {
    const found = playedMap(m, { d: { found: true } })
    expect([concealed(found, of(found)), concealed(found, of(found, 'room'))]).toEqual([false, true])
    const open = playedMap(m, openDoor(m, {}, 'd'))
    expect([concealed(open, of(open)), concealed(open, of(open, 'room')), isSecret(of(open, 'trap'), 'emberreach')]).toEqual([false, false, true])
  })

  it('stays hidden when the GM alone may know of what it is', () => {
    const secret = made(door({ gmOnly: true }))
    const open = playedMap(secret, openDoor(secret, {}, 'd'))
    expect(concealed(open, of(open))).toBe(true)
  })
})

describe('a linked magic portal', () => {
  const rules = pieceRulesOf('emberreach')!
  const none = { taken: new Set<number>(), blocked: new Set<number>() }
  const P = at(6, 5)
  const Q = at(1, 1)
  const portal = (id: string, hex: number, to: string, more: Partial<MapObject> = {}): MapObject => ({ id, kind: 'portal', type: 'magic-portal', at: [hex, 1], links: [to], ...more })

  it('leads to its partner, but not back for whoever came through it', () => {
    const m = made(portal('p', P, 'q'), portal('q', Q, 'p'))
    expect(comesOutAt(rules, m, A, P, 2, none)).toBe(Q)
    expect(comesOutAt(rules, m, A, Q, 3, none)).toBeNull()
    expect(comesOutAt(rules, m, A, B, 2, none)).toBeNull()
    expect(comesOutAt(rules, m, A, P, 2, { ...none, taken: new Set([Q]) })).not.toBe(Q)
  })

  it('leads nowhere when the players don\'t know of its partner', () => {
    expect(comesOutAt(rules, made(portal('p', P, 'q'), portal('q', Q, 'p', { gmOnly: true })), A, P, 2, none)).toBeNull()
  })
})

describe('what a GameSet says of doors', () => {
  it('is checked, and a GameSet that says nothing leaves them to the GM', () => {
    const { doors: _doors, ...silent } = map.pieces
    expect(readPieceRules(map.pieces).doors).toEqual(map.pieces.doors)
    expect(readPieceRules(silent).doors).toBeUndefined()
    for (const doors of [{ tryLock: 'Hack it' }, { reach: 0, tryLock: 'Hack it' }, { reach: 1 }, null]) expect(() => readPieceRules({ ...silent, doors })).toThrow('doors')
  })

  it('goes by what a property does, whatever it is called', () => {
    const base = findGameSet('emberreach')!
    const rename = (n: string) => (n === 'open' ? 'ajar' : n === 'locked' ? 'sealed' : n)
    const off = registerGameSet({ ...base, id: 'made-up', properties: base.properties.map(p => ({ ...p, name: rename(p.name) })) })
    try {
      const m = { ...made(door({ props: { sealed: { code: 4 } } })), gameSet: 'made-up' }
      expect(isLocked(of(m), 'made-up')).toBe(true)
      expect(lockTest(of(m), 'made-up')).toBeNull()
      const open = withDoors(m, openDoor(m, {}, 'd'))
      expect(of(open).props).toEqual({ ajar: true, sealed: false })
      expect(canCross(open, A, B)).toBe(true)
    } finally { off() }
  })
})
