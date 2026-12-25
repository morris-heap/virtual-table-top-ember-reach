// The Dice tab at the table: only how dice look and roll. Picking and rolling them is on the stage (VTTER-345).
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defaultSettings } from './engine/diceStyle.ts'
import TableDice from './TableDice.tsx'

afterEach(() => { cleanup(); localStorage.clear() })

const show = (over: Partial<Parameters<typeof TableDice>[0]> = {}) => {
  const props = { kinds: ['d6' as const], styles: defaultSettings(), onStyles: vi.fn(), motion: true, onMotion: vi.fn(), byHand: false, onByHand: vi.fn(), asks: true, ...over }
  render(<TableDice {...props} />)
  return props
}

describe('TableDice', () => {
  it('holds the settings and nothing to roll with', () => {
    const p = show()
    fireEvent.click(screen.getByLabelText(/Throw my own dice/))
    expect(p.onByHand).toHaveBeenCalledWith(true)
    fireEvent.click(screen.getByLabelText(/Roll dice across the stage/))
    expect(p.onMotion).toHaveBeenCalledWith(false)
    fireEvent.click(screen.getByRole('button', { name: 'Per die type' }))
    expect(p.onStyles).toHaveBeenCalledWith(expect.objectContaining({ perType: true }))
    expect(screen.queryByRole('button', { name: /Roll|Add/ })).toBeNull()
  })

  it('has no colors for a game without dice, and no throwing by hand without motion or rolls asked for', () => {
    show({ kinds: [], motion: false, asks: false })
    expect(screen.queryByRole('region', { name: 'Dice colors' })).toBeNull()
    expect(screen.queryByLabelText(/Throw my own dice/)).toBeNull()
    cleanup()
    show({ motion: false })
    expect(screen.getByLabelText(/Throw my own dice/)).toBeDisabled()
  })
})
