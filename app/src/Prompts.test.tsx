// The adventure's reminders across the top of the table (VTTER-231). When one shows is the API's; this is how it reads.
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import Prompts from './Prompts.tsx'

afterEach(cleanup)
const hail = { key: 'hail 1', title: 'Hail', text: 'A stone lands.' }
const held = { key: 'held', title: 'Held fast', text: 'You cannot move.', who: ['Ash'], seenBy: 'character' as const }

describe('the GM', () => {
  it('has titles to open, and reads who else sees one', () => {
    render(<Prompts prompts={[hail, held]} gm />)
    expect(screen.queryByText(held.text)).toBeNull()
    const button = screen.getByRole('button', { name: 'Ash: Held fast' })
    expect(button).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(button)
    expect(screen.getByText(held.text)).toBeInTheDocument()
    expect(screen.getByText('Ash can read this too.')).toBeInTheDocument()
  })

  it('puts one away until it matters again', () => {
    const { rerender } = render(<Prompts prompts={[hail]} gm />)
    fireEvent.click(screen.getByRole('button', { name: 'Hail' }))
    fireEvent.click(screen.getByRole('button', { name: 'Put away: Hail' }))
    expect(screen.queryByRole('region', { name: 'Reminders' })).toBeNull()
    rerender(<Prompts prompts={[{ ...hail }]} gm />)
    expect(screen.queryByText('Hail')).toBeNull()
    rerender(<Prompts prompts={[{ ...hail, key: 'hail 2' }]} gm />)
    expect(screen.getByRole('button', { name: 'Hail' })).toBeInTheDocument()
  })

  it('sees one again that stopped and came back', () => {
    const { rerender } = render(<Prompts prompts={[held]} gm />)
    fireEvent.click(screen.getByRole('button', { name: 'Ash: Held fast' }))
    fireEvent.click(screen.getByRole('button', { name: 'Put away: Held fast' }))
    rerender(<Prompts prompts={[]} gm />)
    rerender(<Prompts prompts={[held]} gm />)
    expect(screen.getByRole('button', { name: 'Ash: Held fast' })).toBeInTheDocument()
  })
})

describe('a player', () => {
  it('reads theirs at once, and nothing about who else does', () => {
    render(<Prompts prompts={[{ key: held.key, title: held.title, text: held.text, who: held.who }]} gm={false} />)
    expect(screen.getByText(held.text)).toBeInTheDocument()
    expect(screen.queryByText(/read this too/)).toBeNull()
  })
})
