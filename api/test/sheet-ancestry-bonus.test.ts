import { describe, expect, it } from 'vitest'
import core from '../../data/core.json'
import { parseSheet, ValidationError } from '../src/sheet.ts'

// VTTER-168: the sheet stores which Attribute holds the Ancestry's +1.
describe('ancestryBonus', () => {
  it('keeps any Attribute from /data', () => {
    for (const attribute of core.attributes)
      expect(parseSheet({ name: 'Ash', ancestry: 'Human', ancestryBonus: attribute }).ancestryBonus).toBe(attribute)
  })

  it('is blank for characters saved before it existed', () => {
    expect(parseSheet({ name: 'Ash', ancestry: 'Human' }).ancestryBonus).toBe('')
  })

  it('refuses anything that is not an Attribute', () => {
    expect(() => parseSheet({ name: 'Ash', ancestryBonus: 'Luck' })).toThrow(ValidationError)
    expect(() => parseSheet({ name: 'Ash', ancestryBonus: 'might' })).toThrow(/ancestryBonus/)
    expect(() => parseSheet({ name: 'Ash', ancestryBonus: 3 })).toThrow(ValidationError)
  })
})
