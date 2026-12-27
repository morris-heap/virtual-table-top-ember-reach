// Checks at the table for a game unlike Emberreach (VTTER-228): a d12, one input, no tokens, no modifier dice and no
// skills. What it can't do is refused, and nothing about it is in the shared code.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { otherRoller } from '../../app/src/engine/fixtures/otherRoller.ts'
import { readRoller, registerRoller } from '../../app/src/engine/roller.ts'
import { registerAdventureRules, type AdventureRules } from '../src/gameset.ts'
import { readSheetDefinition, registerSheetDefinition } from '../src/sheet-definition.ts'
import { checksView, KEPT_CHECKS, MAX_WAITING, parseCheck, runCheck, type CalledCheck, type CheckRequest } from '../src/table-checks.ts'
import { ValidationError } from '../src/sheet.ts'

const SEA = 'testsea'
const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const table = { inputs: [{ id: 'hull', named: 'attribute', sheet: 'parts' }], succeeds: ['hit'], group: { atLeast: 2, outOf: 3 } }
const characters = [A, B, C].map((characterId, i) => ({ characterId, memberId: `m${i}`, sheet: { name: `Ship ${i + 1}`, parts: { keel: i + 1 } } }))

let undo: (() => void)[] = []
beforeEach(() => {
  undo = [
    registerRoller(readRoller(SEA, otherRoller({}, { table }))),
    registerAdventureRules(SEA, { levels: { min: 0, max: 0 }, attributes: ['Keel', 'Sail'], checks: { skillLists: [], attributeOnly: true, difficulties: [{ name: 'Mild', dc: 6 }], default: { attribute: 'Keel', skill: '', difficulty: 'Mild' } } } as unknown as AdventureRules),
    registerSheetDefinition(readSheetDefinition(SEA, { levels: { min: 1, max: 1 }, rulesVersion: '1', fields: [{ id: 'parts', label: 'Parts', type: 'numbers', names: ['Keel', 'Sail'], min: 0, max: 5 }], maxima: {}, summary: [], create: [] })),
  ]
})
afterEach(() => undo.forEach(f => f()))

const run = (req: CheckRequest, checks: CalledCheck[], n: number, faces: number[] = []) => runCheck(req, {
  gameSet: SEA, showTargets: false, n, by: 'gm', gm: true, checks, characters, valuesOf: () => ({}), cast: null,
  act: () => { throw new Error('this game has no tokens') }, rng: () => (faces.shift()! - 0.5) / 12,
})
const call = (over: object = {}) => parseCheck({ do: 'call', call: { label: 'Reef', attribute: 'Keel', skill: '', kind: 'group', dc: 7, characterIds: [A, B, C], ...over } }, SEA)

describe('a made-up game', () => {
  it('rolls its own die with its own input, and passes a group at its own share', () => {
    let { checks } = run(call(), [], 1)
    // 7 to hit: 6 + 1 holds, 4 + 2 breaks, 4 + 3 holds. Two of three are needed.
    const out = [[A, 6], [B, 4], [C, 4]].map(([characterId, face], i) => {
      const o = run({ do: 'roll', n: 1, characterId: characterId as string }, checks, 2 + i, [face as number])
      checks = o.checks
      return o
    })
    expect(out.map(o => o.thrown[0].card.total)).toEqual([7, 6, 7])
    expect(out.map(o => o.thrown[0].card.results![0].degree)).toEqual(['It holds', 'It breaks', 'It holds'])
    expect(out[0].thrown[0].card.dice).toEqual([{ sides: 12, faces: [6] }])
    expect(out[2].gmEvents).toEqual(['Reef: 2 of 3 succeeded, so the group succeeds'])
    expect(checksView(checks, 'gm', true, SEA, characters, () => ({}), false)!.called![0].group).toEqual({ need: 2, succeeded: 2, done: true, passed: true })
  })

  it('refuses what it has no rules for', () => {
    const { checks } = run(call(), [], 1)
    const about = { n: 1, characterId: A }
    for (const req of [
      { do: 'helper', ...about, helper: B }, { do: 'hinder', ...about, reason: 'x' },
      { do: 'roll', ...about, stake: { bet: 'white' } }, { do: 'roll', ...about, stake: { spend: 'x' } },
    ] as CheckRequest[]) expect(() => run(req, checks, 2, [5]), req.do).toThrow(ValidationError)
    expect(() => call({ skill: 'Rowing' })).toThrow(/check.call.skill/)
    expect(() => call({ kind: 'contest', against: { list: 'npcs', id: 'x', attribute: 'Keel' } })).toThrow(/Only a contest/)
  })

  it('has no checks in a game whose roller has no table rules', () => {
    undo.push(registerRoller(readRoller(SEA, otherRoller())))
    expect(() => call()).toThrow(/no checks/)
    expect(checksView([], 'gm', true, SEA, characters, () => ({}), false)).toBeUndefined()
  })

  it('calls for one of the sheet\'s own rolls by name, with its own number and no skill (VTTER-347)', () => {
    undo.push(
      registerRoller(readRoller(SEA, otherRoller({}, { table: { ...table, rolls: [{ name: 'Brace', value: 'brace' }] } }))),
      registerSheetDefinition(readSheetDefinition(SEA, { levels: { min: 1, max: 1 }, rulesVersion: '1', fields: [{ id: 'parts', label: 'Parts', type: 'numbers', names: ['Keel', 'Sail'], min: 0, max: 5 }], maxima: {}, derived: { brace: 'keel + 3' }, summary: [], create: [] })),
    )
    const { checks } = run(call({ attribute: 'Brace', characterIds: [B] }), [], 1)
    const { card } = run({ do: 'roll', n: 1, characterId: B }, checks, 2, [4]).thrown[0]
    // Ship 2 has a Keel of 2, so 4 + 2 + 3.
    expect(card).toMatchObject({ what: 'Brace', added: [{ label: 'Brace', value: 5 }], total: 9 })
    for (const skill of [null, 'Rowing']) expect(() => call({ attribute: 'Brace', skill })).toThrow(/Brace takes no skill/)
    // Only the GM calls for one: a player's own roll names an Attribute.
    expect(() => parseCheck({ do: 'free', characterId: A, attribute: 'Brace', skill: '' }, SEA)).toThrow(/check.attribute/)
  })

  it('rolls at once for those whose dice roll by themselves, each roll with a number of its own (VTTER-347)', () => {
    const faces = [6, 4]
    const out = runCheck(call(), {
      gameSet: SEA, showTargets: false, n: 8, by: 'gm', gm: true, checks: [], characters, valuesOf: () => ({}), cast: null,
      act: () => {}, rng: () => (faces.shift()! - 0.5) / 12, auto: ['m0', 'm2', 'gone'],
    })
    expect(out.thrown.map(t => [t.throw.who, t.throw.total])).toEqual([['Ship 1', 7], ['Ship 3', 7]])
    expect(out.checks[0].seats.map(s => !!s.result)).toEqual([true, false, true])
    const ns = out.thrown.map(t => t.throw.n)
    expect(new Set([8, ...ns]).size).toBe(3)
    for (const n of ns) expect(n > 8 && n < 9).toBe(true)
    // Nobody threw them by hand, so they are nobody's own.
    expect(out.thrown.map(t => t.throw.by)).toEqual(['', ''])
  })

  it('caps the checks waiting, and keeps only the newest finished ones', () => {
    let checks: CalledCheck[] = []
    for (let n = 0; n < MAX_WAITING; n++) checks = run(call({ characterIds: [A] }), checks, n).checks
    expect(() => run(call(), checks, 99)).toThrow(/Too many/)
    for (let n = 0; n < MAX_WAITING; n++) checks = run({ do: 'roll', n, characterId: A }, checks, 100 + n, [5]).checks
    expect(checks.map(c => c.n)).toEqual(Array.from({ length: KEPT_CHECKS }, (_, i) => MAX_WAITING - KEPT_CHECKS + i))
  })
})
