// The Sagas tab and the page of one Mythos (VTTER-319).
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Mythos, MythosSummary, SagaOnShelf } from './api/types.ts'

const shelf = vi.fn()
const getMythos = vi.fn()
const listMaps = vi.fn()
vi.mock('./api/client.ts', () => ({
  sagasApi: { shelf: () => shelf() },
  mythosApi: { get: (id: string) => getMythos(id) },
  mapsApi: { listWithUses: () => listMaps(), get: () => new Promise(() => {}) },
  friendsApi: { list: () => new Promise(() => {}) },
}))
const { default: Sagas, NO_SAGAS } = await import('./Sagas.tsx')
const { default: MythosPage } = await import('./MythosPage.tsx')

const auth = { state: { status: 'signedIn', user: { name: 'Ana' } } } as never
const isles: MythosSummary = { id: 'm1', title: 'The Isles', summary: 'Adrift.', gameSet: 'emberreach', visibility: 'friends', entryCount: 1, updatedAt: 'u' }
const saga = (id: string, title: string, mythosId: string | null, adventures: SagaOnShelf['adventures'] = []): SagaOnShelf =>
  ({ id, title, summary: `About ${title}`, gameSet: 'emberreach', visibility: 'private', adventureCount: adventures.length, updatedAt: 'u', adventures, mythosId })
const longDark = saga('s1', 'Long Dark', 'm1', [
  { source: 'own', id: 'a1', title: 'High Tide', summary: '', levelMin: 1, levelMax: 2 },
  { source: 'own', id: 'a2', missing: true },
  { source: 'builtin', id: 'ship', title: 'The Ship', summary: '', levelMin: 3, levelMax: 3 },
])

beforeEach(() => { shelf.mockReset(); getMythos.mockReset(); listMaps.mockReset().mockResolvedValue({ maps: [], limit: 3 }) })
afterEach(cleanup)

describe('the Sagas tab', () => {
  it('groups Sagas by Mythos and opens one to its adventures in order', async () => {
    shelf.mockResolvedValue({ sagas: [longDark, saga('s2', 'Odd Jobs', null), saga('s3', 'Orphan', 'gone')], mythos: [isles] })
    render(<Sagas auth={auth} />)
    const group = await screen.findByRole('region', { name: 'The Isles' })
    expect(within(group).getByRole('link', { name: 'Long Dark' })).toHaveAttribute('href', '/sagas/s1')
    expect(within(group).getByRole('link', { name: 'New Saga in The Isles' })).toHaveAttribute('href', '/mythos/m1/sagas/new')
    expect(within(group).getByText('Levels 1–3')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Not in a Mythos' })).getByRole('link', { name: 'Odd Jobs' })).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Mythos no longer available' })).getByRole('link', { name: 'Orphan' })).toHaveAttribute('href', '/sagas/s3')

    expect(screen.queryByText('High Tide')).toBeNull()
    const open = within(group).getByRole('button', { name: 'Adventures in Long Dark: 3' })
    fireEvent.click(open)
    expect(open).toHaveAttribute('aria-expanded', 'true')
    const rows = within(within(group).getByRole('list', { name: 'Adventures in Long Dark' })).getAllByRole('listitem')
    expect(rows.map(r => r.textContent)).toEqual(['1High TideLevels 1–2', '2Adventure no longer available', '3The ShipLevel 3'])
    expect(within(rows[2]).getByRole('link')).toHaveAttribute('href', '/adventures/built-in/ship')
  })

  it('says what a Saga is when there are none, and offers a new one', async () => {
    shelf.mockResolvedValue({ sagas: [], mythos: [isles] })
    render(<Sagas auth={auth} />)
    expect(await screen.findByText(NO_SAGAS)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'New Saga' })).toHaveAttribute('href', '/sagas/new')
  })
})

describe('the page of one Mythos', () => {
  const full: Mythos = { ...isles, createdAt: 'c', entries: [{ id: 'e', type: 'region', name: 'Ashfall', text: '', gmNotes: '' }] }

  it('shows only the Sagas and maps in it, with its entries', async () => {
    getMythos.mockResolvedValue(full)
    shelf.mockResolvedValue({ sagas: [longDark, saga('s2', 'Odd Jobs', null)], mythos: [isles] })
    const map = { size: 'small', width: 9, height: 9, updatedAt: 'u', usedIn: [] }
    listMaps.mockResolvedValue({ maps: [{ ...map, id: 'x', name: 'Rock', mythosId: 'm1' }, { ...map, id: 'y', name: 'Elsewhere', mythosId: null }], limit: 3 })
    render(<MythosPage auth={auth} id="m1" />)
    expect(await screen.findByRole('heading', { level: 1, name: 'The Isles' })).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Long Dark' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'High Tide' })).toHaveAttribute('href', '/adventures/a1')
    expect(screen.queryByText('Odd Jobs')).toBeNull()
    expect(screen.getByText('Ashfall')).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Rock' })).toHaveAttribute('href', '/maps/x')
    expect(screen.queryByText('Elsewhere')).toBeNull()
    expect(screen.getByRole('link', { name: 'New Saga' })).toHaveAttribute('href', '/mythos/m1/sagas/new')
    expect(screen.getByRole('link', { name: 'New map' })).toHaveAttribute('href', '/mythos/m1/maps/new')
    expect(screen.getByRole('link', { name: 'Edit' })).toHaveAttribute('href', '/mythos/m1/edit')
  })

  it('still shows the rest when the Sagas can\'t load', async () => {
    getMythos.mockResolvedValue(full)
    shelf.mockRejectedValue(new Error('Offline'))
    render(<MythosPage auth={auth} id="m1" />)
    expect(await screen.findByText('Ashfall')).toBeInTheDocument()
    expect(await screen.findByRole('alert')).toHaveTextContent('Offline')
  })
})
