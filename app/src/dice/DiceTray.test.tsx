// VTTER-219: exploding dice in the tray. jsdom has no WebGL, so this is the plain roller.
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import DiceTray from './DiceTray.tsx'

vi.mock('./scene', () => ({ createScene: () => { throw new Error('No WebGL') } }))

afterEach(() => { vi.restoreAllMocks() })

describe('exploding dice', () => {
  it('rolls a die on its highest face again and adds, once switched on', async () => {
    const user = userEvent.setup()
    // The d20 the tray starts with: a 20, then a 5.
    vi.spyOn(Math, 'random').mockReturnValueOnce(0.999).mockReturnValue(0.2)
    render(<DiceTray />)
    await screen.findByText(/3D dice need WebGL/)
    await user.click(screen.getByRole('button', { name: /^Roll/ }))
    expect(screen.queryByRole('button', { name: 'roll again' })).toBeNull()
    await user.click(screen.getByRole('checkbox', { name: /Exploding dice/ }))
    await user.click(screen.getByRole('button', { name: 'roll again' }))
    expect(screen.getByText('(20 + 5)')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'roll again' })).toBeNull()
  })
})
