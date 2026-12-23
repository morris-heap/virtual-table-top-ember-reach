// The docked sheet's play layout (VTTER-261): what a GameSet may put in it, and what it says of a character.
import { describe, expect, it } from 'vitest'
import { liveDefinition, readLiveDefinition } from '../../../api/src/live-props.ts'
import { readSheetDefinition } from '../../../api/src/sheet-definition.ts'
import { buildSheet } from '../../../api/src/sheet.ts'
import { OTHER, otherScreen, otherSheet } from './fixtures/otherGame.ts'
import { DEFAULT_GAME_SET } from './gameSets.ts'
import { liveMarks, playLayout, playStats, rowRolls, withLive } from './playSheet.ts'
import { playBlocks, readSheetRules, sheetRules } from './sheetScreen.ts'

const read = (play?: object[]) => {
  const file = otherSheet()
  return readSheetRules(readSheetDefinition(OTHER, file), file, otherScreen(play ? { play } : {}))
}
const PLAY = [
  { type: 'numbers', field: 'stats' },
  { type: 'group', title: 'More', blocks: [{ type: 'totals', items: [{ label: 'Glare', value: 'derived.glare', signed: true }, { label: 'Hull', value: 'max.hull' }] }] },
  { type: 'live', properties: ['hullLeft'] },
]
const sheetOf = (body: object, rules = read(PLAY)) => buildSheet({ name: 'Kite', ...body }, rules.def)

describe('a play layout', () => {
  it('gives the numbers it names, those in a group too, and nothing else', () => {
    const rules = read(PLAY)
    const sheet = sheetOf({ frame: 'Hauler', stats: { aim: 2 }, sealed: true, diary: 'secret' })
    expect(playStats(sheet, rules)).toEqual({ numbers: { stats: { aim: 2, drive: 0, nerve: 0 } }, totals: { Glare: 6, Hull: 12 } })
    // Nothing is picked yet, so there is no hull to tell.
    expect(playStats(sheetOf({}), rules).totals.Hull).toBeNull()
  })

  it('is every live value in order when the GameSet has none', () => {
    const live = readLiveDefinition(OTHER, {
      leftPlay: { causes: [] }, table: { properties: [] },
      live: { properties: [{ id: 'armour', label: 'Armour', type: 'count' }, { id: 'on', label: 'On', type: 'flag' }] },
    })
    const all = [{ type: 'live', properties: ['armour', 'on'] }]
    expect(playLayout(read(), live)).toEqual(all)
    expect(playLayout(undefined, live)).toEqual(all)
    expect(playLayout(read(PLAY), live)).toHaveLength(3)
    expect(playStats(sheetOf({}), read())).toEqual({ numbers: {}, totals: {} })
  })

  it('is refused for what the table can’t draw or would mix up', () => {
    const totals = (...items: object[]) => [{ type: 'totals', items }]
    const glare = { label: 'Glare', value: 'derived.glare' }
    expect(() => read([{ type: 'quote', field: 'motto' }])).toThrow(/play layout can't draw a quote/)
    expect(() => read([{ type: 'inputs', items: [] }])).toThrow(/play layout can't draw/)
    expect(() => read([{ type: 'live', properties: [] }])).toThrow(/needs the ids/)
    expect(() => read(totals({ ...glare, max: 'max.hull' }))).toThrow(/max or a note/)
    expect(() => read(totals(glare, glare))).toThrow(/total Glare twice/)
    expect(() => read(totals({ label: 'Luck', value: 'luck' }))).toThrow(/luck/)
    expect(() => read([PLAY[2], { type: 'group', title: 'x', blocks: [PLAY[2]] }])).toThrow(/live property hullLeft twice/)
    // A live block belongs to the table: the sheet itself has fields.
    const file = otherSheet()
    expect(() => readSheetRules(readSheetDefinition(OTHER, file), file, otherScreen({ view: { identity: [PLAY[2]], columns: [] } }))).toThrow(/view can't draw/)
  })

  it('is refused for a field that is its player’s alone, or a number worked out from one', () => {
    const readPrivate = (id: string, play: object[]) => {
      const file = otherSheet()
      file.fields = file.fields.map(f => (f.id === id ? { ...f, private: true } : f))
      return () => readSheetRules(readSheetDefinition(OTHER, file), file, otherScreen({ play }))
    }
    expect(readPrivate('diary', PLAY)).not.toThrow()
    expect(readPrivate('stats', [PLAY[0]])).toThrow(/shows stats, which is private/)
    expect(readPrivate('cargo', [{ type: 'table', field: 'cargo', centre: [], empty: 'None' }])).toThrow(/shows cargo, which is private/)
    expect(readPrivate('stats', [{ type: 'totals', items: [{ label: 'Nerve', value: 'nerve + 1' }] }])).toThrow(/shows nerve, which is private/)
    // The glare is worked out from the paint.
    expect(readPrivate('paint', PLAY)).toThrow(/shows paint, which is private/)
  })

  it('marks a stat from the live values, and shows the sheet as it is now', () => {
    const rules = read(PLAY)
    expect(liveMarks(rules, { scars: ['Aim', 'Aim', ''] })).toEqual({ Aim: { text: 'major scar', title: 'A major scar' } })
    expect(liveMarks(rules, {})).toEqual({})
    const sheet = sheetOf({ hullLeft: 9, motto: 'Mine' })
    expect(withLive(sheet, { hullLeft: 3, scars: ['Aim'], motto: null, cargo: 4, extra: 1 }, rules)).toEqual({ ...sheet, hullLeft: 3, scars: ['Aim'] })
  })

  it('rolls a row unless its text says to skip it', () => {
    const table = { type: 'table', field: 'cargo', centre: [], empty: '', rolls: { skip: 'Inert' } } as const
    expect(rowRolls({ ...table, centre: [] }, { name: 'Harpoon' })).toBe(true)
    expect(rowRolls({ ...table, centre: [] }, { name: 'Crate', note: 'inert' })).toBe(false)
    expect(rowRolls({ ...table, centre: [], rolls: undefined }, { name: 'Harpoon' })).toBe(false)
  })
})

describe('the default GameSet’s play layout', () => {
  it('leaves out none of its live values', () => {
    const shown = playBlocks(sheetRules(DEFAULT_GAME_SET).play!).flatMap(b => (b.type === 'live' ? b.properties : []))
    expect(shown.toSorted()).toEqual(liveDefinition(DEFAULT_GAME_SET).character.map(p => p.id).toSorted())
  })
})
