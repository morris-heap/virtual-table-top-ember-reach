import { describe, expect, it } from 'vitest'
import core from '../../../data/core.json'
import creation from '../../../data/creation.json'
import { ANCESTRIES, CALLINGS, emptyHero, heroProblems, newHeroSheet } from './hero.ts'

describe('new hero', () => {
  it('lists the ancestries and callings from the rules', () => {
    expect(ANCESTRIES).toEqual(['Human', 'Stoneborn', 'Wildkin', 'Emberkin', 'Hollowborn'])
    expect(CALLINGS).toEqual(['Anchor', 'Reachblade', 'Rifter', 'Flamekeeper', 'Driftchaser', 'Silvertongue', 'Kilnheart'])
  })

  it('asks for a name, an Ancestry and a Calling', () => {
    expect(heroProblems(emptyHero())).toEqual(['Give your character a name.', 'Pick an Ancestry.', 'Pick a Calling.'])
    expect(heroProblems({ name: '   ', ancestry: 'Human', calling: 'Reachblade' })).toEqual(['Give your character a name.'])
  })

  it('rejects names that are too long and unknown choices', () => {
    expect(heroProblems({ name: 'x'.repeat(81), ancestry: 'Elf', calling: 'Reachblade' }))
      .toEqual(['Keep the name to 80 characters.', 'Pick an Ancestry.'])
  })

  it('accepts a complete hero', () => {
    expect(heroProblems({ name: 'Ash', ancestry: 'Emberkin', calling: 'Flamekeeper' })).toEqual([])
  })

  it('builds a level 1 sheet with the name trimmed', () => {
    expect(newHeroSheet({ name: '  Ash  ', ancestry: 'Human', calling: 'Flamekeeper' }))
      .toEqual({ rulesVersion: core.version, name: 'Ash', level: 1, ancestry: 'Human', calling: 'Flamekeeper', skills: creation.callings.Flamekeeper.skills })
  })

  it("starts with the Calling's skill ranks (§4)", () => {
    expect(newHeroSheet({ name: 'Ash', ancestry: 'Human', calling: 'Anchor' }).skills).toEqual(creation.callings.Anchor.skills)
  })

  it('puts a single-choice Ancestry bonus on at once (VTTER-168)', () => {
    expect(newHeroSheet({ name: 'Ash', ancestry: 'Emberkin', calling: 'Flamekeeper' }))
      .toMatchObject({ ancestryBonus: 'Spirit', attributes: { spirit: 1 } })
    expect(newHeroSheet({ name: 'Ash', ancestry: 'Wildkin', calling: 'Flamekeeper' })).not.toHaveProperty('ancestryBonus')
  })
})
