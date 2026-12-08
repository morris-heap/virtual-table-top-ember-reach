// Heroes saved before rules v0.29 (VTTER-173) or v0.30 (VTTER-199): the old names and spell text change on every read and save.
import { describe, expect, it } from 'vitest'
import core from '../../data/core.json'
import creation from '../../data/creation.json'
import { migrateSheet, olderRules } from '../src/migrate.ts'
import { parseSheet } from '../src/sheet.ts'

const old = {
  rulesVersion: '0.9', name: 'Kestrel', calling: 'Hexer', background: 'Hedge scholar',
  contacts: 'A rival academic (from Hedge scholar)\nOswin owes me 3 silver',
  talents: ['Overchannel'],
  spells: [
    { name: 'Forge Lance', ember: 3, target: 'Line, Defense', effect: '3d8 fire damage' },
    { name: 'Mindspike', ember: 1, target: '1 foe, Resolve', effect: '2d6 psychic damage, target takes a Bane on its next action' },
  ],
  attacks: [{ name: 'Forge Lance', toHit: '+5', damage: '3d8', properties: '', notes: 'Forge Lance, my favourite Bane' }],
  notes: 'The Warden of the Last Flame gave me a Boon.',
}

describe('migrating a hero to the v0.29 names', () => {
  it('renames the Calling, Background, contact line, spells and attacks', () => {
    const hero = parseSheet(old)
    expect(hero).toMatchObject({
      rulesVersion: core.version, calling: 'Rifter', background: 'Reach scholar',
      contacts: 'A rival scholar with a competing theory of the Reach (from Reach scholar)\nOswin owes me 3 silver',
    })
    expect(hero.spells.map(s => s.name)).toEqual(['Reach Lance', 'Mindspike'])
    expect(hero.spells[1].effect).toBe(creation.spellLists.Arcane.find(s => s.name === 'Mindspike')!.effect)
    expect(hero.attacks[0].name).toBe('Reach Lance')
  })

  it('never rewrites what the player typed', () => {
    const hero = parseSheet(old)
    expect(hero.notes).toBe(old.notes)
    expect(hero.attacks[0].notes).toBe(old.attacks[0].notes)
    expect(migrateSheet({ spells: [{ name: 'Bless', effect: 'Boon, but only for me' }] }).spells[0].effect).toBe('Boon, but only for me')
  })

  it('changes nothing the second time', () => {
    const once = parseSheet(old)
    expect(migrateSheet(once)).toEqual(once)
    expect(parseSheet(once)).toEqual(once)
  })

  it('renames a talent only on the Calling it belongs to', () => {
    expect(migrateSheet({ calling: 'Pathfinder', talents: ['Guide', 'Volley'] })).toEqual({ calling: 'Driftchaser', talents: ['Dead Reckoning', 'Volley'] })
    expect(migrateSheet({ calling: 'Kilnheart', talents: ['Last Spark'] }).talents).toEqual(['Flashpoint'])
    expect(migrateSheet({ calling: 'Silvertongue', talents: ['Guide'] }).talents).toEqual(['Guide'])
  })

  it('leaves a list summary with only the fields it had', () => {
    expect(migrateSheet({ id: 'x', calling: 'Warden' })).toEqual({ id: 'x', calling: 'Anchor' })
  })

  it('gives every renamed Calling and Background a name the data knows', () => {
    for (const calling of ['Warden', 'Blade', 'Hexer', 'Mender', 'Pathfinder']) {
      expect(Object.keys(creation.callings)).toContain(migrateSheet({ calling }).calling)
    }
    for (const background of ['Ash-farmer', 'Forge-scavenger', 'Temple foundling', 'Disgraced noble', 'Caravan guard', 'Street performer', 'Hedge scholar', 'Deserter']) {
      const next = migrateSheet({ background }).background
      const info = creation.backgrounds.find(b => b.name === next)
      expect(info, background).toBeDefined()
      // The contact line a player was given becomes the one the new Background gives.
      expect(creation.backgrounds.map(b => `${b.contact} (from ${b.name})`)).toContain(`${info!.contact} (from ${next})`)
    }
  })

  it('compares rules versions as numbers, and never moves a hero back', () => {
    expect(olderRules('0.9', '0.29')).toBe(true)
    expect(olderRules('0.29', '0.29')).toBe(false)
    expect(olderRules('1.0', '0.29')).toBe(false)
    expect(migrateSheet({ rulesVersion: '1.2' }).rulesVersion).toBe('1.2')
    expect(olderRules('0.29', '0.30')).toBe(true)
  })
})

describe('migrating a hero to the v0.30 spell text (Soulless)', () => {
  const divine = (name: string) => creation.spellLists.Divine.find(s => s.name === name)!

  it('gives Radiant Lash and Smite the Dark today\'s text, from any older catalogue text', () => {
    const hero = migrateSheet({
      rulesVersion: '0.29',
      spells: [
        { name: 'Radiant Lash', effect: '1d8 radiant damage. Undead take a Peril next turn' },
        { name: 'Smite the Dark', effect: '3d6 radiant damage, doubled against undead' },
      ],
    })
    expect(hero.spells.map(s => s.effect)).toEqual([divine('Radiant Lash').effect, divine('Smite the Dark').effect])
    expect(hero.spells.every(s => !/undead/i.test(s.effect))).toBe(true)
    expect(hero.rulesVersion).toBe(core.version)
    expect(migrateSheet({ spells: [{ name: 'Radiant Lash', effect: '1d8 radiant damage. Undead take a Bane next turn' }] })
      .spells[0].effect).toBe(divine('Radiant Lash').effect)
  })

  it('never rewrites a spell the player changed', () => {
    const own = { name: 'Smite the Dark', effect: '3d6 radiant damage, doubled against undead and ghosts' }
    expect(migrateSheet({ spells: [own] }).spells[0].effect).toBe(own.effect)
  })
})
