import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { applyIgnore, areaCoverage, areaReport, draft, findAreas, fold, type Game } from '../src/rules/areas.ts'
import { checkCoverage, type CoverageFile } from '../src/rules/coverage.ts'

const wizards = {
  $comment: 'Made up.',
  version: '1',
  spells: [{ name: 'Spark', cost: 1 }, { name: 'Gust', cost: 2 }],
  classes: { Mage: { hp: 4, powers: [{ name: 'Study' }] }, Brute: { hp: 9, powers: [{ name: 'Shout' }] } },
}
const racers = { vehicles: [{ id: 'cart', speed: 3 }, { id: 'sled', speed: 5 }], weather: ['rain', 'fog'] }
const ids = (data: unknown) => findAreas([{ name: 'game', data }]).map((area) => area.id)

describe('finding areas', () => {
  it('finds the areas each game has, and no others', () => {
    expect(ids(wizards)).toEqual(['game.spells', 'game.classes', 'game.classes.*.powers'])
    expect(ids(racers)).toEqual(['game.vehicles', 'game.weather'])
  })

  it('reads a list inside each entry as one area', () => {
    const powers = findAreas([{ name: 'game', data: wizards }]).find((a) => a.id === 'game.classes.*.powers')!
    expect(powers.entries.map((e) => e.name)).toEqual(['Study', 'Shout'])
  })

  it('leaves out settings, lone objects and names that only point elsewhere', () => {
    expect(ids({ movement: { cost: 2, cap: 2 }, degrees: [5, 3], party: { size: { min: 1 } } })).toEqual([])
    expect(ids({ kits: [{ name: 'Basic', items: ['rope', 'torch'] }] })).toEqual(['game.kits'])
  })

  it('names an entry that has no name by its first text, or its place', () => {
    const [area] = findAreas([{ name: 'game', data: { costs: [{ cost: 1, effect: 'Reroll' }, { cost: 2 }] } }])
    expect(area!.entries.map((e) => e.name)).toEqual(['Reroll', '2'])
  })

  it('folds lists of the same names, keeping the fuller one', () => {
    const found = fold(findAreas([{ name: 'a', data: { classes: ['Mage', 'Brute'] } }, { name: 'game', data: wizards }]))
    const classes = found.find((area) => area.also)!
    expect(classes).toMatchObject({ id: 'game.classes', also: ['a.classes'] })
    expect(found).toHaveLength(3)
  })

  it('leaves out an ignored area and what is inside it, and reports an ignore that matches nothing', () => {
    const { areas, stale } = applyIgnore(findAreas([{ name: 'game', data: wizards }]),
      [{ area: 'game.classes', why: 'x' }, { area: 'game.gone', why: 'x' }])
    expect(areas.map((a) => a.id)).toEqual(['game.spells'])
    expect(stale).toEqual(['game.gone'])
  })
})

describe('area tables', () => {
  const areas = findAreas([{ name: 'game', data: wizards }])

  it('drafts a table for each area that passes the check, unrated', () => {
    const file = draft(areas)
    expect(checkCoverage([file])).toEqual([])
    expect(file.items.map((i) => i.status)).toEqual(['drafted', 'drafted', 'drafted'])
    expect(file.items[0]!.rule).toEqual({ tables: { 'game-spells': { rows: {
      Spark: { name: 'Spark', cost: 1 }, Gust: { name: 'Gust', cost: 2 },
    } } } })
  })

  it('counts what the coverage files hold of each area', () => {
    const file: CoverageFile = { area: 'magic', items: [{
      id: 'spark', source: 's', title: 'Spark', status: 'rated', coverage: 'full', gaps: [],
      rule: { tables: { classes: { rows: { Mage: {} } } } },
    }] }
    const found = areaCoverage(areas, [file])
    expect(found[0]).toEqual({ area: 'game.spells', entries: 2, held: 1, ruled: 1, missing: ['Gust'] })
    expect(found[1]).toMatchObject({ held: 1, ruled: 0, missing: ['Brute'] })
    expect(areaReport(found)).toContain('| game.spells | 2 | 1 | 1 |')
  })

  it('does not match a bare number to a numbered row', () => {
    const numbered = findAreas([{ name: 'game', data: { steps: [{ n: 1 }] } }])
    const file: CoverageFile = { area: 'a', items: [{
      id: 'x', source: 's', title: 'x', status: 'drafted', rule: { tables: { other: { rows: { 1: {} } } } },
    }] }
    expect(areaCoverage(numbered, [file])[0]!.held).toBe(0)
  })
})

describe('the committed Emberreach game file', () => {
  const read = (path: string) => JSON.parse(readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8'))
  const game = read('../games/emberreach.json') as Game
  const found = applyIgnore(findAreas(game.files.map((file) => ({
    name: file.split('/').pop()!.replace(/\.json$/, ''), data: read(`../${file}`),
  }))), game.ignore)

  it('has no ignore line that matches nothing, and says why for each', () => {
    expect(found.stale).toEqual([])
    for (const line of game.ignore ?? []) expect(line.why).toBeTruthy()
  })

  it('finds the spell and map areas from the data', () => {
    expect(found.areas.map((a) => a.id)).toEqual(expect.arrayContaining(
      ['creation.spellLists.Arcane', 'creation.spellLists.Divine', 'map.properties', 'map.materials']))
  })
})
