// A map's unit and scale (VTTER-273). Every number here comes from the GameSet, or from a made-up second one.
import { afterAll, describe, expect, it } from 'vitest'
import shipped from '../../../data/gamesets/shipped.json'
import { gameSetOf, gameSets, registerGameSet, type GameSet } from './gameSets.ts'
import { mapWarnings, migrateMap, newMap, unitsOf, valueOn, withUnit, type MapDoc } from './mapModel.ts'
import { boundsOn, convert, countsAs, scaleProblem, scaleText, startScale, unitOf, unitProblems, valueIn, withScale, type MapUnit } from './mapUnits.ts'
import { pieceRulesOf } from './pieces.ts'

const units: MapUnit[] = [
  { id: 'cu', one: 'cubit', label: 'cubits', size: 1, start: 4, max: 500 },
  { id: 'lg', one: 'league', label: 'leagues', size: 9000, start: 1, max: 60 },
]
const tall = { type: 'number' as const, measured: true, min: 2, max: 900 }
const remove = registerGameSet({
  id: 'made-up', label: 'Made up', movement: { difficultCost: 2 }, materials: {}, units,
  types: [{ id: 'tower', label: 'Tower', kind: 'static', material: 'stone' }],
  properties: [
    { name: 'tall', label: 'Tall', group: 'g', value: tall, acts: 'describes', stack: 'top', help: '' },
    { name: 'box', label: 'Box', group: 'g', value: { type: 'object', fields: { deep: tall, count: { type: 'number', min: 0, max: 9 } } }, acts: 'describes', stack: 'top', help: '' },
  ],
} as GameSet)
afterAll(remove)

const map = (props: object = {}): MapDoc => ({
  ...newMap('Yard', 'small', 10, 10, 'made-up'), id: 'm', updatedAt: '',
  objects: [{ id: 'o1', kind: 'static', type: 'tower', at: [3, 1], props: props as never }],
})

describe('the scale a map has', () => {
  it("starts at its GameSet's first unit, and a map saved without one is read the same way", () => {
    for (const set of gameSets()) {
      const [first] = set.units ?? []
      const made = newMap('New', 'small', 10, 10, set.id)
      if (!first) { expect(made).not.toHaveProperty('unit'); continue }
      expect(made).toMatchObject({ unit: first.id, scale: first.start })
      const { unit: _u, scale: _s, ...old } = { ...made, id: 'm', updatedAt: '' }
      expect(migrateMap(old)).toMatchObject({ unit: first.id, scale: first.start })
      expect(mapWarnings(old)).toEqual([])
    }
  })

  it('keeps the one it was saved with', () => {
    expect(migrateMap({ ...map(), unit: 'lg', scale: 7 })).toMatchObject({ unit: 'lg', scale: 7 })
  })

  it('has none in a GameSet with no units', () => {
    expect(startScale(undefined)).toEqual({})
    expect(withScale(undefined, {})).toEqual({})
    expect(scaleText(undefined, {})).toBeNull()
    expect(countsAs(undefined, true, {})).toBeNull()
    expect(scaleProblem(undefined, {})).toBeNull()
    expect(scaleProblem(undefined, { unit: 'cu', scale: 1 })).toMatch(/no unit/)
  })

  it('reads in words, for one and for many', () => {
    expect(scaleText(units, {})).toBe('1 hex = 4 cubits')
    expect(scaleText(units, { unit: 'lg', scale: 1 })).toBe('1 hex = 1 league')
  })

  it('refuses a unit the GameSet lacks, and a scale that is not a whole number it allows', () => {
    expect(scaleProblem(units, { unit: 'cu', scale: 500 })).toBeNull()
    expect(scaleProblem(units, { unit: 'furlong', scale: 1 })).toMatch(/unit must be one of: cu, lg/)
    for (const scale of [0, -1, 1.5, 501, NaN, '4', undefined]) expect(scaleProblem(units, { unit: 'cu', scale }), String(scale)).toMatch(/whole number of cubits from 1 to 500/)
    expect(scaleProblem(units, { scale: 4 })).toMatch(/unit must be/)
    expect(mapWarnings({ ...map(), scale: 0 }).join()).toMatch(/Fix the map's scale/)
  })
})

describe('a map put in another unit', () => {
  it('keeps the real size of everything on it, inside a group too, and nothing else changes', () => {
    const before = map({ tall: 45, box: { deep: 90, count: 3 } })
    const after = withUnit(before, 'lg')
    expect(after).toMatchObject({ unit: 'lg', scale: units[1].start })
    expect(after.objects[0].props).toEqual({ tall: 0.005, box: { deep: 0.01, count: 3 } })
    expect(mapWarnings(after)).toEqual([])
    expect(withUnit(after, 'cu').objects).toEqual(before.objects)
    expect(withUnit(before, 'cu')).toBe(before)
    expect(withUnit(before, 'furlong')).toBe(before)
  })

  it('brings every whole number a shipped GameSet allows back as it was, and inside its bounds on the way', () => {
    for (const { id, units: own = [], properties } of gameSets().filter(s => s.id !== 'made-up')) {
      for (const p of properties.filter(x => x.value.measured)) {
        for (const to of own) {
          const { min, max } = boundsOn(own, p.value, { unit: to.id, scale: to.start })
          for (let n = p.value.min!; n <= p.value.max!; n++) {
            const there = convert(n, own[0], to)
            if (convert(there, to, own[0]) !== n || there < min || there > max) throw new Error(`${id} ${p.name}: ${n} in ${to.label}`)
          }
        }
      }
    }
  })

  it("holds a measured value to the GameSet's bounds in the map's own unit", () => {
    expect(boundsOn(units, tall, { unit: 'lg', scale: 1 })).toEqual({ min: 0.000222222222, max: 0.1 })
    expect(mapWarnings({ ...map({ tall: 0.1 }), unit: 'lg', scale: 1 })).toEqual([])
    expect(mapWarnings({ ...map({ tall: 45 }), unit: 'lg', scale: 1 }).join()).toMatch(/must be from 0.000222222222 to 0.1 leagues/)
    expect(mapWarnings(map({ tall: 2.5 }))).toEqual([])
  })

  it('gives a property just added its first value in the map’s unit', () => {
    expect(valueOn(tall, 45, { gameSet: 'made-up', unit: 'lg', scale: 1 })).toBe(0.005)
    expect(valueOn({ type: 'number' }, 45, { gameSet: 'made-up', unit: 'lg', scale: 1 })).toBe(45)
    expect(valueIn(undefined, 45, units[0], units[1])).toBe(45)
  })
})

describe('what a hex counts as in a fight', () => {
  it("is said only where the map's scale isn't the one the distances are for", () => {
    expect(countsAs(units, true, {})).toBeNull()
    expect(countsAs(units, true, { unit: 'lg', scale: 1 })).toBe('4 cubits')
    expect(countsAs(units, true, { unit: 'cu', scale: 5 })).toBe('4 cubits')
    expect(countsAs(units, false, { unit: 'cu', scale: 5 })).toBeNull()
  })
})

describe('the units a GameSet offers', () => {
  it('are sound in every shipped one, and start where its distances do', () => {
    for (const id of Object.keys(shipped.gameSets)) {
      const own = gameSetOf(id).units
      if (own) expect(unitProblems(own, pieceRulesOf(id)?.measure), id).toEqual([])
    }
    expect(unitOf(unitsOf('made-up'), {})).toBe(units[0])
  })

  it('are refused when they could not be used', () => {
    const [cu, lg] = units
    const why = (raw: unknown, measure?: { unit: string; hex: number }) => unitProblems(raw, measure).join('; ')
    expect(why([])).toMatch(/at least one unit/)
    expect(why([cu, cu])).toMatch(/different id/)
    expect(why([lg])).toMatch(/first unit has the size 1/)
    expect(why([{ ...cu, start: 501 }])).toMatch(/start is more than max/)
    expect(why([{ ...cu, one: '' }])).toMatch(/one must be a word/)
    expect(why([{ ...cu, max: 1.5 }])).toMatch(/max must be a whole number/)
    expect(why([{ ...cu, colour: 'red' }])).toMatch(/unknown key "colour"/)
    expect(why(units, { unit: 'cu', hex: 5 })).toMatch(/must match pieces\.measure/)
    expect(why(units, { unit: 'cu', hex: 4 })).toBe('')
  })
})
