// Materials and GameSets (VTTER-127): what an object is made of, what that does in the map's game, and which ground wins.
import { afterEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_GAME_SET, difficultCost, gameSetOf, MATERIALS, materialOf, materialsOf, propertyDefOf, registerGameSet, type GameSet,
} from './gameSets.ts'
import { indexOf } from './hex.ts'
import { pickedLook, TEXTURES, textureOf } from './mapArt.ts'
import {
  effectiveProps, mapWarnings, materialRole, migrateMap, newMap, sourcedProps, typeDef, updateObject, type MapDoc, type MapObject,
} from './mapModel.ts'
import { buriedUnder, enterCost, resolveHex } from './mapRules.ts'

const grid = { width: 10, height: 10 }
const X = indexOf(grid, 4, 4)
const left = indexOf(grid, 3, 4)
const map = (objects: MapObject[], gameSet = DEFAULT_GAME_SET): MapDoc =>
  ({ ...newMap('Test', 'small', 10, 10, gameSet), id: 'm', updatedAt: '', objects })
const obj = (id: string, type: string, patch: Partial<MapObject> = {}): MapObject => {
  const t = typeDef(type, 'emberreach')!
  return { id, type, kind: t.kind, at: [X, 1], ...(t.kind === 'route' ? { line: t.line } : {}), ...patch }
}
const emberreach = gameSetOf(DEFAULT_GAME_SET)
const TYPES = emberreach.types

describe('the materials the cartography app ships', () => {
  it('covers the generic substances, each with a color and a texture that exists', () => {
    const ids = MATERIALS.map(m => m.id)
    for (const id of ['earth', 'stone', 'rock', 'sand', 'mud', 'rubble', 'snow', 'ice', 'shallow-water', 'water', 'sea-water', 'fire',
      'steam', 'grass', 'foliage', 'wood', 'iron', 'glass', 'rope', 'cloth', 'bone', 'flesh', 'space', 'none']) expect(ids).toContain(id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const m of MATERIALS) expect(m.look.color, m.id).toMatch(/^#[0-9a-f]{6}$/)
  })

  it('gives every type but an Entity a default material that exists', () => {
    for (const t of TYPES) {
      if (t.kind === 'entity') expect(t.material, t.id).toBeUndefined()
      else expect(materialOf(emberreach, t.material!), t.id).toBeDefined()
    }
  })

  it("only lets an Emberreach material give a property marked for materials, in a known role, with a value that fits", () => {
    for (const [id, rules] of Object.entries(emberreach.materials)) {
      expect(materialsOf(emberreach).some(m => m.id === id), id).toBe(true)
      for (const [role, props] of Object.entries(rules)) {
        expect(['all', 'ground', 'barrier', 'thing'], id).toContain(role)
        for (const name of Object.keys(props as object)) expect(propertyDefOf(emberreach, name)?.material, `${id} ${name}`).toBe(true)
      }
    }
  })

  it('never lets a material hide an object, set a trap, offer a use or open something', () => {
    for (const name of ['hidden', 'hazard', 'use', 'open']) expect(propertyDefOf(emberreach, name)?.material, name).toBeUndefined()
  })
})

// What each type gave on its own before materials (data/map.json at VTTER-129). Types not listed gave nothing.
const BEFORE: Record<string, Record<string, unknown>> = {
  'solid-rock': { impassable: true, 'blocks-sight': true }, chasm: { impassable: true }, sand: { difficult: true }, desert: { difficult: true },
  forest: { difficult: true, cover: true }, jungle: { difficult: true, cover: true, obscured: true }, swamp: { difficult: true },
  mud: { difficult: true }, rubble: { difficult: true }, mountain: { difficult: true }, ice: { difficult: true }, 'ice-cap': { difficult: true },
  snow: { difficult: true }, 'shallow-water': { difficult: true }, water: { 'deep-water': 12 }, pond: { 'deep-water': 12 },
  lake: { 'deep-water': 12 }, sea: { 'deep-water': 16 }, ocean: { 'deep-water': 16 }, fire: { burning: true }, 'brush-fire': { burning: true },
  building: { shelter: 'weather' }, castle: { shelter: 'weather' }, fortress: { shelter: 'weather' }, house: { shelter: 'weather' },
  hut: { shelter: 'weather' }, shrine: { shelter: 'weather' }, shaft: { difficult: true }, river: { 'deep-water': 12 }, ford: { difficult: true },
  wall: { blocks: 'move+sight' }, fence: { blocks: 'move' }, door: { blocks: 'move+sight' }, 'secret-door': { blocks: 'move+sight', hidden: 12 },
  'trap-door': { blocks: 'move+sight' }, gate: { blocks: 'move' }, portcullis: { blocks: 'move' }, 'arrow-slit': { blocks: 'move' },
  window: { blocks: 'move' }, tree: { cover: true }, boulder: { impassable: true, cover: true },
  pillar: { impassable: true, cover: true, 'blocks-sight': true }, statue: { impassable: true, cover: true }, table: { cover: true },
  brazier: { burning: true },
  // VTTER-207: a Patrol Route, and each trap's name and damage type.
  patrol: { patrol: 'loop' },
  'pressure-plate': { hidden: 12, hazard: { name: 'Pressure plate', type: 'plain', damage: '1d6', dodge: 12, on: 'enter', every: 'each' } },
  'spike-pit': { hidden: 12, hazard: { name: 'Spike pit', type: 'plain', damage: '2d6', dodge: 12, on: 'enter', every: 'each' } },
  snare: { hidden: 12, hazard: { name: 'Snare', type: 'plain', damage: '1d4', dodge: 12, on: 'enter', every: 'once' } },
  'dart-trap': { hidden: 12, hazard: { name: 'Dart trap', type: 'plain', damage: '1d6', dodge: 12, on: 'enter', every: 'each' } },
  'falling-block': { hidden: 16, hazard: { name: 'Falling block', type: 'plain', damage: '3d6', dodge: 16, on: 'enter', every: 'once' } },
}

describe('every type on its own', () => {
  it('has the same rules properties as before materials, with temperature added to describe it', () => {
    for (const t of TYPES) {
      const { temperature, ...props } = effectiveProps(obj('o', t.id), 'emberreach')
      expect(props, t.id).toEqual(BEFORE[t.id] ?? {})
      expect(temperature, t.id).toBe(['ice', 'ice-cap', 'snow'].includes(t.id) ? 'cold' : undefined)
    }
  })
})

describe('what a material gives depends on how it is used', () => {
  it('makes ice ground Difficult, but not an ice wall, statue or castle', () => {
    expect(effectiveProps(obj('o', 'road', { material: 'ice' }), 'emberreach')).toEqual({ difficult: true, temperature: 'cold' })
    expect(effectiveProps(obj('o', 'wall', { material: 'ice' }), 'emberreach')).toEqual({ blocks: 'move+sight', temperature: 'cold' })
    expect(effectiveProps(obj('o', 'statue', { material: 'ice' }), 'emberreach')).toEqual({ impassable: true, cover: true, temperature: 'cold' })
    expect(effectiveProps(obj('o', 'castle', { material: 'ice' }), 'emberreach')).toEqual({ shelter: 'weather', temperature: 'cold' })
    expect(materialRole(obj('o', 'foe'), 'emberreach')).toBeNull()
  })

  it("takes a Surface's from its type alone, and an Entity has none", () => {
    expect(effectiveProps(obj('o', 'stone', { material: 'ice' }), 'emberreach')).toEqual({})
    expect(pickedLook(obj('o', 'stone', { material: 'ice' }), 'emberreach')).toBeUndefined()
    const m = map([obj('o', 'stone', { material: 'ice' }), obj('f', 'foe', { material: 'iron' })])
    for (const o of migrateMap(m).objects) expect(o).not.toHaveProperty('material')
  })

  it('lets the type override the material, and the object override both', () => {
    const shaft = obj('o', 'shaft', { material: 'mud' })
    expect(sourcedProps(shaft, 'emberreach').difficult).toEqual({ value: true, from: 'type' })
    expect(sourcedProps(obj('o', 'mud'), 'emberreach').difficult).toEqual({ value: true, from: 'material' })
    expect(effectiveProps(obj('o', 'ice', { props: { difficult: false } }), 'emberreach')).toEqual({ temperature: 'cold' })
    expect(sourcedProps(obj('o', 'water', { props: { 'deep-water': 16 } }), 'emberreach')['deep-water']).toEqual({ value: 16, from: 'object' })
  })
})

describe('the top ground hides the materials under it', () => {
  const ice = obj('ice', 'ice')
  const cost = (objects: MapObject[]) => enterCost(map(objects), left, X)

  it('is not icy on a road laid over ice', () => {
    const objects = [ice, obj('r', 'road', { on: 'ice' })]
    expect(cost(objects)).toEqual({ cost: 1 })
    expect(resolveHex(map(objects), X).temperature).toBeUndefined()
    expect(buriedUnder(map(objects), 'ice')).toEqual({ hexes: 1, by: [objects[1]] })
    expect(buriedUnder(map(objects), 'r')).toEqual({ hexes: 0, by: [] })
  })

  it('is Difficult on an icy road, because the road has the property itself', () => {
    const objects = [ice, obj('r', 'road', { on: 'ice', props: { icy: true } })]
    expect(cost(objects)).toEqual({ cost: 2 })
    expect(resolveHex(map(objects), X).difficult.sources).toEqual(['r'])
  })

  it('takes the later of two grounds on the same layer', () => {
    expect(cost([ice, obj('r', 'road')])).toEqual({ cost: 1 })
    expect(cost([obj('r', 'road'), ice])).toEqual({ cost: 2 })
  })

  it('keeps what a type gives: a forest over snow is still Difficult and gives cover, and is not cold', () => {
    const r = resolveHex(map([obj('s', 'snow'), obj('f', 'forest', { on: 's' })]), X)
    expect(r.difficult.sources).toEqual(['f'])
    expect(r.cover.value).toBe(true)
    expect(r.temperature).toBeUndefined()
  })

  it('is not hidden by something with no material, and fire and steam neither hide nor get hidden', () => {
    expect(cost([ice, obj('r', 'road', { on: 'ice', material: 'none' })])).toEqual({ cost: 2 })
    expect(cost([ice, obj('v', 'steam-vents', { on: 'ice' })])).toEqual({ cost: 2 })
    const r = resolveHex(map([obj('f', 'brush-fire'), obj('r', 'road', { on: 'f' })]), X)
    expect(r.burning.value).toBe(true)
  })

  it('lets a swimmer under a bridge meet the water, and one on the bridge cross it', () => {
    const objects = [obj('rv', 'river'), obj('b', 'bridge', { on: 'rv', links: ['rv'] })]
    expect(resolveHex(map(objects), X)['deep-water']).toBeUndefined()
    expect(resolveHex(map(objects), X, 'rv')['deep-water']?.value).toBe(12)
  })

  it('makes a road drawn over water a causeway', () => {
    expect(resolveHex(map([obj('rv', 'river'), obj('r', 'road', { on: 'rv' })]), X)['deep-water']).toBeUndefined()
  })

  it('keeps an ice castle with a stone floor cold but easy to walk', () => {
    const objects = [obj('c', 'castle', { material: 'ice' }), obj('f', 'stone', { on: 'c' })]
    expect(cost(objects)).toEqual({ cost: 1 })
    expect(resolveHex(map(objects), X).temperature).toEqual({ value: 'cold', sources: ['c'] })
  })
})

describe('another GameSet', () => {
  let remove = () => {}
  afterEach(() => remove())

  // The same property names, doing different things, and its own material.
  const other: GameSet = {
    id: 'test-set', label: 'Test set', movement: { difficultCost: 3, difficultCap: 3 },
    properties: [
      { name: 'slick', label: 'Slick', group: 'movement', value: { type: 'flag' }, acts: 'now', stack: 'max', help: '', effect: 'enter-cost', material: true },
      { name: 'difficult', label: 'Difficult', group: 'movement', value: { type: 'flag' }, acts: 'describes', stack: 'max', help: '', material: true },
    ],
    types: emberreach.types.filter(t => ['ice', 'mud', 'road'].includes(t.id)),
    materials: {
      ice: { ground: { slick: true } },
      mud: { ground: { difficult: true } },
      slag: { label: 'Slag', look: { color: '#552200', texture: 'rubble' }, ground: { slick: true } },
    },
  }

  it('plays the same objects by its own rules, with no engine change', () => {
    remove = registerGameSet(other)
    expect(enterCost(map([obj('i', 'ice')]), left, X)).toEqual({ cost: 2 })
    expect(enterCost(map([obj('i', 'ice')], 'test-set'), left, X)).toEqual({ cost: 3 })
    // The name alone does nothing: here Difficult only describes.
    expect(enterCost(map([obj('m', 'mud')], 'test-set'), left, X)).toEqual({ cost: 1 })
    expect(difficultCost(other)).toBe(3)
  })

  it('can add its own material, which Emberreach does not have', () => {
    remove = registerGameSet(other)
    const objects = [obj('o', 'road', { material: 'slag' })]
    expect(mapWarnings(map(objects, 'test-set'))).toEqual([])
    expect(mapWarnings(map(objects)).join()).toMatch(/unknown material/)
    expect(textureOf(objects[0], 'test-set')).toBe('rubble')
  })

  it('refuses a property that belongs to another GameSet, and a game the app does not know', () => {
    remove = registerGameSet(other)
    expect(mapWarnings(map([obj('o', 'stone', { props: { slick: true } })])).join()).toMatch(/unknown property/)
    expect(mapWarnings(map([], 'nowhere')).join()).toMatch(/doesn't know the game/)
  })
})

describe('the stored map', () => {
  it('makes a version 1 map an Emberreach map', () => {
    const old = { ...map([]), schemaVersion: 1, gameSet: undefined as unknown as string }
    expect(migrateMap(old)).toMatchObject({ schemaVersion: 2, gameSet: 'emberreach' })
  })

  it("doesn't store the type's own material", () => {
    const m = map([obj('o', 'wall', { material: 'ice' })])
    expect(updateObject(m, 'o', { material: 'stone' }).objects[0]).not.toHaveProperty('material')
    expect(updateObject(m, 'o', { name: 'North wall' }).objects[0].material).toBe('ice')
  })
})

describe('the look of a material', () => {
  it("leaves a default material's art alone, and recolors a picked one", () => {
    expect(pickedLook(obj('o', 'wall'), 'emberreach')).toBeUndefined()
    expect(pickedLook(obj('o', 'wall', { material: 'stone' }), 'emberreach')).toBeUndefined()
    expect(textureOf(obj('o', 'house'), 'emberreach')).toBe('wood')
    expect(pickedLook(obj('o', 'house', { material: 'ice' }), 'emberreach')).toEqual({ color: '#d6eaf2', texture: 'ice' })
    expect(textureOf(obj('o', 'house', { material: 'ice' }), 'emberreach')).toBe('ice')
  })

  it('names a texture the app can draw', () => {
    for (const m of MATERIALS) expect(TEXTURES, m.id).toContain(m.look.texture)
  })
})
