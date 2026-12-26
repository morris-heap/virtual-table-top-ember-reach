import { describe, expect, it } from 'vitest'
import { parseSheet } from '../../../api/src/sheet.ts'
import character from '../../../data/character.json'
import callings from '../../../data/gamesets/emberreach/callings.json'
import books from 'virtual:books'
import { rulebookOf } from './books.ts'
import { derive } from './fixtures/emberreach.ts'
import { DEFAULT_GAME_SET } from './gameSets.ts'
import { helpFor } from './help.ts'
import type { CharacterSheet } from './sheet.ts'

const rulebook = rulebookOf(DEFAULT_GAME_SET)!
const { chapters } = (await books[rulebook.key]!()).default
const ADDRESSES = chapters.flatMap(c => [c.id, ...c.sections.map(s => `${c.id}/${s.id}`)])

const TOPICS = [
  'name', 'player', 'level', 'ancestry', 'calling', 'background', 'oath', 'attributes', 'attribute:Might', 'attribute:Lore',
  'maxGrit', 'maxEmber', 'dodge', 'will', 'speed', 'skills', 'gear', 'armor', 'shield', 'silver', 'supplyDie',
  'talents', 'spells', 'minerals', 'attacks', 'attackName', 'toHit', 'damage', 'properties', 'attackNotes', 'gearList', 'notes', 'wounds', 'contacts',
]
const sheetOf = (ancestry: string, calling: string, level = 1): CharacterSheet => parseSheet({
  name: 'Test', ancestry, calling, level, attributes: { might: 1, grace: 2, wits: 0, lore: 3, spirit: 1, presence: -1 },
})
const pairs = character.ancestries.flatMap(a => Object.keys(callings.callings).map(c => [a, c] as const))

describe('help for every Ancestry and Calling', () => {
  it.each(pairs)('%s %s: every topic has text and a link to a section of the rulebook', (ancestry, calling) => {
    const sheet = sheetOf(ancestry, calling)
    for (const topic of TOPICS) {
      const help = helpFor(topic, sheet)
      expect(help.paragraphs.length, topic).toBeGreaterThan(0)
      expect(ADDRESSES, topic).toContain(help.rule?.anchor)
    }
    expect(helpFor('calling', sheet).forLine).toBe(`For your ${ancestry} ${calling}`)
  })

  it.each(pairs)('%s %s: the Grit and Ember math is this character\'s own numbers', (ancestry, calling) => {
    const sheet = sheetOf(ancestry, calling)
    const d = derive(sheet)
    expect(helpFor('maxGrit', sheet).math).toMatch(new RegExp(`= ${d.maxGrit}$`))
    expect(helpFor('maxEmber', sheet).math).toMatch(new RegExp(`= ${d.maxEmber}$`))
  })

  it('names the Ancestry bonus and the Calling casting Attribute in the Attributes help', () => {
    const text = helpFor('attributes', sheetOf('Emberkin', 'Rifter')).paragraphs.join(' ')
    expect(text).toContain('Emberkin: +1 Spirit')
    expect(text).toContain('Rifter casts and fuels Ember with Lore')
  })

  it('gives general help before an Ancestry and Calling are chosen', () => {
    const blank = parseSheet({ name: 'A' })
    expect(helpFor('attributes', blank).forLine).toBeUndefined()
    expect(helpFor('maxGrit', blank).math).toBe('Calling base + Might + (level × Calling growth)')
  })

  it('links every Calling to its own rules section', () => {
    const anchors = Object.keys(callings.callings).map(c => helpFor('calling', sheetOf('Human', c)).rule?.anchor)
    expect(new Set(anchors).size).toBe(Object.keys(callings.callings).length)
  })
})

describe('derived numbers at levels 1 and 10 for every Calling (§3.5)', () => {
  it.each(Object.keys(callings.callings).flatMap(c => [1, 10].map(level => [c, level] as const)))('%s at level %i', (calling, level) => {
    const info = callings.callings[calling as keyof typeof callings.callings]
    const sheet = sheetOf('Human', calling, level)
    const castingAttribute = sheet.attributes[info.ember.attribute.toLowerCase() as keyof CharacterSheet['attributes']]
    const d = derive(sheet)
    expect(d.maxGrit).toBe(info.grit.base + sheet.attributes.might + level * info.grit.perLevel)
    expect(d.maxEmber).toBe(info.ember.base + castingAttribute)
  })

  it('matches the rules table by hand for level 1 and 10 Rifters (Might +1, Lore +3)', () => {
    expect(derive(sheetOf('Human', 'Rifter', 1))).toMatchObject({ maxGrit: 8 + 1 + 3, maxEmber: 4 + 3 })
    expect(derive(sheetOf('Human', 'Rifter', 10))).toMatchObject({ maxGrit: 8 + 1 + 30, maxEmber: 4 + 3 })
    expect(derive(sheetOf('Human', 'Anchor', 10))).toMatchObject({ maxGrit: 12 + 1 + 50, maxEmber: 2 + 1 })
  })
})
