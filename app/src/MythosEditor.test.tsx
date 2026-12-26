// The Mythos editor (VTTER-239): adding, editing, grouping and filtering entries, the checks before saving, and delete.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { MythosDraft } from './api/types.ts'

const save = vi.fn()
const remove = vi.fn()
const navigate = vi.fn()
vi.mock('./api/client.ts', () => ({
  ApiError: class extends Error {},
  mythosApi: { save: (...a: unknown[]) => save(...a), remove: (...a: unknown[]) => remove(...a) },
  profileApi: { get: () => Promise.resolve({ gameMaster: true }) },
}))
vi.mock('./nav.ts', () => ({ navigate: (...a: unknown[]) => navigate(...a) }))

const { MythosForm } = await import('./MythosEditor.tsx')
const { emptyMythos } = await import('./engine/mythos.ts')

afterEach(() => { cleanup(); save.mockReset(); remove.mockReset(); navigate.mockReset() })

const ID = '11111111-1111-4111-8111-111111111111'
const initial: MythosDraft = {
  ...emptyMythos(), title: 'The Shattered Isles',
  entries: [
    { id: 'tide-court', type: 'faction', name: 'The Tide Court', text: 'Rulers of the shallows', gmNotes: 'Secretly broke' },
    { id: 'ashfall', type: 'region', name: 'Ashfall', text: 'Grey shores', gmNotes: '' },
  ],
}
const headings = () => screen.getAllByRole('heading', { level: 3 }).map(h => h.textContent)

describe('MythosForm', () => {
  it('groups entries by type, in the order of data/mythos.json', () => {
    render(<MythosForm initial={initial} savedId={ID} canShare />)
    expect(headings()).toEqual(['Region', 'Faction'])
    expect(screen.getByRole('button', { name: 'Export' })).toBeInTheDocument()
    expect(screen.getByDisplayValue('Secretly broke')).toBeInTheDocument()
    expect(screen.getAllByText('Only you see these, even when the Mythos is shared.')).toHaveLength(2)
  })

  it('filters to one type', () => {
    render(<MythosForm initial={initial} savedId={ID} canShare />)
    fireEvent.change(screen.getByLabelText('Show entries of type'), { target: { value: 'faction' } })
    expect(headings()).toEqual(['Faction'])
    expect(screen.queryByDisplayValue('Ashfall')).toBeNull()
    fireEvent.change(screen.getByLabelText('Show entries of type'), { target: { value: 'history' } })
    expect(screen.getByText(/No History entries yet/)).toBeInTheDocument()
  })

  it('adds, edits and removes entries, and saves them', async () => {
    render(<MythosForm initial={initial} savedId={ID} canShare />)
    fireEvent.change(screen.getByLabelText('Add an entry'), { target: { value: 'law' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    const law = screen.getByRole('heading', { name: 'How the world works' }).parentElement!
    fireEvent.change(within(law).getByLabelText('Name'), { target: { value: 'Ember fades at sea' } })
    fireEvent.click(screen.getByRole('button', { name: 'Remove Ashfall' }))

    save.mockResolvedValue({ ...initial, id: ID, entryCount: 2, createdAt: 'c', updatedAt: 'u' })
    fireEvent.click(screen.getByRole('button', { name: 'Save Mythos' }))
    await waitFor(() => expect(save).toHaveBeenCalled())
    const [id, draft] = save.mock.calls[0] as [string, MythosDraft]
    expect(id).toBe(ID)
    expect(draft.entries.map(e => [e.id, e.type, e.name])).toEqual([
      ['tide-court', 'faction', 'The Tide Court'],
      ['law', 'law', 'Ember fades at sea'],
    ])
    expect(await screen.findByText('Saved')).toBeInTheDocument()
  })

  it('shows what to fix and does not save an entry with no name', async () => {
    render(<MythosForm initial={initial} savedId={ID} canShare />)
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save Mythos' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Entry 3 needs a name.')
    expect(save).not.toHaveBeenCalled()
  })

  it('creates a new Mythos under a fresh id and opens it', async () => {
    render(<MythosForm initial={{ ...emptyMythos(), title: 'New world' }} savedId={null} canShare />)
    save.mockResolvedValue({})
    fireEvent.click(screen.getByRole('button', { name: 'Save Mythos' }))
    await waitFor(() => expect(navigate).toHaveBeenCalled())
    expect(navigate.mock.calls[0][0]).toBe(`/mythos/${save.mock.calls[0][0]}`)
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Export' })).toBeNull()
  })

  it('deletes after asking', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    remove.mockResolvedValue(undefined)
    render(<MythosForm initial={initial} savedId={ID} canShare />)
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(remove).toHaveBeenCalledWith(ID))
    expect(navigate).toHaveBeenCalledWith('/mythos', { replace: true })
  })

  it('offers sharing with friends only to a Game Master, and never public', () => {
    render(<MythosForm initial={initial} savedId={ID} canShare={false} />)
    const who = screen.getByRole('combobox', { name: /^Who can read it/ }) as HTMLSelectElement
    expect(who).toBeDisabled()
    expect([...who.options].map(o => o.value)).not.toContain('public')
  })
})
