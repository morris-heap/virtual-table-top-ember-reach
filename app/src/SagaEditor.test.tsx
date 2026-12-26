// The Saga editor (VTTER-236): level ranges and warnings that never block, a deleted adventure that can be removed,
// reordering, sorting by level, and adding an adventure.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import character from '../../data/character.json'
import sagaData from '../../data/saga.json'
import type { SagaEntry } from './api/types.ts'

const save = vi.fn()
vi.mock('./api/client.ts', () => ({
  ApiError: class extends Error {},
  adventuresApi: { list: () => Promise.resolve([{ id: 'new-one', title: 'Fresh Tide', summary: '', levelMin: 7, levelMax: 8, visibility: 'private', updatedAt: 'x' }]) },
  builtInsApi: { list: () => Promise.resolve([]) },
  profileApi: { get: () => Promise.resolve({ gameMaster: true }) },
  sagasApi: { save: (...a: unknown[]) => save(...a), remove: vi.fn() },
  friendsApi: { list: () => new Promise(() => {}) },
  mythosApi: { list: () => mythoi(), get: async (id: string) => (await mythoi()).find(m => m.id === id) },
}))
const WORLD = '22222222-2222-4222-8222-222222222222'
const mythos = (id: string, title: string, gameSet = 'emberreach') => ({ id, title, summary: '', gameSet, visibility: 'private', entryCount: 0, updatedAt: 'u' })
const mythoi = vi.fn(() => Promise.resolve([mythos(WORLD, 'The Shattered Isles'), mythos('33333333-3333-4333-8333-333333333333', 'Mech World', 'fissionbreak')]))
vi.mock('./nav.ts', () => ({ navigate: vi.fn(), useRoute: () => ({ name: 'saga', id: 'new' }) }))

const { default: SagaEditor, SagaForm } = await import('./SagaEditor.tsx')
const { emptySaga } = await import('./engine/saga.ts')
const { navigate } = await import('./nav.ts')

afterEach(() => { cleanup(); save.mockReset(); vi.mocked(navigate).mockClear() })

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
    expect(screen.getByRole('button', { name: 'Export' })).toBeInTheDocument()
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
    expect(screen.queryByRole('button', { name: 'Export' })).toBeNull()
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

  it('picks a world from your Mythoi in the same game, and clears it (VTTER-239)', async () => {
    render(<SagaForm initial={{ ...emptySaga(), title: 'T' }} savedId="11111111-1111-4111-8111-111111111111" canShare />)
    const world = screen.getByLabelText('Mythos') as HTMLSelectElement
    await waitFor(() => expect(within(world).getByText('The Shattered Isles')).toBeInTheDocument())
    expect(within(world).queryByText('Mech World')).toBeNull()

    save.mockResolvedValue({ ...emptySaga(), title: 'T', id: 'x', adventureCount: 0, createdAt: 'c', updatedAt: 'u', mythosId: WORLD, mythos: { id: WORLD, title: 'The Shattered Isles' } })
    fireEvent.change(world, { target: { value: WORLD } })
    fireEvent.click(screen.getByRole('button', { name: 'Save Saga' }))
    await waitFor(() => expect(save).toHaveBeenCalled())
    expect(save.mock.calls[0][1].mythosId).toBe(WORLD)

    fireEvent.change(world, { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save Saga' }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2))
    expect(save.mock.calls[1][1].mythosId).toBeNull()
  })

  it('says when its world is gone, and still saves (VTTER-239)', async () => {
    const gone = '44444444-4444-4444-8444-444444444444'
    render(<SagaForm initial={{ ...emptySaga(), title: 'T', mythosId: gone, mythos: { id: gone, missing: true } }} savedId="11111111-1111-4111-8111-111111111111" canShare />)
    expect(await screen.findByText(/This Mythos was deleted\. Pick/)).toBeInTheDocument()
    save.mockResolvedValue({ ...emptySaga(), title: 'T', id: 'x', adventureCount: 0, createdAt: 'c', updatedAt: 'u', mythosId: gone, mythos: { id: gone, missing: true } })
    fireEvent.click(screen.getByRole('button', { name: 'Save Saga' }))
    await waitFor(() => expect(save).toHaveBeenCalled())
    expect(save.mock.calls[0][1].mythosId).toBe(gone)
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('writing a new adventure from a Saga (VTTER-318)', () => {
  const ID = '11111111-1111-4111-8111-111111111111'
  const write = async () => fireEvent.click(await screen.findByRole('button', { name: 'New adventure' }))
  const wentTo = () => vi.mocked(navigate).mock.calls.map(c => c[0])

  it('opens the editor for this Saga, without saving a Saga that has not changed', async () => {
    render(<SagaForm initial={initial} savedId={ID} canShare />)
    await write()
    expect(wentTo()).toEqual([`/sagas/${ID}/adventures/new`])
    expect(save).not.toHaveBeenCalled()
  })

  it('saves unsaved changes before leaving', async () => {
    save.mockResolvedValue({ ...initial, id: ID })
    render(<SagaForm initial={initial} savedId={ID} canShare />)
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'The Longer Dark' } })
    await write()
    await waitFor(() => expect(wentTo()).toEqual([`/sagas/${ID}/adventures/new`]))
    expect(save.mock.calls[0]).toMatchObject([ID, { title: 'The Longer Dark' }])
  })

  it('stays and says why when the changes cannot be saved', async () => {
    save.mockRejectedValue(new Error('The server is resting.'))
    render(<SagaForm initial={initial} savedId={ID} canShare />)
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'The Longer Dark' } })
    await write()
    expect(await screen.findByRole('alert')).toHaveTextContent('The server is resting.')
    expect(navigate).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Title')).toHaveValue('The Longer Dark')
  })

  it('says what a new Saga is missing, then saves it at its own address first', async () => {
    save.mockResolvedValue({})
    render(<SagaForm initial={emptySaga()} savedId={null} canShare />)
    await write()
    expect(screen.getByRole('alert')).toHaveTextContent('Give the Saga a title.')
    expect(save).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'T' } })
    await write()
    await waitFor(() => expect(navigate).toHaveBeenCalledTimes(2))
    const id = save.mock.calls[0][0]
    expect(vi.mocked(navigate).mock.calls).toEqual([[`/sagas/${id}`, { replace: true }], [`/sagas/${id}/adventures/new`]])
  })

  it('is not offered by a full Saga, or in a game with no adventures', async () => {
    const full = Array.from({ length: sagaData.limits.maxAdventures }, (_, i) => own(`a${i}`, `A ${i}`, 1, 2))
    render(<SagaForm initial={{ ...initial, adventures: full }} savedId={ID} canShare />)
    await screen.findByRole('combobox', { name: /^Add an adventure/ })
    expect(screen.getByRole('combobox', { name: /at most/ })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'New adventure' })).toBeNull()
    cleanup()
    render(<SagaForm initial={{ ...emptySaga('fissionbreak'), title: 'T' }} savedId={ID} canShare />)
    await screen.findByRole('combobox', { name: /^Add an adventure/ })
    expect(screen.queryByRole('button', { name: 'New adventure' })).toBeNull()
  })
})

describe('a new Saga started in a Mythos (VTTER-341)', () => {
  it("is in that Mythos and that one's game, and goes back to that Mythos", async () => {
    save.mockResolvedValue({})
    const mech = '33333333-3333-4333-8333-333333333333'
    render(<SagaEditor auth={{ state: { status: 'signedIn', user: { name: 'Ana' } } } as never} id="new" mythosId={mech} />)
    fireEvent.change(await screen.findByLabelText('Title'), { target: { value: 'Iron Rain' } })
    expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute('href', `/mythos/${mech}`)
    fireEvent.click(screen.getByRole('button', { name: 'Save Saga' }))
    await waitFor(() => expect(save).toHaveBeenCalled())
    expect(save.mock.calls[0][1]).toMatchObject({ title: 'Iron Rain', gameSet: 'fissionbreak', mythosId: mech })
  })
})
