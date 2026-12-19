import { describe, expect, it } from 'vitest'
import character from '../../../data/character.json'
import core from '../../../data/core.json'
import creation from '../../../data/creation.json'
import { emptyHero, heroChoices, heroProblems, newHeroSheet } from './hero.ts'

const hero = (name: string, ancestry: string, calling: string) => ({ name, picks: { ancestry, calling } })

describe('new hero', () => {
  it('asks for the ancestries and callings from the rules, by the GameSet’s own labels', () => {
    expect(heroChoices().map(c => [c.field, c.label, c.names])).toEqual([
      ['ancestry', 'Ancestry', character.ancestries],
      ['calling', 'Calling', character.callings],
    ])
  })

  it('asks for a name, an Ancestry and a Calling', () => {
    expect(heroProblems(emptyHero())).toEqual(['Give your character a name.', 'Pick an Ancestry.', 'Pick a Calling.'])
    expect(heroProblems(hero('   ', 'Human', 'Reachblade'))).toEqual(['Give your character a name.'])
  })

  it('rejects names that are too long and unknown choices', () => {
    expect(heroProblems(hero('x'.repeat(81), 'Elf', 'Reachblade'))).toEqual(['Keep the name to 80 characters.', 'Pick an Ancestry.'])
  })

  it('accepts a complete hero', () => {
    expect(heroProblems(hero('Ash', 'Emberkin', 'Flamekeeper'))).toEqual([])
  })

  it('builds a level 1 sheet with the name trimmed', () => {
    expect(newHeroSheet(hero('  Ash  ', 'Human', 'Flamekeeper')))
      .toEqual({ rulesVersion: core.version, name: 'Ash', level: 1, ancestry: 'Human', calling: 'Flamekeeper', skills: creation.callings.Flamekeeper.skills })
  })

  it("starts with the Calling's skill ranks (§4), as a copy", () => {
    const { skills } = newHeroSheet(hero('Ash', 'Human', 'Anchor'))
    expect(skills).toEqual(creation.callings.Anchor.skills)
    ;(skills as Record<string, number>).Melee = 99
    expect(newHeroSheet(hero('Ash', 'Human', 'Anchor')).skills).toEqual(creation.callings.Anchor.skills)
  })

  it('puts a single-choice Ancestry bonus on at once (VTTER-168)', () => {
    expect(newHeroSheet(hero('Ash', 'Emberkin', 'Flamekeeper'))).toMatchObject({ ancestryBonus: 'Spirit', attributes: { spirit: 1 } })
    expect(newHeroSheet(hero('Ash', 'Wildkin', 'Flamekeeper'))).not.toHaveProperty('ancestryBonus')
  })
})
