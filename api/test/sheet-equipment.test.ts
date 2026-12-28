// What a character carries, and what an attack was made from, checked field by field (VTTER-357).
import { describe, expect, it } from 'vitest'
import equipment from '../../data/gamesets/emberreach/equipment.json'
import emberreach from '../../data/gamesets/shipped.json'
import { migrateSheet, registerMigrations } from '../src/migrate.ts'
import { ALWAYS, readSheetDefinition } from '../src/sheet-definition.ts'
import { buildSheet, parseSheet, sharedSheet, ValidationError, type CharacterRecord } from '../src/sheet.ts'

const sword = { id: 'i1', table: 'weapons', row: 'versatile', name: 'Old Faithful', count: 1, properties: [] }
const bow = { ...sword, id: 'i2', row: 'bow', name: '' }
const key = { id: 'i3', table: '', row: '', name: 'Brass key', count: 2, properties: ['Warm'] }
const carrying = (...items: object[]) => parseSheet({ name: 'Ash', equipment: items }).equipment
const attack = (from: unknown, more: object = {}) => parseSheet({ name: 'Ash', equipment: [sword, bow, key], attacks: [{ name: 'Cut', from }], ...more }).attacks[0]

describe('what is carried', () => {
  it('keeps each item\'s own fields and nothing else', () => {
    expect(carrying({ ...sword, ownerId: 'someone', price: 3 }, bow, key)).toEqual([sword, bow, key])
    expect(carrying({ id: 'a', table: 'weapons', row: 'bow' })).toEqual([{ ...bow, id: 'a' }])
  })

  it('is empty for a character saved before it', () => {
    expect(parseSheet({ name: 'Ash', gear: 'Rope', armor: 'light', shield: true })).toMatchObject({ equipment: [], gear: 'Rope', armor: 'light', shield: true })
  })

  it.each<[string, object, RegExp]>([
    ['a table the GameSet doesn\'t have', { ...sword, table: 'relics' }, /table must be one of/],
    ['a row its table doesn\'t have', { ...sword, row: 'lightsword' }, /row must be one of/],
    ['a row that isn\'t named', { ...sword, row: '' }, /row must be one of/],
    ['a row with no table', { ...key, row: 'bow' }, /row must be one of/],
    ['armor, which is worn in its own field', { ...sword, table: 'armor', row: 'heavy' }, /table must be one of/],
    ['a property the GameSet didn\'t give it', { ...sword, properties: ['Vorpal'] }, /properties are the game's own/],
    ['something written in with no name', { ...key, name: ' ' }, /name must be 1-80/],
    ['none of it', { ...sword, count: 0 }, /count must be/],
    ['a name too long', { ...sword, name: 'x'.repeat(81) }, /name must be/],
    ['a property too long', { ...key, properties: ['x'.repeat(81)] }, /properties\[0\]/],
    ['too many properties', { ...key, properties: Array(11).fill('x') }, /at most 10/],
    ['an id it can\'t use', { ...sword, id: 'A b' }, /id may hold only/],
    ['a list for an item', [] as object, /must be an object/],
    ['a property that isn\'t text', { ...key, properties: [{ id: 'x' }] }, /must be a string/],
  ])('refuses %s', (_, item, message) => {
    expect(() => carrying(item)).toThrow(message)
    expect(() => carrying(item)).toThrow(ValidationError)
  })

  it('refuses the same id twice, and more than the list holds', () => {
    expect(() => carrying(sword, { ...bow, id: 'i1' })).toThrow(/used twice/)
    expect(() => carrying(...Array.from({ length: 51 }, (_, i) => ({ ...key, id: `k${i}` })))).toThrow(/at most 50/)
  })

  it('is read by the table like the rest of the sheet', () => {
    const record = { ...parseSheet({ name: 'Ash', equipment: [sword], notes: 'secret' }), id: 'c1', ownerId: 'sub', createdAt: '', updatedAt: '' } as CharacterRecord
    const { character } = sharedSheet(record, false)
    expect(character).toMatchObject({ equipment: [sword] })
    expect(JSON.stringify(character)).not.toMatch(/sub"|secret/)
  })
})

describe('what an attack was made from', () => {
  it('is kept with its grip, and left out for one written by hand', () => {
    expect(attack({ source: 'equipment', id: 'i1', grip: 'two', extra: 1 }).from).toEqual({ source: 'equipment', id: 'i1', grip: 'two' })
    expect(attack({ source: 'equipment', id: 'i1' }).from).toEqual({ source: 'equipment', id: 'i1', grip: 'one' })
    expect(attack({ source: 'equipment', id: 'i2' }).from).toEqual({ source: 'equipment', id: 'i2' })
    expect(attack({ source: ALWAYS, id: 'unarmed' }).from).toEqual({ source: ALWAYS, id: 'unarmed' })
    expect(attack({ source: 'spells', id: 'Ember Bolt' }, { spells: [{ name: 'Ember Bolt' }] }).from).toEqual({ source: 'spells', id: 'Ember Bolt' })
    for (const none of [undefined, null]) expect(attack(none)).not.toHaveProperty('from')
  })

  it.each<[string, unknown]>([
    ['an item that isn\'t carried', { source: 'equipment', id: 'i9' }],
    ['something that is no weapon', { source: 'equipment', id: 'i3' }],
    ['a weapon that must be carried', { source: ALWAYS, id: 'bow' }],
    ['a spell the character doesn\'t know', { source: 'spells', id: 'Ember Bolt' }],
    ['a source there isn\'t', { source: 'talents', id: 'x' }],
    ['a grip there isn\'t', { source: 'equipment', id: 'i1', grip: 'three' }],
    ['a grip for a weapon held one way', { source: 'equipment', id: 'i2', grip: 'two' }],
    ['no id', { source: 'equipment' }],
    ['text', 'equipment/i1'],
  ])('refuses %s', (_, from) => expect(() => attack(from)).toThrow(ValidationError))

  it('follows the new name of what it was made from', () => {
    const undo = registerMigrations('renaming', { sheet: [{ field: 'spells', column: 'name', values: { Spark: 'Flash' } }] })
    const from = (id: string) => ({ source: 'spells', id })
    const sheet = { spells: [{ name: 'Spark' }], attacks: [{ name: 'Spark', from: from('Spark') }, { name: 'Cut' }] }
    expect(migrateSheet(sheet, 'renaming')).toEqual({ spells: [{ name: 'Flash' }], attacks: [{ name: 'Spark', from: from('Flash') }, { name: 'Cut' }] })
    undo()
  })
})

describe('a GameSet\'s equipment', () => {
  const file = () => structuredClone(emberreach.gameSets.emberreach.sheet) as any
  const read = (change: (e: any, f: any) => void) => () => { const f = file(); change(f.equipment, f); return readSheetDefinition('made-up', f) }

  it('reads the shipped one, every row and property of it', () => {
    const def = read(() => {})()
    expect(def.equipment!.tables.map(t => [t.id, t.rows.length])).toEqual([['weapons', equipment.weapons.length], ['armor', equipment.armor.length], ['shields', 1]])
    expect(def.equipment!.properties).toHaveLength(equipment.properties.length)
  })

  it.each<[string, (e: any, f: any) => void, RegExp]>([
    ['no list for its items field', (_, f) => { delete f.equipment }, /needs an equipment list/],
    ['a property nobody wrote', e => { e.tables[0].rows[0].properties = [{ id: 'vorpal' }] }, /vorpal/],
    ['a property with no value', e => { e.tables[0].rows[0].properties = [{ id: 'throwable' }] }, /needs a value/],
    ['a row twice', e => { e.tables[0].rows.push(e.tables[0].rows[0]) }, /twice/],
    ['armor its field doesn\'t list', e => { e.tables[1].rows.pop() }, /doesn't match/],
    ['no way to take armor off', e => { delete e.tables[1].none }, /nothing is worn/],
    ['attacks from what is worn', e => { e.attacks.table = 'armor' }, /isn't a table of things to carry/],
    ['bare hands that are no row', e => { e.attacks.always = ['claws'] }, /claws/],
    ['no grip', e => { e.attacks.grips = [] }, /needs? a grip|need a grip/],
    ['a second items field', (_, f) => { f.fields.push({ id: 'bag', type: 'items' }) }, /one items field/],
  ])('refuses %s', (_, change, message) => expect(read(change)).toThrow(message))

  it('may have nothing that attacks', () => {
    const def = read(e => { delete e.attacks })()
    expect(buildSheet({ name: 'Ash', equipment: [sword], attacks: [{ name: 'Cut', from: { source: 'equipment', id: 'i1' } }] }, def).attacks[0]).not.toHaveProperty('from')
  })
})
