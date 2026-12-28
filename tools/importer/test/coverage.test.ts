import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  checkCoverage, coverageCounts, coverageReport, namesRead, type CoverageFile, type Item,
} from '../src/rules/coverage.ts'
import { parseFormula } from '../src/rules/formula.ts'

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const read = (path: string) => readFileSync(here(path), 'utf8')
const json = <T = any>(path: string) => JSON.parse(read(path)) as T

const item = (over: Partial<Item> = {}): Item => ({
  id: 'heal', source: 'rules §1', title: 'Heal', status: 'rated', coverage: 'full', gaps: [],
  rule: { effects: { heal: [{ do: 'add', property: 'grit', value: 1 }] } }, ...over,
})
const spells = (...items: Item[]): CoverageFile => ({ area: 'spells', items })
const problems = (...files: CoverageFile[]) => checkCoverage(files).join('\n')

describe('coverage checks', () => {
  it('accepts a rule another file defines', () => {
    const user = item({ id: 'drink', rule: { uses: ['heal'], effects: { drink: [{ do: 'apply', effect: 'heal' }] } } })
    expect(problems(spells(item()), { area: 'gear', items: [user] })).toBe('')
  })

  it('refuses a use of something no rule defines', () => {
    const user = item({ rule: { uses: ['ghost'], effects: { drink: [{ do: 'apply', effect: 'ghost' }] } } })
    expect(problems(spells(user))).toContain('uses "ghost", which no rule defines')
  })

  it('refuses a name defined twice and an id used twice', () => {
    const found = problems(spells(item(), item()))
    expect(found).toContain('"heal" is defined twice')
    expect(found).toContain('id used twice')
  })

  it.each([
    [{ coverage: 'full', gaps: ['spatial'] }, 'a full rule has no gaps'],
    [{ coverage: 'partial', gaps: ['spatial'] }, 'say what is missing'],
    [{ coverage: 'manual', gaps: ['spatial'], note: 'x' }, 'must be null'],
    [{ rule: null }, 'needs its rule'],
    [{ status: 'needs-rule' }, 'only a rated item has coverage'],
    [{ status: 'later' }, 'unknown status'],
    [{ source: '' }, 'needs a source'],
    [{ rule: { effects: { heal: [{ do: 'fly' }] } } }, 'unknown action'],
  ])('refuses %o', (over, message) => {
    expect(problems(spells(item(over as Partial<Item>)))).toContain(message)
  })

  const sheet = (formulas: Record<string, string>, extra: Partial<CoverageFile> = {}): CoverageFile => ({
    area: 'character',
    properties: { might: { type: 'number', from: 'creation' }, calling: { type: 'text', from: 'creation' } },
    items: [item({ rule: { tables: { callings: { rows: { a: { grit: 1 } } } }, formulas } })],
    ...extra,
  })

  it('reads a character whose formulas read only what it declares', () => {
    const file = sheet({ 'max-grit': "lookup(callings, calling, 'grit') + might" },
      { sheet: [{ labels: ['Max Grit'], how: 'computed', reads: ['max-grit'] }] })
    expect(problems(file)).toBe('')
  })

  it.each([
    [{ dodge: 'grace + 1' }, 'nothing declares "grace"'],
    [{ dodge: "lookup(armors, calling, 'dodge')", other: '1' }, 'no table'],
    [{ grit: "lookup(callings, calling, 'ember')" }, 'row a has no "ember"'],
    [{ a: 'b + 1', b: 'a + 1' }, 'reads itself'],
    [{ might: '1' }, 'is also a Property'],
  ])('refuses the formulas %o', (formulas, message) => {
    expect(problems(sheet(formulas as unknown as Record<string, string>))).toContain(message)
  })

  it('refuses a sheet line that reads nothing declared, or is blocked without a reason', () => {
    const found = problems(sheet({ x: '1' }, { sheet: [
      { labels: ['Damage'], how: 'blocked', reads: ['die'] },
      { labels: ['Notes'], how: 'entered', reads: [] },
    ] }))
    expect(found).toContain('say what blocks it')
    expect(found).toContain('nothing declares "die"')
    expect(found).toContain('reads nothing')
  })

  it('tells the tables a formula reads from the values it reads', () => {
    expect(namesRead(parseFormula("count(talents, 'name', x) + lookup(callings, calling, 'grit')")))
      .toEqual({ values: ['x', 'calling'], tables: ['talents', 'callings'] })
  })

  it('counts and reports an area', () => {
    const file = spells(item(), item({ id: 'b', status: 'needs-rule', coverage: undefined, gaps: undefined, rule: null }))
    expect(coverageCounts(file)).toEqual({ full: 1, partial: 0, manual: 0, needsRule: 1, noMechanic: 0, drafted: 0 })
    expect(coverageReport([file])).toContain('| spells | 2 | 1 | 0 | 0 | 1 | 0 |')
  })
})

// The committed Emberreach tables must pass, be complete, and agree with /data.
describe('Emberreach coverage', () => {
  const folder = '../coverage/emberreach/'
  const files = readdirSync(here(folder)).map((f) => json<CoverageFile>(join(folder, f)))
  const area = (name: string) => files.find((f) => f.area === name)!
  const ids = (name: string) => area(name).items.map((i) => i.id)
  const merged = (key: string): Record<string, any> =>
    Object.assign({}, ...files.flatMap((f) => f.items).map((i) => (i.rule?.[key] ?? {}) as object))
  const tables = merged('tables')
  const formulas = merged('formulas')
  const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-')

  const creation = json('../../../data/creation.json')
  const callings = json('../../../data/gamesets/emberreach/callings.json')
  const character = json('../../../data/character.json')
  const equipment = json('../../../data/gamesets/emberreach/equipment.json')
  const core = json('../../../data/core.json')
  const gameSet = json('../../../data/gamesets/emberreach/map.json')

  it('has no problems', () => {
    expect(checkCoverage(files)).toEqual([])
  })

  it('has a line for every field on the character sheet', () => {
    const lines = read('../../../sheets/character-sheet.md').split(/\r?\n/)
    const headers = lines.flatMap((line, i) =>
      line.startsWith('|') && /^\|(?=.*---)[:\-| ]+\|$/.test(lines[i + 1] ?? '') ? line.split('|') : [])
    const bold = lines.flatMap((line) => [...line.matchAll(/\*\*([^*]+?):?\*\*/g)].map((m) => m[1]!))
    const wanted = [...headers, ...bold].map((s) => s.replace(/\*|:$/g, '').trim()).filter(Boolean)
    const covered = area('character').sheet!.flatMap((line) => line.labels)
    // "Skill" and "Rank" head the skill table; each skill has its own label.
    expect(wanted.filter((label) => !covered.includes(label) && !['Skill', 'Rank'].includes(label))).toEqual([])
    for (const skill of [...character.skills, ...character.weaponSkills]) expect(covered).toContain(skill)
  })

  it('takes the creation tables from /data', () => {
    for (const [name, calling] of Object.entries<any>(callings.callings)) {
      expect(tables.callings.rows[name]).toMatchObject({
        'grit-base': calling.grit.base, 'grit-per-level': calling.grit.perLevel,
        'ember-base': calling.ember.base, 'ember-attribute': calling.ember.attribute, armor: calling.armor,
      })
      for (const talent of calling.talents) expect(tables['talent-list'].rows[talent.name].calling).toBe(name)
    }
    for (const [name, ancestry] of Object.entries<any>(creation.ancestries)) {
      const allowed: string[] = ancestry.bonus.any ? core.attributes : ancestry.bonus.attributes
      for (const attribute of core.attributes) {
        expect(tables.ancestries.rows[name][attribute]).toBe(allowed.includes(attribute) ? 1 : 0)
      }
      expect(tables.ancestries.rows[name]['extra-wound-slots']).toBe(ancestry.extraWoundSlots ?? 0)
    }
    for (const armor of equipment.armor) expect(tables.armors.rows[armor.id]).toEqual({ dodge: armor.dodge })
    expect(Object.keys(tables.weapons.rows)).toEqual(equipment.weapons.map((w: any) => w.id))
    for (const w of equipment.weapons) {
      expect(tables.weapons.rows[w.id]).toEqual({
        die: w.die, ...(w.twoHandedDie && { 'two-handed-die': w.twoHandedDie }), might: w.might, grace: w.grace, skill: w.skill,
        notes: expect.any(String),
      })
    }
    expect(Object.keys(tables['mineral-list'].rows)).toHaveLength(creation.minerals.common.length + creation.minerals.deep.length)
  })

  it('uses the numbers of /data in the derived formulas', () => {
    expect(formulas['wound-slots']).toContain(`${character.woundSlots.base} +`)
    expect(formulas.dodge).toContain(`if(shield, ${character.shieldDodge}, 0)`)
    expect(formulas.speed).toBe(String(creation.speed))
    expect(formulas['skill-cap']).toBe(`if(level >= 7, ${character.skillRank.maxAtLevel7}, ${character.skillRank.max})`)
    expect(formulas['attribute-cap']).toContain(`${creation.ancestryCapAtLevel1}, ${character.attributeRange.max}`)
  })

  it('has every spell, with the numbers of /data, and every Backlash result', () => {
    const all = Object.values<any>(creation.spellLists).flat()
    expect(Object.keys(tables.spells.rows).sort()).toEqual(all.map((s) => s.name).sort())
    for (const spell of all) {
      expect(ids('spells')).toContain(slug(spell.name))
      expect(tables.spells.rows[spell.name]).toMatchObject({ ember: spell.ember, target: spell.target, effect: spell.effect })
      const rule = area('spells').items.find((i) => i.id === slug(spell.name))!.rule
      if (!rule) continue
      const text = JSON.stringify(rule)
      if (spell.ember) expect(text).toContain(`"effect":"pay-ember","amount":${spell.ember}`)
      const dice = spell.effect.match(/\d+d\d+/)?.[0]
      if (dice) expect(text).toContain(`"dice":"${dice}"`)
    }
    const results = Object.values(tables['backlash-table'].rows) as string[]
    expect(results).toHaveLength(6)
    for (const result of results) expect(ids('spells')).toContain(`backlash-${result}`)
  })

  it('has every map property, material rule and trap', () => {
    for (const property of gameSet.properties) expect(ids('terrain')).toContain(property.name)
    for (const [id, gives] of Object.entries<any>(gameSet.materials)) {
      expect(tables[`material-${id}`].rows[id]).toEqual({ ...gives.all, ...gives.ground })
    }
    expect(tables.movement.rows.difficult).toEqual({ cost: core.movement.difficultCost, cap: core.movement.difficultCap })
    const traps = gameSet.types.filter((type: any) => type.props?.hazard)
    expect(traps.length).toBeGreaterThan(0)
    for (const trap of traps) {
      const rule = JSON.stringify(area('terrain').items.find((i) => i.id === `trap-${trap.id}`)!.rule)
      expect(rule).toContain(`"dice":"${trap.props.hazard.damage}"`)
      expect(rule).toContain(`s < ${trap.props.hazard.dodge}`)
      expect(rule).toContain(`"every":"${trap.props.hazard.every}"`)
    }
    for (const type of gameSet.types.filter((t: any) => t.props)) expect(tables['type-defaults'].rows[type.id]).toEqual(type.props)
  })
})
