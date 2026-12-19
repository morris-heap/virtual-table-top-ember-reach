// The end-of-adventure write-back's pure rules (VTTER-229; decision 2026-12-06 point 7). Numbers come from /data.
import { describe, expect, it } from 'vitest'
import character from '../../data/character.json'
import characterRules from '../../data/gamesets/emberreach/character.json'
import { maximaOf, normalizeCharacter, startingState, type CharacterLive } from '../src/live.ts'
import { parseSheet, type CharacterSheet } from '../src/sheet.ts'
import { applyWriteBack, isEmpty, writeBackKey, writeBackOf, type PropDelta, type WriteBackDelta } from '../src/write-back.ts'

const SUPPLY = character.supplyDice
const [DIED, LOST] = characterRules.leftPlay.causes.map(c => c.id)
const AT = '2026-12-18T12:00:00.000Z'
const sheet = (wounds: string[] = [], supplyDie = SUPPLY[0]) =>
  parseSheet({ name: 'Ash', level: 1, calling: 'Rifter', ancestry: 'Human', wounds, supplyDie })

/** The character came in with `sheet`, then the table changed some of its live values. */
const played = (from: ReturnType<typeof sheet>, set: Record<string, unknown>): CharacterLive => {
  const h = startingState(from, 'sub-1')
  return { ...h, values: { ...h.values, ...set } as CharacterLive['values'] }
}
const listDelta = (d: WriteBackDelta, id: string) => d[id] as Extract<PropDelta, { kind: 'list' }>
const patchOf = (record: CharacterSheet, d: WriteBackDelta, game = 'G') => applyWriteBack(record, d, game, AT)

describe('writeBackOf: the changes, measured from when the character came in', () => {
  it('counts Wounds gained and healed as multisets by Attribute', () => {
    const d = writeBackOf(played(sheet(['Grace', 'Might']), { wounds: ['Might', 'Wits', 'Wits'] }))
    expect(listDelta(d, 'wounds').gained.sort()).toEqual(['Wits', 'Wits'])
    expect(listDelta(d, 'wounds').lost).toEqual(['Grace'])
  })

  it('counts Supply steps along the ladder: down is positive, bought back up is negative', () => {
    expect(writeBackOf(played(sheet([], SUPPLY[0]), { supplyDie: SUPPLY[2] })).supplyDie).toEqual({ kind: 'ladder', steps: 2 })
    expect(writeBackOf(played(sheet([], SUPPLY[2]), { supplyDie: SUPPLY[1] })).supplyDie).toEqual({ kind: 'ladder', steps: -1 })
  })

  it('carries how the character left play', () => {
    expect(writeBackOf(played(sheet(), { leftPlay: DIED })).leftPlay).toEqual({ kind: 'left-play', cause: DIED })
  })

  it('only writes back what the GameSet says writes back', () => {
    const writes = characterRules.live.properties.filter(p => 'writeBack' in p).map(p => p.id)
    expect(Object.keys(writeBackOf(played(sheet(), {}))).sort()).toEqual(writes.sort())
  })

  it('is empty when nothing that lasts changed, whatever Grit, chips and conditions did', () => {
    expect(isEmpty(writeBackOf(played(sheet(['Lore']), { grit: 0, down: true, conditions: ['prone'], oathbreaks: 1 })))).toBe(true)
    expect(isEmpty(writeBackOf(played(sheet(), { wounds: ['Lore'] })))).toBe(false)
  })

  it('reads an entry stored before VTTER-229 as no change: its values at its top level, its start its own values', () => {
    const h0 = startingState(sheet(['Grace']), 'x')
    const old = { ...h0.values, wounds: ['Grace', 'Might'], memberId: 'x' } as Record<string, unknown>
    delete old.conditions
    const h = normalizeCharacter(old as unknown as CharacterLive)
    expect(h.values.conditions).toEqual([])
    expect(h.values.wounds).toEqual(['Grace', 'Might'])
    expect(isEmpty(writeBackOf(h))).toBe(true)
  })
})

describe('applyWriteBack: changes applied to the record as it is now', () => {
  it('keeps Wounds the record took in another Game, and adds this Game’s (#8)', () => {
    const delta = writeBackOf(played(sheet(), { wounds: ['Might'] }))
    const now = sheet(['Wits']) // Wits came from another Game since
    expect(patchOf(now, delta, 'Ashfall').set.wounds).toEqual(['Wits', 'Might'])
  })

  it('heals the matching Attribute first, then a blank one, then the newest', () => {
    const delta = writeBackOf(played(sheet(['Grace', 'Lore', 'Spirit']), { wounds: [] }))
    expect(patchOf({ ...sheet(), wounds: ['Might', 'Grace', ''] }, delta).set.wounds).toEqual([])
    expect(patchOf(sheet(['Might', 'Lore', 'Wits']), writeBackOf(played(sheet(['Grace']), { wounds: [] }))).set.wounds)
      .toEqual(['Might', 'Lore'])
  })

  it('never fills more Wound slots than the character has', () => {
    const slots = maximaOf(sheet()).wounds!
    const many = Array.from({ length: slots }, () => 'Might')
    const delta = writeBackOf(played(sheet(), { wounds: many }))
    expect(patchOf(sheet(['Wits']), delta).set.wounds).toHaveLength(slots)
  })

  it('steps the Supply die from where the record is now, and holds it to the ladder', () => {
    const down2 = writeBackOf(played(sheet([], SUPPLY[0]), { supplyDie: SUPPLY[2] }))
    expect(patchOf(sheet([], SUPPLY[1]), down2).set.supplyDie).toBe(SUPPLY[3])
    const last = SUPPLY[SUPPLY.length - 1]
    const p = patchOf(sheet([], last), down2)
    expect(p.set.supplyDie).toBe(last)
    expect(p.lastWriteBack.changes).toEqual([]) // nothing left to lose
  })

  it('marks the character out of play, keeping a cause already recorded', () => {
    const delta = writeBackOf(played(sheet(), { leftPlay: LOST }))
    expect(patchOf(sheet(), delta).set.leftPlay).toEqual({ cause: LOST, at: AT })
    const already = { ...sheet(), leftPlay: { cause: DIED, at: '2026-01-01T00:00:00.000Z' } }
    const p = patchOf(already, delta)
    expect(p.set.leftPlay).toEqual(already.leftPlay)
    expect(p.lastWriteBack.changes).toEqual([])
  })

  it('removes no left-play mark it didn’t set, and none that is there', () => {
    const p = patchOf(sheet(), writeBackOf(played(sheet(), { wounds: ['Might'] })))
    expect(p.remove).toEqual(['leftPlay'])
    expect(p.set).not.toHaveProperty('leftPlay')
  })

  it('records what changed for the owner, by property, naming the Game and no person', () => {
    const delta = writeBackOf(played(sheet(['Grace'], SUPPLY[0]), { wounds: ['Might'], supplyDie: SUPPLY[1] }))
    expect(patchOf(sheet(['Grace']), delta, 'Ashfall').lastWriteBack).toEqual({
      game: 'Ashfall', at: AT,
      changes: [{ property: 'wounds', gained: 1, lost: 1 }, { property: 'supplyDie', steps: 1 }],
    })
  })
})

describe('writeBackKey', () => {
  it('is one key per Game and run', () => {
    expect(writeBackKey('g', 'r1')).not.toBe(writeBackKey('g', 'r2'))
    expect(writeBackKey('g', 'r1')).toBe(writeBackKey('g', 'r1'))
  })
})
