import { describe, expect, it } from 'vitest'
import character from '../../../data/character.json'
import callings from '../../../data/gamesets/emberreach/callings.json'
import core from '../../../data/core.json'
import { emptyCharacter, characterChoices, characterProblems, newCharacterSheet } from './newCharacter.ts'

const draft = (name: string, ancestry: string, calling: string) => ({ name, picks: { ancestry, calling } })

describe('new character', () => {
  it('asks for the ancestries and callings from the rules, by the GameSet’s own labels', () => {
    expect(characterChoices().map(c => [c.field, c.label, c.names])).toEqual([
      ['ancestry', 'Ancestry', character.ancestries],
      ['calling', 'Calling', Object.keys(callings.callings)],
    ])
  })

  it('asks for a name, an Ancestry and a Calling', () => {
    expect(characterProblems(emptyCharacter())).toEqual(['Give your character a name.', 'Pick an Ancestry.', 'Pick a Calling.'])
    expect(characterProblems(draft('   ', 'Human', 'Reachblade'))).toEqual(['Give your character a name.'])
  })

  it('rejects names that are too long and unknown choices', () => {
    expect(characterProblems(draft('x'.repeat(81), 'Elf', 'Reachblade'))).toEqual(['Keep the name to 80 characters.', 'Pick an Ancestry.'])
  })

  it('accepts a complete character', () => {
    expect(characterProblems(draft('Ash', 'Emberkin', 'Flamekeeper'))).toEqual([])
  })

  it('builds a level 1 sheet with the name trimmed', () => {
    expect(newCharacterSheet(draft('  Ash  ', 'Human', 'Flamekeeper')))
      .toEqual({ rulesVersion: core.version, name: 'Ash', level: 1, ancestry: 'Human', calling: 'Flamekeeper', skills: callings.callings.Flamekeeper.skills, signature: callings.callings.Flamekeeper.signature })
  })

  it("starts with the Calling's skill ranks (§4), as a copy", () => {
    const { skills } = newCharacterSheet(draft('Ash', 'Human', 'Anchor'))
    expect(skills).toEqual(callings.callings.Anchor.skills)
    ;(skills as Record<string, number>).Melee = 99
    expect(newCharacterSheet(draft('Ash', 'Human', 'Anchor')).skills).toEqual(callings.callings.Anchor.skills)
  })

  it('puts a single-choice Ancestry bonus on at once (VTTER-168)', () => {
    expect(newCharacterSheet(draft('Ash', 'Emberkin', 'Flamekeeper'))).toMatchObject({ ancestryBonus: 'Spirit', attributes: { spirit: 1 } })
    expect(newCharacterSheet(draft('Ash', 'Wildkin', 'Flamekeeper'))).not.toHaveProperty('ancestryBonus')
  })
})
