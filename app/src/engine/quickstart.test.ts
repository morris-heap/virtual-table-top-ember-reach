// The quickstart (VTTER-27) restates rules in fewer words, so its numbers are held to the GameSet's. A rule change that
// moves one fails here until rules/quickstart.md follows it.
import { describe, expect, it } from 'vitest'
import { parseSheet } from '../../../api/src/sheet.ts'
import core from '../../../data/core.json'
import creation from '../../../data/creation.json'
import callings from '../../../data/gamesets/emberreach/callings.json'
import sparks from '../../../data/gamesets/emberreach/sparks.json'
import tokens from '../../../data/gamesets/emberreach/tokens.json'
import coreRules from '../../../rules/core-rules.md?raw'
import quickstart from '../../../rules/quickstart.md?raw'
import { attributePoints, callingInfo, derive, mineralList, spellList, withCalling, withKit } from './fixtures/emberreach.ts'

const flat = (text: string) => text.replace(/[*_]/g, '').replace(/\s+/g, ' ')
const versionOf = (text: string) => /^# .*\((v[\d.]+)\)/.exec(text)![1]
/** The part under a heading, up to the next heading of its level or higher. */
function part(heading: string) {
  const start = quickstart.indexOf(`\n${heading}\n`)
  expect(start, heading).toBeGreaterThan(0)
  const rest = quickstart.slice(start + heading.length + 2)
  const end = rest.search(new RegExp(`^#{1,${heading.indexOf(' ')}} `, 'm'))
  return end < 0 ? rest : rest.slice(0, end)
}
/** The rows of the tables in a part, without their head. */
const rowsOf = (text: string) => text.split('\n').filter(l => l.startsWith('| ')).map(l => l.split('|').slice(1, -1).map(c => flat(c).trim())).slice(1)

it('is written for the core rules as they are now', () => {
  expect(versionOf(quickstart)).toBe(versionOf(coreRules))
})

describe('the Callings\' cards', () => {
  it.each(Object.keys(callings.callings))('%s is a legal character with the numbers the rules give', name => {
    const card = flat(part(`#### ${name}`))
    const info = callingInfo(name)!
    const attributes = Object.fromEntries(core.attributes.map(a => {
      const value = new RegExp(`${a} ([+−]?\\d)`).exec(/Attributes: [^-]*/.exec(card)![0])![1]!
      return [a.toLowerCase(), Number(value.replace('−', '-'))]
    }))
    const sheet = withKit(withCalling(parseSheet({ name: 'A', level: 1, attributes }), name))
    expect(attributePoints(sheet)).toMatchObject({ left: 0, tooHigh: false })

    // Each number is printed as a plain one and the Attribute to add to it.
    const total = (label: string) => {
      const [, plain, attribute] = new RegExp(`${label} (\\d+) \\+ (\\w+)`).exec(card)!
      return Number(plain) + attributes[attribute!.toLowerCase()]!
    }
    const numbers = derive(sheet)
    expect({ grit: total('Grit'), ember: total('Ember'), dodge: total('Dodge') })
      .toEqual({ grit: numbers.maxGrit, ember: numbers.maxEmber, dodge: numbers.dodge })

    expect(card).toContain(`Skills: ${Object.entries(info.skills).map(([skill, rank]) => `${skill} ${rank}`).join(', ')} `)
    expect(card).toContain(`- ${info.signature}`)
    const talents = info.talents.filter(t => card.includes(`- ${t.name}`))
    expect(talents).toHaveLength(creation.talentsAtLevel1)
    for (const t of talents) {
      const cost = t.cost?.replace(' action', '').replace(' · ', ', ')
      expect(card).toContain(`- ${t.name}${cost ? ` (${cost})` : ''}:`)
    }
  })

  it('teaches a caster as many spells as it starts with, at their cost, and a Kilnheart its minerals', () => {
    for (const [name, info] of Object.entries(callings.callings)) {
      if (!('casting' in info)) continue
      const card = flat(part(`#### ${name}`))
      expect(spellList(name).filter(s => card.includes(`${s.name} (${s.ember} Ember)`)), name).toHaveLength(info.casting.startingSpells)
    }
    const card = flat(part('#### Kilnheart'))
    expect(mineralList('Kilnheart').filter(m => card.includes(`${m.name}:`))).toHaveLength(3)
  })
})

describe('the tables', () => {
  it('lists every Ancestry and Background', () => {
    expect(rowsOf(part('### 3.1 Ancestries')).map(r => r[0]!.split(',')[0])).toEqual(Object.keys(creation.ancestries))
    expect(rowsOf(part('### 3.3 Backgrounds')).map(r => r.slice(0, 2))).toEqual(creation.backgrounds.map(b => [b.name, b.skills.join(', ')]))
  })

  it('lists every Spark with its Attribute and every Trick, and a die to roll for one', () => {
    const rows = rowsOf(part('### 3.5 Your Spark'))
    expect(rows.map(r => r[1]).sort()).toEqual(sparks.sparks.map(s => s.name).sort())
    expect(rows.map(r => Number(r[0]))).toEqual(rows.map((_, i) => i + 1))
    for (const [, name, attribute, tricks] of rows) {
      const spark = sparks.sparks.find(s => s.name === name)!
      expect(attribute, name).toBe(spark.attribute)
      for (const t of spark.tricks) expect(tricks).toContain(`${t.name}${t.cost === 'Fast' ? '' : ` (${t.cost})`}:`)
    }
  })

  it('has the Difficulties, the chips and what they buy', () => {
    expect(rowsOf(part('## 2. The one roll')).slice(0, core.difficulties.length)).toEqual(core.difficulties.map(d => [d.name, String(d.dc)]))
    const chips = flat(part('## 5. Chips'))
    const worth = Object.fromEntries(tokens.colours.map(c => [c.label, c.worth]))
    expect(chips).toContain(`A white chip is worth ${worth.White} Heat, a red ${worth.Red} and a blue ${worth.Blue}.`)
    expect(chips).toContain(`draw ${tokens.sessionDraw} chips`)
    expect(chips).toContain(`You can hold ${tokens.cap.base + tokens.cap.perLevel} chips at level 1`)
  })
})
