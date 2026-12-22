// Characters saved before rules v0.29 (VTTER-173) or v0.30 (VTTER-199): the old names and spell text change on every read and save.
import { afterEach, describe, expect, it } from 'vitest'
import bestiary from '../../data/bestiary.json'
import core from '../../data/core.json'
import creation from '../../data/creation.json'
import callings from '../../data/gamesets/emberreach/callings.json'
import migrations from '../../data/gamesets/emberreach/migrations.json'
import foeRenames from '../../data/foe-renames.json'
import { parseAdventure } from '../src/adventure.ts'
import { migrateAdventure, migrateFoe, migrateFoeRef, migrateSheet, olderRules, registerMigrations, renamedFoe } from '../src/migrate.ts'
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

describe('migrating a character to the v0.29 names', () => {
  it('renames the Calling, Background, contact line, spells and attacks', () => {
    const character = parseSheet(old)
    expect(character).toMatchObject({
      rulesVersion: core.version, calling: 'Rifter', background: 'Reach scholar',
      contacts: 'A rival scholar with a competing theory of the Reach (from Reach scholar)\nOswin owes me 3 silver',
    })
    expect(character.spells.map((s: { name: string }) => s.name)).toEqual(['Reach Lance', 'Mindspike'])
    expect(character.spells[1].effect).toBe(creation.spellLists.Arcane.find(s => s.name === 'Mindspike')!.effect)
    expect(character.attacks[0].name).toBe('Reach Lance')
  })

  it('never rewrites what the player typed', () => {
    const character = parseSheet(old)
    expect(character.notes).toBe(old.notes)
    expect(character.attacks[0].notes).toBe(old.attacks[0].notes)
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
      expect(Object.keys(callings.callings)).toContain(migrateSheet({ calling }).calling)
    }
    for (const background of ['Ash-farmer', 'Forge-scavenger', 'Temple foundling', 'Disgraced noble', 'Caravan guard', 'Street performer', 'Hedge scholar', 'Deserter']) {
      const next = migrateSheet({ background }).background
      const info = creation.backgrounds.find(b => b.name === next)
      expect(info, background).toBeDefined()
      // The contact line a player was given becomes the one the new Background gives.
      expect(creation.backgrounds.map(b => `${b.contact} (from ${b.name})`)).toContain(`${info!.contact} (from ${next})`)
    }
  })

  it('compares rules versions as numbers, and never moves a character back', () => {
    expect(olderRules('0.9', '0.29')).toBe(true)
    expect(olderRules('0.29', '0.29')).toBe(false)
    expect(olderRules('1.0', '0.29')).toBe(false)
    expect(migrateSheet({ rulesVersion: '1.2' }).rulesVersion).toBe('1.2')
    expect(olderRules('0.29', '0.30')).toBe(true)
  })
})

describe('migrating a character to the v0.30 spell text (Soulless)', () => {
  const divine = (name: string) => creation.spellLists.Divine.find(s => s.name === name)!

  it('gives Radiant Lash and Smite the Dark today\'s text, from any older catalogue text', () => {
    const character = migrateSheet({
      rulesVersion: '0.29',
      spells: [
        { name: 'Radiant Lash', effect: '1d8 radiant damage. Undead take a Peril next turn' },
        { name: 'Smite the Dark', effect: '3d6 radiant damage, doubled against undead' },
      ],
    })
    expect(character.spells.map((s: { name: string; effect: string }) => s.effect)).toEqual([divine('Radiant Lash').effect, divine('Smite the Dark').effect])
    expect(character.spells.every((s: { effect: string }) => !/undead/i.test(s.effect))).toBe(true)
    expect(character.rulesVersion).toBe(core.version)
    expect(migrateSheet({ spells: [{ name: 'Radiant Lash', effect: '1d8 radiant damage. Undead take a Bane next turn' }] })
      .spells[0].effect).toBe(divine('Radiant Lash').effect)
  })

  it('never rewrites a spell the player changed', () => {
    const own = { name: 'Smite the Dark', effect: '3d6 radiant damage, doubled against undead and ghosts' }
    expect(migrateSheet({ spells: [own] }).spells[0].effect).toBe(own.effect)
  })
})

describe("an adventure of another GameSet keeps its foes as written (VTTER-248)", () => {
  it("renames and fills Attributes only in the default GameSet's adventures; scenes migrate in every GameSet", () => {
    const old = foeRenames.foes as Record<string, { name: string }>
    const oldName = Object.keys(old)[0]
    const foe = { id: 'x', name: oldName, attributes: { brawn: 2 } }
    const other = migrateAdventure({ gameSet: 'other', enemies: [foe], npcs: [{ id: 'n', attributes: {} }], scenes: [{ id: 's', text: 'GM only' }] })
    expect(other.enemies).toEqual([foe])
    expect(other.npcs).toEqual([{ id: 'n', attributes: {} }])
    expect(other.scenes[0]).toMatchObject({ gmNotes: 'GM only', readAloud: '' })
    for (const gameSet of [undefined, 'emberreach']) {
      const mine = migrateAdventure({ gameSet, enemies: [foe] })
      expect(mine.enemies[0].name).toBe(old[oldName].name)
      expect(Object.keys(mine.enemies[0].attributes)).toEqual(expect.arrayContaining(core.attributes.map(a => a.toLowerCase())))
    }
  })
})

describe('migrating saved foes to the v0.30 bestiary (VTTER-200)', () => {
  const bestiaryNames = new Set(bestiary.enemies.map(e => e.name))
  const today = (field: string, text: string) => (migrations.anyFoeTexts as unknown as Record<string, Record<string, string>>)[field]?.[text] ?? text
  const saved = {
    id: 'cinder-goblin', name: 'Cinder Goblin', tier: 'standard', defense: 12, grit: 9, attackDc: 12, damage: '5 (spear)',
    willDc: null, resolve: null, moves: '2', traits: ['Skulk. Gains Hidden when in darkness.', 'Loves shiny things.'],
    dread: ['(1) Fire Pot. Throws a pot at a zone. Every hero there dodges vs DC 12 or starts Aflame.'],
  }

  it('gives every old bestiary foe a name the bestiary has, and every line the new block has', () => {
    for (const [old, entry] of Object.entries(foeRenames.foes)) {
      const { name, lines, texts = {} } = entry as { name: string; lines: Record<string, string | null>; texts?: Record<string, Record<string, string>> }
      expect(bestiaryNames, old).toContain(name)
      const now = bestiary.enemies.find(e => e.name === name)!
      for (const line of Object.values(lines)) if (line !== null) expect([...now.traits, ...now.dread], `${old}: ${line}`).toContain(line)
      for (const [field, values] of Object.entries(texts)) {
        for (const text of Object.values(values)) expect(today(field, text), `${old}: ${field}`).toBe((now as Record<string, unknown>)[field])
      }
    }
  })

  it('drops a line the new block no longer has, and translates the damage text with the same numbers', () => {
    const hound = migrateFoe({ name: 'Slag Hound', damage: '5 fire', traits: ['Immune to fire.'], dread: [] })
    expect(hound).toEqual({ name: 'Thudpup', damage: '2d4', traits: [], dread: [] })
    expect(migrateFoe({ name: 'Slag Hound', damage: '5 fire, and more', traits: [], dread: [] }).damage).toBe('5 fire, and more')
  })

  it('renames a saved foe and its catalogue lines, and keeps its numbers and what the author wrote', () => {
    const foe = migrateFoe(saved)
    expect(foe).toMatchObject({ id: 'cinder-goblin', name: 'Grubbin', defense: 12, grit: 9, attackDc: 12, damage: '2d4 (spoon-handled spear)' })
    expect(foe.traits).toEqual(['Skulk. Gains Hidden when in darkness.', 'Loves shiny things.'])
    expect(foe.dread[0]).toMatch(/^\(white\) Scald Pot\./)
  })

  it('reads a flat damage of our old catalogue as dice, and leaves any other number as typed (VTTER-219)', () => {
    expect(migrateFoe({ name: 'Uncle Bones', damage: '8 sting + 4' }).damage).toBe('2d6 + 1 sting + 1d4 + 2')
    for (const typed of ['13', '8 sting + 5', '2d6 + 1']) expect(migrateFoe({ name: 'Uncle Bones', damage: typed }).damage).toBe(typed)
  })

  it('turns "Undead" into Soulless on any foe, even one the author renamed', () => {
    const own = migrateFoe({ name: 'Uncle Bones', traits: ['Undead. Immune to fear and poison.'], dread: [] })
    expect(own).toEqual({ name: 'Uncle Bones', traits: ['Soulless. Immune to fear and poison.'], dread: [] })
  })

  it('reads a Dread price saved as a number as the chip it takes, on any foe, and leaves the author\'s own (VTTER-281)', () => {
    const priced = Object.entries(migrations.anyFoe as Record<string, string>).filter(([old]) => /^\([12]\) /.test(old))
    const today = new Set(bestiary.enemies.flatMap(e => e.dread))
    // Every ability in the bestiary can be read from its old price, a white for 1 and a red for 2.
    const reached = new Set(priced.map(([old]) => migrateFoe({ name: 'Uncle Bones', dread: [old] }).dread[0]))
    for (const line of today) expect(reached, line).toContain(line)
    for (const [old, now] of priced) expect(now).toBe(old.replace(/^\(1\)/, '(white)').replace(/^\(2\)/, '(red)'))
    const own = { name: 'Uncle Bones', dread: ['(1) Rattle. My own idea.'] }
    expect(migrateFoe(own)).toEqual(own)
  })

  it('changes nothing the second time, and nothing on a foe it does not know', () => {
    const once = migrateAdventure({ title: 'Caves', enemies: [saved] })
    expect(migrateAdventure(once)).toEqual(once)
    const other = { name: 'Wolf', traits: ['Pack.'], dread: [] }
    expect(migrateFoe(other)).toEqual(other)
    expect(migrateAdventure({ title: 'No foes' })).toEqual({ title: 'No foes' })
  })

  it('points a map Entity at the renamed foe, and leaves every other object alone', () => {
    expect(migrateFoeRef({ kind: 'entity', ref: { foe: 'Hollow Sentry' } })).toEqual({ kind: 'entity', ref: { foe: 'Unwoken Sentry' } })
    const typed = { kind: 'entity', ref: { foe: 'Grandma' } }
    expect(migrateFoeRef(typed)).toBe(typed)
    expect(migrateFoeRef({ kind: 'space' })).toEqual({ kind: 'space' })
  })

  it('renames the foes of an adventure saved from a tab still running the old app', () => {
    expect(parseAdventure({ title: 'x', enemies: [saved] }).enemies[0].name).toBe('Grubbin')
  })
})

describe('migrations are the GameSet\'s (VTTER-252)', () => {
  const undo: (() => void)[] = []
  afterEach(() => { undo.splice(0).forEach(u => u()) })
  const add = () => undo.push(registerMigrations('testset', {
    rulesVersion: '2.0',
    sheet: [
      { field: 'job', values: { Cook: 'Chef' } },
      { field: 'tricks', when: { job: 'Chef' }, values: { Boil: 'Simmer' } },
      { field: 'diary', lines: true, values: { 'Old line': 'New line' } },
      { field: 'kit', column: 'note', where: { name: 'Pan' }, values: { Dull: 'Shiny' } },
    ],
    foes: { Rust: { name: 'Patina', lines: { Creaks: 'Groans', Gone: null }, texts: { bite: { hard: 'soft' } } } },
    anyFoe: { Wet: 'Damp' },
    foeAttributes: ['Brawn'],
  }))

  it('applies a made-up GameSet\'s sheet steps in order, and only to its characters', () => {
    add()
    const character = {
      rulesVersion: '1.9', job: 'Cook', tricks: ['Boil', 'Fry'], diary: 'Old line\nOld line, mine',
      kit: [{ name: 'Pan', note: 'Dull' }, { name: 'Pot', note: 'Dull' }],
    }
    expect(migrateSheet(character, 'testset')).toEqual({
      rulesVersion: '2.0', job: 'Chef', tricks: ['Simmer', 'Fry'], diary: 'New line\nOld line, mine',
      kit: [{ name: 'Pan', note: 'Shiny' }, { name: 'Pot', note: 'Dull' }],
    })
    expect(migrateSheet({ job: 'Baker', tricks: ['Boil'] }, 'testset').tricks).toEqual(['Boil'])
    expect(migrateSheet({ calling: 'Hexer' }, 'testset')).toEqual({ calling: 'Hexer' })
    expect(migrateSheet({ job: 'Cook' })).toEqual({ job: 'Cook' })
  })

  it('renames its foes, their own line and text fields, and its maps\' references', () => {
    add()
    const foe = { name: 'Rust', habits: ['Creaks', 'Gone', 'Wet', 'Mine'], bite: 'hard' }
    const saved = { gameSet: 'testset', enemies: [foe], npcs: [{ name: 'Ann' }] }
    expect(migrateAdventure(saved)).toEqual({
      gameSet: 'testset',
      enemies: [{ name: 'Patina', habits: ['Groans', 'Damp', 'Mine'], bite: 'soft', attributes: { brawn: 0 } }],
      npcs: [{ name: 'Ann', attributes: { brawn: 0 } }],
    })
    expect(migrateFoeRef({ ref: { foe: 'Rust' } }, 'testset')).toEqual({ ref: { foe: 'Patina' } })
    expect(migrateFoeRef({ ref: { foe: 'Rust' } })).toEqual({ ref: { foe: 'Rust' } })
  })

  it('leaves the data of a GameSet with no migrations alone', () => {
    const oldFoe = Object.keys(foeRenames.foes)[0]
    expect(migrateFoeRef({ ref: { foe: oldFoe } }, 'nothing-here')).toEqual({ ref: { foe: oldFoe } })
    expect(migrateSheet(old, 'nothing-here')).toEqual(old)
  })

  it('reads a name every JavaScript object has as a name, not a rename', () => {
    for (const name of ['constructor', 'toString', '__proto__']) {
      expect(renamedFoe(name)).toBe(name)
      expect(migrateSheet({ calling: name }).calling).toBe(name)
      expect(migrateFoe({ name, traits: [name], dread: [] })).toEqual({ name, traits: [name], dread: [] })
    }
  })
})
