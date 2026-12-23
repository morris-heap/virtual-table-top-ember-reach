// The live table names no game's stats (GameSet alignment, 2026-12-18): it draws one control per live property of the
// Game's GameSet. This draws a made-up GameSet with no change to the page; src/engine/live-agnostic.test.ts checks the
// page's code names none of Emberreach's words.
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readLiveDefinition, registerLiveDefinition } from '../../api/src/live-props.ts'
import type { Game, LiveView } from './api/types.ts'
import LiveTable from './LiveTable.tsx'

afterEach(cleanup)

describe('the live table page', () => {
  it('draws a made-up GameSet’s properties with no change to the page', () => {
    const undo = registerLiveDefinition(readLiveDefinition('testset', {
      leftPlay: { causes: [{ id: 'scrapped', label: 'Scrapped' }] },
      live: { properties: [
        { id: 'armour', label: 'Armour', type: 'count', max: 'armour' },
        { id: 'heatsinks', label: 'Heatsinks', type: 'set', options: ['left', 'right'] as unknown as string },
      ] },
      table: { properties: [{ id: 'turn', label: 'Turn', type: 'count', limit: 20 }] },
    }))
    try {
      const change = vi.fn(async () => true)
      const live: LiveView = {
        rev: 1, gameSet: 'testset', table: { turn: 3 }, canSetTable: true, stage: { map: false, rev: 0 }, lastChange: null,
        characters: [{ characterId: 'h1', canEdit: true, max: { armour: 9 }, state: { armour: 4, heatsinks: [] } }],
      }
      const game = { id: 'g1', gameSet: 'testset', members: [{ playerId: 'P', displayName: 'Ana', role: 'player', mine: true, character: { id: 'h1', name: 'Rook' } }] } as unknown as Game
      render(<LiveTable game={game} table={{ live, error: null, connected: true, busy: false, logTick: 0, change, end: vi.fn(async () => null), step: vi.fn(async () => true) }} />)
      expect(screen.getByLabelText('Rook Armour 4').textContent).toBe('4 / 9')
      fireEvent.click(screen.getByRole('button', { name: 'Raise Turn' }))
      expect(change).toHaveBeenCalledWith({ table: { turn: 4 } })
      fireEvent.click(screen.getByRole('checkbox', { name: 'Left' }))
      expect(change).toHaveBeenCalledWith({ character: { id: 'h1', set: { heatsinks: ['left'] } } })
    } finally {
      undo()
    }
  })
})
