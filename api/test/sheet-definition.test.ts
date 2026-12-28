// A GameSet brings its own character sheet (VTTER-250): shared code reads data/gamesets/<id>/sheet.json and names none
// of its fields. A made-up GameSet here must work with no code change, and a file the code can't handle must throw.
import tokens from '../../data/gamesets/emberreach/tokens.json'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import character from '../../data/character.json'
import equipment from '../../data/gamesets/emberreach/equipment.json'
import callingsFile from '../../data/gamesets/emberreach/callings.json'
import core from '../../data/core.json'
import creation from '../../data/creation.json'
import emberreach from '../../data/gamesets/emberreach/sheet.json'
import { allSummaryFields, HEADER, readSheetDefinition, registerSheetDefinition, sheetDefinition, sheetNumber } from '../src/sheet-definition.ts'
import { evaluate } from '../src/sheet-formula.ts'
import { sheetMaxima } from '../src/sheet-maxima.ts'
import { parseSheet, tableCharacter, ValidationError, type CharacterRecord } from '../src/sheet.ts'

const file = (more: object = {}) => ({
  rulesVersion: '2.1',
  levels: { min: 0, max: 4 },
  constants: { plating: 3 },
  picks: [{ field: 'frame', names: ['Scout', 'Hauler'], rows: { Scout: { hull: 4, best: 'Aim' }, Hauler: { hull: 9, best: 'Drive', racks: 2 } }, defaults: { racks: 0 } }],
  fields: [
    { id: 'frame', label: 'Frame', type: 'text', max: 20 },
    { id: 'stats', label: 'Stats', type: 'numbers', names: ['Aim', 'Drive'], min: 1, max: 6 },
    { id: 'training', label: 'Training', type: 'ranks', one: 'a training', names: ['Gunnery'], max: 'level + 1' },
    { id: 'pips', label: 'Pips', type: 'int', max: 9 },
    { id: 'side', label: 'Side', type: 'choice', options: ['red', 'blue'] },
    { id: 'scars', label: 'Scars', type: 'list', options: ['Aim', 'Drive'], maxItems: 2 },
    { id: 'guns', label: 'Guns', type: 'rows', columns: [{ id: 'name', label: 'Gun', type: 'text', min: 1, max: 10 }, { id: 'shots', label: 'Shots', type: 'int', max: 6 }] },
    { id: 'diary', label: 'Diary', type: 'text' },
  ],
  maxima: { hull: 'plating + frame.hull + lookup(self, frame.best)', racks: '1 + frame.racks', luck: 'max(aim, floor(pips / 2))' },
  summary: ['frame', 'side'],
  create: [{ field: 'frame', missing: 'Pick a Frame.', gives: [] }],
  ...more,
})

describe('a made-up GameSet’s sheet', () => {
  let undo = () => {}
  beforeEach(() => { undo = registerSheetDefinition(readSheetDefinition('testset', file())) })
  afterEach(() => undo())
  const parse = (body: object) => parseSheet({ name: 'Kestrel', ...body }, 'testset')

  it('gives its own fields their defaults, and none of another game’s', () => {
    expect(parse({})).toEqual({
      name: 'Kestrel', level: 0, rulesVersion: '2.1', leftPlay: undefined,
      frame: '', stats: { aim: 1, drive: 1 }, training: {}, pips: 0, side: 'red', scars: [], guns: [], diary: '',
    })
  })

  it('rebuilds each value and drops everything the GameSet doesn’t list', () => {
    const sheet = parse({ ownerId: 'someone-else', grit: 5, frame: ' Scout ', guns: [{ name: 'Rail', shots: 2, extra: 1 }], stats: { aim: 2, luck: 6 } })
    expect(sheet).not.toHaveProperty('ownerId')
    expect(sheet).not.toHaveProperty('grit')
    expect(sheet).toMatchObject({ frame: 'Scout', guns: [{ name: 'Rail', shots: 2 }], stats: { aim: 2, drive: 1 } })
    expect(sheet.guns[0]).not.toHaveProperty('extra')
    expect(sheet.stats).not.toHaveProperty('luck')
  })

  it('holds every type to the GameSet’s limits', () => {
    const bad: [object, RegExp][] = [
      [{ level: 5 }, /level must be .* 0 to 4/], [{ stats: { aim: 7 } }, /stats\.aim/], [{ training: { Cooking: 1 } }, /training\.Cooking is not a training/],
      [{ pips: 10 }, /pips/], [{ side: 'green' }, /side must be one of: red, blue/], [{ scars: ['Luck'] }, /scars\[0\]/],
      [{ scars: ['Aim', 'Aim', 'Aim'] }, /at most 2/], [{ guns: [{ name: '' }] }, /guns\[0\]\.name/], [{ guns: [{ name: 'a', shots: 7 }] }, /guns\[0\]\.shots/],
    ]
    for (const [body, message] of bad) {
      expect(() => parse(body)).toThrow(ValidationError)
      expect(() => parse(body)).toThrow(message)
    }
  })

  it('reads a ranks limit as a formula', () => {
    expect(parse({ level: 2, training: { Gunnery: 3 } }).training).toEqual({ Gunnery: 3 })
    expect(() => parse({ level: 1, training: { Gunnery: 3 } })).toThrow(/0 to 2/)
  })

  it('works its maximums out from its formulas, with none until the row they read is picked', () => {
    expect(sheetMaxima(parse({ frame: 'Hauler', stats: { aim: 2, drive: 5 }, pips: 9 }), 'testset')).toEqual({ hull: 3 + 9 + 5, racks: 1 + 2, luck: 4 })
    expect(sheetMaxima(parse({ frame: 'Scout' }), 'testset')).toEqual({ hull: 3 + 4 + 1, racks: 1, luck: 1 })
    expect(sheetMaxima(parse({ frame: 'My own' }), 'testset')).toEqual({ hull: null, racks: 1, luck: 1 })
  })

  it('never reads a pick’s name as anything but a row', () => {
    expect(sheetMaxima(parse({ frame: 'constructor' }), 'testset').hull).toBeNull()
    expect(sheetMaxima(parse({ frame: '__proto__' }), 'testset').hull).toBeNull()
  })

  it('shows a Game’s table only the header and the summary fields', () => {
    const record = {
      ...parse({ frame: 'Scout', diary: 'a secret' }), gameSet: 'testset', id: 'h1', ownerId: 'cognito-sub', kind: 'hero', createdAt: 'c', updatedAt: 'u',
    } as CharacterRecord
    expect(tableCharacter(record)).toEqual({ id: 'h1', name: 'Kestrel', level: 0, frame: 'Scout', side: 'red' })
  })

  it('adds its summary fields to what a character list reads', () => {
    expect(allSummaryFields()).toEqual([...emberreach.summary, 'frame', 'side'])
  })
})

describe('a field its Games keep (VTTER-358)', () => {
  const kept = (more: object = {}) => file({ fields: file().fields.map(f => (f.id === 'pips' ? { ...f, max: 20, kept: 'racks' } : f)), ...more })
  let undo: () => void
  beforeEach(() => { undo = registerSheetDefinition(readSheetDefinition('kept', kept({ maxima: { racks: '1 + frame.racks' } }))) })
  afterEach(() => undo())

  it('reads as its maximum, whatever is sent or was stored', () => {
    for (const pips of [undefined, 0, 2, 9]) expect(parseSheet({ name: 'Kite', frame: 'Hauler', pips }, 'kept').pips).toBe(3)
    expect(parseSheet({ name: 'Kite', frame: 'Scout', pips: 9 }, 'kept').pips).toBe(1)
  })
  it('is at its lowest while the sheet has no maximum, and never past its own range', () => {
    const wide = registerSheetDefinition(readSheetDefinition('wide', kept({ maxima: { racks: 'frame.hull * 9' } })))
    try {
      expect(parseSheet({ name: 'Kite', pips: 5 }, 'wide').pips).toBe(0)
      expect(parseSheet({ name: 'Kite', frame: 'Hauler' }, 'wide').pips).toBe(20)
    } finally { wide() }
  })
  it('must be a whole number that names a maximum, which can’t read it back', () => {
    const load = (more: object) => () => readSheetDefinition('x', kept(more))
    expect(load({ maxima: { racks: '1' } })).not.toThrow()
    expect(load({ maxima: { hull: '1' } })).toThrow(/pips is kept at racks, which isn't a maximum/)
    expect(load({ maxima: { racks: 'pips + 1' } })).toThrow(/reads pips/)
    expect(load({ fields: file().fields.map(f => (f.id === 'diary' ? { ...f, kept: 'racks' } : f)) })).toThrow(/only an int field/)
  })
  it('may stand at a number of its own, inside its range', () => {
    const at = (value: unknown) => kept({ maxima: {}, fields: file().fields.map(f => (f.id === 'pips' ? { ...f, max: 20, kept: value } : f)) })
    const seven = registerSheetDefinition(readSheetDefinition('seven', at(7)))
    try {
      for (const pips of [undefined, 0, 20]) expect(parseSheet({ name: 'Kite', pips }, 'seven').pips).toBe(7)
    } finally { seven() }
    for (const bad of [-1, 21, 1.5]) expect(() => readSheetDefinition('x', at(bad))).toThrow(/which it can't hold/)
  })
  it('is no failed death rolls in Emberreach, whatever an older save holds', () => {
    expect(parseSheet({ name: 'Ash', deathFails: 2 }).deathFails).toBe(0)
  })
  it('is Grit and Ember in Emberreach', () => {
    const sheet = parseSheet({ name: 'Ash', calling: 'Anchor', level: 2, attributes: { might: 2, spirit: 1 }, grit: 1, ember: 99 })
    const { base, perLevel } = callingsFile.callings.Anchor.grit
    expect(sheet).toMatchObject({ grit: base + 2 + 2 * perLevel, ember: sheetMaxima(sheet).ember })
  })
})

describe('a sheet file shared code can’t handle', () => {
  const read = (more: object) => () => readSheetDefinition('x', file(more))
  const field = (f: object) => read({ picks: [], maxima: {}, summary: [], create: [], fields: [f] })
  it('is refused', () => {
    expect(field({ id: 'a', type: 'teleport' })).toThrow(/unknown type/)
    expect(field({ id: 'a b', type: 'text' })).toThrow(/bad id/)
    expect(field({ id: 'a', type: 'choice' })).toThrow(/needs options/)
    expect(field({ id: 'a', type: 'numbers' })).toThrow(/needs names/)
    expect(field({ id: 'a', type: 'rows' })).toThrow(/needs columns/)
    expect(read({ fields: [...file().fields, { id: 'pips', type: 'int' }] })).toThrow(/pips is named twice/)
    expect(read({ maxima: { hull: 'frame.nope' } })).toThrow(/reads frame\.nope/)
    expect(read({ maxima: { hull: 'armour + 1' } })).toThrow(/reads armour/)
    expect(read({ maxima: { hull: 'distance(self, target)' } })).toThrow(/calls distance/)
    expect(read({ derived: { glare: 'side.glare' } })).toThrow(/reads side\.glare/)
    expect(read({ picks: [{ field: 'frame', names: ['Scout', 'Tug'], rows: [{ name: 'Scout' }] }], maxima: {} })).toThrow(/no row Tug/)
    expect(read({ summary: ['guns'] })).toThrow(/summary names guns/)
    expect(read({ create: [{ field: 'side', missing: 'x' }] })).toThrow(/isn't a pick/)
    expect(read({ levels: undefined })).toThrow(/needs levels/)
  })

  it('can’t take a name every record keeps, such as the owner’s', () => {
    for (const id of HEADER) expect(field({ id, type: 'text' })).toThrow(/every sheet already has one/)
  })
})

describe('evaluate', () => {
  const at = (source: string) => evaluate(source, n => ({ two: 2, none: null })[n] ?? null)
  it('works out numbers, comparisons and functions', () => {
    expect(at('1 + two * 3 - 4 / two')).toBe(5)
    expect(at('if(two >= 2, 10, 20)')).toBe(10)
    expect(at('min(two, 1) + ceil(1 / two) + abs(-two)')).toBe(4)
    expect(at('two / 0')).toBe(0)
  })
  it('has no answer when it reads nothing, and only follows the branch it takes', () => {
    expect(at('1 + none')).toBeNull()
    expect(at('max(1, none)')).toBeNull()
    expect(at('if(two == 2, 1, none)')).toBe(1)
  })
})

describe('the shipped sheet', () => {
  it('takes its numbers from /data', () => {
    const def = sheetDefinition()
    expect(def.rulesVersion).toBe(core.version)
    expect(def.levels).toEqual(character.levels)
    expect(def.fields.find(f => f.id === 'armor')!.options).toEqual(equipment.armor.map(a => a.id))
    expect(def.fields.find(f => f.id === 'skills')!.names).toEqual([...character.skills, ...character.weaponSkills])
  })

  it('gives the rules’ maximums (§3.5) for every Calling, Ancestry and level, and nothing picked', () => {
    const attributes: Record<string, number> = { might: 1, grace: 2, wits: -1, lore: 3, spirit: 4, presence: 5 }
    const callings: [string, { grit: { base: number; perLevel: number }; ember: { base: number; attribute: string } } | null][] = [...Object.entries(callingsFile.callings), ['', null]]
    for (const [calling, info] of callings)
      for (const [ancestry, people] of [...Object.entries(creation.ancestries), ['', {}] as const])
        for (let level = character.levels.min; level <= character.levels.max; level++) {
          const sheet = parseSheet({ name: 'X', level, calling, ancestry, attributes })
          expect(sheetMaxima(sheet)).toEqual({
            grit: info && info.grit.base + attributes.might + level * info.grit.perLevel,
            ember: info && info.ember.base + attributes[info.ember.attribute.toLowerCase()],
            woundSlots: character.woundSlots.base + ('extraWoundSlots' in people ? people.extraWoundSlots : 0),
            chipCap: tokens.cap.base + level * tokens.cap.perLevel,
          })
        }
  })

  it('works out the numbers no live value is held to', () => {
    const def = sheetDefinition()
    const sheet = parseSheet({ name: 'X', armor: 'heavy', shield: true, attributes: { grace: 2, spirit: 3 } })
    const at = (name: string, more: object = {}) => sheetNumber(def, def.derived[name], { ...sheet, ...more })
    const heavy = equipment.armor.find(a => a.id === 'heavy')!.dodge
    expect(at('dodge')).toBe(2 + heavy + character.shieldDodge)
    expect(at('dodge', { shield: false, armor: 'none' })).toBe(2)
    expect([at('will'), at('speed')]).toEqual([3, creation.speed])
  })

  it('allows the higher skill rank only from level 7', () => {
    const { max, maxAtLevel7 } = character.skillRank
    const ranks = (level: number, rank: number) => () => parseSheet({ name: 'X', level, skills: { Melee: rank } })
    expect(ranks(6, max)).not.toThrow()
    expect(ranks(6, maxAtLevel7)).toThrow(/skills\.Melee/)
    expect(ranks(7, maxAtLevel7)).not.toThrow()
  })
})
