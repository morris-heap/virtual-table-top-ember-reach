// VTTER-186: a character's Spark. Every number and text comes from the GameSet (sparks.json), which must say what the
// Spark Catalogue does.
import { describe, expect, it } from 'vitest'
import { parseSheet } from '../../../api/src/sheet.ts'
import data from '../../../data/gamesets/emberreach/sparks.json'
import catalogue from '../../../rules/sparks.md?raw'
import coreRules from '../../../rules/core-rules.md?raw'
import { creationSteps, derive, pickEntries, scopeOf, withRoll } from './sheet.ts'
import { sheetRules } from './sheetScreen.ts'
import { say } from './sheetText.ts'

const flat = (text: string) => text.replace(/[*]/g, '').replace(/\s+/g, ' ').trim()
/** The catalogue still says hero where the app says character (VTTER-254). */
const plain = (text: string) => flat(text).replace(/\bhero\b/g, 'character').toLowerCase()
const entry = (name: string) => catalogue.split(`\n## ${name}\n`)[1]!.split('\n## ')[0]!
/** The dice in the order they are rolled, each as [what it shows, its sides]. */
const faces = (...rolls: [number, number][]) => () => {
  const [face, sides] = rolls.shift()!
  return (face - 0.5) / sides
}
const character = (more: object = {}) => parseSheet({ name: 'Wren', ...more })

describe('the Sparks in the GameSet', () => {
  it('are every Spark in the catalogue', () => {
    const written = [...catalogue.matchAll(/^## (.+)\n\n\*\w+ · Attribute: /gm)].map(m => m[1])
    expect(data.sparks.map(s => s.name).sort()).toEqual(written.sort())
  })

  it.each(data.sparks)('has $name as the catalogue writes it', spark => {
    const text = plain(entry(spark.name))
    expect(entry(spark.name)).toContain(`*${spark.type} · Attribute: ${spark.attribute}*`)
    expect(text).toContain(plain(spark.about))
    for (const e of [...spark.tricks, ...spark.techniques] as { name: string; cost: string; text: string }[]) {
      expect(text).toContain(plain(`${e.name} (${e.cost.replace(' · ', ', ')}): ${e.text}`))
    }
    expect(text).toContain(plain(`Ignited Feat: ${spark.feat.name}`))
    for (const e of spark.feat.options) expect(text).toContain(plain(`${e.name}: ${e.text}`))
    expect(text).toContain(plain(`Cost: ${spark.cost.name} ${spark.cost.text}`))
    expect(text).toContain(plain(`Counter: ${spark.counter.name} ${spark.counter.text}`))
    // Nothing left out: as many Tricks and Techniques as the catalogue lists.
    const listed = (part: string) => entry(spark.name).split(`### ${part}`)[1]!.split('\n### ')[0]!.match(/^- /gm)!.length
    expect([spark.tricks.length, spark.techniques.length, spark.feat.options.length]).toEqual([listed('Kindled'), listed('Burning'), listed('Ignited Feat')])
  })

  it('have the stages, Proficiency and roll of the core rules', () => {
    expect(coreRules).toContain(`(${data.stages.map(s => `${s.name} +${s.test}`).join(', ')})`)
    for (const s of data.stages.slice(1)) expect(coreRules).toContain(`| **${s.name}** | Level ${s.level}+`)
    expect(coreRules).toMatch(new RegExp(`\\| ${data.proficiency.level} \\| \\+${data.proficiency.bonus} to all attack, spell and Spark Tests`))
    const bands = data.roll.bands.map((b, i) => `${(data.roll.bands[i - 1]?.to ?? 0) + 1}–${b.to} ${b.value}`)
    expect(flat(coreRules)).toContain(`Roll a d${data.roll.die} for the type (${bands.join(', ')})`)
  })
})

describe('a character’s Spark', () => {
  const numbers = { might: 3, grace: 2, wits: 1, lore: 0, spirit: -1, presence: 2 }

  it.each(data.sparks.flatMap(s => data.stages.map(stage => ({ s, stage }))))('$s.name at $stage.name adds its Attribute and its stage', ({ s, stage }) => {
    const attribute = numbers[s.attribute.toLowerCase() as keyof typeof numbers]
    const at = (level: number) => derive(character({ level, spark: s.name, sparkStage: stage.id, attributes: numbers })).derived.sparkTest
    expect(at(data.proficiency.level - 1)).toBe(attribute + stage.test)
    expect(at(data.proficiency.level)).toBe(attribute + stage.test + data.proficiency.bonus)
  })

  it('starts at the first stage with none picked, so an older sheet still opens', () => {
    const old = character()
    expect([old.spark, old.sparkStage]).toEqual(['', data.stages[0]!.id])
    expect(derive(old).derived.sparkTest).toBeNull()
    expect(pickEntries(old, 'spark', 'tricks')).toEqual([])
  })

  it('may be the player’s own', () => {
    const own = character({ spark: 'Moth Choir' })
    expect(own.spark).toBe('Moth Choir')
    expect(derive(own).derived.sparkTest).toBeNull()
    expect(pickEntries(own, 'spark', 'cost')).toEqual([])
  })

  it('is the last step of creation', () => {
    const step = (sheet: ReturnType<typeof character>) => creationSteps(sheet).at(-1)
    expect(step(character())).toMatchObject({ id: 'spark', done: false })
    expect(step(character({ spark: 'Idle' }))).toMatchObject({ summary: 'Idle', done: true })
  })

  it.each(data.roll.bands)('rolls one of the $value Sparks', ({ to, value }) => {
    const kind = data.sparks.filter(s => s.type === value)
    kind.forEach((spark, i) => {
      const { sheet, picked } = withRoll(character(), 'rollSpark', sheetRules(), faces([to, data.roll.die], [i + 1, kind.length]))
      expect(sheet).toMatchObject({ spark: spark.name, sparkStage: data.stages[0]!.id })
      expect(picked).toEqual({ die: to, value, name: spark.name })
    })
  })

  it('warns about a stage above the level, and still saves it', () => {
    const early = character({ level: 1, spark: 'Null', sparkStage: 'ignited' })
    expect(early.sparkStage).toBe('ignited')
    const panel = sheetRules().edit.columns.flat().find(p => p.id === 'spark' || p.label === 'Spark')!
    const warnings = (sheet: typeof early) => {
      const scope = scopeOf(sheet)
      return panel.blocks.flatMap(b => (b.type === 'hint' && b.left && scope.value('level')! < scope.value('sparkStage.level')! ? [say(b.text, scope)] : []))
    }
    expect(warnings(early)[0]).toContain('Ignited needs level 8')
    expect(warnings(character({ level: 8, spark: 'Null', sparkStage: 'ignited' }))).toEqual([])
  })
})
