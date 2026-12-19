// Map editor refinements (VTTER-207, decisions 2026-12-15): locks, Magic portals, patrols, variants, sizes, Wildlife
// and the Dungeon generator. Numbers and lists come from data/, so a change there is a change here.
import { describe, expect, it } from 'vitest'
import character from '../../../data/character.json'
import core from '../../../data/core.json'
import { DEFAULT_GAME_SET, gameSetOf, generatorsOf } from './gameSets.ts'
import materials from '../../../data/materials.json'
import { distance, edgeBetween, edgeHexes, edgeSegment, neighbours } from './hex.ts'
import { chainSegments, variantColor, artOf } from './mapArt.ts'
import { edgesTouch, generateMap, markers } from './mapGen.ts'
import {
  addObject, effectiveProps, footprint, isLocked, joinsCombat, linksLine, linkPortals, mapWarnings, newMap, patrolOf, propertyDef, setPatrol,
  STATIC_SIZES, updateObject, variantIds, variantLabel, variantSetOf, VARIANTS, type MapDoc, type MapObject,
} from './mapModel.ts'
import { canCross, shortestPath } from './mapRules.ts'
import { markOf, middleHex, paintOf } from './mapView.ts'
import { decodeRuns } from './runs.ts'

const TYPES = gameSetOf(DEFAULT_GAME_SET).types
const grid = { width: 10, height: 10 }
const map = (objects: MapObject[]): MapDoc => ({ ...newMap('Test', 'small', 10, 10), id: 'm', updatedAt: '', objects })
const warnings = (objects: MapObject[]) => mapWarnings(map(objects)).join('\n')

describe('Locked (VTTER-207)', () => {
  const lock = propertyDef('locked', 'emberreach')!

  it("offers the rules' Attributes and skills, and defaults to a common lock: Grace + Sleight vs the Standard DC", () => {
    expect(lock.value.fields!.attribute.options).toEqual(core.attributes)
    expect(lock.value.fields!.skill.options).toEqual(character.skills)
    const standard = core.difficulties.find(d => d.name === 'Standard')!.dc
    expect(lock.default).toEqual({ attribute: 'Grace', skill: 'Sleight', dc: standard })
    expect(lock.requires).toBe('opens')
  })

  it('locks only something that opens', () => {
    const props = { locked: { attribute: 'Grace', skill: 'Sleight', dc: 12 } }
    expect(isLocked({ id: 'd', kind: 'portal', type: 'door', at: [], props }, 'emberreach')).toBe(true)
    expect(isLocked({ id: 'c', kind: 'static', type: 'chest', at: [], props }, 'emberreach')).toBe(true)
    expect(isLocked({ id: 'd', kind: 'portal', type: 'door', at: [] }, 'emberreach')).toBe(false)
    expect(warnings([{ id: 's', kind: 'static', type: 'statue', at: [0, 1], props }])).toMatch(/only something that opens can have Locked/)
  })
})

describe('Magic portals (VTTER-207)', () => {
  const portal = (id: string, at: number, links?: string[]): MapObject => ({ id, kind: 'portal', type: 'magic-portal', at: [at, 1], ...(links ? { links } : {}) })

  it('links two portals both ways, and unlinks what either led to before', () => {
    let m = map([portal('a', 0), portal('b', 50), portal('c', 99)])
    m = linkPortals(m, 'a', 'b')
    expect(m.objects.map(o => o.links)).toEqual([['b'], ['a'], undefined])
    m = linkPortals(m, 'a', 'c')
    expect(m.objects.map(o => o.links)).toEqual([['c'], undefined, ['a']])
    m = linkPortals(m, 'a', undefined)
    expect(m.objects.every(o => !o.links)).toBe(true)
  })

  it('warns about a portal that leads nowhere, or that is linked only one way', () => {
    expect(warnings([portal('a', 0), portal('b', 50, ['a'])])).toMatch(/Magic portal doesn't lead anywhere/)
    expect(warnings([portal('a', 0, ['b']), portal('b', 50)])).toMatch(/both ways/)
    expect(warnings([portal('a', 0, ['b']), portal('b', 50, ['a'])])).toBe('')
  })

  it('is drawn as its own mark', () => {
    expect(markOf(portal('a', 0), 'emberreach')).toBe('◎')
  })
})

describe('patrols (VTTER-207)', () => {
  const patrol = (at: number[]): MapObject => ({ id: 'p', kind: 'route', type: 'patrol', line: 'fill', at })
  const foe: MapObject = { id: 'f', kind: 'entity', type: 'foe', at: [0, 1] }

  it('starts a Patrol Route GM-only, walking a loop', () => {
    const { map: m, id } = addObject(map([]), 'patrol')
    expect(m.objects.find(o => o.id === id)).toMatchObject({ gmOnly: true, line: 'fill' })
    expect(TYPES.find(t => t.id === 'patrol')?.props).toEqual({ patrol: 'loop' })
  })

  it('assigns an Entity to a patrol by a link, and keeps its other links', () => {
    let m = map([patrol([0, 3]), { ...foe, links: ['x'] }, { id: 'x', kind: 'static', type: 'lever', at: [5, 1] }])
    m = setPatrol(m, 'f', 'p')
    expect(m.objects[1].links).toEqual(['x', 'p'])
    expect(patrolOf(m, m.objects[1])?.id).toBe('p')
    m = setPatrol(m, 'f', undefined)
    expect(m.objects[1].links).toEqual(['x'])
  })

  it('accepts one line or one loop of hexes, and warns when the path branches or breaks', () => {
    expect(warnings([patrol([0, 4])])).toBe('') // a row: one line
    // A row with a spur off its middle branches.
    const spur = neighbours(grid, 2).find(n => n > 9)!
    expect(warnings([patrol([0, 5, spur, 1])])).toMatch(/one path or one loop/)
    expect(warnings([patrol([0, 2, 7, 2])])).toMatch(/one path or one loop/)
  })
})

describe('variants (VTTER-207)', () => {
  it('groups trees, rocks and animals as the author listed them', () => {
    expect(VARIANTS.tree.groups.map(g => g.label)).toEqual(['Broadleaf & shade', 'Evergreens & conifers', 'Fruit & nut', 'Flowering, tropical & distinct'])
    expect(VARIANTS.rock.groups.map(g => g.label)).toEqual(['Igneous: intrusive', 'Igneous: extrusive', 'Sedimentary', 'Metamorphic'])
    expect(variantIds(VARIANTS.rock)).toEqual(expect.arrayContaining(['granite', 'marble', 'flint', 'obsidian']))
    expect(variantIds(VARIANTS.animal)).toEqual(['deer', 'rabbit', 'fox', 'bird', 'fish', 'horse'])
    expect(VARIANTS.animal.label).toBe('Animal')
  })

  const thing = (type: string, extra: Partial<MapObject> = {}): MapObject => ({ id: 't', kind: 'static', type, at: [0, 1], ...extra })

  it('follows what the object is made of, not its type: a stone altar can be marble, a wooden table oak', () => {
    expect(variantSetOf(thing('altar'), 'emberreach')).toBe(VARIANTS.rock) // Altar: stone
    expect(variantSetOf(thing('table'), 'emberreach')).toBe(VARIANTS.tree) // Table: wood
    expect(variantSetOf(thing('altar', { material: 'wood' }), 'emberreach')).toBe(VARIANTS.tree)
    expect(variantSetOf(thing('chest', { material: 'iron' }), 'emberreach')).toBeUndefined()
    expect(variantSetOf({ kind: 'space', type: 'forest' }, 'emberreach')).toBe(VARIANTS.tree) // its foliage
    // Every material with a set names one that exists.
    for (const m of materials.materials as { id: string; variants?: string }[]) if (m.variants) expect(VARIANTS[m.variants], m.id).toBeDefined()
  })

  it('takes the Animal list from the Wildlife type, because an Entity has no material', () => {
    expect(variantSetOf({ kind: 'entity', type: 'wildlife' }, 'emberreach')).toBe(VARIANTS.animal)
    expect(variantSetOf({ kind: 'entity', type: 'foe' }, 'emberreach')).toBeUndefined()
  })

  it("warns about a variant that doesn't fit the material, and drops it when the material changes", () => {
    expect(warnings([thing('altar', { variant: 'oak' })])).toMatch(/"oak" isn't a variant of what it is made of/)
    expect(warnings([thing('altar', { variant: 'marble' })])).toBe('')
    const m = updateObject(map([thing('altar', { variant: 'marble' })]), 't', { material: 'wood' })
    expect(m.objects[0]).not.toHaveProperty('variant')
    expect(updateObject(map([thing('altar', { variant: 'marble' })]), 't', { material: 'rock' }).objects[0].variant).toBe('marble')
  })

  it('makes oceans, seas, lakes, ponds, water and puddles Liquid, with the same depth as before', () => {
    const deep = (type: string) => effectiveProps({ id: 'w', kind: 'space', type, at: [] }, 'emberreach')['deep-water']
    for (const type of ['ocean', 'sea', 'lake', 'pond', 'water', 'puddle']) expect(variantSetOf({ kind: 'space', type }, 'emberreach'), type).toBe(VARIANTS.liquid)
    expect([deep('ocean'), deep('sea'), deep('lake'), deep('pond'), deep('water'), deep('puddle')]).toEqual([16, 16, 12, 12, 12, undefined])
    // A river is still made of water, which offers the liquids too: a river of lava.
    expect(variantSetOf({ kind: 'route', type: 'river' }, 'emberreach')).toBe(VARIANTS.liquid)
  })

  it('groups the liquids as the author classed them, with real names where the id falls short', () => {
    expect(VARIANTS.liquid.groups.map(g => g.label)).toEqual([
      'Liquid elements', 'Pure compounds', 'Solutions', 'Emulsions, suspensions & colloids', 'Liquid metals & alloys', 'Molten rock'])
    expect(VARIANTS.liquid.groups[0].ids).toEqual(['mercury', 'bromine'])
    expect(variantIds(VARIANTS.liquid)).toEqual(expect.arrayContaining(['acid', 'water', 'seawater', 'juice', 'lava', 'blood', 'molten-iron']))
    expect(variantLabel('nak', VARIANTS.liquid)).toBe('NaK (sodium-potassium)')
    expect(variantLabel('molten-gold', VARIANTS.liquid)).toBe('Molten gold')
    expect(variantColor({ kind: 'space', type: 'lake', variant: 'lava' }, 'emberreach')).toBe('#e8451c')
  })

  it('changes only the colour: a rock has its own, a tree shades its group, and no variant leaves it alone', () => {
    expect(variantColor(thing('boulder', { variant: 'obsidian' }), 'emberreach')).toBe('#1f1b24')
    expect(variantColor(thing('tree', { variant: 'pine' }), 'emberreach')).toMatch(/^hsl\(/)
    expect(variantColor(thing('tree', { variant: 'pine' }), 'emberreach')).not.toBe(variantColor(thing('tree', { variant: 'oak' }), 'emberreach'))
    expect(variantColor(thing('tree'), 'emberreach')).toBeUndefined()
  })
})

describe('sizes (VTTER-207)', () => {
  it('covers one hex at Small and Medium, then a ring more per step: 7, 19, 37', () => {
    const centre = 5 * 10 + 5
    expect(STATIC_SIZES.map(s => footprint(grid, centre, s.id).length)).toEqual([1, 1, 7, 19, 37])
    for (const s of STATIC_SIZES) expect(footprint(grid, centre, s.id), s.id).toContain(centre)
    expect(footprint(grid, centre, undefined)).toEqual([centre])
  })

  it('draws a giant tree as one mark in the middle of its hexes, scaled to its footprint', () => {
    const centre = 5 * 10 + 5
    const hexes = footprint(grid, centre, 'giant')
    const tree: MapObject = { id: 't', kind: 'static', type: 'tree', at: [], size: 'giant' }
    const m = map([{ ...tree, at: hexes.flatMap(i => [i, 1]) }])
    const marks = paintOf(m).marks
    expect(marks).toHaveLength(1)
    expect(marks[0].hex).toBe(middleHex(grid, hexes))
    expect(marks[0].hex).toBe(centre)
    expect(marks[0].scale).toBeGreaterThan(1)
  })

  it('gives a size only to a Static Object', () => {
    expect(warnings([{ id: 'w', kind: 'entity', type: 'wildlife', at: [0, 1], size: 'huge' }])).toMatch(/only a Static Object has a size/)
    expect(warnings([{ id: 't', kind: 'static', type: 'tree', at: [0, 1], size: 'colossal' }])).toMatch(/only a Static Object has a size/)
  })
})

describe('Wildlife (VTTER-207)', () => {
  const deer: MapObject = { id: 'w', kind: 'entity', type: 'wildlife', at: [0, 1], variant: 'deer' }

  it('never joins combat, while a foe and an NPC can', () => {
    expect(joinsCombat(deer, 'emberreach')).toBe(false)
    expect(joinsCombat({ kind: 'entity', type: 'foe' }, 'emberreach')).toBe(true)
    expect(joinsCombat({ kind: 'entity', type: 'npc' }, 'emberreach')).toBe(true)
    expect(joinsCombat({ kind: 'static', type: 'tree' }, 'emberreach')).toBe(false)
  })

  it("points at no foe or NPC, and its mark is its animal's letter", () => {
    expect(warnings([{ ...deer, ref: { foe: 'Unwoken Sentry' } }])).toMatch(/Wildlife doesn't point at anything/)
    expect(warnings([deer])).toBe('')
    expect(markOf(deer, 'emberreach')).toBe('D')
  })
})

describe('the Dungeon generator (VTTER-207)', () => {
  const seeds = Array.from({ length: 20 }, (_, s) => `dungeon-${s}`)
  const dungeons = seeds.map(seed => generateMap('rooms', 'A', 'small', seed))

  describe('passages that never collide (VTTER-212)', () => {
    const passagesOf = (m: ReturnType<typeof generateMap>) => m.objects.filter(o => o.type === 'hallway' || o.type === 'tunnel')
    const sizes = ['small', 'medium', 'large']
    const maps = sizes.flatMap(size => Array.from({ length: 8 }, (_, s) => ({ name: `${size} ${s}`, m: generateMap('rooms', 'A', size, `collide-${s}`) })))

    it('digs each passage as one connected piece of floor, never fragments between other floors', () => {
      for (const { name, m } of maps) {
        for (const p of passagesOf(m)) {
          const hexes = new Set(decodeRuns(p.at))
          const first = hexes.values().next().value!
          const seen = new Set([first])
          for (const h of seen) for (const nb of neighbours(m, h)) if (hexes.has(nb)) seen.add(nb)
          expect(seen.size, `${name} ${p.name}`).toBe(hexes.size)
        }
      }
    })

    it('never digs a hallway or tunnel shorter than 3 hexes', () => {
      for (const { name, m } of maps) {
        for (const p of passagesOf(m)) expect(decodeRuns(p.at).length, `${name} ${p.name}`).toBeGreaterThanOrEqual(3)
      }
    })

    it('lets two passages meet at one junction at most, never along their length', () => {
      for (const { name, m } of maps) {
        const owner = new Map<number, string>()
        for (const p of passagesOf(m)) for (const h of decodeRuns(p.at)) owner.set(h, p.name!)
        // For each pair of passages, the places where they touch must be one cluster of hexes, not spread along them.
        const touches = new Map<string, Set<number>>()
        for (const [h, a] of owner) for (const nb of neighbours(m, h)) {
          const b = owner.get(nb)
          if (!b || b === a) continue
          const key = [a, b].sort().join(' | ')
          if (!touches.has(key)) touches.set(key, new Set())
          touches.get(key)!.add(h)
        }
        for (const [pair, hexes] of touches) {
          const first = hexes.values().next().value!
          const seen = new Set([first])
          for (const h of seen) for (const nb of neighbours(m, h)) if (hexes.has(nb)) seen.add(nb)
          expect(seen.size === hexes.size && hexes.size <= 8, `${name}: ${pair} touch at ${hexes.size} hexes in ${seen.size === hexes.size ? 1 : 'several'} places`).toBe(true)
        }
      }
    })
  })

  it('is called Dungeon, and has a square Boss room type', () => {
    expect(generatorsOf(gameSetOf(DEFAULT_GAME_SET)).find(g => g.id === 'rooms')?.label).toBe('Dungeon')
    expect(TYPES.find(t => t.id === 'boss-room')).toMatchObject({ kind: 'enclosure', square: true })
  })

  it('has one Boss room, the largest room, with the Exit in it', () => {
    for (const m of dungeons) {
      const boss = m.objects.filter(o => o.type === 'boss-room')
      expect(boss).toHaveLength(1)
      const size = (o: MapObject) => decodeRuns(o.at).length
      for (const room of m.objects.filter(o => o.type === 'room')) expect(size(room)).toBeLessThanOrEqual(size(boss[0]))
      expect(decodeRuns(boss[0].at)).toContain(markers(m).exit)
    }
  })

  it('gives each hallway one door, at the room it serves, and an open archway at its other end (VTTER-213)', () => {
    for (const m of dungeons) {
      const byId = new Map(m.objects.map(o => [o.id, o]))
      const roomOf = new Map<number, string>()
      for (const o of m.objects.filter(o => o.type === 'room' || o.type === 'boss-room')) for (const h of decodeRuns(o.at)) roomOf.set(h, o.id)
      const doorAt = new Map(m.objects.filter(o => o.type === 'door' || o.type === 'gate').flatMap(o => decodeRuns(o.at).map(e => [e, o])))
      for (const p of m.objects.filter(o => o.type === 'hallway')) {
        const doors = new Set<MapObject>()
        const open = new Set<string>()
        for (const h of decodeRuns(p.at)) for (const r of neighbours(m, h)) {
          const room = roomOf.get(r)
          if (!room) continue
          const e = edgeBetween(m, h, r)!
          // Shut, only a deliberate opening lets you through; opened, a door does too.
          if (canCross(m, h, r)) open.add(room)
          else if (doorAt.has(e)) doors.add(doorAt.get(e)!)
          else expect(canCross(m, h, r, { throughDoors: true }), `${p.name} ${e}`).toBe(false)
        }
        expect(doors.size, p.name).toBe(1)
        const [door] = doors
        expect(open.size, p.name).toBe(1)
        expect(p.links, p.name).toContain(door.on)
        expect(p.links, p.name).toContain([...open][0])
        expect([...open][0], `${p.name}: the door's room isn't open too`).not.toBe(door.on)
        expect(byId.get(door.on!)).toBeDefined()
      }
    }
  })

  it('never puts two doors of a room side by side', () => {
    for (const m of dungeons) {
      const doors = m.objects.filter(o => o.type === 'door' || o.type === 'secret-door')
      const hallSide = (d: MapObject) => {
        const room = new Set(decodeRuns(m.objects.find(o => o.id === d.on)!.at))
        const { owner, other } = edgeHexes(m, d.at[0])
        return room.has(owner) ? other! : owner
      }
      for (const [k, a] of doors.entries()) for (const b of doors.slice(k + 1)) {
        if (a.on === b.on) expect(distance(m, hallSide(a), hallSide(b)), `${a.name} ${b.name}`).toBeGreaterThan(1)
      }
    }
  })

  it('hangs a double door across the wall beside two hexes where a wide hallway meets a room (VTTER-208)', () => {
    const doubles = dungeons.flatMap(m => m.objects.filter(o => o.name?.startsWith('Double door')).map(d => ({ m, d })))
    expect(doubles.length).toBeGreaterThan(0)
    for (const { m, d } of doubles) {
      const edges = decodeRuns(d.at)
      expect(d.type).toBe('door') // a secret door is always one leaf
      expect(edges, d.name).toHaveLength(4)
      // One unbroken chain along the wall, two hexes long: 3 along a row, about 3.46 down a column.
      const chains = chainSegments(edges.map(e => edgeSegment(m, e, 1)))
      expect(chains, d.name).toHaveLength(1)
      const line = chains[0]
      const long = Math.hypot(line[line.length - 1][0] - line[0][0], line[line.length - 1][1] - line[0][1])
      expect(long, d.name).toBeGreaterThanOrEqual(3 - 1e-6)
      expect(long, d.name).toBeLessThanOrEqual(2 * Math.sqrt(3) + 1e-6)
      // Every edge is walled, so the door is the only way through.
      const walled = new Set(m.objects.filter(o => o.type === 'wall').flatMap(o => decodeRuns(o.at)))
      for (const e of edges) expect(walled.has(e), d.name).toBe(true)
    }
    // Each edge of a door belongs to that door alone.
    for (const m of dungeons) {
      const all = m.objects.filter(o => o.type === 'door' || o.type === 'secret-door').flatMap(o => decodeRuns(o.at))
      expect(new Set(all).size).toBe(all.length)
    }
  })

  it('still counts two edges that meet end to end as touching', () => {
    const e = edgeBetween(grid, 11, neighbours(grid, 11)[0])!
    const f = edgeBetween(grid, 11, neighbours(grid, 11)[1])!
    expect(edgesTouch(grid, e, f)).toBe(true)
  })

  it('layers each wall on the room or passage it encloses, and each door on its room, linked to its walls', () => {
    for (const m of dungeons) {
      const byId = new Map(m.objects.map(o => [o.id, o]))
      for (const w of m.objects.filter(o => o.type === 'wall')) {
        expect(['room', 'boss-room', 'hallway', 'tunnel', 'cavern']).toContain(byId.get(w.on!)?.type)
        // A wall two rooms share is its own, held by the room its door sits on (VTTER-213).
        const holder = byId.get(w.on!)!.name!
        if (w.name!.startsWith('Wall between ')) expect(w.name!.startsWith(`Wall between ${holder} and `), w.name).toBe(true)
        else expect(w.name).toBe(`Walls of ${holder}`)
      }
      for (const d of m.objects.filter(o => o.type === 'door' || o.type === 'secret-door')) {
        const room = byId.get(d.on!)!
        expect(['room', 'boss-room']).toContain(room.type)
        expect(byId.get(d.links![0])).toMatchObject({ type: 'wall', on: room.id })
      }
    }
  })

  it('seeds what each room\'s walls are made of, with stranger ones among them, and a Boss room never of plain stone', () => {
    const made = (m: ReturnType<typeof generateMap>, type: string) => m.objects
      .filter(w => w.type === 'wall' && m.objects.find(o => o.id === w.on)?.type === type).map(w => w.material ?? 'stone')
    const rooms = new Set(dungeons.flatMap(m => made(m, 'room')))
    expect(rooms.has('stone')).toBe(true)
    expect([...rooms].filter(x => x !== 'stone').length).toBeGreaterThan(2)
    for (const m of dungeons) for (const material of made(m, 'boss-room')) expect(['flesh', 'bone', 'iron', 'ice']).toContain(material)
  })

  it('leads side tunnels to underground lakes in grottos, from a medium map up (VTTER-213)', () => {
    const caves = seeds.map(seed => generateMap('rooms', 'A', 'medium', seed))
    const all = caves.flatMap(m => m.objects)
    // Every other passage is a straight hallway now: the only tunnels go to the lakes.
    for (const t of all.filter(o => o.type === 'tunnel')) expect(t.name).toMatch(/^Tunnel to the lake/)
    for (const m of caves) {
      for (const lake of m.objects.filter(o => o.type === 'lake')) {
        const grotto = m.objects.find(o => o.id === lake.on)!
        expect(grotto).toMatchObject({ type: 'cavern' })
        // A shore all round: the lake is the grotto's middle, never all of it.
        expect(decodeRuns(lake.at).length).toBeLessThan(decodeRuns(grotto.at).length)
        // Reachable from the Start: by its own tunnel, or where that tunnel ran along floor already dug.
        const shore = decodeRuns(grotto.at).find(i => !decodeRuns(lake.at).includes(i))!
        expect(shortestPath(m, markers(m).start!, shore, { throughDoors: true }), grotto.name).not.toBeNull()
      }
    }
    const lakes = all.filter(o => o.type === 'lake' && o.name?.startsWith('Underground lake'))
    expect(lakes.length).toBeGreaterThan(0)
    // Each holds a seeded liquid, water about half the time and something stranger the rest.
    for (const l of lakes) expect(variantIds(VARIANTS.liquid)).toContain(l.variant)
    expect(new Set(lakes.map(l => l.variant)).size).toBeGreaterThan(1)
  })

  it('needs its doors opened to reach the Exit, and then always reaches it', () => {
    for (const m of dungeons) {
      const { start, exit } = markers(m)
      expect(shortestPath(m, start!, exit!)).toBeNull()
      expect(shortestPath(m, start!, exit!, { throughDoors: true })).not.toBeNull()
    }
  })

  it('hides each secret room behind a secret door in the wall it shares with a public room (VTTER-213)', () => {
    let secretRooms = 0
    for (const m of dungeons) {
      const byId = new Map(m.objects.map(o => [o.id, o]))
      const hexOf = new Map<number, MapObject>()
      for (const o of m.objects.filter(o => o.type === 'room' || o.type === 'boss-room')) for (const h of decodeRuns(o.at)) hexOf.set(h, o)
      for (const d of m.objects.filter(o => o.type === 'secret-door')) {
        // It sits on a public room, in the wall that room shares with a secret room.
        expect(byId.get(d.on!)!.props?.hidden, d.name).toBeUndefined()
        const { owner, other } = edgeHexes(m, d.at[0])
        const sides = [hexOf.get(owner), hexOf.get(other!)]
        expect(sides.every(Boolean), `${d.name} has a room on each side`).toBe(true)
        expect(sides.some(s => s?.id === d.on), d.name).toBe(true)
        expect(sides.some(s => s?.name?.startsWith('Secret room')), d.name).toBe(true)
      }
      for (const r of m.objects.filter(o => o.name?.startsWith('Secret room'))) {
        secretRooms++
        // Hidden until found, at a secret door's Notice DC, with no hallway to it.
        expect(r.props?.hidden).toBe(TYPES.find(t => t.id === 'secret-door')!.props!.hidden)
        expect(m.objects.some(o => o.links?.includes(r.id) && o.type === 'hallway'), r.name).toBe(false)
        const mine = new Set(decodeRuns(r.at))
        const into = m.objects.filter(o => o.kind === 'portal' && decodeRuns(o.at).some(e => {
          const { owner, other } = edgeHexes(m, e)
          return mine.has(owner) || (other !== null && mine.has(other))
        }))
        expect(into.map(o => o.type), r.name).toEqual(['secret-door'])
      }
    }
    expect(secretRooms).toBe(dungeons.length)
  })
})

describe('what links mean, for the layers (VTTER-207)', () => {
  const objects: MapObject[] = [
    { id: 'r1', kind: 'enclosure', type: 'room', name: 'Room 1', at: [0, 4] },
    { id: 'r2', kind: 'enclosure', type: 'room', name: 'Room 2', at: [50, 4] },
    { id: 'p', kind: 'route', type: 'hallway', line: 'fill', name: 'Passage 1', at: [20, 3], links: ['r1', 'r2'] },
    { id: 'w', kind: 'route', type: 'wall', line: 'edge', name: 'Walls', at: [0, 1] },
    { id: 'd', kind: 'portal', type: 'door', at: [0, 1], links: ['w'] },
    { id: 'm1', kind: 'portal', type: 'magic-portal', name: 'Here', at: [5, 1], links: ['m2'] },
    { id: 'm2', kind: 'portal', type: 'magic-portal', name: 'There', at: [95, 1], links: ['m1'] },
    { id: 'pt', kind: 'route', type: 'patrol', line: 'fill', name: 'Guard round', at: [30, 2] },
    { id: 'f', kind: 'entity', type: 'foe', at: [30, 1], links: ['pt'] },
  ]
  const m = map(objects)
  const line = (id: string) => linksLine(m, objects.find(o => o.id === id)!)

  it('says which rooms a passage connects, where a portal leads and what an Entity patrols', () => {
    expect(line('p')).toBe('Connects Room 1 ↔ Room 2')
    expect(line('m1')).toBe('Leads to There')
    expect(line('f')).toBe('Patrols Guard round')
  })

  it('says nothing for a door linked to its walls, or for an object with no links', () => {
    expect(line('d')).toBeNull()
    expect(line('r1')).toBeNull()
  })

  it('names the rooms of every generated passage', () => {
    const d = generateMap('rooms', 'A', 'small', 'dungeon-1')
    for (const p of d.objects.filter(o => o.type === 'hallway' || o.type === 'tunnel')) expect(linksLine(d, p), p.name).toMatch(/^Connects .+ ↔ .+/)
  })
})

describe('drawing a Patrol (VTTER-207)', () => {
  it('draws it as a dashed trail, not as ground', () => {
    const p: MapObject = { id: 'p', kind: 'route', type: 'patrol', line: 'fill', at: [0, 4] }
    expect(artOf(grid, p, 'm', [], 'emberreach')?.kind).toBe('dashes')
  })
})
