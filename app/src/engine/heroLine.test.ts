import { describe, expect, it } from 'vitest'
import { readSheetDefinition, registerSheetDefinition } from '../../../api/src/sheet-definition.ts'
import { heroLine } from './heroLine.ts'

describe('heroLine', () => {
  it('shows the fields the GameSet names, leaving out what isn’t chosen', () => {
    expect(heroLine({ name: 'Ash', ancestry: 'Emberkin', calling: 'Rifter' })).toBe('Emberkin Rifter')
    expect(heroLine({ ancestry: '', calling: 'Rifter' })).toBe('Rifter')
    expect(heroLine({})).toBe('')
  })

  it('follows the hero’s own GameSet, and says nothing for one with no sheet', () => {
    const undo = registerSheetDefinition(readSheetDefinition('testset', {
      rulesVersion: '1', levels: { min: 1, max: 3 }, fields: [{ id: 'frame', type: 'text' }], summary: ['frame'],
    }))
    try {
      expect(heroLine({ gameSet: 'testset', frame: 'Scout', calling: 'Rifter' })).toBe('Scout')
    } finally { undo() }
    expect(heroLine({ gameSet: 'testset', frame: 'Scout' })).toBe('')
  })
})
