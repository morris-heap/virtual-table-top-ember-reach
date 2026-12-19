// A foe's stat block is drawn from its GameSet's fields (VTTER-248): another GameSet shows its own, and Emberreach's
// shows the same numbers it always did.
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { AdventureRules } from '../../api/src/gameset.ts'
import type { Enemy } from './api/types.ts'
import { EnemyBlock } from './AdventureCast.tsx'
import { rulesOf } from './engine/adventure.ts'

afterEach(cleanup)

const sky = {
  ...rulesOf(),
  attributes: ['Brawn', 'Nerve'],
  foe: {
    ...rulesOf().foe,
    fields: [
      { id: 'hull', label: 'Hull', type: 'number', min: 1, max: 50 },
      { id: 'shields', label: 'Shields', type: 'number', optional: true },
      { id: 'quirks', label: 'Quirks', item: 'Quirk', type: 'lines' },
    ],
  },
} as AdventureRules

describe('a foe stat block', () => {
  it("shows another GameSet's own fields and Attributes, and leaves a blank one out", () => {
    const e = { id: 'k', name: 'Red Kite', tier: 'elite', attributes: { brawn: 1, nerve: -1 }, hull: 30, shields: null, quirks: ['Never retreats'] } as Enemy
    render(<ul><EnemyBlock e={e} rules={sky} /></ul>)
    expect(screen.getByText('Hull 30')).toBeInTheDocument()
    expect(screen.queryByText(/Shields/)).toBeNull()
    expect(screen.getByText(/Brawn \+1 · Nerve −1/)).toBeInTheDocument()
    expect(screen.getByText('Quirk:')).toBeInTheDocument()
    expect(screen.getByText(/Never retreats/)).toBeInTheDocument()
  })

  it("shows Emberreach's numbers and lines from its GameSet", () => {
    const e = {
      id: 'eel', name: 'Lamp Eel', tier: 'standard', attributes: { might: 0, grace: 1, wits: 0, lore: 0, spirit: 0, presence: 0 },
      defense: 13, grit: 18, attackDc: 12, damage: '2d6', willDc: null, resolve: 14, moves: '2', traits: ['Slippery'], dread: ['Lights out'],
    } as Enemy
    render(<ul><EnemyBlock e={e} rules={rulesOf()} /></ul>)
    const labels = rulesOf().foe.fields.map(f => f.label)
    expect(screen.getByText(`${labels[0]} 13 · ${labels[1]} 18 · ${labels[2]} 12 · ${labels[3]} 2d6 · ${labels[5]} 14 · ${labels[6]} 2`)).toBeInTheDocument()
    expect(screen.getByText(/Slippery/)).toBeInTheDocument()
    expect(screen.getByText(/Lights out/)).toBeInTheDocument()
  })
})
