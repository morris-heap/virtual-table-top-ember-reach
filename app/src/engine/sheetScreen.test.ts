// A GameSet brings its own sheet screen (VTTER-255): its guide, buttons, layout and help. What a made-up one says must
// work with no code change, and a file shared code can't draw must throw when it loads.
import { describe, expect, it } from 'vitest'
import { readSheetDefinition, registerSheetDefinition } from '../../../api/src/sheet-definition.ts'
import { parseSheet } from '../../../api/src/sheet.ts'
import shipped from '../../../data/gamesets/shipped.json'
import { OTHER, keptScreen, keptSheet, otherScreen, otherSheet } from './fixtures/otherGame.ts'
import { helpFor } from './help.ts'
import {
  allowed, canAct, canLowerRank, canRaise, canRaiseRank, creationSteps, derive, entryFor, isGuided, marksOf, pointBuy, rankBudget, ranksLocked, withAction, withBonus,
  withItem, withPick, withRoll, pickEntries,
} from './sheet.ts'
import { findSheetRules, readSheetRules, sheetRules } from './sheetScreen.ts'
import { readText, say, sayRow, type Scope } from './sheetText.ts'

const read = (sheet: object = {}, screen: object = {}) => {
  const file = otherSheet(sheet)
  return readSheetRules(readSheetDefinition(OTHER, file), file, otherScreen(screen))
}
const rules = read()
const parse = (body: object = {}) => {
  const undo = registerSheetDefinition(rules.def)
  try { return parseSheet({ name: 'Kite', ...body }, OTHER) } finally { undo() }
}

describe('a made-up GameSet’s guided creation', () => {
  it('is guided at its own lowest level', () => {
    expect(isGuided(parse(), rules)).toBe(true)
    expect(isGuided(parse({ level: 1 }), rules)).toBe(false)
  })

  it('buys its own numbers with its own points and bonus', () => {
    const scout = withPick(parse(), 'frame', 'Scout', rules)
    // Aim is the Scout's only best stat, so its bonus of 2 goes straight on and costs none of the 4 points.
    expect(scout).toMatchObject({ favoured: 'Aim', stats: { aim: 2, drive: 0, nerve: 0 } })
    expect(pointBuy(scout, rules)).toMatchObject({ left: 4, bonus: 'Aim', complete: false })
    expect(canRaise({ ...scout, stats: { aim: 4, drive: 1, nerve: 0 } }, 'Drive', rules)).toBe(false) // one may reach 2
    const hauler = withPick(scout, 'frame', 'Hauler', rules)
    expect(hauler).toMatchObject({ favoured: '', stats: { aim: 0, drive: 0, nerve: 0 } })
    expect(withBonus(hauler, 'Nerve', rules)).toMatchObject({ favoured: 'Nerve', stats: { nerve: 2 } })
  })

  it('gives ranks with a pick, swaps them for the next one, and needs no other field first', () => {
    const scout = withPick(parse(), 'frame', 'Scout', rules)
    expect(scout.training).toEqual({ Gunnery: 1 })
    expect(rankBudget(scout, rules)).toEqual({ used: 1, total: 1 + 2, left: 2 })
    expect(ranksLocked(scout, rules)).toBe(false)
    expect(canLowerRank(scout, 'Gunnery', rules)).toBe(false)
    expect(canRaiseRank({ ...scout, training: { Gunnery: 2 } }, 'Gunnery', rules)).toBe(false) // level 0 allows 2
    expect(withPick({ ...scout, training: { Gunnery: 2 } }, 'frame', 'Hauler', rules).training).toEqual({ Gunnery: 1, Salvage: 2 })
  })

  it('replaces the text a pick wrote, and never the player’s own', () => {
    const scout = withPick(parse(), 'frame', 'Scout', rules)
    expect(scout.motto).toBe('Look first!')
    expect(withPick(scout, 'frame', 'Hauler', rules).motto).toBe('Haul it home!')
    expect(withPick(scout, 'frame', 'My own', rules).motto).toBe('')
    expect(withPick({ ...scout, motto: 'Mine' }, 'frame', 'Hauler', rules).motto).toBe('Mine')
  })

  it('drops only what the old pick alone offered, and adds what the new one always has', () => {
    const scout = { ...withPick(parse(), 'frame', 'Scout', rules), mods: ['Cloak', 'My own'], cargo: [{ name: 'Rations', tons: 1 }, { name: 'Cat', tons: 0 }] }
    const hauler = withPick(scout, 'frame', 'Hauler', rules)
    expect(hauler.mods).toEqual(['My own'])
    expect(hauler.cargo).toEqual([{ name: 'Rations', tons: 1 }, { name: 'Cat', tons: 0 }, { name: 'Crate', tons: 5 }])
    expect(allowed(hauler, 'mods', rules)).toBe(1)
  })

  it('ticks an offered item on and off, storing only the field’s columns', () => {
    expect(entryFor('cargo', { name: 'Crate', tons: 5, secret: 'x' }, rules)).toEqual({ name: 'Crate', tons: 5 })
    const on = withItem(parse(), 'mods', { name: 'Lens' }, true, rules)
    expect(on.mods).toEqual(['Lens'])
    expect(withItem(on, 'mods', { name: 'Lens' }, false, rules).mods).toEqual([])
  })

  it('fills fields in from its own buttons, once they have what they need', () => {
    expect(canAct(parse(), 'patch', rules)).toBe(false)
    expect(withAction(parse(), 'patch', rules)).toEqual(parse())
    const scout = parse({ frame: 'Scout', stats: { nerve: 1 } })
    expect(withAction(scout, 'patch', rules)).toMatchObject({ hullLeft: 3 + 4 + 1, diary: 'Patched the Scout.' })
  })

  it('rolls for its own pick on its own die, as if the player had picked', () => {
    const rolls = read({ actions: { draft: { needs: 'level + 1', roll: { pick: 'frame', die: 10, column: 'store', bands: [{ to: 7, value: 'light' }, { to: 10, value: 'heavy' }] } } } }, {
      edit: { identity: [{ type: 'inputs', items: [{ field: 'frame', help: 'frame', id: 'frame' }], action: { id: 'draft', label: 'Draft' } }, { type: 'group', id: 'stats', title: 'Stats', blocks: [] }], columns: [] },
    })
    const draft = (d10: number) => {
      const shown = [(d10 - 0.5) / 10, 0]
      return withRoll(parse(), 'draft', rolls, () => shown.shift()!)
    }
    expect(draft(7)).toEqual({ sheet: withPick(parse(), 'frame', 'Scout', rolls), picked: { die: 7, value: 'light', name: 'Scout' } })
    expect(draft(8).picked).toEqual({ die: 8, value: 'heavy', name: 'Hauler' })
    // A button that rolls nothing fills its fields in as before.
    expect(withRoll(parse({ frame: 'Scout' }), 'patch', rules).picked).toBeUndefined()
  })

  it('lists what its pick holds in a column', () => {
    expect(pickEntries(parse({ frame: 'Scout' }), 'frame', 'mods', rules).map(e => e.name)).toEqual(['Cloak', 'Lens'])
    expect(pickEntries(parse(), 'frame', 'mods', rules)).toEqual([])
  })

  it('walks its own steps', () => {
    expect(creationSteps(parse(), rules)).toEqual([
      { id: 'frame', title: 'Frame', summary: 'none yet', done: false }, { id: 'stats', title: 'Stats', summary: '4 to spend', done: false },
    ])
    const done = parse({ frame: 'Scout', favoured: 'Aim', stats: { aim: 4, drive: 1, nerve: 1 } })
    expect(creationSteps(done, rules).every(s => s.done)).toBe(true)
  })

  it('works out its own numbers and marks', () => {
    expect(derive(parse({ frame: 'Hauler', paint: 'red', sealed: true }), rules)).toEqual({ max: { hull: 12 }, derived: { glare: 6 } })
    expect(marksOf(parse({ scars: ['Aim', 'Drive', 'Aim', 'Aim'] }), rules)).toEqual({
      Aim: { text: 'major scar', title: 'A major scar' }, Drive: { text: 'minor scar', title: 'A minor scar' },
    })
  })

  it('explains itself', () => {
    expect(helpFor('frame', parse({ frame: 'Hauler' }), rules)).toEqual({
      title: 'Frame', forLine: 'For the Hauler', paragraphs: ['Hauler is best at Drive or Nerve.', 'Ask Ada, Bo.'], math: '3 + 9 + 0 = 12',
      rule: { label: 'Field manual', anchor: 'frames' },
    })
    expect(helpFor('frame', parse(), rules)).toMatchObject({ forLine: undefined, paragraphs: ['Ask Ada, Bo.'], math: undefined })
  })

  it('needs no rulebook', () => {
    const { help } = otherScreen()
    const { rule: _, ...frame } = help.topics.frame
    expect(helpFor('frame', parse(), read({}, { help: { ...help, topics: { ...help.topics, frame } } })).rule).toBeUndefined()
  })

  it('needs no guide, buttons or marks', () => {
    const plain = read({ guide: undefined, actions: undefined }, {
      marks: undefined, edit: { identity: [{ type: 'numbers', field: 'stats' }], columns: [] },
    })
    const sheet = parse()
    expect(pointBuy(sheet, plain)).toBeUndefined()
    expect(rankBudget(sheet, plain)).toBeUndefined()
    expect(creationSteps(sheet, plain)).toEqual([])
    expect(marksOf(sheet, plain)).toEqual({})
    expect(withPick(sheet, 'frame', 'Scout', plain)).toEqual({ ...sheet, frame: 'Scout' })
  })
})

describe('a screen shared code can’t draw', () => {
  const edit = (block: object) => () => read({}, { edit: { identity: [...otherScreen().edit.identity, block], columns: [] } })
  const view = (block: object) => () => read({}, { view: { identity: [block], columns: [] } })
  const guide = (more: object) => () => read({ guide: { ...otherSheet().guide, ...more } })

  it('is refused for its blocks', () => {
    expect(edit({ type: 'hologram' })).toThrow(/can't draw a hologram/)
    expect(view({ type: 'offers', field: 'mods' })).toThrow(/view can't draw/)
    expect(edit({ type: 'quote', field: 'motto' })).toThrow(/edit can't draw/)
    expect(view({ type: 'quote', field: 'nope' })).toThrow(/names nope/)
    expect(view({ type: 'table', field: 'mods', empty: '' })).toThrow(/isn't a rows/)
    expect(edit({ type: 'prose', field: 'diary', help: 'nope' })).toThrow(/no help topic nope/)
    expect(edit({ type: 'action', id: 'nope', label: 'x' })).toThrow(/no action nope/)
    expect(view({ type: 'entries', pick: 'motto', column: 'mods', text: '' })).toThrow(/isn't a pick/)
    expect(view({ type: 'entries', pick: 'frame', column: 'best', text: '' })).toThrow(/things with names/)
    expect(view({ type: 'entries', pick: 'frame', column: 'nope', text: '' })).toThrow(/things with names/)
    expect(edit({ type: 'offers', field: 'scars' })).toThrow(/nothing is offered for scars/)
    expect(edit({ type: 'numbers', field: 'stats' })).toThrow(/bonusLabel/)
    expect(edit({ type: 'numbers', field: 'stats', nameHelp: 'stat', bonusLabel: 'x', bonusHelp: 'frame' })).toThrow(/no help topic stat:Aim/)
  })

  it('is refused when it lets the sheet change what a Game keeps (VTTER-358)', () => {
    const load = (sheet: object, screen: object) => () => readSheetRules(readSheetDefinition(OTHER, sheet), sheet, screen)
    expect(load(keptSheet(), keptScreen())).not.toThrow()
    expect(load(keptSheet(), otherScreen())).toThrow(/an input changes hullLeft, which a Game keeps/)
    expect(load({ ...keptSheet(), actions: otherSheet().actions }, keptScreen())).toThrow(/action patch changes hullLeft, which a Game keeps/)
  })

  it('is refused for a roll that could land nowhere', () => {
    const from = (more: object) => () => read({ actions: {
      ...otherSheet().actions, draft: { needs: 'level', roll: { pick: 'frame', die: 4, column: 'store', bands: [{ to: 2, value: 'light' }, { to: 4, value: 'heavy' }], ...more } },
    } })
    expect(from({})).not.toThrow()
    expect(from({ pick: 'motto' })).toThrow(/isn't a pick/)
    expect(from({ die: 0 })).toThrow(/needs a die/)
    expect(from({ die: 6 })).toThrow(/rise to 6/)
    expect(from({ bands: [{ to: 4, value: 'light' }, { to: 4, value: 'heavy' }] })).toThrow(/rise to 4/)
    expect(from({ bands: [{ to: 4, value: 'huge' }] })).toThrow(/no frame whose store is huge/)
  })

  it('is refused for a table it can’t fill a row from', () => {
    const from = (add: object) => edit({ type: 'rows', field: 'cargo', one: 'crate', add: { label: 'Depot', button: 'Load', rows: [{ name: 'Ore' }], option: '{row.name}', set: {}, ...add } })
    expect(from({})).not.toThrow()
    expect(from({ rows: [] })).toThrow(/needs rows/)
    expect(from({ option: '{row.nope}' })).toThrow(/reads row\.nope/)
    expect(from({ set: { nope: 'x' } })).toThrow(/fills nope/)
    expect(from({ set: { name: '{later}' } })).toThrow(/reads later/)
    expect(from({ numbers: { first: 'second', second: '1' } })).toThrow(/reads second/)
    expect(from({ numbers: { level: '1' } })).toThrow(/can't call a number level/)
    expect(from({ help: 'nope' })).toThrow(/no help topic nope/)
  })

  it('is refused for its texts', () => {
    const hint = (text: unknown) => edit({ type: 'hint', text })
    expect(hint('{armour}')).toThrow(/reads armour/)
    expect(hint('{frame.nope}')).toThrow(/reads frame\.nope/)
    expect(hint('{max.nope}')).toThrow(/reads max\.nope/)
    expect(hint('{values.nope}')).toThrow(/reads values\.nope/)
    expect(hint('{level|shout}')).toThrow(/unknown format shout/)
    expect(hint('{level')).toThrow(/isn't closed/)
    expect(hint({ when: 'nope > 1', text: 'x' })).toThrow(/reads nope/)
    expect(hint(7)).toThrow(/a text is/)
  })

  it('is refused for its guide and buttons', () => {
    expect(guide({ steps: [{ id: 'lost', title: 'Lost', summary: '', done: 'frame' }] })).toThrow(/step lost is nowhere/)
    expect(guide({ points: { field: 'training', buy: {}, cap: 1 } })).toThrow(/whole numbers/)
    expect(guide({ follows: [{ pick: 'paint', to: 'motto', text: '' }] })).toThrow(/isn't a pick/)
    expect(guide({ offers: [{ field: 'mods', pick: 'frame', column: 'mods', allowed: 'nope' }] })).toThrow(/reads nope/)
    expect(() => read({ actions: { patch: { needs: 'level', set: [{ to: 'nope', formula: '1' }] } } })).toThrow(/names nope/)
  })

  it('is refused without help for the name and level every sheet has', () => {
    const { help } = otherScreen()
    expect(() => read({}, { help: { ...help, topics: { frame: help.topics.frame, name: help.topics.name } } })).toThrow(/no help topic level/)
  })
})

describe('texts', () => {
  const held: Record<string, unknown> = { two: 2, none: null, low: -1, names: ['a', 'b'], kit: 'Rope, lamp', on: true }
  const scope: Scope = { raw: n => held[n], value: n => (typeof held[n] === 'object' ? null : (held[n] as number)) }
  const at = (raw: unknown) => say(readText(raw, 'test', n => n in held), scope)

  it('use the first line that applies and has an answer', () => {
    expect(at('{two} of {two + 1}')).toBe('2 of 3')
    expect(at(['{none}', 'fallback'])).toBe('fallback')
    expect(at([{ when: 'two > 5', text: 'big' }, { when: 'on', text: 'on' }, 'no'])).toBe('on')
    expect(at([{ when: 'none', text: 'x' }])).toBeNull()
    expect(at({ when: 'on', text: '' })).toBe('')
  })
  it('format numbers and lists', () => {
    expect(at('{two|signed} {low|signed}')).toBe('+2 −1')
    expect(at('{names|or}, {names|list}, {names|first}, {kit|first}')).toBe('a or b, a, b, a, Rope')
    expect(at('{none|or}')).toBeNull()
  })
  it('read a row’s own columns, and say nothing when one is missing', () => {
    expect(sayRow('{cost} slots', { cost: 0 })).toBe('0 slots')
    expect(sayRow('{cost} slots', {})).toBeNull()
    expect(sayRow('{cost}', undefined)).toBeNull()
    expect(sayRow(undefined, { cost: 1 })).toBeNull()
  })
})

describe('the shipped screens', () => {
  it('has one for every GameSet with a sheet', () => {
    const withSheet = Object.entries(shipped.gameSets).filter(([, g]) => 'sheet' in g).map(([id]) => id)
    expect(withSheet.length).toBeGreaterThan(0)
    for (const id of withSheet) expect(findSheetRules(id)?.def.gameSet).toBe(id)
  })
  it('says so when a GameSet has none', () => {
    expect(findSheetRules('nope')).toBeUndefined()
    expect(() => sheetRules('nope')).toThrow(/No character sheet screen/)
  })
})
