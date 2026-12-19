// What the end of an adventure wrote back, as one line (VTTER-229). The words are the GameSet's labels.
import { describe, expect, it } from 'vitest'
import character from '../../../data/gamesets/emberreach/character.json'
import { describeWriteBack } from './writeBack.ts'

describe('describeWriteBack', () => {
  it('says each change with the property’s label, with plurals', () => {
    expect(describeWriteBack([{ property: 'wounds', gained: 2, lost: 1 }, { property: 'supplyDie', steps: 1 }]))
      .toBe('Wounds +2, Wounds −1, Supply die 1 step lower')
    expect(describeWriteBack([{ property: 'supplyDie', steps: -2 }])).toBe('Supply die 2 steps higher')
  })
  it('names how the character left play from the GameSet’s causes', () => {
    const cause = character.leftPlay.causes[0]
    expect(describeWriteBack([{ property: 'leftPlay', leftPlay: cause.id }])).toBe(cause.label)
  })
  it('says when nothing changed', () => {
    expect(describeWriteBack([])).toBe('no change')
  })
})
