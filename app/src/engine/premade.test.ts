// The reader of a GameSet's pre-made characters (VTTER-227): what it builds, and what it refuses so the importer's check does.
import { describe, expect, it } from 'vitest'
import { readSheetDefinition } from '../../../api/src/sheet-definition.ts'
import { parseSheet } from '../../../api/src/sheet.ts'
import { gameSets } from './gameSets.ts'
import { premadeOf, readPremade } from './premade.ts'

const def = readSheetDefinition('pebblefall', {
  rulesVersion: '7', levels: { min: 1, max: 3 },
  fields: [
    { id: 'log', label: 'Log', type: 'text', max: 20 }, { id: 'nerve', label: 'Nerve', type: 'int', min: 0, max: 5 },
    { id: 'tools', label: 'Tools', type: 'rows', columns: [{ id: 'name', label: 'Tool', type: 'text', max: 20 }] },
  ],
})
const read = (sheet: object, adds?: object) => readPremade({ characters: [{ id: 'kit', pitch: 'Quick.', sheet, ...(adds && { adds }) }] }, def)

describe('readPremade', () => {
  it('fills a sheet in and adds lines after what a field already says', () => {
    expect(read({ name: 'Kit', log: 'Hums.' }, { log: ['One', 'Two'] })).toEqual([
      { id: 'kit', pitch: 'Quick.', sheet: { rulesVersion: '7', name: 'Kit', level: 1, log: 'Hums.\n\nOne\nTwo', nerve: 0, tools: [] } },
    ])
  })

  it.each([
    ['a value out of range', { name: 'Kit', nerve: 6 }, undefined, /^kit: nerve must be a whole number/],
    ['a field the sheet has not got', { name: 'Kit', luck: 1 }, undefined, /keep luck/],
    ['a column the sheet has not got', { name: 'Kit', tools: [{ name: 'Rope', length: 'Long' }] }, undefined, /keep tools\.0\.length/],
    ['text it would trim', { name: 'Kit ' }, undefined, /keep name/],
    ['lines that make the text too long', { name: 'Kit' }, { log: ['More than twenty letters'] }, /log must be 0-20/],
    ['lines for a field that is not text', { name: 'Kit' }, { nerve: ['x'] }, /adds to nerve/],
  ])('refuses %s', (_what, sheet, adds, message) => {
    expect(() => read(sheet, adds)).toThrow(message)
  })
})

it('every shipped one is a sheet the API saves exactly as it is', () => {
  for (const { id } of gameSets()) {
    for (const { sheet } of premadeOf(id)) expect(parseSheet(sheet, id), sheet.name).toEqual(sheet)
  }
})
