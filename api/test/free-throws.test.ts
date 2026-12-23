// Dice thrown freely (VTTER-266): which a GameSet's tray holds, what a request may ask, and who sees what.
import { afterEach, describe, expect, it } from 'vitest'
import shipped from '../../data/gamesets/shipped.json'
import { MAX_PHYSICAL_DICE } from '../../app/src/engine/dicePool.ts'
import { parseDice, readTableDice, registerTableDice, tableDice, throwCard, throwDice, throwsView } from '../src/free-throws.ts'
import { rollLine } from '../src/table-log.ts'

let remove = () => {}
afterEach(() => remove())
/** A made-up GameSet with one kind of die. */
const oneDie = () => { remove = registerTableDice('pebblefall', ['d6']) }

describe('the dice in the tray', () => {
  it('are each GameSet\'s own, and a game that lists none has no tray', () => {
    for (const [id, set] of Object.entries(shipped.gameSets)) expect(tableDice(id)).toEqual((set as { table?: { dice: string[] } }).table?.dice ?? [])
    expect(tableDice('pebblefall')).toEqual([])
    expect(() => parseDice({ throw: { d6: 1 } }, 'pebblefall')).toThrow(/no dice tray/)
  })

  it('must be ones the app can draw, once each', () => {
    for (const dice of [[], ['d7'], ['d6', 'd6']]) expect(() => readTableDice({ dice })).toThrow()
    expect(readTableDice(undefined)).toEqual([])
    expect(readTableDice({ empty: {} })).toEqual([])
  })
})

describe('a throw', () => {
  it('takes only the tray\'s dice, up to the limit of physical ones', () => {
    oneDie()
    expect(parseDice({ throw: { d6: 3 } }, 'pebblefall')).toEqual({ do: 'throw', dice: { d6: 3 } })
    for (const bad of [{}, { d6: 0 }, { d20: 1 }, { d6: -1 }, { d6: 1.5 }, { d6: '2' }, { d6: MAX_PHYSICAL_DICE + 1 }])
      expect(() => parseDice({ throw: bad }, 'pebblefall'), JSON.stringify(bad)).toThrow()
    remove = registerTableDice('pebblefall', ['d6', 'd100'])
    // A d100 is two dice.
    expect(() => parseDice({ throw: { d100: MAX_PHYSICAL_DICE / 2, d6: 1 } }, 'pebblefall')).toThrow(/at most/)
  })

  it('rolls every face a die has, and no others', () => {
    for (const [r, face] of [[0, 1], [0.9999, 6]] as const) expect(throwDice(1, 'x', 'Ana', { d6: 1 }, false, () => r).dice).toEqual([{ kind: 'd6', faces: [face] }])
  })

  it('is written with its dice and what they add up to', () => {
    const t = throwDice(4, 'x', 'Ana', { d6: 2, d20: 1 }, false, () => 0.5)
    expect(rollLine(throwCard(t))).toBe('Ana: free roll, 2d6 + 1d20: 4, 4, 11 = 19')
    expect(rollLine(throwCard({ ...t, dice: [{ kind: 'd20', faces: [7] }] }))).toBe('Ana: free roll, 1d20: 7')
  })

  it('never says whose id it is, and the GM\'s own goes to the GM alone', () => {
    const open = throwDice(1, 'sub-ana', 'Ash', { d6: 1 }, false, () => 0)
    const secret = throwDice(2, 'sub-gm', 'The GM', { d6: 1 }, true, () => 0)
    const seen = throwsView([open, secret], 'sub-ana', false)
    expect(seen).toEqual([{ n: 1, mine: true, total: 1, rolls: [{ n: 1, who: 'Ash', label: '', sides: 6, dice: [{ face: 1, wave: 0 }], total: 1 }] }])
    const gm = throwsView([open, secret], 'sub-gm', true)
    expect(gm.map(t => [t.n, t.mine, t.secret])).toEqual([[1, false, undefined], [2, true, true]])
    expect(JSON.stringify([seen, gm])).not.toContain('sub-')
  })
})
