// The Fissionbreak slice screen (VTTER-133): activate a Frame, pull Rods, spend a die on Drive and turn, end the
// activation, and the other crew's turn comes up. A seeded RNG keeps it exact; the rules themselves are tested in
// section10.test.ts and engine/gameset/engine.test.ts.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Auth } from '../auth/useAuth.ts'
import FissionbreakSlice from './FissionbreakSlice.tsx'
import { seeded } from './sim.ts'

vi.mock('../Shell.tsx', () => ({ default: ({ children }: { children: ReactNode }) => <main>{children}</main> }))

afterEach(cleanup)

const auth = {} as Auth

describe('the Fissionbreak slice', () => {
  it('runs an activation: pull Rods, Drive and turn, then the other crew', () => {
    render(<FissionbreakSlice auth={auth} rng={seeded(7)} />)
    const activate = screen.getByRole('button', { name: /^Activate / })
    const first = activate.textContent!.replace('Activate ', '')
    fireEvent.click(activate)

    // Four Rods are safe for a Cadmium; 5 to 7 are offered with the Flux they cost.
    const rods = within(screen.getByRole('group', { name: 'Rods to pull' })).getAllByRole('button')
    expect(rods.map((b) => b.textContent)).toEqual(['0', '1', '2', '3', '4', '5 +1 Flux', '6 +2 Flux', '7 +3 Flux'])
    fireEvent.click(rods[4]!)

    const dice = within(screen.getByRole('group', { name: 'Dice' })).getAllByRole('button')
    expect(dice.length).toBeGreaterThanOrEqual(4)
    fireEvent.click(dice[0]!)
    fireEvent.click(within(screen.getByRole('group', { name: 'Spend the die on' })).getByRole('button', { name: 'Drive' }))

    // Turn in place: click the active Frame's own hex, then face south.
    expect(screen.getByText(/click a highlighted hex/)).toBeVisible()
    const frame = screen.getByRole('button', { name: new RegExp(`^${first}, facing`) })
    fireEvent.click(frame)
    fireEvent.click(within(screen.getByRole('group', { name: 'Facing' })).getByRole('button', { name: 'S' }))
    expect(screen.getByText(new RegExp(`${first} drives to a new hex, facing S`))).toBeVisible()
    expect(within(screen.getByRole('group', { name: 'Dice' })).getAllByRole('button')).toHaveLength(dice.length - 1)

    fireEvent.click(screen.getByRole('button', { name: 'End activation' }))
    const next = screen.getByRole('button', { name: /^Activate / })
    expect(next.textContent).not.toBe(activate.textContent)
  })

  it('shows both Frames with their numbers from the GameSet', () => {
    render(<FissionbreakSlice auth={auth} rng={seeded(7)} />)
    expect(screen.getByLabelText('Red crew Cadmium')).toHaveTextContent('Flux 0 / 6 · Hull 16 / 16 · Guard 7 · Armor 2')
    expect(screen.getByLabelText('Blue crew Cadmium')).toHaveTextContent('Rivet gun, Arc cutter')
  })
})
