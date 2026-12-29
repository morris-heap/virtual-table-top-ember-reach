// What a GameSet's roller.json and about.json may say (VTTER-251), and that every shipped one can be used.
import TOKENS from '../../../data/gamesets/emberreach/tokens.json'
import { describe, expect, it } from 'vitest'
import core from '../../../data/core.json'
import shipped from '../../../data/gamesets/shipped.json'
import { aboutOf, landingProblems, sampleRoll, type LandingDef, type SampleDef } from './about.ts'
import { otherRoller } from './fixtures/otherRoller.ts'
import { DEFAULT_GAME_SET } from './gameSets.ts'
import { readRoller, rollerOf, rollers } from './roller.ts'

const read = (check?: object, more?: object) => () => readRoller('testset', otherRoller(check, more))
const degree = (more: object) => ({ id: 'x', label: 'X', hint: 'x', tone: 'success', ...more })

describe('readRoller', () => {
  it('reads a made-up GameSet, with no modifier and no pool', () => {
    const r = read()()
    expect(r.check.start).toEqual({ name: 'Grim', dc: 9 })
    expect(r.check.modifier).toBeUndefined()
    expect(r.tokens).toBeUndefined()
  })

  it.each([
    ['a start that is not a target', { startTarget: 'Nope' }, /startTarget Nope/],
    ['no targets', { targets: [] }, /targets must be a list/],
    ['an input that starts outside its range', { inputs: [{ id: 'a', label: 'A', min: 0, max: 2, start: 3 }] }, /outside its range/],
    ['two inputs with one id', { inputs: [1, 2].map(() => ({ id: 'a', label: 'A', min: 0, max: 2, start: 1 })) }, /share an id/],
    ['a tone the app has no style for', { degrees: [degree({ tone: 'mauve' })] }, /tone must be one of/],
    ['a face the die lacks', { degrees: [degree({ natural: 13 }), degree({ id: 'y' })] }, /isn't a face of a d12/],
    ['no degree that fits everything', { degrees: [degree({ beatBy: 0 })] }, /must fit every roll/],
    ['a degree no roll could reach', { degrees: [degree({}), degree({ id: 'y' })] }, /only the last/],
    ['a degree that gives to no pool', { degrees: [degree({ gives: 'brass' })] }, /token nobody can gain/],
  ])('refuses %s', (_, check, message) => {
    expect(read(check)).toThrow(message)
  })
})

describe('a check called for at the table (VTTER-228)', () => {
  const at = (table: object) => read({}, { table: { inputs: [{ id: 'hull', named: 'attribute', sheet: 'parts' }], succeeds: ['hit'], group: { atLeast: 1, outOf: 2 }, ...table } })

  it('is read for a game with no tokens and no modifier', () => {
    expect(at({})().table).toEqual({ inputs: [{ id: 'hull', named: 'attribute', sheet: 'parts' }], rolls: [], succeeds: ['hit'], downs: [], group: { atLeast: 1, outOf: 2 }, spend: [] })
    expect(read()().table).toBeUndefined()
  })

  it.each([
    ['an input it says nothing about', { inputs: [] }, /must say once where hull/],
    ['an input the check lacks', { inputs: [{ id: 'mast', named: 'skill', sheet: 'x' }] }, /no input mast/],
    ['a success that is no degree', { succeeds: ['win'] }, /no degree win/],
    ['a group that needs more than everyone', { group: { atLeast: 3, outOf: 2 } }, /more than everyone/],
    ['help with no modifier to give', { help: { ups: 1 } }, /no modifier/],
    ['something to buy with tokens it lacks', { spend: [{ id: 'x', ups: 1 }] }, /can't buy x/],
    ['a pot it lacks', { potSpend: { id: 'x', downs: 1 } }, /no modifier/],
    ['a key it does not know', { luck: 1 }, /unknown key "luck"/],
  ])('refuses %s', (_, table, message) => {
    expect(at(table)).toThrow(message)
  })
})

describe('the shipped GameSets', () => {
  it('include a roller and a landing page for the default one', () => {
    expect(rollerOf(DEFAULT_GAME_SET)).toBeDefined()
    expect(aboutOf(DEFAULT_GAME_SET).landing).toBeDefined()
    expect(rollers().map(r => r.gameSet)).toContain(DEFAULT_GAME_SET)
  })

  it.each(Object.keys(shipped.gameSets))('%s has a landing page the app can draw, if it has one', id => {
    const { label, landing } = aboutOf(id)
    expect(label).toBeTruthy()
    if (landing) expect(landingProblems(landing, rollerOf(id))).toEqual([])
  })

  it("take Emberreach's numbers from data/core.json", () => {
    const { check, tokens } = rollerOf('emberreach')!
    expect(check.targets).toEqual(core.difficulties)
    expect(check.modifier!.dice).toEqual(core.plunderDice)
    expect(tokens!.spend.items).toEqual(TOKENS.spend.items)
    expect(tokens!.bag).toEqual(TOKENS.bag)
    expect(aboutOf('emberreach').rulesVersion).toBe(core.version)
  })
})

describe('the landing page', () => {
  const roller = rollerOf('emberreach')!
  const sample: SampleDef = {
    title: 'Test · Notice', natural: 17, target: 'Hard', tokens: 3,
    inputs: { attribute: { label: 'Wits', value: 3 }, skill: { label: 'Notice', value: 1 } },
  }
  const landing: LandingDef = { title: 'A game', lead: 'A pitch.', callToAction: 'Play.', sample }

  it('scores its example with the real engine', () => {
    // d20 17 + Wits 3 + Notice 1 = 21 vs DC 16: beaten by 5.
    expect(sampleRoll(sample, roller)).toMatchObject({ total: 21, target: 16, margin: 5, degree: { id: 'strong' } })
  })

  it('says what is wrong with one the app could not draw', () => {
    const problems = (s: object) => landingProblems({ ...landing, sample: { ...sample, ...s } }, roller)
    expect(problems({ target: 'Nope' })).toEqual([expect.stringMatching(/target Nope/)])
    expect(problems({ natural: 21 })).toEqual([expect.stringMatching(/isn't a face/)])
    expect(problems({ inputs: {} })).toHaveLength(2)
    expect(problems({ tokens: TOKENS.cap.base + TOKENS.cap.perLevel + 1 })).toEqual([expect.stringMatching(/more pips/)])
    expect(landingProblems(landing)).toEqual([expect.stringMatching(/roller.json/)])
  })

  it('names a GameSet with no about.json by its id', () => {
    expect(aboutOf('no-such-game')).toEqual({ label: 'no-such-game' })
  })
})
