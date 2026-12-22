// The Dungeon generator's layout (VTTER-213): structured rooms, short halls, a big Boss room and a plan for each map
// size. Counts and sizes come from planFor, which reads the GameSet's size table; limits come from data/map.json.
import { describe, expect, it } from 'vitest'
import mapData from '../../../data/map.json'
import { planFor as planForSizes } from './dungeon.ts'
import { DEFAULT_GAME_SET, gameSetOf, generatorsOf, type RoomsGenerator } from './gameSets.ts'
import { edgeHexes, neighbours, type Grid } from './hex.ts'
import { floorGroups, rectRing, shapeParts, squareOf } from './mapArt.ts'
import { generateMap, markers } from './mapGen.ts'
import { mapWarnings, type MapObject } from './mapModel.ts'
import { rectOf } from './mapShape.ts'
import { shortestPath } from './mapRules.ts'
import { decodeRuns } from './runs.ts'

type Map = ReturnType<typeof generateMap>
const SIZES = [['small', 30], ['medium', 50], ['large', 100]] as const
const SEEDS = Array.from({ length: 10 }, (_, k) => `vtter-213-${k}`)
const maps = Object.fromEntries(SIZES.map(([size]) => [size, SEEDS.map(seed => ({ seed, m: generateMap('rooms', 'A', size, seed) }))])) as Record<string, { seed: string; m: Map }[]>

const rooms = (m: Map) => m.objects.filter(o => o.type === 'room' || o.type === 'boss-room' || o.type === 'cavern')
const halls = (m: Map) => m.objects.filter(o => o.type === 'hallway')
const hexes = (o: MapObject) => [...decodeRuns(o.at)]
const named = (m: Map, label: string) => rooms(m).filter(o => o.name === label || o.name?.match(new RegExp(`^${label} \\d+$`)))
const GENERATOR = generatorsOf(gameSetOf(DEFAULT_GAME_SET)).find((x): x is RoomsGenerator => x.layout === 'rooms')!
const ROOMS = GENERATOR.plan.rooms
const planFor = (g: Grid) => planForSizes(g, GENERATOR.plan.sizes)
const HUB_LABELS = [ROOMS.entrance.label, ROOMS.hall.label, ROOMS.antechamber.label]
const isHub = (o: MapObject) => HUB_LABELS.some(l => o.name === l || o.name?.startsWith(`${l} `))
/** How long a straight hallway runs, and how wide it is. */
const shape = (m: Map, o: MapObject) => {
  const hs = hexes(o)
  const cols = new Set(hs.map(i => i % m.width))
  const rows = new Set(hs.map(i => Math.floor(i / m.width)))
  return { long: Math.max(cols.size, rows.size), wide: Math.min(cols.size, rows.size), cols, rows }
}

describe.each(SIZES)('a %s dungeon (VTTER-213)', (size, side) => {
  const plan = planFor({ width: side, height: side })
  const all = maps[size]

  it('has the rooms, Halls, secret rooms and grottos of its size', () => {
    for (const { seed, m } of all) {
      expect(rooms(m).length, seed).toBeGreaterThanOrEqual(plan.rooms[0])
      expect(rooms(m).length, seed).toBeLessThanOrEqual(plan.rooms[1])
      expect(named(m, ROOMS.hall.label).length, seed).toBeGreaterThanOrEqual(plan.hubs[0])
      expect(named(m, ROOMS.hall.label).length, seed).toBeLessThanOrEqual(plan.hubs[1])
      expect(named(m, ROOMS.secret.label), seed).toHaveLength(plan.secrets)
      const grottos = m.objects.filter(o => o.type === 'cavern').length
      expect(grottos, seed).toBeGreaterThanOrEqual(plan.caverns[0])
      expect(grottos, seed).toBeLessThanOrEqual(plan.caverns[1])
    }
  })

  it('makes the Boss room its planned size, with at least twice the floor of any other room', () => {
    for (const { seed, m } of all) {
      const boss = m.objects.filter(o => o.type === 'boss-room')
      expect(boss, seed).toHaveLength(1)
      expect(hexes(boss[0]).length, seed).toBe(plan.goal[0] * plan.goal[1])
      for (const r of rooms(m)) if (r !== boss[0]) expect(2 * hexes(r).length, `${seed} ${r.name}`).toBeLessThanOrEqual(hexes(boss[0]).length)
    }
  })

  it('runs every hallway straight, 1 hex wide or 2 between the entrance, Halls and antechamber, never past its limit', () => {
    for (const { seed, m } of all) {
      const byId = new Map(m.objects.map(o => [o.id, o]))
      for (const h of halls(m)) {
        const { long, wide } = shape(m, h)
        expect(hexes(h).length, `${seed} ${h.name}`).toBe(long * wide)
        expect(long, `${seed} ${h.name}`).toBeGreaterThanOrEqual(3)
        expect(long, `${seed} ${h.name}`).toBeLessThanOrEqual(plan.longest)
        expect([1, 2], `${seed} ${h.name}`).toContain(wide)
        if (wide === 2) expect(h.links!.every(id => isHub(byId.get(id)!)), `${seed} ${h.name}`).toBe(true)
      }
    }
  })

  it('keeps most hallways 3 to 6 hexes, and all hallway floor under 15% of the floor', () => {
    const lengths = all.flatMap(({ m }) => halls(m).map(h => shape(m, h).long))
    expect(lengths.filter(l => l >= 3 && l <= 6).length).toBeGreaterThan(lengths.length * 0.6)
    for (const { seed, m } of all) {
      const passage = m.objects.filter(o => o.type === 'hallway' || o.type === 'tunnel').reduce((s, o) => s + hexes(o).length, 0)
      const floor = passage + rooms(m).reduce((s, o) => s + hexes(o).length, 0)
      expect(passage / floor, seed).toBeLessThan(0.15)
    }
  })

  it('never lets floors overlap, cross or run flush: anything not joined has a hex of rock between', () => {
    for (const { seed, m } of all) {
      const floors = [...rooms(m), ...m.objects.filter(o => o.type === 'hallway' || o.type === 'tunnel')]
      const at = new Map<number, MapObject>()
      for (const f of floors) for (const h of hexes(f)) {
        expect(at.has(h), `${seed}: ${f.name} overlaps ${at.get(h)?.name}`).toBe(false)
        at.set(h, f)
      }
      const doorEdges = new Set(m.objects.filter(o => o.kind === 'portal').flatMap(o => decodeRuns(o.at)))
      /** Pairs of rooms side by side: each must have a door in the wall they share. */
      const shared = new Set<string>()
      for (const [h, a] of at) for (const nb of neighbours(m, h)) {
        const b = at.get(nb)
        if (!b || b === a) continue
        // A hallway touches only the rooms it joins.
        if (a.links?.includes(b.id) || b.links?.includes(a.id)) continue
        expect(a.kind === 'enclosure' && b.kind === 'enclosure', `${seed}: ${a.name} runs flush along ${b.name}`).toBe(true)
        shared.add([a.id, b.id].sort().join('|'))
      }
      for (const pair of shared) {
        const [a, b] = pair.split('|')
        const ha = new Set(hexes(m.objects.find(o => o.id === a)!))
        const hb = new Set(hexes(m.objects.find(o => o.id === b)!))
        const door = [...doorEdges].some(e => {
          const { owner, other } = edgeHexes(m, e)
          return other !== null && ((ha.has(owner) && hb.has(other)) || (hb.has(owner) && ha.has(other)))
        })
        expect(door, `${seed}: rooms ${pair} share a wall with no door in it`).toBe(true)
      }
    }
  })

  it('ends every hallway at a room at both ends', () => {
    for (const { seed, m } of all) {
      for (const h of halls(m)) {
        expect(h.links, `${seed} ${h.name}`).toHaveLength(2)
        const [a, b] = h.links!.map(id => new Set(hexes(m.objects.find(o => o.id === id)!)))
        const touches = (end: number, room: Set<number>) => neighbours(m, end).some(nb => room.has(nb))
        const [x, y] = h.ends!
        expect((touches(x, a) && touches(y, b)) || (touches(x, b) && touches(y, a)), `${seed} ${h.name}`).toBe(true)
      }
    }
  })

  it('makes every room but a grotto a clean rectangle, and puts doors at least a hex from its corners', () => {
    for (const { seed, m } of all) {
      const box = new Map<string, { c0: number; c1: number; r0: number; r1: number }>()
      for (const r of rooms(m).filter(o => o.type !== 'cavern')) {
        expect(squareOf(m, hexes(r)), `${seed} ${r.name}`).not.toBeNull()
        const cs = hexes(r).map(i => i % m.width)
        const rs = hexes(r).map(i => Math.floor(i / m.width))
        box.set(r.id, { c0: Math.min(...cs), c1: Math.max(...cs), r0: Math.min(...rs), r1: Math.max(...rs) })
      }
      for (const d of m.objects.filter(o => o.kind === 'portal' && o.type !== 'start' && o.type !== 'exit')) {
        const b = box.get(d.on!)
        if (!b || b.c1 - b.c0 < 2 || b.r1 - b.r0 < 2) continue
        const mine = new Set(hexes(m.objects.find(o => o.id === d.on)!))
        for (const e of decodeRuns(d.at)) {
          const { owner, other } = edgeHexes(m, e)
          const h = mine.has(owner) ? owner : other!
          const [c, r] = [h % m.width, Math.floor(h / m.width)]
          const corner = (c === b.c0 || c === b.c1) && (r === b.r0 || r === b.r1)
          // A double door spans the wall beside two hexes, so only its middle edges count.
          if (decodeRuns(d.at).length === 1) expect(corner, `${seed} ${d.name} on a corner`).toBe(false)
        }
      }
    }
  })

  it('lets the public in to the Boss room only by a double door from the antechamber', () => {
    for (const { seed, m } of all) {
      const boss = m.objects.find(o => o.type === 'boss-room')!
      const mine = new Set(hexes(boss))
      expect(halls(m).some(h => h.links!.includes(boss.id)), seed).toBe(false)
      const ante = named(m, ROOMS.antechamber.label)
      expect(ante, seed).toHaveLength(1)
      const anteHexes = new Set(hexes(ante[0]))
      // Doors and gates on edges: the Start and Exit markers are Portals on hexes.
      const into = m.objects.filter(o => o.kind === 'portal' && !['secret-door', 'start', 'exit'].includes(o.type) && decodeRuns(o.at).some(e => {
        const { owner, other } = edgeHexes(m, e)
        return mine.has(owner) || (other !== null && mine.has(other))
      }))
      expect(into, seed).toHaveLength(1)
      expect(into[0].name, seed).toMatch(/^Double door/)
      expect(decodeRuns(into[0].at).every(e => {
        const { owner, other } = edgeHexes(m, e)
        return [owner, other].some(h => h !== null && anteHexes.has(h))
      }), seed).toBe(true)
    }
  })

  it('reaches the Exit, in the Boss room, from the Start without a secret door', () => {
    for (const { seed, m } of all) {
      const { start, exit } = markers(m)
      expect(hexes(m.objects.find(o => o.type === 'boss-room')!), seed).toContain(exit)
      const noSecrets = { ...m, objects: m.objects.filter(o => o.type !== 'secret-door') }
      expect(shortestPath(noSecrets, start!, exit!, { throughDoors: true }), seed).not.toBeNull()
    }
  })

  it('sets stores, studies, armories and cells against the room they serve, as dead ends never on the way anywhere', () => {
    const SMALL = (['store', 'study', 'armory', 'cell'] as const).map(t => ROOMS[t].label)
    for (const { seed, m } of all) {
      for (const r of SMALL.flatMap(l => named(m, l))) {
        expect(halls(m).some(h => h.links!.includes(r.id)), `${seed} ${r.name} has a hallway`).toBe(false)
        // Its only way in: one door or gate, in a wall it shares with one room.
        const mine = new Set(hexes(r))
        const ways = m.objects.filter(o => o.kind === 'portal' && !['start', 'exit'].includes(o.type) && decodeRuns(o.at).some(e => {
          const { owner, other } = edgeHexes(m, e)
          return mine.has(owner) || (other !== null && mine.has(other))
        }))
        expect(ways.filter(o => o.type !== 'secret-door'), `${seed} ${r.name}`).toHaveLength(1)
      }
    }
  })

  it('mirrors rooms round the Halls: most Halls have rooms on opposite sides', () => {
    let mirrored = 0
    let hubs = 0
    for (const { m } of all) {
      const byId = new Map(m.objects.map(o => [o.id, o]))
      for (const hall of named(m, ROOMS.hall.label)) {
        hubs++
        const cs = hexes(hall).map(i => i % m.width)
        const [c0, c1] = [Math.min(...cs), Math.max(...cs)]
        // The rooms it joins, by hallway: are any of them on its left and its right, or above and below?
        const sides = new Set(halls(m).filter(h => h.links!.includes(hall.id)).map(h => {
          const other = byId.get(h.links!.find(id => id !== hall.id)!)!
          const oc = hexes(other).map(i => i % m.width)
          return Math.max(...oc) < c0 ? 'w' : Math.min(...oc) > c1 ? 'e' : hexes(other)[0] < hexes(hall)[0] ? 'n' : 's'
        }))
        if ((sides.has('e') && sides.has('w')) || (sides.has('n') && sides.has('s'))) mirrored++
      }
    }
    expect(mirrored).toBeGreaterThan(hubs / 2)
  })

  it('names rooms by purpose, never "Room 7"', () => {
    for (const { seed, m } of all) for (const r of rooms(m)) expect(r.name, seed).not.toMatch(/^Room \d+$/)
  })

  it('stays inside the save limits', () => {
    for (const { seed, m } of all) {
      expect(m.objects.length, seed).toBeLessThanOrEqual(mapData.limits.objects)
      expect(mapWarnings(m), seed).toEqual([])
    }
  })

  it('gives the same map for the same seed', () => {
    expect(generateMap('rooms', 'A', size, SEEDS[0])).toEqual(all[0].m)
  })
})

describe('drawing a dungeon (VTTER-213)', () => {
  it('keeps rooms square and sharp-cornered even when a grotto shares their outline', () => {
    for (const { seed, m } of maps.medium) {
      expect(m.objects.some(o => o.type === 'cavern'), seed).toBe(true)
      const [group] = floorGroups(m)
      const { rings } = shapeParts(m, group.hexes, `${seed}|${group.id}`, [...group.squares.values()].flat())
      const points = new Set(rings.flat().map(([x, y]) => `${x.toFixed(6)},${y.toFixed(6)}`))
      // The Boss room stands alone at the top: all four of its corners are corners of the outline, exactly. Since
      // VTTER-216 that is the rectangle it is stored with.
      const room = m.objects.find(o => o.type === 'boss-room')!
      const boss = room.shapes?.[0].t === 'rect' ? rectOf(room.shapes[0]) : squareOf(m, hexes(room))!
      for (const [x, y] of rectRing(boss)) expect(points.has(`${x.toFixed(6)},${y.toFixed(6)}`), `${seed} ${x},${y}`).toBe(true)
    }
  })
})

describe('bigger dungeons (VTTER-213)', () => {
  it('have more rooms, not longer hallways', () => {
    const mean = (size: string) => maps[size].reduce((s, { m }) => s + rooms(m).length, 0) / SEEDS.length
    const longest = (size: string) => Math.max(...maps[size].flatMap(({ m }) => halls(m).map(h => shape(m, h).long)))
    expect(mean('large')).toBeGreaterThan(2 * mean('medium'))
    expect(longest('large')).toBeLessThanOrEqual(planFor({ width: 50, height: 50 }).longest)
  })

  it('scales a custom size between the anchors by area', () => {
    const between = planFor({ width: 40, height: 40 } as Grid)
    const [small, medium] = [planFor({ width: 30, height: 30 }), planFor({ width: 50, height: 50 })]
    expect(between.rooms[0]).toBeGreaterThan(small.rooms[0])
    expect(between.rooms[0]).toBeLessThan(medium.rooms[0])
    expect(between.goal[0]).toBeGreaterThanOrEqual(small.goal[0])
    expect(between.goal[0]).toBeLessThanOrEqual(medium.goal[0])
  })

  it('still makes a valid map on a narrow or tiny one', () => {
    for (const [w, h] of [[5, 5], [5, 30], [30, 7], [8, 30], [20, 20], [70, 40]]) {
      for (const seed of ['a', 'b', 'c']) {
        const m = generateMap('rooms', 'A', w > 50 || h > 50 ? 'large' : 'small', seed, w, h)
        const { start, exit } = markers(m)
        expect(shortestPath(m, start!, exit!, { throughDoors: true }), `${w}×${h} ${seed}`).not.toBeNull()
        expect(mapWarnings(m), `${w}×${h} ${seed}`).toEqual([])
      }
    }
  })
})
