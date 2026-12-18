// What the end of an adventure wrote back, as one line (VTTER-229).
import { describe, expect, it } from 'vitest'
import hero from '../../../data/gamesets/emberreach/hero.json'
import { describeWriteBack } from './writeBack.ts'

const none = { woundsGained: 0, woundsHealed: 0, supplySteps: 0, leftPlay: null }

describe('describeWriteBack', () => {
  it('says each change, with plurals', () => {
    expect(describeWriteBack({ ...none, woundsGained: 2, woundsHealed: 1, supplySteps: 1 })).toBe('+2 Wounds, 1 Wound healed, Supply down 1 step')
    expect(describeWriteBack({ ...none, supplySteps: -2 })).toBe('Supply up 2 steps')
  })
  it('names how the hero left play from the GameSet’s causes', () => {
    const cause = hero.leftPlay.causes[0]
    expect(describeWriteBack({ ...none, leftPlay: cause.id })).toBe(cause.label)
  })
  it('says when nothing changed', () => {
    expect(describeWriteBack(none)).toBe('no change')
  })
})
