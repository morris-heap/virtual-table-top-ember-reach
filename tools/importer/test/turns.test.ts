// The card-hands turn order's settings (VTTER-184), and a GameSet's turns.json, which is checked as a version is.

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { turnsDefinition } from '../src/gameset/cards.ts'
import { checkDefinition } from '../src/gameset/schema.ts'

const gameSets = join(import.meta.dirname, '../../../data/gamesets')

/** A made-up turns.json: no sleeves, jokers or shared hands, to show only the deck and draw are needed. */
const turns = {
  $comment: 'ignored',
  turnOrder: 'card-hands',
  sides: { fixed: ['red', 'blue'] },
  tables: { unit: { object: 'entity', properties: { side: { type: 'string' }, nerve: { type: 'int' } }, rows: {} } },
  diceChecks: { ready: { type: 'add-and-beat', dice: 'd6', add: 'nerve', against: 4 } },
  actionEconomy: {
    turnOrder: 'card-hands',
    cards: { deck: { ranks: ['1', '2'], suits: ['bolts'] }, draw: { check: 'ready', base: 1, gain: [], max: 1 } },
  },
}
const check = (file: object, id = 'sparkyard') => checkDefinition(turnsDefinition(id, file), { materials: [] }).problems

describe('turns.json', () => {
  it('passes the GameSet check with only a deck and a draw', () => {
    expect(check(turns)).toEqual([])
  })

  it('refuses card settings under another turn order, and card-hands without them', () => {
    const other = { ...turns, turnOrder: 'free', actionEconomy: { turnOrder: 'free', cards: turns.actionEconomy.cards } }
    expect(check(other).join('\n')).toMatch(/only the card-hands turn order/)
    const bare = { ...turns, actionEconomy: { turnOrder: 'card-hands', slots: { go: { count: 1, refresh: 'start-of-turn' } } } }
    expect(check(bare).join('\n')).toMatch(/card-hands needs cards/)
  })

  it('refuses a count of turns in a row that is no Entity\'s Property (VTTER-359)', () => {
    const again = (name: string) => check({ ...turns, actionEconomy: { ...turns.actionEconomy, cards: { ...turns.actionEconomy.cards, again: name } } }).join('\n')
    expect(again('encore')).toMatch(/again: no Entity has the Property "encore"/)
    expect(again('nerve')).toBe('')
  })

  const shipped = readdirSync(gameSets, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(gameSets, d.name, 'turns.json'))).map((d) => d.name)

  it.each(shipped)('passes for %s', (id) => {
    expect(check(JSON.parse(readFileSync(join(gameSets, id, 'turns.json'), 'utf8')) as object, id)).toEqual([])
  })
})
