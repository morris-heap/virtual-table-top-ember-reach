// The attacks written on a sheet (VTTER-89): what a player wrote is read, held to the rules, and rolled. The practice roll
// takes a level 1 attack through every degree of result, critical and bet, with the dice set and the numbers worked out here
// from the sheet and the GameSet's files.
import { beforeEach, describe, expect, it } from 'vitest'
import { parseSheet } from '../../../../api/src/sheet.ts'
import { sheetMaxima } from '../../../../api/src/sheet-maxima.ts'
import fights from '../../../../data/gamesets/fights.json'
import screen from '../../../../data/gamesets/emberreach/screen.json'
import pregens from '../../../../data/pregens.json'
import { readWritten, sayWritten } from './attacks.ts'
import { loadFightRules } from './fight.ts'
import { canPractise, practiceLine, practise, type PracticeSetup } from './practice.ts'
import type { Answer, Rng } from './types.ts'
import { drawFirst } from './draws.fixture.ts'

beforeEach(() => { drawFirst() })

const rules = loadFightRules(fights.gameSets.emberreach)
const practice = rules.def.practice!

const pregen = (name: string) => pregens.heroes.find((h) => h.name === name)!
/** A playtest character, its sheet changed as the test needs. */
function made(name = 'Bram Ashguard', change: Record<string, unknown> = {}) {
  const sheet = { ...(parseSheet(pregen(name)) as unknown as Record<string, unknown>), ...change }
  return { sheet, maxima: sheetMaxima(sheet) }
}
const line = (over: Record<string, string> = {}) => ({ name: 'Sword', toHit: '+6', damage: 'd8 + 4', properties: 'Versatile', notes: '', ...over })

/** Dice that land on the faces given, and fail the test if more are rolled. */
function faces(...rolls: [face: number, die: number][]): Rng {
  const queue = [...rolls]
  return () => {
    const next = queue.shift()
    if (!next) throw new Error('More dice were rolled than expected')
    return (next[0] - 0.5) / next[1]
  }
}

describe('reading what a player wrote', () => {
  it.each<[string, ReturnType<typeof readWritten>]>([
    ['d8 + 2', { dice: 'd8', bonus: 2, extra: '' }],
    ['1d20+1', { dice: 'd20', bonus: 1, extra: '' }],
    ['2d6 − 1', { dice: '2d6', bonus: -1, extra: '' }],
    ['+6', { bonus: 6, extra: '' }],
    ['5', { bonus: 5, extra: '' }],
    ['d8 + 2, +1d4 fire', { dice: 'd8', bonus: 2, extra: '+1d4 fire' }],
    ['d8 + 3 fire damage', { dice: 'd8', bonus: 3, extra: '' }],
    ['', null],
    ['ask me', undefined],
    ['d0', undefined],
    ['0d6', undefined],
  ])('reads "%s"', (text, expected) => expect(readWritten(text)).toEqual(expected))

  it('says it back, a one-sided die as the number it always shows', () => {
    expect([sayWritten('d8', 2), sayWritten('d20', -1), sayWritten('d6', 0), sayWritten('d1', 4)]).toEqual(['d8 + 2', 'd20 - 1', 'd6', '5'])
  })
})

describe('an attack from the sheet', () => {
  it.each(pregens.heroes.map((h) => h.name))('reads every attack of %s with no warning', (name) => {
    const c = made(name)
    const at = canPractise(rules, c.sheet)
    expect(at.length + (c.sheet.attacks as { name: string; notes?: string }[]).filter((a) => /spell/i.test(Object.values(a).join(' '))).length)
      .toBe((c.sheet.attacks as unknown[]).length)
    for (const n of at) expect(practiceLine(rules, c, n)!.warnings).toEqual([])
  })

  it('rolls the sheet\'s numbers and warns when the rules give others', () => {
    const c = made('Bram Ashguard', { attacks: [line({ toHit: '+9', damage: 'd6 + 1' })] })
    expect(practiceLine(rules, c, 0)).toMatchObject({ hit: 'd20 + 9', deals: 'd6 + 1' })
    expect(practiceLine(rules, c, 0)!.warnings).toEqual([
      'To hit: the sheet says d20 + 9 and the rules give d20 + 6. The sheet\'s is rolled.',
      'Damage: the sheet says d6 + 1 and the rules give d8 + 4. The sheet\'s is rolled.',
    ])
    expect(practise(rules, c, 0, { target: 12, amounts: {}, choices: [] }, faces([4, 20], [3, 6]))).toEqual({
      cards: [{
        who: 'Bram Ashguard', what: 'Sword', dice: [{ sides: 20, faces: [4] }], added: [{ label: 'bonus', value: 9 }], total: 13,
        // The sheet's + 1 is Bram's Might of 4 and 3 less.
        results: [{ degree: 'Success', tone: 'success', text: '4 damage to the target.',
          sums: [{ name: 'Damage', total: 4, parts: [
            { op: 'add', value: 3, dice: { sides: 6, faces: [3] } }, { op: 'add', value: 4, label: 'Might' }, { op: 'add', value: -3, label: 'bonus' },
          ] }],
          target: { name: rules.def.labels.target, value: 12 } }],
      }],
    })
  })

  it('rolls what the rules give when a line can\'t be read, and says so', () => {
    const c = made('Bram Ashguard', { attacks: [line({ toHit: 'lots', damage: 'ouch' })] })
    const read = practiceLine(rules, c, 0)!
    expect(read).toMatchObject({ hit: 'd20 + 6', deals: 'd8 + 4' })
    expect(read.warnings.map((w) => w.split(',')[0])).toEqual(['To hit: "lots" can\'t be read', 'Damage: "ouch" can\'t be read'])
  })

  it('warns of dice after a comma that no rule rolls, and not of Searing Faith\'s, which one does', () => {
    const extra = 'd8 + 4, +1d4 cold'
    const faithful = made('Bram Ashguard', { talents: ['Searing Faith'], attacks: [line({ damage: 'd8 + 4, +1d4 fire' })] })
    expect(practiceLine(rules, faithful, 0)!.warnings).toEqual([])
    expect(practiceLine(rules, made('Bram Ashguard', { attacks: [line({ damage: extra })] }), 0)!.warnings).toEqual(['Damage: "+1d4 cold" isn\'t rolled for you. Add it by hand.'])
  })

  it('takes a two-handed grip without a warning, and a weapon of the player\'s own as written', () => {
    expect(practiceLine(rules, made('Bram Ashguard', { attacks: [line({ damage: 'd10 + 4' })] }), 0)!.warnings).toEqual([])
    const own = practiceLine(rules, made('Bram Ashguard', { attacks: [line({ name: 'Anchor chain', properties: '', toHit: '+3', damage: '2d6' })] }), 0)
    expect(own).toMatchObject({ hit: 'd20 + 3', deals: '2d6', warnings: [] })
  })

  it('hits harder with bare hands when the character\'s own rules say so, by level', () => {
    const rider = (level: number, damage: string) => practiceLine(rules, made('Mako Dunnage', { level, attacks: [line({ name: 'Unarmed strike', properties: 'Unarmed, Melee', toHit: '+7', damage })] }), 0)!.warnings
    expect([rider(1, 'd8 + 4'), rider(5, 'd10 + 4')]).toEqual([[], []])
    expect(rider(5, 'd8 + 4')).toHaveLength(1)
  })

  it('offers a roll on the same lines the sheet page does', () => {
    const block = JSON.stringify(screen).match(/"field":"attacks"[^}]*"rolls":\{"skip":"([^"]+)"/)
    expect(block?.[1]).toBe(rules.def.characters.attacks!.skip)
  })
})

/** Each result of a practice roll as its word and what came of it. */
const said = (out: ReturnType<typeof practise>) => ('cards' in out ? out.cards.flatMap((c) => c.results!.map((r) => `${r.degree}: ${r.text}`)) : [])

describe('a practice roll at level 1', () => {
  // Bram's own sword: d8 + 4, +6 to hit, at Defense 12.
  const c = made()
  const option = (label: RegExp) => practice.choices[0]!.options.findIndex((o) => label.test(o.label))
  const roll = (rng: Rng, more: Partial<PracticeSetup> = {}, answers?: Answer[], draws?: number[]) =>
    practise(rules, c, 0, { target: 12, amounts: {}, choices: [0], ...more }, rng, answers, draws)
  const says = (rng: Rng, more?: Partial<PracticeSetup>) => {
    const out = roll(rng, more)
    if ('ask' in out) throw new Error(`Asked ${JSON.stringify(out.ask)}`)
    return said(out)
  }

  it('is level 1', () => expect(c.sheet.level).toBe(1))

  it.each<[string, Rng, string]>([
    ['a natural 20, doubled with the extra weapon die', faces([20, 20], [5, 8], [3, 8]), `Triumph!: Critical hit. ${(5 + 3 + 4) * 2} damage to the target.`],
    ['5 over, with an extra weapon die', faces([11, 20], [5, 8], [3, 8]), `Strong success: ${5 + 3 + 4} damage to the target.`],
    ['a plain hit', faces([6, 20], [5, 8]), `Success: ${5 + 4} damage to the target.`],
    ['a miss by 1', faces([5, 20], [5, 8]), `Success at a cost: Glancing hit. ${Math.floor((5 + 4) / 2)} damage to the target, and no on-hit effects.`],
    ['a miss by 3', faces([3, 20], [8, 8]), `Success at a cost: Glancing hit. ${Math.floor((8 + 4) / 2)} damage to the target, and no on-hit effects.`],
    ['a miss by 4', faces([2, 20]), 'Failure: The attack misses the target.'],
    ['a natural 1', faces([1, 20]), 'Fumble: The attack misses the target.'],
  ])('%s', (_name, rng, result) => expect(says(rng)).toEqual([result]))

  it('adds a weapon die on a white gamble, and the dice explode', () => {
    expect(says(faces([6, 20], [8, 8], [3, 8], [2, 8]), { choices: [option(/white chip$/)] })).toEqual([`Success: ${8 + 3 + 2 + 4} damage to the target.`])
  })

  it('makes a hit a critical on a red bet, triples a critical, and leaves a Glancing hit at half', () => {
    const red = { choices: [option(/red/)] }
    expect(says(faces([6, 20], [5, 8]), red)).toEqual([`Success: Critical hit. ${(5 + 4) * 2} damage to the target.`])
    expect(says(faces([20, 20], [5, 8], [3, 8]), red)).toEqual([`Triumph!: Critical hit. ${(5 + 3 + 4) * 3} damage to the target.`])
    expect(says(faces([5, 20], [5, 8]), red)).toEqual([`Success at a cost: Glancing hit. ${Math.floor((5 + 4) / 2)} damage to the target, and no on-hit effects.`])
  })

  it('asks before a blue chip turns a miss, then goes on from the same dice', () => {
    const asked = roll(faces([2, 20]), { choices: [option(/blue/)] })
    if (!('ask' in asked)) throw new Error('Nothing was asked')
    expect(asked.ask.options).toEqual(['keep', 'blue'])
    const go = (answer: string) => roll(faces([5, 8]), { choices: [option(/blue/)] }, [...asked.answers, answer], asked.draws)
    expect(said(go('keep'))).toEqual(['Failure: The attack misses the target.'])
    expect(said(go('blue'))).toEqual([`Success: ${5 + 4} damage to the target.`])
  })

  it('adds a weapon die for each chip of an all in, which explode', () => {
    expect(says(faces([6, 20], [5, 8], [2, 8], [8, 8], [1, 8], [3, 8]), { choices: [option(/All in/)] })).toEqual([`Success: ${5 + 4 + 2 + 8 + 1 + 3} damage to the target.`])
  })

  it('counts Plunder, Peril and the Wounds on the sheet', () => {
    const [plunders, perils] = practice.amounts.map((a) => a.value) as [string, string]
    expect(says(faces([5, 20], [1, 4], [5, 8]), { amounts: { [plunders]: 1 } })).toEqual([`Success: ${5 + 4} damage to the target.`])
    expect(says(faces([6, 20], [1, 4], [5, 8]), { amounts: { [perils]: 1 } })).toEqual([`Success at a cost: Glancing hit. ${Math.floor((5 + 4) / 2)} damage to the target, and no on-hit effects.`])
    const hurt = practise(rules, made('Bram Ashguard', { wounds: ['Might'] }), 0, { target: 12, amounts: {}, choices: [0] }, faces([6, 20], [4, 4], [5, 8]))
    expect(said(hurt)).toEqual(['Failure: The attack misses the target.'])
  })

  it('changes nothing on the sheet, and keeps the target within bounds', () => {
    const before = structuredClone(c)
    expect(says(faces([2, 20], [5, 8], [3, 8]), { target: -50 })).toEqual([`Strong success: ${5 + 3 + 4} damage to the target.`])
    expect(c).toEqual(before)
  })

  it('refuses a line that is no attack to roll', () => {
    expect(() => practise(rules, c, 9, { target: 12, amounts: {}, choices: [0] }, faces())).toThrow('can\'t be rolled')
  })
})
