// The dice tray at the table (VTTER-266): its dice are the GameSet's, a made-up one with a single kind included.
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { registerTableDice, tableDice } from '../../api/src/free-throws.ts'
import shipped from '../../data/gamesets/shipped.json'
import { MAX_PHYSICAL_DICE } from './engine/dicePool.ts'
import TableDice from './TableDice.tsx'

afterEach(() => { cleanup(); localStorage.clear() })

const show = (gameSet: string, over: Partial<Parameters<typeof TableDice>[0]> = {}) => {
  const props = { gameSet, busy: false, motion: true, onMotion: vi.fn(), byHand: false, onByHand: vi.fn(), fights: true, onRoll: vi.fn(), onPickUp: vi.fn(), ...over }
  render(<TableDice {...props} />)
  return props
}
const button = (name: string) => screen.getByRole('button', { name })
const kinds = () => screen.queryAllByRole('button', { name: /^Add a / }).map(b => b.getAttribute('aria-label')!.slice(6))

describe('TableDice', () => {
  it.each(Object.keys(shipped.gameSets))('offers %s\'s dice', id => {
    show(id)
    expect(kinds()).toEqual(tableDice(id))
  })

  it('works for a game with one kind of die, and says only which dice were picked', () => {
    const remove = registerTableDice('pebblefall', ['d6'])
    const p = show('pebblefall')
    expect(kinds()).toEqual(['d6'])
    expect(button('Roll')).toBeDisabled()
    for (let i = 0; i < MAX_PHYSICAL_DICE; i++) fireEvent.click(button('Add a d6'))
    expect(button('Add a d6')).toBeDisabled()
    fireEvent.click(button('Roll'))
    expect(p.onRoll).toHaveBeenCalledWith({ d6: MAX_PHYSICAL_DICE })
    fireEvent.click(button('Remove a d6'))
    fireEvent.click(button('Throw by hand'))
    expect(p.onPickUp).toHaveBeenCalledWith({ d6: MAX_PHYSICAL_DICE - 1 })
    fireEvent.click(button('Clear'))
    expect(button('Throw by hand')).toBeDisabled()
    remove()
  })

  it('has no tray for a game without dice, and nothing to throw by hand without motion or fights', () => {
    show('no-such-game', { motion: false, fights: false })
    expect(kinds()).toEqual([])
    expect(screen.queryByLabelText(/Throw my own dice/)).toBeNull()
    cleanup()
    const p = show(Object.keys(shipped.gameSets)[0]!, { motion: false })
    expect(screen.queryByRole('button', { name: 'Throw by hand' })).toBeNull()
    expect(screen.getByLabelText(/Throw my own dice/)).toBeDisabled()
    cleanup()
    show(p.gameSet, { onByHand: p.onByHand })
    fireEvent.click(screen.getByLabelText(/Throw my own dice/))
    expect(p.onByHand).toHaveBeenCalledWith(true)
  })
})
