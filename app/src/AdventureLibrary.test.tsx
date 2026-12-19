// The enemy and NPC libraries in the adventure editor, read from a GameSet's library (VTTER-252).
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { EnemyLibrary, NpcLibrary } from './AdventureLibrary.tsx'
import { DEFAULT_ADVENTURE_GAMESET, rulesOf } from './engine/adventure.ts'
import { enemyFromLibrary, libraryOf } from './engine/library.ts'

const { enemies, npcs } = libraryOf(DEFAULT_ADVENTURE_GAMESET)!
afterEach(cleanup)

it("lists the library it is given with the GameSet's search hint, and adds a copy without the search fields", () => {
  const onAdd = vi.fn()
  const [foe] = enemies.entries
  render(<EnemyLibrary library={enemies} added={[]} rules={rulesOf()} onAdd={onAdd} />)
  expect(screen.getByRole('status', { hidden: true })).toHaveTextContent(`${enemies.entries.length} enemies`)
  fireEvent.change(screen.getByPlaceholderText(enemies.hint), { target: { value: foe.name } })
  fireEvent.click(screen.getByRole('button', { name: `Add ${foe.name}`, hidden: true }))
  expect(onAdd).toHaveBeenCalledExactlyOnceWith(enemyFromLibrary(foe))
})

it('lists only the NPCs it is given', () => {
  render(<NpcLibrary library={{ hint: 'ferry', entries: [npcs.entries[0]] }} added={[]} rules={rulesOf()} onAdd={vi.fn()} />)
  expect(screen.getByPlaceholderText('ferry')).toBeInTheDocument()
  expect(screen.getByRole('status', { hidden: true })).toHaveTextContent('1 NPC')
})
