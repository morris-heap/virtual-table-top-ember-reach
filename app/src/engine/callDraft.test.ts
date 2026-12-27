import { describe, expect, it } from 'vitest'
import { rulesOf } from './adventure.ts'
import { askWords, callOf, hasMore, newDraft, OTHER, readDraft, THEIRS } from './callDraft.ts'
import { DEFAULT_GAME_SET } from './gameSets.ts'
import { rollerOf } from './roller.ts'

const roller = rollerOf(DEFAULT_GAME_SET)!
const rules = rulesOf(DEFAULT_GAME_SET)
const fresh = newDraft(rules)
const cast = [{ key: 'npcs oss', list: 'npcs' as const, id: 'oss' }]
const read = (part: object) => readDraft(JSON.stringify({ ...fresh, ...part }), rules, roller)

describe('the check the GM is about to call for (VTTER-347)', () => {
  it('starts on the GameSet\'s own default', () => {
    const { attribute, skill, difficulty } = rules.checks.default
    expect(callOf(fresh, ['a'], cast, true)).toEqual({
      label: '', attribute, skill, kind: 'single', dc: rules.checks.difficulties.find(d => d.name === difficulty)!.dc, ups: 0, downs: 0, characterIds: ['a'],
    })
  })

  it('makes no call without someone to roll or a number to meet', () => {
    expect(callOf(fresh, [], cast, true)).toBeNull()
    for (const other of ['', '0', '1.5', '61', 'x']) expect(callOf({ ...fresh, target: OTHER, other }, ['a'], cast, true), other).toBeNull()
    expect(callOf({ ...fresh, target: OTHER, other: '17' }, ['a'], cast, true)).toMatchObject({ dc: 17 })
    // Against someone, the number is theirs.
    const against = callOf({ ...fresh, kind: 'contest', against: 'npcs oss', target: OTHER }, ['a'], cast, true)!
    expect(against).toMatchObject({ against: { list: 'npcs', id: 'oss' } })
    expect(against).not.toHaveProperty('dc')
  })

  it('reads the last one back, but never that it was secret', () => {
    const kept = { attribute: rules.attributes[1], skill: THEIRS, target: OTHER, other: '17', left: ['c1'], label: 'The door', kind: 'group' as const, downs: 2 }
    expect(read({ ...kept, secret: true })).toEqual({ ...fresh, ...kept })
    expect(read({ attribute: roller.table!.rolls[0].name, skill: THEIRS })).toMatchObject({ attribute: roller.table!.rolls[0].name, skill: '' })
  })

  it('takes nothing from it that the GameSet lacks or that isn\'t what it should be', () => {
    for (const saved of [null, '', '{', '7', 'null', '[]']) expect(readDraft(saved, rules, roller), String(saved)).toEqual(fresh)
    expect(read({ attribute: 'Luck', skill: 'Juggling', kind: 'duel', target: '1', againstAttribute: 4, ups: 99, downs: -1, bonus: 'x', left: 'c1', label: 5, other: 3, against: {} })).toEqual(fresh)
  })

  it('opens More when something is set there', () => {
    expect(hasMore(fresh)).toBe(false)
    for (const part of [{ label: 'x' }, { kind: 'group' as const }, { ups: 1 }, { downs: 1 }]) expect(hasMore({ ...fresh, ...part })).toBe(true)
  })

  it('says who is asked', () => {
    expect(askWords([], 3)).toBe('Pick who rolls')
    expect(askWords(['Ash', 'Bryn'], 2)).toBe('Everyone rolls')
    expect(askWords(['Ash'], 1)).toBe('Ask Ash')
    expect(askWords(['Ash', 'Bryn'], 3)).toBe('Ask Ash, Bryn')
    expect(askWords(['Ash', 'Bryn', 'Cor'], 4)).toBe('Ask 3 characters')
  })
})
