// Each GameSet's own map vocabulary (VTTER-141): its types, properties, entity types, materials and generators. The
// made-up game here shows that another GameSet needs no code change; Fissionbreak's rules are rules/fissionbreak.md §11.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import fission from '../../../data/fissionbreak.json'
import mapData from '../../../data/map.json'
import version from '../../../data/gamesets/fissionbreak/versions/0.1.2.json'
import {
  findGameSet, gameSets, generatorsOf, materialsOf, propertyDefOf, registerGameSet, SYMBOLS, typeDefOf, type GameSet, type TypeDef,
} from './gameSets.ts'
import { indexOf } from './hex.ts'
import { artOf, groundLook, portalSize, textureOf } from './mapArt.ts'
import { generateMap, markers } from './mapGen.ts'
import {
  addObject, effectiveProps, joinsCombat, KINDS, mapWarnings, migrateMap, newMap, objectLabel, typesOfKind, VARIANTS, type MapDoc, type MapObject,
} from './mapModel.ts'
import { enterCost, modified, modifiersAt, shortestPath } from './mapRules.ts'
import { markOf } from './mapView.ts'

const grid = { width: 10, height: 10 }
const X = indexOf(grid, 4, 4)
const left = indexOf(grid, 3, 4)
const mapOf = (gameSet: string, objects: MapObject[]): MapDoc =>
  ({ ...newMap('Test', 'small', 10, 10, gameSet), id: 'm', updatedAt: '', objects })
const objOf = (gameSet: string) => (id: string, type: string, patch: Partial<MapObject> = {}): MapObject => {
  const t = typeDefOf(findGameSet(gameSet)!, type)!
  return { id, type, kind: t.kind, at: [X, 1], ...(t.kind === 'route' ? { line: t.line } : {}), ...patch }
}

/** A made-up game of steam tugs. None of its words are in the code. */
const tugs: GameSet = {
  id: 'tugs', label: 'Tugs', movement: { difficultCost: 4 },
  properties: [
    { name: 'cold-spray', label: 'Cold spray', group: 'x', value: { type: 'flag' }, acts: 'now', stack: 'max', help: '', effect: 'modifier', modifiers: [{ on: 'cooling', op: 'add', value: 2 }] },
    { name: 'updraft', label: 'Updraft', group: 'x', value: { type: 'flag' }, acts: 'now', stack: 'each', help: '', effect: 'modifier', modifiers: [{ on: 'lift', op: 'add', value: 1 }, { on: 'cooling', op: 'at-most', value: 5 }] },
    { name: 'kelp', label: 'Kelp', group: 'x', value: { type: 'flag' }, acts: 'now', stack: 'max', help: '', effect: 'enter-cost' },
  ],
  materials: { brine: { label: 'Brine', look: { color: '#113344', texture: 'deep' } } },
  types: [
    { id: 'spray-bank', label: 'Spray bank', kind: 'space', material: 'brine', props: { 'cold-spray': true } },
    { id: 'kelp-bed', label: 'Kelp bed', kind: 'space', material: 'brine', props: { kelp: true } },
    { id: 'old-buoy', label: 'Old buoy', kind: 'static', material: 'iron', retired: true },
    { id: 'buoy', label: 'Buoy', kind: 'static', material: 'iron' },
    { id: 'tug', label: 'Tug', kind: 'entity', ref: { field: 'tug', label: 'Tug' } },
    { id: 'gull', label: 'Gull', kind: 'entity', combat: false },
    { id: 'lane', label: 'Lane', kind: 'route', material: 'brine', line: 'fill' },
    { id: 'boom', label: 'Boom', kind: 'route', material: 'iron', line: 'edge' },
    { id: 'berth', label: 'Berth', kind: 'portal', material: 'none', placement: 'hex', marker: true, role: 'start' },
    { id: 'goal', label: 'Goal', kind: 'portal', material: 'none', placement: 'hex', marker: true, role: 'exit' },
  ],
  generators: [{ id: 'channels', label: 'Channels', layout: 'maze', types: { floor: 'lane', barrier: 'boom', start: 'berth', exit: 'goal' }, names: { floor: 'Lanes', walls: 'Booms' } }],
}

describe.each(gameSets().map(g => [g.id, g] as const))("%s's map vocabulary", (_id, set) => {
  it('names only kinds, materials, properties, symbols and variants that exist', () => {
    const materials = new Set(materialsOf(set).map(m => m.id))
    expect(new Set(set.types.map(t => t.id)).size).toBe(set.types.length)
    for (const t of set.types) {
      expect(KINDS, t.id).toContain(t.kind)
      if (t.kind === 'entity') expect(t.material, t.id).toBeUndefined()
      else expect(materials, t.id).toContain(t.material)
      for (const p of [...Object.keys(t.props ?? {}), ...Object.keys(t.whenOpen ?? {}), ...(t.covers ?? [])]) expect(propertyDefOf(set, p), `${t.id} ${p}`).toBeDefined()
      if (t.symbol) expect(SYMBOLS, t.id).toContain(t.symbol)
      if (t.variants) expect(Object.keys(VARIANTS), t.id).toContain(t.variants)
    }
  })

  it('gives every type default values its own properties accept', () => {
    for (const t of set.types.filter(t => !t.pairs)) {
      const o: MapObject = { id: 'o', kind: t.kind, type: t.id, at: [X, 1], ...(t.kind === 'route' ? { line: t.line } : {}), ...(t.props ? { props: t.props } : {}) }
      expect(mapWarnings(mapOf(set.id, [o])), t.id).toEqual([])
    }
  })
})

describe('a game the code has never heard of', () => {
  let remove = () => {}
  beforeEach(() => { remove = registerGameSet(tugs) })
  afterEach(() => remove())
  const obj = objOf('tugs')

  it('offers only its own types, and an Emberreach map never takes one, nor the reverse', () => {
    expect(typesOfKind('space', 'tugs').map(t => t.id)).toEqual(['spray-bank', 'kelp-bed'])
    expect(mapWarnings(mapOf('tugs', [obj('a', 'buoy')]))).toEqual([])
    expect(mapWarnings(mapOf('emberreach', [obj('a', 'buoy')])).join()).toMatch(/unknown type/)
    expect(mapWarnings(mapOf('tugs', [objOf('emberreach')('a', 'village')])).join()).toMatch(/unknown type/)
    expect(() => addObject(mapOf('tugs', []), 'village')).toThrow(/Unknown map type/)
  })

  it('does what its properties say: one adds 2 to cooling, and another is slow ground at its own cost', () => {
    const wet = mapOf('tugs', [obj('a', 'spray-bank')])
    expect(modifiersAt(wet, X)).toEqual([{ on: 'cooling', op: 'add', value: 2, property: 'cold-spray', sources: ['a'] }])
    expect(modified(3, 'cooling', modifiersAt(wet, X))).toBe(5)
    expect(modified(3, 'speed', modifiersAt(wet, X))).toBe(3)
    expect(modifiersAt(wet, left)).toEqual([])
    expect(enterCost(wet, left, X)).toEqual({ cost: 1 })
    expect(enterCost(mapOf('tugs', [obj('a', 'kelp-bed')]), left, X)).toEqual({ cost: 4 })
  })

  it("stacks a modifier by its property's rule, and applies at-most after adding", () => {
    const two = (props: MapObject['props']) => mapOf('tugs', [obj('a', 'buoy', { props }), obj('b', 'buoy', { props })])
    expect(modified(0, 'cooling', modifiersAt(two({ 'cold-spray': true }), X))).toBe(2) // max: once
    expect(modified(0, 'lift', modifiersAt(two({ updraft: true }), X))).toBe(2) // each: once per source
    expect(modified(4, 'cooling', modifiersAt(two({ updraft: true, 'cold-spray': true }), X))).toBe(5)
    // The editor's "off" is no modifier.
    expect(modifiersAt(mapOf('tugs', [obj('a', 'spray-bank', { props: { 'cold-spray': false } })]), X)).toEqual([])
  })

  it('says which Entities fight, what they point at and what is on their tokens', () => {
    expect([joinsCombat(obj('t', 'tug'), 'tugs'), joinsCombat(obj('g', 'gull'), 'tugs')]).toEqual([true, false])
    expect(mapWarnings(mapOf('tugs', [obj('t', 'tug', { ref: { tug: 'Marigold' } })]))).toEqual([])
    expect(mapWarnings(mapOf('tugs', [obj('g', 'gull', { ref: { tug: 'Marigold' } })])).join()).toMatch(/doesn't point at anything/)
    expect(markOf(obj('g', 'gull'), 'tugs')).toBe('G')
  })

  it('opens and checks a map with a retired type, which the editor no longer offers', () => {
    const saved = mapOf('tugs', [obj('a', 'old-buoy')])
    expect(typesOfKind('static', 'tugs').map(t => t.id)).toEqual(['buoy'])
    expect(migrateMap(saved).objects).toEqual(saved.objects)
    expect(mapWarnings(saved)).toEqual([])
    expect(objectLabel(saved.objects[0], 'tugs')).toBe('Old buoy')
  })

  it('draws a type with no art of its own from its material', () => {
    expect(textureOf(obj('a', 'spray-bank'), 'tugs')).toBe('deep')
    expect(groundLook(obj('a', 'spray-bank'), 'tugs')).toEqual({ color: '#113344', texture: 'deep' })
  })

  it('generates with its own types and names, and has only its own generators', () => {
    const m = generateMap('channels', 'A', 'small', 'seed', 12, 12, 'tugs')
    expect(new Set(m.objects.map(o => o.type))).toEqual(new Set(['lane', 'boom', 'berth', 'goal']))
    expect(m.objects.map(o => o.name)).toEqual(['Lanes', 'Booms', 'Berth', 'Goal'])
    expect(mapWarnings(m)).toEqual([])
    const { start, exit } = markers(m)
    expect(shortestPath(m, start!, exit!)).not.toBeNull()
    expect(() => generateMap('rooms', 'A', 'small', 'seed', 12, 12, 'tugs')).toThrow(/Tugs has no "rooms" generator/)
  })
})

describe("Fissionbreak's map types (rules/fissionbreak.md §11)", () => {
  const set = findGameSet('fissionbreak')!
  const obj = objOf('fissionbreak')
  const cost = (objects: MapObject[]) => enterCost(mapOf('fissionbreak', objects), left, X)
  const withProps = (want: TypeDef['props']) => set.types.filter(t => Object.entries(want!).every(([k, v]) => t.props?.[k] === v)).map(t => t.id)

  it('has Factories, Refineries and Vehicles, and no Village or Shrine', () => {
    for (const id of ['factory', 'refinery', 'vehicle', 'frame']) expect(typeDefOf(set, id), id).toBeDefined()
    for (const id of ['village', 'shrine', 'foe', 'npc', 'wildlife']) expect(typeDefOf(set, id), id).toBeUndefined()
    expect(generatorsOf(set)).toEqual([])
  })

  it('makes every building solid: no Frame enters it or sees through it', () => {
    const solid = withProps({ impassable: true, 'blocks-sight': true })
    expect(solid).toEqual(expect.arrayContaining(['factory', 'refinery', 'depot', 'pump-house', 'power-plant']))
    expect(cost([obj('f', 'factory')])).toEqual({ impassable: true })
  })

  it('crosses a river only by a bridge or a ford, and a ford is difficult', () => {
    const river = obj('r', 'river')
    expect(cost([river])).toEqual({ impassable: true })
    expect(cost([river, obj('b', 'bridge', { on: 'r' })])).toEqual({ cost: 1 })
    expect(cost([river, obj('b', 'ford', { on: 'r' })])).toEqual({ cost: fission.movement.difficultCost })
    expect(artOf(grid, obj('b', 'bridge'), 'm', [], 'fissionbreak')?.kind).toBe('deck')
  })

  it('stops movement at a shut gate, and not at an open one', () => {
    const gate = obj('g', 'gate')
    expect(effectiveProps(gate, 'fissionbreak')).toEqual({ blocks: 'move' })
    expect(effectiveProps({ ...gate, props: { open: true } }, 'fissionbreak')).toEqual({ open: true })
    expect(portalSize(typeDefOf(set, 'gate')!.symbol).span).toBe(1)
  })

  it('reads the published version\'s properties, whose cost is the one the map charges', () => {
    for (const p of version.map.properties as { name: string; effect?: string; cost?: number }[]) {
      expect(propertyDefOf(set, p.name)?.effect, p.name).toBe(p.effect)
      if (p.cost) expect(set.movement.difficultCost).toBe(p.cost)
    }
  })
})

it('keeps what every map shares in data/map.json, and no type', () => {
  expect(mapData).not.toHaveProperty('types')
})
