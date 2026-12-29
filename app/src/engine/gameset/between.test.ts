// What a character does between fights (VTTER-232): Emberreach's rests and Supply roll run by the table engine on a playtest
// character alone. The expected numbers are worked out from the sheet and the GameSet.
import { describe, expect, it } from 'vitest'
import { liveShapes } from '../../../../api/src/fight.ts'
import { parseSheet } from '../../../../api/src/sheet.ts'
import { sheetMaxima } from '../../../../api/src/sheet-maxima.ts'
import adventure from '../../../../data/gamesets/emberreach/adventure.json'
import fights from '../../../../data/gamesets/fights.json'
import pregens from '../../../../data/pregens.json'
import { actAlone, type AloneCharacter, type AloneOutcome, canAlone, waysAlone, whyAlone } from './between.ts'
import { loadFightRules, type LiveValue } from './fight.ts'
import { RuleError } from './run.ts'

const rules = loadFightRules(fights.gameSets.emberreach)
const shapes = liveShapes('emberreach')
const rest = (id: string) => adventure.rests.find((r) => r.id === id)! as unknown as { action: string; answers: Record<string, string> }
const supply = adventure.rolls[0]!.action
const none = () => { throw new Error('nothing should roll') }

const maximaFor = (name: string) => sheetMaxima(parseSheet(pregens.heroes.find((h) => h.name === name)))
function someone(live: Record<string, LiveValue> = {}, name = 'Bram Ashguard'): AloneCharacter {
  const sheet = parseSheet(pregens.heroes.find((h) => h.name === name)) as unknown as Record<string, unknown>
  return {
    sheet, maxima: maximaFor(name),
    live: { grit: 1, ember: 0, wounds: [], deathFails: 0, down: false, stable: false, supplyDie: 'd8', chips: { white: 3, red: 1, blue: 0, mythic: 0 }, conditions: [], oathSpent: false, oathbreaks: 0, leftPlay: null, ...live },
  }
}
const max = maximaFor('Bram Ashguard') as Record<string, number>
const live = (out: AloneOutcome) => { if ('ask' in out) throw new Error(`Asked ${out.ask.as}`); return out.live }

describe('a short rest', () => {
  it('gives half of each back, rounded up', () => {
    const after = live(actAlone(rules, someone(), rest('short'), shapes, none))
    expect(after.grit).toBe(Math.min(max.grit!, 1 + Math.ceil(max.grit! / 2)))
    expect(after.ember ?? 0).toBe(Math.ceil((max.ember ?? 0) / 2))
  })
  it('never goes past the maximum', () => {
    expect(live(actAlone(rules, someone({ grit: max.grit! - 1 }), rest('short'), shapes, none)).grit).toBe(max.grit)
  })
  it('isn\'t for someone who is Down', () => {
    expect(canAlone(rules, someone({ grit: 0, down: true }), 'short-rest')).toBe(false)
    expect(canAlone(rules, someone(), 'short-rest')).toBe(true)
  })
  it('leaves what it doesn\'t touch alone', () => {
    const after = live(actAlone(rules, someone(), rest('short'), shapes, none))
    for (const kept of ['chips', 'wounds', 'supplyDie']) if (kept in after) expect(after[kept]).toEqual(someone().live[kept])
  })
})

describe('a long rest', () => {
  it('asks which Wound heals only where there is a choice, and goes on from the answer', () => {
    const c = someone({ wounds: ['Might', 'Wits'] })
    const asked = actAlone(rules, c, rest('long-outdoors'), shapes, none)
    if (!('ask' in asked)) throw new Error('should ask')
    expect(asked.ask).toMatchObject({ kind: 'option', as: 'which' })
    const after = live(actAlone(rules, c, rest('long-outdoors'), shapes, none, { ...asked.so, answers: [...asked.so.answers, 'might'] }))
    expect(after).toMatchObject({ grit: max.grit, wounds: ['Wits'] })
    expect(live(actAlone(rules, someone(), rest('long-outdoors'), shapes, none)).grit).toBe(max.grit)
  })
  it('refuses an answer that was never on offer', () => {
    const c = someone({ wounds: ['Might', 'Wits'] })
    const asked = actAlone(rules, c, rest('long-outdoors'), shapes, none)
    if (!('ask' in asked)) throw new Error('should ask')
    expect(() => actAlone(rules, c, rest('long-outdoors'), shapes, none, { ...asked.so, answers: [...asked.so.answers, 'luck'] })).toThrow(RuleError)
  })
})

describe('a Supply roll', () => {
  const dice = ['d8', 'd6', 'd4', 'out']
  const roll = (die: string, face: number) => actAlone(rules, someone({ supplyDie: die }), { action: supply }, shapes, () => (face - 0.5) / Number(die.slice(1)))
  it.each([[1, true], [2, true], [3, false]])('on a %i steps down: %s', (face, steps) => {
    for (const [i, die] of dice.slice(0, -1).entries()) expect(live(roll(die, face)).supplyDie ?? die).toBe(steps ? dice[i + 1] : die)
  })
  it('can\'t be made with none left', () => {
    expect(canAlone(rules, someone({ supplyDie: 'out' }), supply)).toBe(false)
  })
})

describe('what the tokens buy between fights (VTTER-374)', () => {
  const heal = 'heal-wound'
  const chips = (white: number) => ({ white, red: 0, blue: 0, mythic: 0 })

  it('says why something can\'t be done, in the GameSet\'s words, and nothing of what can', () => {
    expect(whyAlone(rules, someone({ wounds: ['Might'], chips: chips(1) }), [heal])).toEqual({})
    expect(whyAlone(rules, someone({ chips: chips(1) }), [heal])).toEqual({ [heal]: 'You have no Wounds' })
    expect(whyAlone(rules, someone({ wounds: ['Might'], chips: chips(0) }), [heal])).toEqual({ [heal]: 'You have no chips' })
  })

  it('finds each way it can end, once', () => {
    const ways = (wounds: string[]) => waysAlone(rules, someone({ wounds, chips: chips(1) }), heal, shapes)
    expect(ways(['Might'])).toHaveLength(1)
    expect(ways(['Might', 'Might'])).toHaveLength(1)
    expect(ways(['Might', 'Lore', 'Might'])).toEqual([['might'], ['lore']])
  })
})
