// Adding an attack from a GameSet's weapon table (VTTER-178, core-rules.md §6.4 and §7.1).
import { describe, expect, it } from 'vitest'
import { parseSheet } from '../../../api/src/sheet.ts'
import character from '../../../data/character.json'
import rulesText from '../../../rules/core-rules.md?raw'
import { OTHER, otherScreen, otherSheet } from './fixtures/otherGame.ts'
import { readSheetDefinition } from '../../../api/src/sheet-definition.ts'
import { tableOptions, withTableRow, type CharacterSheet } from './sheet.ts'
import { readSheetRules, sheetRules, type AddFrom, type SheetRules } from './sheetScreen.ts'

const tableOf = (rules: SheetRules): AddFrom =>
  rules.edit.columns.flat().flatMap(p => p.blocks).flatMap(b => (b.type === 'rows' && b.add ? [b.add] : []))[0]

const add = tableOf(sheetRules())
const { weapons, gunpowder } = character
const attack = (id: string, more: object) => {
  const sheet = parseSheet({ name: 'Wren', ...more })
  return withTableRow(sheet, 'attacks', add, weapons.findIndex(w => w.id === id)).attacks.at(-1)
}

describe('the weapon table (§7.1)', () => {
  it('has the same rows as the rules', () => {
    const section = rulesText.slice(rulesText.indexOf('### 7.1'), rulesText.indexOf('### 7.2')).replace(/\*/g, '')
    const rows = section.split(/\r?\n/).filter(l => l.startsWith('| ')).map(l => l.split('|').slice(1, -1).map(c => c.trim())).slice(1)
    // Bow and sling share one row in the rules.
    expect(rows).toHaveLength(weapons.length - 1)
    for (const w of weapons) {
      const name = w.name.replace(' weapon', '')
      const row = rows.find(r => r[0].startsWith(name) || r[0].endsWith(`/ ${name.toLowerCase()}`))!
      expect(row, w.name).toBeDefined()
      if (w.examples) expect(row[0]).toContain(`(${w.examples})`)
      expect(row[1]).toContain(w.die)
      expect(row[2]).toBe([w.might && 'Might', w.grace && 'Grace'].filter(Boolean).join(' or '))
      if (w.id !== 'unarmed') expect(row[3]).toBe(w.properties)
      if (w.twoHandedDie) expect(w.properties).toContain(w.twoHandedDie)
    }
    expect(section).toContain(`cost ${gunpowder.silver} silver per ${gunpowder.shots} shots`)
  })

  it('lists every weapon, the gunpowder ones and the longbow among them', () => {
    const options = tableOptions(parseSheet({ name: 'Wren' }), add)
    expect(options).toHaveLength(weapons.length)
    expect(options).toEqual(expect.arrayContaining(['Bow (shortbow, longbow), d8', 'Pistol, d8', 'Musket / rifle, d12', 'Blunderbuss, d10', 'Unarmed']))
  })
})

describe('an attack added from it', () => {
  it('rolls the Attribute plus the rank to hit, and adds the Attribute to damage', () => {
    expect(attack('musket', { attributes: { grace: 3, might: 1 }, skills: { Ranged: 2, Melee: 1 } })).toMatchObject({
      name: 'Musket / rifle', toHit: '1d20 + 5', damage: '1d12 + 3', properties: expect.stringContaining('reloading takes your Action'),
    })
  })

  it('uses the better of Might and Grace only where the weapon allows both', () => {
    const agile = { attributes: { might: 1, grace: 3 }, skills: { Melee: 1 } }
    expect(attack('light', agile)).toMatchObject({ toHit: '1d20 + 4', damage: '1d6 + 3' })
    expect(attack('heavy', agile)).toMatchObject({ toHit: '1d20 + 2', damage: '1d12 + 1' })
  })

  it('reads well at 0, below 0, and unarmed', () => {
    expect(attack('bow', {})).toMatchObject({ toHit: '1d20 + 0', damage: '1d8', notes: '' })
    expect(attack('bow', { attributes: { grace: -1 } })).toMatchObject({ toHit: '1d20 - 1', damage: '1d8 - 1' })
    expect(attack('unarmed', { attributes: { might: 2 } })).toMatchObject({ damage: '3', properties: '' })
  })

  it('carries Loud, Misfire, Wet powder and the price on gunpowder weapons only', () => {
    for (const w of weapons) {
      const { notes } = attack(w.id, {})
      for (const word of ['Loud', 'Misfire', 'Wet powder', `${gunpowder.shots} shots cost ${gunpowder.silver} silver`]) {
        expect(notes.includes(word), `${w.name}: ${word}`).toBe(w.gunpowder === true)
      }
    }
  })

  it('is an attack the API saves as it is, beside one written by hand', () => {
    const own = { name: 'Harpoon', toHit: '+4', damage: 'd10', properties: 'Reach', notes: 'Mine' }
    let sheet = parseSheet({ name: 'Wren', attacks: [own] })
    weapons.forEach((_, i) => { sheet = withTableRow(sheet, 'attacks', add, i) })
    expect(parseSheet(sheet).attacks).toEqual(sheet.attacks)
    expect(sheet.attacks[0]).toEqual(own)
    expect(sheet.attacks).toHaveLength(weapons.length + 1)
  })
})

it('another GameSet fills its own rows from its own table, numbers included', () => {
  const rules = readSheetRules(readSheetDefinition(OTHER, otherSheet()), otherSheet(), otherScreen())
  const sheet = { name: 'Rig', level: 0, stats: {}, training: { Salvage: 2 }, cargo: [] } as unknown as CharacterSheet
  const depot = tableOf(rules)
  expect(tableOptions(sheet, depot, rules)).toEqual(['Ore', 'Scrap'])
  expect(withTableRow(sheet, 'cargo', depot, 0, rules).cargo).toEqual([{ name: 'Ore', tons: 4 }])
  // Scrap names no training, so its weight has no answer and the column stays blank.
  expect(withTableRow(sheet, 'cargo', depot, 1, rules).cargo).toEqual([{ name: 'Scrap', tons: 0 }])
})
