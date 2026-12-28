// The Dice tab at the table: only how dice look and roll. Picking and rolling them is on the stage (VTTER-345).
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defaultSettings } from './engine/diceStyle.ts'
import TableDice from './TableDice.tsx'

afterEach(() => { cleanup(); localStorage.clear() })

const show = (over: Partial<Parameters<typeof TableDice>[0]> = {}) => {
  const props = { kinds: ['d6' as const], styles: defaultSettings(), onStyles: vi.fn(), motion: true, onMotion: vi.fn(), byHand: false, onByHand: vi.fn(), onAuto: vi.fn(), fights: true, asks: true, ...over }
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

  it('offers three ways to answer when asked to roll, and leaves how you throw in a fight alone (VTTER-347)', () => {
    let p = show({ auto: false })
    const pick = (name: RegExp) => fireEvent.click(within(screen.getByRole('group', { name: "When I'm asked to roll" })).getByRole('radio', { name }))
    expect(screen.getByRole('radio', { name: /^Ask me first/ })).toBeChecked()
    pick(/^Roll for me/)
    expect(p.onAuto).toHaveBeenCalledWith(true)
    pick(/^I throw my own/)
    expect(p.onAuto).toHaveBeenCalledTimes(1)
    expect(p.onByHand).toHaveBeenCalledWith(true)
    cleanup()
    p = show({ auto: true, byHand: true })
    expect(screen.getByRole('radio', { name: /^Roll for me/ })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: /^In a fight/ })).toBeChecked()
    pick(/^Ask me first/)
    expect(p.onAuto).toHaveBeenCalledWith(false)
    expect(p.onByHand).toHaveBeenCalledWith(false)
    cleanup()
    show({ auto: true, fights: false })
    expect(screen.queryByRole('checkbox', { name: /^In a fight/ })).toBeNull()
  })

  it('lets you have your hand drawn for you, apart from the rest, only where that is yours to choose (VTTER-360)', () => {
    const onAutoDraw = vi.fn()
    show({ auto: false, autoDraw: false, onAutoDraw })
    const mine = within(screen.getByRole('group', { name: 'My hand in a fight' }))
    expect(mine.getByRole('radio', { name: /^I roll for it/ })).toBeChecked()
    fireEvent.click(mine.getByRole('radio', { name: /^Draw it for me/ }))
    expect(onAutoDraw).toHaveBeenCalledWith(true)
    cleanup()
    show({ auto: false })
    expect(screen.queryByRole('group', { name: 'My hand in a fight' })).toBeNull()
  })

  it('has no such choice in a game with no checks, and no throwing by hand without motion', () => {
    show()
    expect(screen.queryByRole('radio')).toBeNull()
    cleanup()
    show({ auto: false, motion: false, byHand: true })
    expect(screen.getByRole('radio', { name: /^I throw my own/ })).toBeDisabled()
    expect(screen.getByRole('radio', { name: /^Ask me first/ })).toBeChecked()
  })
})
