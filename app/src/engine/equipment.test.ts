// What a character carries and the attacks made from it (VTTER-357, core-rules.md §5.3, §6.4, §7.1 and §7.2). What each weapon
// should give is worked out here from the GameSet's own rows.
import { describe, expect, it } from 'vitest'
import { sheetMaxima } from '../../../api/src/sheet-maxima.ts'
import { ALWAYS, readSheetDefinition, type AttackFrom } from '../../../api/src/sheet-definition.ts'
import { buildSheet, parseSheet } from '../../../api/src/sheet.ts'
import creation from '../../../data/creation.json'
import fights from '../../../data/gamesets/fights.json'
import callings from '../../../data/gamesets/emberreach/callings.json'
import equipment from '../../../data/gamesets/emberreach/equipment.json'
import shipped from '../../../data/gamesets/shipped.json'
import pregens from '../../../data/pregens.json'
import rulesText from '../../../rules/core-rules.md?raw'
import {
  attacksOn, attackSources, equipmentOptions, itemName, itemsOn, itemTags, keepAttacks, kitOf, withAttack, withEquipment, withFrom, withKit, withoutWorn, withWrittenItem,
  workedAttack, wornOn, type Attack,
} from './equipment.ts'
import { armedSheet, OTHER, otherScreen, otherSheet } from './fixtures/otherGame.ts'
import { loadFightRules } from './gameset/fight.ts'
import { practiceLine } from './gameset/practice.ts'
import { openSheet, tableOptions, withAction, withPick, withTableRow, type CharacterSheet } from './sheet.ts'
import { readSheetRules, sheetRules, type AddFrom, type SheetRules } from './sheetScreen.ts'

const rules = sheetRules()
interface Weapon { id: string; name: string; examples?: string; die: string; twoHandedDie?: string; might: boolean; grace: boolean; skill: string; range: string }
const weapons = equipment.weapons as Weapon[]
const fight = loadFightRules(fights.gameSets.emberreach)

const ATTRIBUTES = { might: 1, grace: 3, wits: 0, lore: 2, spirit: 0, presence: 0 }
const SKILLS = { Melee: 1, Ranged: 2, Spellcraft: 1 }
const sheetOf = (more: object = {}): CharacterSheet => parseSheet({ name: 'Wren', attributes: ATTRIBUTES, skills: SKILLS, ...more })
const sourceNamed = (sheet: CharacterSheet, name: string, r = rules): AttackFrom => attackSources(sheet, r).find(s => s.name === name)!.from
const last = (sheet: CharacterSheet): Attack => attacksOn(sheet, rules).at(-1)!
/** What the sheet shows of its last attack. */
const shown = (sheet: CharacterSheet) => workedAttack(sheet, last(sheet), rules)
/** A sheet carrying one weapon, with one attack from it. */
function armed(id: string, grip?: string, more: object = {}): CharacterSheet {
  const sheet = withEquipment(sheetOf(more), 'weapons', id, rules)
  return withAttack(sheet, { source: 'equipment', id: 'i1', ...(grip && { grip }) }, rules)
}
/** What the fight would roll for the sheet's last attack. */
const inFight = (sheet: CharacterSheet) => practiceLine(fight, { sheet, maxima: sheetMaxima(sheet) }, sheet.attacks.length - 1)!
/** The same number as the fight writes it: `d8 + 3`. */
const plain = (text: string) => text.replace(/^1(?=d)/, '').replace(/ \+ 0$/, '')

describe('the weapon table (§7.1)', () => {
  const section = rulesText.slice(rulesText.indexOf('### 7.1'), rulesText.indexOf('### 7.2')).replace(/\*/g, '')

  it('has the same rows as the rules, with every note as a property', () => {
    const rows = section.split(/\r?\n/).filter(l => l.startsWith('| ')).map(l => l.split('|').slice(1, -1).map(c => c.trim())).slice(1)
    // Bow and sling share one row in the rules.
    expect(rows).toHaveLength(weapons.length - 1)
    const sheet = sheetOf()
    for (const w of weapons) {
      const name = w.name.replace(' weapon', '')
      const row = rows.find(r => r[0].startsWith(name) || r[0].endsWith(`/ ${name.toLowerCase()}`))!
      expect(row, w.name).toBeDefined()
      if (w.examples) expect(row[0]).toContain(`(${w.examples})`)
      expect(row[1]).toContain(w.die)
      expect(row[2]).toBe([w.might && 'Might', w.grace && 'Grace'].filter(Boolean).join(' or '))
      if (w.id === 'unarmed') continue
      const item = itemsOn(withEquipment(sheet, 'weapons', w.id, rules), rules)[0]
      const said = itemTags(rules, item).map(t => `${t.label} ${t.rule}`).join(' ').toLowerCase()
      for (const note of row[3].split(', ')) expect(said, `${w.name}: ${note}`).toContain(note.toLowerCase())
    }
  })

  it('says what gunpowder does in the words of the rules', () => {
    const { rule } = equipment.properties.find(p => p.id === 'gunpowder')!
    for (const word of ['Loud', 'Misfire', 'Wet powder', '1 silver per 5 shots']) {
      expect(rule).toContain(word)
      expect(section).toContain(word)
    }
  })
})

describe('armor and a shield (§7.2)', () => {
  it('has the Dodge and drawbacks of the rules', () => {
    const section = rulesText.slice(rulesText.indexOf('### 7.2'), rulesText.indexOf('### 7.3'))
    for (const a of equipment.armor) {
      const row = section.split(/\r?\n/).find(l => l.startsWith(`| ${a.name} |`))!
      expect(row, a.name).toContain(`| +${a.dodge} |`)
      const peril = a.properties.find(p => p.id === 'peril') as { value: string[] } | undefined
      expect(row.includes('Peril')).toBe(Boolean(peril))
      if (peril) expect(row).toContain(`Peril on ${peril.value.join(' and ')}`)
      expect(row.includes('Requires Might +1')).toBe(a.properties.some(p => p.id === 'requires'))
    }
  })

  it('is worn in its own field, one of each, and comes off again', () => {
    let sheet = withEquipment(withEquipment(sheetOf(), 'armor', 'heavy', rules), 'armor', 'light', rules)
    sheet = withEquipment(sheet, 'shields', 'shield', rules)
    expect(sheet).toMatchObject({ armor: 'light', shield: true, equipment: [] })
    expect(wornOn(sheet, rules).map(w => w.row.id)).toEqual(['light', 'shield'])
    for (const { table } of wornOn(sheet, rules)) sheet = withoutWorn(sheet, table, rules)
    expect(sheet).toMatchObject({ armor: 'none', shield: false })
    expect(wornOn(sheet, rules)).toEqual([])
  })
})

describe('an attack from what is carried', () => {
  const uses = (w: Weapon) => Math.max(w.might ? ATTRIBUTES.might : -9, w.grace ? ATTRIBUTES.grace : -9)

  it.each(weapons.flatMap(w => (w.twoHandedDie ? [[w.name, w, 'one', w.die], [w.name, w, 'two', w.twoHandedDie]] : [[w.name, w, undefined, w.die]]) as [string, Weapon, string | undefined, string][]))(
    '%s: to hit, damage and die are the rules\', on the sheet and in a fight (%o, %s)', (_, w, grip, die) => {
      const bare = w.id === 'unarmed'
      const sheet = bare ? withAttack(sheetOf(), { source: ALWAYS, id: w.id }, rules) : armed(w.id, grip)
      const attribute = uses(w)
      const { shown: row, tags, warnings } = shown(sheet)
      expect(row.toHit).toBe(`1d20 + ${attribute + SKILLS[w.skill as keyof typeof SKILLS]}`)
      expect(row.damage).toBe(die ? `1${die} + ${attribute}` : String(1 + attribute))
      expect(warnings).toEqual([])
      const labels = tags.map(t => t.label).join(', ')
      if (w.range !== 'reach' && w.id !== 'blunderbuss') expect(labels).toContain(w.range)
      expect(inFight(sheet)).toMatchObject({ hit: plain(String(row.toHit)), deals: plain(String(row.damage)), warnings: [] })
    })

  it('takes no typing for a new level 1 character with a sword', () => {
    let sheet = parseSheet({ name: 'Dom', ancestry: 'Human', calling: 'Anchor', attributes: { might: 3 }, skills: callings.callings.Anchor.skills })
    const sword = equipmentOptions(sheet, rules)[0].rows.find(r => r.label.includes('sword, axe'))!
    sheet = withEquipment(sheet, 'weapons', sword.id, rules)
    expect(attackSources(sheet, rules).map(s => s.name)).toEqual(['Versatile weapon', 'Versatile weapon, two-handed', 'Unarmed'])
    sheet = withAttack(sheet, attackSources(sheet, rules)[0].from, rules)
    expect(shown(sheet).shown).toMatchObject({ name: 'Versatile weapon', toHit: `1d20 + ${3 + callings.callings.Anchor.skills.Melee}`, damage: '1d8 + 3' })
    expect(parseSheet(sheet)).toEqual(sheet)
    expect(attackSources(sheet, rules).map(s => s.added)).toEqual([true, false, false])
  })

  it('keeps up when an Attribute or a rank changes', () => {
    const sheet = armed('bow')
    const better = { ...sheet, attributes: { ...sheet.attributes, grace: 4 }, skills: { ...sheet.skills, Ranged: 3 } }
    expect(shown(better).shown).toMatchObject({ toHit: '1d20 + 7', damage: '1d8 + 4' })
    expect(inFight(better)).toMatchObject({ hit: 'd20 + 7', deals: 'd8 + 4' })
  })

  it('reads well at 0 and below', () => {
    const weak = (grace: number) => shown(armed('bow', undefined, { attributes: { grace }, skills: {} })).shown
    expect(weak(0)).toMatchObject({ toHit: '1d20 + 0', damage: '1d8' })
    expect(weak(-1)).toMatchObject({ toHit: '1d20 - 1', damage: '1d8 - 1' })
  })

  it('keeps a number the player typed, and warns with both once the rules give another', () => {
    const typed = (toHit: string) => { const s = armed('bow'); return { ...s, attacks: [{ ...s.attacks[0], toHit }] } }
    expect(shown(typed('+5')).warnings).toEqual([])
    const own = typed('1d20 + 9')
    expect(shown(own)).toMatchObject({ shown: { toHit: '1d20 + 9', damage: '1d8 + 3' }, warnings: ['To hit: you typed 1d20 + 9 and the rules give 1d20 + 5. Yours is used.'] })
    expect(inFight(own).hit).toBe('d20 + 9')
    expect(inFight(own).warnings).toHaveLength(1)
  })

  it('rolls a renamed weapon as its type, whatever its words say', () => {
    const sheet = armed('bow')
    const renamed = keepAttacks(sheet, { ...sheet, equipment: [{ ...sheet.equipment[0], name: 'Spell of the Heavy Dagger' }] }, rules)
    expect(last(renamed).name).toBe('Spell of the Heavy Dagger')
    expect(shown(renamed).tags.map(t => t.label)).toEqual(['Range far'])
    expect(inFight(renamed)).toMatchObject({ name: 'Spell of the Heavy Dagger', deals: 'd8 + 3', warnings: [] })
  })

  it('rolls the die of its own grip, whatever else is carried', () => {
    let sheet = withEquipment(armed('versatile', 'one'), 'weapons', 'heavy', rules)
    sheet = { ...sheet, attacks: [...sheet.attacks, { name: 'Maul', toHit: '', damage: '', properties: 'two-handed', notes: '' }] }
    const line = (n: number) => practiceLine(fight, { sheet, maxima: sheetMaxima(sheet) }, n)!.deals
    expect(line(0)).toBe('d8 + 3')
    const both = withFrom(sheet, 0, { source: 'equipment', id: 'i1', grip: 'two' }, rules)
    expect(practiceLine(fight, { sheet: both, maxima: sheetMaxima(both) }, 0)!.deals).toBe('d10 + 3')
    expect(both.attacks[0].name).toBe('Versatile weapon, two-handed')
  })
})

describe('unarmed (§4.8)', () => {
  const riptide = (level: number) => {
    const sheet = withPick(parseSheet({ name: 'Moss', level, attributes: { might: 2 }, skills: { Melee: 1 } }), 'calling', 'Riptide', rules)
    return withAttack(sheet, sourceNamed(sheet, 'Unarmed'), rules)
  }
  it.each([[1, 'd8'], [4, 'd8'], [5, 'd10']])('at level %i a Riptide\'s hands deal %s', (level, die) => {
    const sheet = riptide(level)
    expect(shown(sheet).shown.damage).toBe(`1${die} + 2`)
    expect(inFight(sheet).deals).toBe(`${die} + 2`)
  })
})

describe('an attack spell the character knows', () => {
  const caster = (spells: string[]) => sheetOf({ calling: 'Rifter', spells: spells.map(name => ({ name })) })

  it('is offered only for spells that attack, and rolls the casting Attribute and Spellcraft', () => {
    const sheet = caster(['Ember Bolt', 'Mend', 'My own'])
    expect(attackSources(sheet, rules).map(s => s.name)).toEqual(['Unarmed', 'Ember Bolt'])
    const { shown: row, tags } = shown(withAttack(sheet, sourceNamed(sheet, 'Ember Bolt'), rules))
    expect(row).toMatchObject({ toHit: '1d20 + 3', damage: '1d10 fire' })
    expect(tags.map(t => t.label)).toEqual(['Range far'])
  })

  it.each(Object.entries(equipment.spells))('%s has the dice of its spell list', (name, spell) => {
    const { effect } = Object.values(creation.spellLists).flat().find(s => s.name === name)!
    expect(effect).toContain(`${spell.damage} ${spell.type} damage`)
  })

  it('is written out by hand when the spell is dropped', () => {
    const sheet = caster(['Ember Bolt'])
    const cast = withAttack(sheet, sourceNamed(sheet, 'Ember Bolt'), rules)
    const kept = keepAttacks(cast, { ...cast, spells: [] }, rules)
    expect(kept.attacks).toEqual([{ name: 'Ember Bolt', toHit: '1d20 + 3', damage: '1d10 fire', properties: 'Range far', notes: '' }])
    expect(parseSheet(kept)).toEqual(kept)
  })
})

describe('an attack and what it came from', () => {
  it('is written out as it last read when the item goes, and still rolls as its type', () => {
    const sheet = armed('bow')
    const named = keepAttacks(sheet, { ...sheet, equipment: [{ ...sheet.equipment[0], name: 'Wind' }] }, rules)
    const without = keepAttacks(named, { ...named, equipment: [] }, rules)
    expect(without.attacks).toEqual([{ name: 'Wind', toHit: '1d20 + 5', damage: '1d8 + 3', properties: 'Bow, Range far', notes: '' }])
    expect(inFight(without)).toMatchObject({ hit: 'd20 + 5', deals: 'd8 + 3', warnings: [] })
  })

  it('links one written by hand only when asked, keeping a number of its own', () => {
    const own = { name: 'Old Thunder', toHit: '+5', damage: 'd8 + 4', properties: 'Mine', notes: 'Heirloom' }
    const sheet = withEquipment(sheetOf({ attacks: [own] }), 'weapons', 'bow', rules)
    expect(keepAttacks(sheetOf({ attacks: [own] }), sheet, rules).attacks).toEqual([own])
    const linked = withFrom(sheet, 0, sourceNamed(sheet, 'Bow'), rules)
    // To hit only repeats the rules, so it is theirs from now on. The damage is the player's.
    expect(linked.attacks[0]).toEqual({ ...own, toHit: '', from: { source: 'equipment', id: 'i1' } })
    expect(shown(linked).warnings).toHaveLength(1)
    expect(withFrom(linked, 0, null, rules).attacks[0]).toEqual({ ...own, toHit: '1d20 + 5', properties: 'Bow, Range far, Mine' })
  })

  it('keeps a name of the player\'s own when the item is renamed', () => {
    const sheet = armed('bow')
    const mine: CharacterSheet = { ...sheet, attacks: [{ ...sheet.attacks[0], name: 'Quick shot' }] }
    expect(keepAttacks(mine, { ...mine, equipment: [{ ...mine.equipment[0], name: 'Wind' }] }, rules).attacks[0].name).toBe('Quick shot')
  })
})

describe('a Calling\'s kit (§7.3)', () => {
  it.each(Object.keys(callings.callings))('%s: every choice gives things the API saves, once', (calling) => {
    const sheet = parseSheet(withPick(sheetOf({ skills: {} }), 'calling', calling, rules))
    const slots = kitOf(sheet, 'kit', rules)
    expect(slots.length).toBeGreaterThan(0)
    const most = Math.max(...slots.map(s => ('choose' in s ? s.from.length : 1)))
    for (let n = 0; n < most; n++) {
      const full = withAction(sheet, 'kit', rules, slots.filter(s => 'choose' in s).map(() => n))
      expect(parseSheet(full)).toEqual(full)
      expect(full.equipment.length).toBeGreaterThan(0)
      expect(withKit(full, 'kit', slots.filter(s => 'choose' in s).map(() => n), rules)).toEqual(full)
      // Each thing is one the kit's own text names, by itself or by one of its examples.
      const text = callings.callings[calling as keyof typeof callings.callings].kit.toLowerCase()
      for (const item of itemsOn(full, rules)) {
        const row = weapons.find(w => w.id === item.row)
        const words = `${itemName(rules, item)} ${row?.id ?? ''} ${row?.examples ?? ''}`.toLowerCase().split(/[^a-z]+/).filter(w => w.length > 2)
        expect(words.some(w => text.includes(w)), `${calling}: ${itemName(rules, item)}`).toBe(true)
      }
    }
  })
})

describe('a saved character', () => {
  it.each(pregens.heroes.map(h => [h.name, h] as const))('%s opens and saves as it was', (_, hero) => {
    const saved = parseSheet(hero)
    const opened = openSheet(saved, rules)
    expect(opened.equipment).toEqual([])
    for (const field of ['attacks', 'gear', 'armor', 'shield']) expect(opened[field]).toEqual(saved[field])
    expect(keepAttacks(opened, { ...opened, notes: 'x' }, rules).attacks).toEqual(saved.attacks)
    for (const a of attacksOn(opened, rules)) expect(workedAttack(opened, a, rules)).toEqual({ worked: {}, shown: a, tags: [], grips: [], warnings: [] })
  })

  it('takes something written in by hand, with properties of its own', () => {
    const [item] = itemsOn(withWrittenItem(sheetOf(), rules), rules)
    const own = { ...item, name: 'Brass key', properties: ['Warm to the touch'] }
    expect(itemTags(rules, own)).toEqual([{ id: 'own-0', label: 'Warm to the touch' }])
    expect(parseSheet({ name: 'Wren', equipment: [own] }).equipment).toEqual([own])
    expect(attackSources({ ...sheetOf(), equipment: [own] }, rules).map(s => s.name)).toEqual(['Unarmed'])
  })
})

describe('another GameSet', () => {
  const read = (sheet: object, screen: object): SheetRules => readSheetRules(readSheetDefinition(OTHER, sheet), sheet, screen)

  it('brings its own items, properties and attack formula, with no code change', () => {
    const own = read(armedSheet(), otherScreen())
    const start = buildSheet({ name: 'Rig', level: 1, frame: 'Scout', stats: { Aim: 2, aim: 2, drive: 1 }, training: { Gunnery: 2 } }, own.def)
    let sheet = withEquipment(start, 'guns', 'lance', own)
    expect(equipmentOptions(sheet, own).map(o => o.rows.map(r => r.label))).toEqual([['Rail lance (9 tons)'], ['Mirror plate']])
    expect(attackSources(sheet, own).map(s => s.name)).toEqual(['Rail lance', 'Ram'])
    sheet = withAttack(sheet, attackSources(sheet, own)[0].from, own)
    const made = workedAttack(sheet, attacksOn(sheet, own)[0], own)
    // Its own formula: Aim and twice the training, against heat of its own.
    expect(made.shown).toMatchObject({ name: 'Rail lance', roll: '6 on 2d6', heat: '3 heat' })
    expect(made.tags).toEqual([{ id: 'hot', label: 'Hot 3', rule: 'Adds 3 heat.' }])
    expect(wornOn(withEquipment(sheet, 'plates', 'mirror', own), own).map(w => w.row.name)).toEqual(['Mirror plate'])
    expect(buildSheet(sheet, own.def)).toEqual(sheet)
  })

  it('shows no equipment when it has none', () => {
    const bare = read(otherSheet(), otherScreen())
    const sheet = { name: 'Rig', level: 0, stats: {}, training: {}, cargo: [] } as unknown as CharacterSheet
    expect(bare.equipment).toBeUndefined()
    expect([itemsOn(sheet, bare), wornOn(sheet, bare), attackSources(sheet, bare), equipmentOptions(sheet, bare)]).toEqual([[], [], [], []])
    const screen = otherScreen()
    screen.edit.columns[0][0].blocks.push({ type: 'equipment' } as never)
    expect(() => read(otherSheet(), screen)).toThrow('no equipment')
  })

  it('fills its own rows from its own table, numbers included', () => {
    const own = read(otherSheet(), otherScreen())
    const depot = own.edit.columns.flat().flatMap(p => p.blocks).flatMap((b): AddFrom[] => (b.type === 'rows' && b.add ? [b.add] : []))[0]
    const sheet = { name: 'Rig', level: 0, stats: {}, training: { Salvage: 2 }, cargo: [] } as unknown as CharacterSheet
    expect(tableOptions(sheet, depot, own)).toEqual(['Ore', 'Scrap'])
    expect(withTableRow(sheet, 'cargo', depot, 0, own).cargo).toEqual([{ name: 'Ore', tons: 4 }])
    // Scrap names no training, so its weight has no answer and the column stays blank.
    expect(withTableRow(sheet, 'cargo', depot, 1, own).cargo).toEqual([{ name: 'Scrap', tons: 0 }])
  })

  it('is refused when what it says can\'t be worked out', () => {
    const broken = (change: (s: any) => void) => () => { const s = structuredClone(armedSheet()) as any; change(s); read(s, otherScreen()) }
    expect(broken(() => {})).not.toThrow()
    expect(broken(s => { s.equipment.attacks.set.roll = '{row.nothing}' })).toThrow()
    expect(broken(s => { s.equipment.attacks.set.nowhere = 'x' })).toThrow('nowhere')
    expect(broken(s => { s.equipment.attacks.swap = [{ row: 'gone', when: 'level > 0', with: {} }] })).toThrow('gone')
    expect(broken(s => { s.equipment.attacks.tags = 'gone' })).toThrow('gone')
    expect(broken(s => { s.actions.patch.items = { pick: 'frame', column: 'issued' }; s.picks[0].rows[0].issued = [{ item: 'guns/gone' }] })).toThrow('guns/gone')
  })
})

it('the fight has a row for every weapon the sheet can attack with', () => {
  const { attacks } = fight.def.characters
  expect(attacks!.linked).toMatchObject({ items: shipped.gameSets.emberreach.sheet.equipment.field, table: shipped.gameSets.emberreach.sheet.equipment.attacks.table })
  for (const w of weapons) expect(fight.engine.tables.weapons.rows).toHaveProperty([w.id])
})
