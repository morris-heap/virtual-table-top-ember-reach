import { describe, expect, it } from 'vitest'
import { chunkRuns, GENERATORS, generateMap, markers, seededRng } from './mapGen.ts'
import { neighbours } from './hex.ts'
import { floorGroups } from './mapArt.ts'
import { MAP_LIMITS, mapWarnings, onEdges } from './mapModel.ts'
import { canCross, shortestPath } from './mapRules.ts'
import { decodeRuns } from './runs.ts'

const KINDS = GENERATORS.map(g => g.id)
/** A dungeon's doors start shut (VTTER-207), so every path counts a door as something you could open. */
const OPENED = { throughDoors: true }

describe('the seeded RNG', () => {
  it('repeats for a seed and differs between seeds', () => {
    const a = seededRng('ember')
    const b = seededRng('ember')
    const c = seededRng('ash')
    const xs = [a(), a(), a()]
    expect([b(), b(), b()]).toEqual(xs)
    expect([c(), c(), c()]).not.toEqual(xs)
    for (const x of xs) expect(x >= 0 && x < 1).toBe(true)
  })
})

describe.each(KINDS)('the %s generator', kind => {
  it('gives the same map for the same seed', () => {
    expect(generateMap(kind, 'A', 'small', 'hearth')).toEqual(generateMap(kind, 'A', 'small', 'hearth'))
  })

  it('gives a different map for a different seed', () => {
    expect(generateMap(kind, 'A', 'small', 'hearth').objects).not.toEqual(generateMap(kind, 'A', 'small', 'soot').objects)
  })

  it('always has a path from the start to the exit (40 seeds, small)', () => {
    for (let s = 0; s < 40; s++) {
      const m = generateMap(kind, 'A', 'small', `seed-${s}`)
      const { start, exit } = markers(m)
      expect(start).toBeDefined()
      expect(exit).toBeDefined()
      expect(start).not.toBe(exit)
      expect(shortestPath(m, start!, exit!, OPENED), `seed-${s}`).not.toBeNull()
      expect(mapWarnings(m), `seed-${s}`).toEqual([])
    }
  })

  it('works at the smallest size and on a non-square map', () => {
    for (const [w, h] of [[5, 5], [5, 30], [30, 7]]) {
      const m = generateMap(kind, 'A', 'small', 'tiny', w, h)
      const { start, exit } = markers(m)
      expect(shortestPath(m, start!, exit!, OPENED)).not.toBeNull()
      expect(mapWarnings(m)).toEqual([])
    }
  })

  it('fits a Large map inside the save limits, with a path', () => {
    for (const seed of ['one', 'two']) {
      const m = generateMap(kind, 'A', 'large', seed)
      expect([m.width, m.height]).toEqual([100, 100])
      expect(mapWarnings(m)).toEqual([])
      const { start, exit } = markers(m)
      expect(shortestPath(m, start!, exit!, OPENED)).not.toBeNull()
    }
  })
})

describe('walls and paths are Routes', () => {
  const floorOf = (m: ReturnType<typeof generateMap>) =>
    new Set(m.objects.filter(o => o.kind !== 'static' && !onEdges(o)).flatMap(o => [...decodeRuns(o.at)]))

  it.each(KINDS)('walls the %s with edge Routes, never with solid rock', kind => {
    const m = generateMap(kind, 'A', 'small', 'hearth')
    expect(m.objects.some(o => o.type === 'solid-rock')).toBe(false)
    expect(m.objects.filter(o => o.type === 'wall').every(o => o.kind === 'route' && o.line === 'edge')).toBe(true)
    // Nothing leads off the floor.
    const floor = floorOf(m)
    for (const a of floor) for (const b of neighbours(m, a)) if (!floor.has(b)) expect(canCross(m, a, b)).toBe(false)
  })

  it.each(KINDS)("keeps the %s floor off the map's outer ring, so its walls close all round", kind => {
    for (const [w, h] of [[30, 30], [5, 5], [30, 7], [8, 30]]) {
      for (let s = 0; s < 10; s++) {
        const m = generateMap(kind, 'A', 'small', `ring-${s}`, w, h)
        for (const i of floorOf(m)) {
          const col = i % w
          const row = Math.floor(i / w)
          expect(col > 0 && row > 0 && col < w - 1 && row < h - 1, `${w}×${h} hex ${i}`).toBe(true)
        }
      }
    }
  })

  it("draws a maze's passages as path Routes, with one way between any two cells and no stub walls", () => {
    const m = generateMap('maze', 'A', 'small', 'hearth')
    expect(m.objects.filter(o => o.type === 'path').map(o => o.kind)).toContain('route')
    const floor = floorOf(m)
    const start = markers(m).start!
    const seen = new Set([start])
    for (const a of seen) for (const b of neighbours(m, a)) if (canCross(m, a, b)) seen.add(b)
    expect(seen.size).toBe(floor.size)
    // Cells are the odd columns and rows; each other floor hex is one way between two of them: a tree, so no loops.
    const cells = [...floor].filter(i => (i % m.width) % 2 === 1 && Math.floor(i / m.width) % 2 === 1)
    expect(floor.size - cells.length).toBe(cells.length - 1)
    // Two hexes that both open onto a third are open to each other.
    for (const a of floor) for (const b of neighbours(m, a)) {
      if (floor.has(b) && cells.some(c => neighbours(m, a).includes(c) && neighbours(m, b).includes(c) && canCross(m, a, c) && canCross(m, b, c))) {
        expect(canCross(m, a, b), `${a} ${b}`).toBe(true)
      }
    }
  })

  it.each([['cave', 'cavern', 'tunnel'], ['rooms', 'room', 'hallway']] as const)('builds the %s as chambers joined by linked passages', (kind, chamber, passage) => {
    for (let seed = 0; seed < 10; seed++) {
      const m = generateMap(kind, 'A', 'small', `join-${seed}`)
      const whole = m.objects.find(o => o.type === 'underground')!
      expect(whole.at).toEqual([])
      // A dungeon also has grottos (caverns) and tunnels among its rooms and halls (VTTER-207).
      const chambers = m.objects.filter(o => o.type === chamber || o.type === 'boss-room' || o.type === 'cavern')
      const passages = m.objects.filter(o => o.type === passage || o.type === 'tunnel')
      expect(chambers.length).toBeGreaterThan(1)
      for (const o of [...chambers, ...passages]) expect(o.on).toBe(whole.id)
      // Each wall belongs to the chamber or passage it encloses.
      const parts = new Set([...chambers, ...passages].map(o => o.id))
      for (const w of m.objects.filter(o => o.type === 'wall')) expect(parts.has(w.on!), `${kind} ${w.name}`).toBe(true)
      for (const p of passages) {
        expect(p.kind).toBe('route')
        expect(p.links).toHaveLength(2)
        for (const id of p.links!) expect(chambers.map(c => c.id)).toContain(id)
        const hexes = [...decodeRuns(p.at)]
        for (const end of p.ends!) expect(hexes).toContain(end)
        // A passage is its own floor: it doesn't repeat a chamber's.
        for (const c of chambers) for (const i of decodeRuns(c.at)) expect(hexes).not.toContain(i)
      }
      // Every chamber can be walked to.
      const { start } = markers(m)
      for (const c of chambers) expect(shortestPath(m, start!, [...decodeRuns(c.at)][0], OPENED), `${kind} ${seed} ${c.name}`).not.toBeNull()
      expect(floorGroups(m)).toEqual([expect.objectContaining({ id: whole.id, members: [...passages, ...chambers].map(o => o.id) })])
    }
  })

  it("draws a maze's floor on its own, since its walls sit on the path itself", () => {
    expect(floorGroups(generateMap('maze', 'A', 'small', 'hearth'))).toEqual([])
  })
})

describe('chunking runs', () => {
  it('splits long runs into pieces under the per-object limit, on pair boundaries', () => {
    const runs = Array.from({ length: 5000 }, (_, k) => (k % 2 ? 1 : k * 2))
    const parts = chunkRuns(runs)
    expect(parts.flat()).toEqual(runs)
    for (const p of parts) {
      expect(p.length).toBeLessThanOrEqual(MAP_LIMITS.runNumbersMax)
      expect(p.length % 2).toBe(0)
    }
  })
})
