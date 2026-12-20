// The Emberreach slice screen (VTTER-155): muster, draw, play a card, take a turn. The rules themselves are tested in
// engine/gameset/, and a whole fight in pocketwarden.test.ts.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Auth } from '../auth/useAuth.ts'
import EmberreachSlice from './EmberreachSlice.tsx'
import { seeded } from './sim.ts'

vi.mock('../Shell.tsx', () => ({ default: ({ children }: { children: ReactNode }) => <main>{children}</main> }))

afterEach(cleanup)

const auth = {} as Auth
const button = (name: RegExp | string) => screen.getAllByRole('button', { name })[0]!

describe('the Emberreach slice', () => {
  it('musters the party, deals the cards, and runs a turn', () => {
    render(<EmberreachSlice auth={auth} rng={seeded(3)} />)
    fireEvent.click(button('Start the fight'))
    expect(screen.getByRole('group', { name: 'Bram Ashguard' })).toHaveTextContent('Grit 21 / 21 · Ember 4')
    expect(screen.getByRole('group', { name: 'The Pocketwarden' })).toHaveTextContent('Grit 105 · Defense 14 · Phase 1')

    fireEvent.click(button('Draw hands'))
    fireEvent.click(button(/^(Play|Interrupt with) /))
    fireEvent.click(button(/'s turn$/))
    expect(within(screen.getByRole('group', { name: 'Actions' })).getAllByRole('button').length).toBeGreaterThan(0)
    fireEvent.click(button('End the turn'))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('offers what can be done at any time, and sets a condition by hand', () => {
    render(<EmberreachSlice auth={auth} rng={seeded(3)} />)
    fireEvent.click(button('Start the fight'))
    fireEvent.change(screen.getByLabelText('Who'), { target: { value: 'tally-brasswick' } })
    const any = within(screen.getByRole('group', { name: 'Any-time actions' }))
    // A test out of combat asks for its Attribute, rank and DC, one at a time.
    fireEvent.click(any.getByRole('button', { name: 'Test' }))
    for (const answer of ['Lore', '2', '12']) {
      fireEvent.click(within(screen.getByRole('group', { name: 'Answer' })).getByRole('button', { name: answer }))
    }
    expect(screen.getByText(/Tally Brasswick rolls \d+: \d+ against 12/)).toBeVisible()
    fireEvent.change(screen.getByLabelText('Set or clear a condition'), { target: { value: 'prone' } })
    expect(screen.getByRole('group', { name: 'Tally Brasswick' })).toHaveTextContent('Prone')
  })
})
