// The playtest packet (VTTER-11): its pre-made characters must be legal level 1 characters under the rules engine, and the
// printed packet must show the same numbers as /data. A rule change that moves a number fails here until the packet
// follows it.
import { describe, expect, it } from 'vitest'
import { parseSheet } from '../../../api/src/sheet.ts'
import adventure from '../../../data/adventures/pocketwarden.json'
import character from '../../../data/character.json'
import core from '../../../data/core.json'
import creation from '../../../data/creation.json'
import callings from '../../../data/gamesets/emberreach/callings.json'
import sparks from '../../../data/gamesets/emberreach/sparks.json'
import tokens from '../../../data/gamesets/emberreach/tokens.json'
import pregens from '../../../data/pregens.json'
import cheatSheet from '../../../playtest/v0.32/gm-cheat-sheet.md?raw'
import charactersPage from '../../../playtest/v0.32/heroes.md?raw'
import quickstart from '../../../playtest/v0.32/quickstart.md?raw'
import packetAdventure from '../../../playtest/v0.32/pocketwarden.md?raw'
import {
  allowances, attributePoints, attributeValue, backgroundInfo, callingInfo, derive, mineralList, skillBudget, spellList,
} from './fixtures/emberreach.ts'
import { premadeOf } from './premade.ts'
import { derive as deriveSheet, signed } from './sheet.ts'

const characters = pregens.heroes.map(h => ({ raw: h, sheet: parseSheet(h) }))

/** Text with its line breaks, bold and italics flattened, compared without case. */
const flat = (text: string) => text.replace(/[*_]/g, '').replace(/\s+/g, ' ').toLowerCase()

/** One character's page in heroes.md: from its heading to the next one. */
function page(name: string, calling: string) {
  const start = charactersPage.indexOf(`## ${name} — ${calling}\n`)
  expect(start, `heroes.md has a page for ${name}`).toBeGreaterThanOrEqual(0)
  const end = charactersPage.indexOf('\n## ', start + 1)
  return charactersPage.slice(start, end < 0 ? undefined : end)
}

describe('the pre-made characters (data/pregens.json)', () => {
  it('has one character for each Calling', () => {
    expect(characters.map(h => h.sheet.calling).sort()).toEqual(Object.keys(callings.callings).sort())
  })

  it('matches the rules version', () => {
    expect(pregens.version).toBe(core.version)
  })

  describe.each(characters)('$sheet.name', ({ raw, sheet }) => {
    const calling = callingInfo(sheet.calling)!

    it('is a level 1 character the API accepts as it is', () => {
      expect(sheet.level).toBe(1)
      expect(sheet.attributes).toEqual(raw.attributes)
      expect(sheet.skills).toEqual(raw.skills)
      expect(sheet.talents).toEqual(raw.talents)
    })

    it('spends exactly the starting points, within the limits, plus its Ancestry bonus', () => {
      const points = attributePoints(sheet)
      expect(points.left).toBe(0)
      expect(points.complete).toBe(true)
      expect(points.tooHigh).toBe(false)
    })

    it('spends every skill rank, and keeps its Calling and Background ranks', () => {
      expect(skillBudget(sheet).left).toBe(0)
      for (const [skill, rank] of Object.entries(calling.skills)) expect(sheet.skills[skill]).toBeGreaterThanOrEqual(rank)
      for (const skill of backgroundInfo(sheet.background)!.skills) expect(sheet.skills[skill]).toBeGreaterThanOrEqual(1)
      for (const rank of Object.values(sheet.skills as Record<string, number>)) expect(rank).toBeLessThanOrEqual(character.skillRank.max)
    })

    it('has as many talents, spells and minerals as it should, all from its Calling', () => {
      const allowed = allowances(sheet)
      expect(sheet.talents).toHaveLength(allowed.talents)
      expect(sheet.spells).toHaveLength(allowed.spells)
      expect(sheet.minerals).toHaveLength(allowed.minerals)
      expect(new Set(sheet.talents).size).toBe(sheet.talents.length)
      for (const talent of sheet.talents) expect(calling.talents.map(t => t.name)).toContain(talent)
      for (const spell of sheet.spells) expect(spellList(sheet.calling)).toContainEqual(spell)
      for (const always of calling.casting?.always ?? []) expect(sheet.spells.map((s: { name: string }) => s.name)).toContain(always)
      for (const mineral of sheet.minerals) expect(mineralList(sheet.calling).map(m => m.name)).toContain(mineral)
      expect(sheet.signature).toBe(calling.signature)
    })

    it('starts at full Grit and Ember', () => {
      const d = derive(sheet)
      expect(sheet.grit).toBe(d.maxGrit)
      expect(sheet.ember).toBe(d.maxEmber)
    })

    it('carries its Calling kit and Background contact', () => {
      expect(sheet.armor).toBe(calling.armor)
      expect(sheet.shield).toBe(calling.shield)
      expect(sheet.silver).toBe(creation.startingSilver)
      expect(sheet.supplyDie).toBe(character.supplyDice[0])
      expect(sheet.contacts).toContain(backgroundInfo(sheet.background)!.contact)
    })

    it('adds the right Attribute and skill to each attack', () => {
      for (const attack of sheet.attacks) {
        const spell = sheet.spells.find((s: { name: string }) => s.name === attack.name)
        if (spell) {
          const cast = attributeValue(sheet, calling.casting!.attribute) + (sheet.skills.Spellcraft ?? 0)
          expect(attack.toHit, attack.name).toBe(signed(cast))
          continue
        }
        const skill = attack.properties.includes('Range') ? 'Ranged' : 'Melee'
        const options = ['Might', 'Grace'].map(a => attributeValue(sheet, a))
          .filter(value => signed(value + (sheet.skills[skill] ?? 0)) === attack.toHit)
        expect(options, `${attack.name} to hit ${attack.toHit}`).not.toHaveLength(0)
        expect(options.some(value => attack.damage.includes(`+ ${value}`)), `${attack.name} damage ${attack.damage}`).toBe(true)
      }
    })

    it('is printed in heroes.md with the same numbers', () => {
      const text = page(sheet.name, sheet.calling)
      const d = derive(sheet)
      const attributes = core.attributes.map(a => signed(attributeValue(sheet, a))).join(' | ')
      expect(text).toContain(`| ${attributes} |`)
      expect(text).toContain(`| ${d.maxGrit} | ${d.maxEmber} | ${signed(d.dodge)} | ${signed(d.will)} | ${d.speed} | ${d.woundSlots} |`)
      expect(text).toContain(`*${sheet.ancestry} `)
      expect(text).toContain(`${sheet.background} · level ${sheet.level}`)
      expect(text).toContain(`**Oath:** ${sheet.oath}`)
      expect(text).toContain(`**Skills:** ${Object.entries(raw.skills).map(([k, v]) => `${k} ${v}`).join(', ')}\n`)
      for (const a of sheet.attacks) expect(text).toContain(`| ${a.name} | ${a.toHit} | ${a.damage} |`)
      expect(text).toContain(`**Signature: ${calling.signature}`)
      for (const talent of sheet.talents) expect(text).toContain(`**${talent}`)
      for (const s of sheet.spells) expect(text).toContain(`| ${s.name} | ${s.ember} | ${s.target} | ${s.effect} |`)
      for (const m of sheet.minerals) {
        const mineral = mineralList(sheet.calling).find(x => x.name === m)!
        expect(text).toContain(`| ${m} | ${mineral.vein} | ${mineral.temper} |`)
      }
    })
  })
})

describe('the pre-made characters the app offers (VTTER-227)', () => {
  const premade = premadeOf('emberreach')

  it('are the packet\'s, in order', () => {
    expect(premade.map(p => p.sheet.name)).toEqual(characters.map(c => c.sheet.name))
  })

  it.each(premade.map((p, n) => ({ p, name: p.sheet.name, own: characters[n].sheet })))('$name has the packet\'s sheet, pitch and Spark', ({ p, own }) => {
    const text = flat(page(own.name, own.calling))
    expect(p.sheet).toEqual({ ...own, spark: p.sheet.spark })
    expect(text).toContain(flat(p.pitch))
    // The page prints the Spark's name, type, Attribute and Spark Test, and its Trick, from the same rows as the sheet.
    const spark = sparks.sparks.find(s => s.name === p.sheet.spark)!
    expect(p.tag).toBe(`Spark: ${spark.name}`)
    expect(p.sheet.sparkStage).toBe('kindled')
    expect(text).toContain(`### ${flat(p.tag!)}`)
    expect(text).toContain(flat(`${spark.type} · Attribute: ${spark.attribute} · Spark Test ${signed(deriveSheet(p.sheet).derived.sparkTest!)}`))
    const printed = /- trick: (.+?)\. - later:/.exec(text)?.[1]
    if (printed) expect(flat(spark.tricks[0]!.text).startsWith(printed)).toBe(true)
    else for (const trick of spark.tricks) expect(text).toContain(flat(trick.text))
  })
})

describe('the printed packet', () => {
  it('prints every foe with the adventure\'s numbers', () => {
    for (const foe of adventure.enemies) {
      // Each foe has a "### Name" heading, then a table: Defense | Grit | Attack DC | Damage | (Will DC |) Moves.
      const at = packetAdventure.indexOf(`### ${foe.name}\n`)
      expect(at, `pocketwarden.md has a stat block for ${foe.name}`).toBeGreaterThanOrEqual(0)
      const [head, , row] = packetAdventure.slice(at).split('\n').filter(l => l.startsWith('|'))
        .map(l => l.split('|').slice(1, -1).map(c => c.trim()))
      const cell = (name: string) => row[head.indexOf(name)]
      expect([cell('Defense'), cell('Grit').replace(' each', ''), cell('Attack DC')].map(Number), foe.name)
        .toEqual([foe.defense, foe.grit, foe.attackDc])
      expect(cell('Damage')).toContain(foe.damage.split(' ')[0])
      expect(cell('Moves')).toBe(foe.moves)
      if (foe.willDc !== null) expect(cell('Will DC')).toBe(String(foe.willDc))
      for (const trait of foe.traits) expect(flat(packetAdventure)).toContain(flat(trait))
    }
  })

  it('prints the Difficulties from data/core.json and the chip numbers from the GameSet', () => {
    for (const { name, dc } of core.difficulties) expect(quickstart).toContain(`| ${name} | ${dc} |`)
    expect(cheatSheet).toContain(`| ${core.difficulties.map(d => d.dc).join(' | ')} |`)
    expect(quickstart).toContain(`draw **${tokens.sessionDraw} chips** from the bag, stopping at ${tokens.cap.base + tokens.cap.perLevel}.`)
    // A line of the spend table for each thing a chip of that colour buys.
    const bought = quickstart.split('| Chip | What you get |')[1]!.split('**Gamble it:**')[0]!
    for (const { id, label } of tokens.colours) {
      expect(bought.split(`| ${label} |`).length - 1, label).toBe(tokens.spend.items.filter(i => i.colour === id).length)
    }
  })

  it('names one character for each Calling in heroes.md', () => {
    const headings = [...charactersPage.matchAll(/^## .+ — (\w+)$/gm)].map(m => m[1])
    expect(headings.sort()).toEqual(Object.keys(callings.callings).sort())
  })
})
