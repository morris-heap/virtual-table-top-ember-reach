// The engine takes each GameSet's turn order from the GameSet (VTTER-184): one with a turns.json of card hands plays
// cards, and one without keeps the turn order its version names.

import { describe, expect, it } from 'vitest'
import { turnsDefinition } from '../../../../tools/importer/src/gameset/cards.ts'
import { newBattle } from './battle.ts'
import { drawHand, playable, startCards } from './cards.ts'
import { loadGameSet } from './load.ts'
import { openSpace } from './space.ts'

type Turns = { sides: { fixed: string[] }; tables: Record<string, { rows: object }> }

const files = import.meta.glob('../../../../data/gamesets/*/turns.json', { eager: true, import: 'default' }) as Record<string, Turns>
const gameSets: Record<string, { turns?: Turns }> = Object.fromEntries(Object.entries(files).map(([path, turns]) => [path.split('/').at(-2)!, { turns }]))
const versions = import.meta.glob('../../../../data/gamesets/*/versions/*.json', { eager: true, import: 'default' }) as Record<string, object>
const withTurns = Object.entries(gameSets).filter(([, set]) => set.turns)

describe('a shipped GameSet\'s turn order', () => {
  it('is there for at least one GameSet, and not needed by another', () => {
    expect(withTurns.length).toBeGreaterThan(0)
    const without = Object.entries(versions).filter(([path]) => !gameSets[path.split('/').at(-3)!]?.turns)
    expect(without.length).toBeGreaterThan(0)
    for (const [, version] of without) expect(loadGameSet(version).cards).toBeUndefined()
  })

  it.each(withTurns)('loads in the table engine and deals a playable card: %s', (id, set) => {
    const file = structuredClone(set.turns!)
    const [table] = Object.keys(file.tables)
    const sides = file.sides.fixed
    file.tables[table!]!.rows = { someone: { wits: 0 } }
    const engine = loadGameSet(turnsDefinition(id, file))
    expect(engine.cards).toBeDefined()
    const placed = sides.map((side, at) => ({ id: side, table: table!, row: 'someone', side, at, facing: 0 }))
    let state = startCards(engine, newBattle(engine, placed, sides), openSpace, () => 0.5)
    for (const key of Object.keys(state.cards!.hands)) state = drawHand(engine, state, openSpace, key, () => 0.5)
    expect(playable(engine, state, openSpace).length).toBeGreaterThan(0)
  })
})
