// The Saga editor (VTTER-236): level ranges and warnings that never block, a deleted adventure that can be removed,
// reordering, sorting by level, and adding an adventure.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import character from '../../data/character.json'
import type { SagaEntry } from './api/types.ts'

const save = vi.fn()
vi.mock('./api/client.ts', () => ({
  ApiError: class extends Error {},
  adventuresApi: { list: () => Promise.resolve([{ id: 'new-one', title: 'Fresh Tide', summary: '', levelMin: 7, levelMax: 8, visibility: 'private', updatedAt: 'x' }]) },
  builtInsApi: { list: () => Promise.resolve([]) },
  profileApi: { get: () => Promise.resolve({ gameMaster: true }) },
  sagasApi: { save: (...a: unknown[]) => save(...a), remove: vi.fn() },
}))
vi.mock('./nav.ts', () => ({ navigate: vi.fn() }))

const { SagaForm } = await import('./SagaEditor.tsx')
const { emptySaga } = await import('./engine/saga.ts')

afterEach(() => { cleanup(); save.mockReset() })

const own = (id: string, title: string, levelMin: number, levelMax: number, visibility: 'private' | 'friends' = 'private'): SagaEntry =>
  ({ source: 'own', id, title, summary: '', levelMin, levelMax, visibility })
const { min, max } = character.levels
const initial = {
  ...emptySaga(), title: 'The Long Dark',
  adventures: [
    own('a', 'High Tide', 4, 5),
    own('b', 'Low Water', 1, 2),
    own('c', 'Wide Open', min, max),
    { source: 'own', id: 'gone', missing: true } as SagaEntry,
  ],
}
const rows = () => screen.getAllByRole('listitem').map(li => li.textContent ?? '')

describe('SagaForm', () => {
  it('shows each level range and warns without blocking', async () => {
    render(<SagaForm initial={initial} savedId="11111111-1111-4111-8111-111111111111" canShare />)
    expect(screen.getByText('Levels 4–5')).toBeInTheDocument()
    expect(screen.getByText('Any level')).toBeInTheDocument()
    expect(screen.getByText('Lower level than the one before')).toBeInTheDocument()
    expect(screen.getByText('Adventure no longer available')).toBeInTheDocument()

    save.mockResolvedValue({ ...initial, id: 'x', adventureCount: 4, createdAt: 'c', updatedAt: 'u' })
    fireEvent.click(screen.getByRole('button', { name: 'Save Saga' }))
    await waitFor(() => expect(save).toHaveBeenCalled())
    // The deleted adventure is still sent: removing it is the author's choice.
    expect(save.mock.calls[0][1].adventures).toEqual([
      { source: 'own', id: 'a' }, { source: 'own', id: 'b' }, { source: 'own', id: 'c' }, { source: 'own', id: 'gone' },
    ])
  })

  it('removes a deleted adventure and reorders the rest', () => {
    render(<SagaForm initial={initial} savedId={null} canShare />)
    fireEvent.click(screen.getByRole('button', { name: 'Remove adventure 4' }))
    expect(screen.queryByText('Adventure no longer available')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Move Low Water up' }))
    expect(rows()[0]).toContain('Low Water')
    expect(screen.queryByText('Lower level than the one before')).not.toBeInTheDocument()
  })

  it('sorts by level', () => {
    render(<SagaForm initial={initial} savedId={null} canShare />)
    fireEvent.click(screen.getByRole('button', { name: 'Sort by level' }))
    const list = rows()
    expect(list[0]).toContain('Low Water')
    expect(list[1]).toContain('High Tide')
    expect(list[2]).toContain('Wide Open')
    expect(list[3]).toContain('no longer available')
  })

  it('adds an adventure from your own', async () => {
    render(<SagaForm initial={{ ...emptySaga(), title: 'T' }} savedId={null} canShare />)
    const picker = await screen.findByRole('combobox', { name: 'Add an adventure' })
    await within(picker).findByRole('option', { name: /Fresh Tide/ })
    fireEvent.change(picker, { target: { value: 'own:new-one' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(screen.getByRole('link', { name: 'Fresh Tide' })).toHaveAttribute('href', '/adventures/new-one')
  })

  it('names the adventures friends cannot open once the Saga is shared', () => {
    render(<SagaForm initial={{ ...initial, visibility: 'friends' }} savedId={null} canShare />)
    const note = screen.getByRole('note')
    expect(within(note).getByText('High Tide')).toBeInTheDocument()
  })
})
