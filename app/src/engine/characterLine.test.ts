import { describe, expect, it } from 'vitest'
import { readSheetDefinition, registerSheetDefinition } from '../../../api/src/sheet-definition.ts'
import { characterLine } from './characterLine.ts'

describe('characterLine', () => {
  it('shows the fields the GameSet names, leaving out what isn’t chosen', () => {
    expect(characterLine({ name: 'Ash', ancestry: 'Emberkin', calling: 'Rifter' })).toBe('Emberkin Rifter')
    expect(characterLine({ ancestry: '', calling: 'Rifter' })).toBe('Rifter')
    expect(characterLine({})).toBe('')
  })

  it('follows the character’s own GameSet, and says nothing for one with no sheet', () => {
    const undo = registerSheetDefinition(readSheetDefinition('testset', {
      rulesVersion: '1', levels: { min: 1, max: 3 }, fields: [{ id: 'frame', type: 'text' }], summary: ['frame'],
    }))
    try {
      expect(characterLine({ gameSet: 'testset', frame: 'Scout', calling: 'Rifter' })).toBe('Scout')
    } finally { undo() }
    expect(characterLine({ gameSet: 'testset', frame: 'Scout' })).toBe('')
  })
})
