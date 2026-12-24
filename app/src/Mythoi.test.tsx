// The Mythos tab (VTTER-341): your Mythoi with their Sagas, and the ones friends shared.
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FriendMythosShelf, OwnMythosShelf } from './api/types.ts'
import { MYTHOS_EXPLAINED } from './engine/mythos.ts'

const shelf = vi.fn()
const friendsShelf = vi.fn()
const getMap = vi.fn(() => new Promise(() => {}))
vi.mock('./api/client.ts', () => ({
  mythosApi: { shelf: () => shelf(), friendsShelf: () => friendsShelf() },
  mapsApi: { get: (...a: unknown[]) => getMap(...a as []) },
  friendsApi: { list: () => new Promise(() => {}) },
}))
const { default: Mythoi, NO_MYTHOS } = await import('./Mythoi.tsx')

const auth = { state: { status: 'signedIn', user: { name: 'Ana' } } } as never
const own = (over: Partial<OwnMythosShelf> = {}): OwnMythosShelf => ({
  id: 'm1', title: 'The Isles', summary: 'Adrift.', gameSet: 'emberreach', visibility: 'private', entryCount: 1, updatedAt: 'u',
  sagas: [], adventureCount: 0, mapCount: 0, mapId: null, ...over,
})

beforeEach(() => { shelf.mockReset(); friendsShelf.mockReset().mockResolvedValue([]); getMap.mockClear() })
afterEach(cleanup)

describe('the Mythos tab', () => {
  it('lists each Mythos once, by title, with what it holds and its Sagas', async () => {
    shelf.mockResolvedValue([own({ id: 'm2', title: 'Zed', visibility: 'friends' }), own({
      mapId: 'map1', mapCount: 1, adventureCount: 2, entryCount: 3,
      sagas: [{ id: 's1', title: 'Long Dark', levels: [{ levelMin: 1, levelMax: 2 }, { levelMin: 3, levelMax: 5 }], adventures: [] }, { id: 's2', title: 'Blank', levels: [], adventures: [] }],
    })])
    render(<Mythoi auth={auth} />)
    const list = await screen.findByRole('list', { name: 'Your Mythos' })
    expect(within(list).getAllByRole('heading', { level: 2 }).map(h => h.textContent)).toEqual(['The Isles', 'Zed'])
    expect(screen.getByText(MYTHOS_EXPLAINED)).toBeInTheDocument()
    expect(within(list).getByText('2 Sagas · 2 adventures · 1 map · 3 entries')).toBeInTheDocument()
    expect(within(list).getByText('Levels 1–5')).toBeInTheDocument()
    expect(within(list).getByText('No adventures yet')).toBeInTheDocument()
    expect(within(list).getByText('Friends can read this')).toBeInTheDocument()
    expect(within(list).getByRole('link', { name: 'Long Dark' })).toHaveAttribute('href', '/sagas/s1')
    expect(within(list).getByRole('link', { name: 'Open The Isles' })).toHaveAttribute('href', '/mythos/m1')
    expect(within(list).getByRole('link', { name: 'New Saga in The Isles' })).toHaveAttribute('href', '/mythos/m1/sagas/new')
    // The picture asks for its map in an effect, which can run just after the list is there.
    await waitFor(() => expect(getMap).toHaveBeenCalledTimes(1))
    expect(getMap).toHaveBeenCalledWith('map1')
    expect(screen.queryByText('From your friends')).toBeNull()
  })

  it("lists friends' Mythoi to read, with nothing to add and no word of maps", async () => {
    shelf.mockResolvedValue([])
    const shared: FriendMythosShelf = {
      id: 'f1', title: 'The Fair', summary: '', gameSet: 'emberreach', visibility: 'friends', entryCount: 1, updatedAt: 'u',
      adventureCount: 1, sagas: [{ id: 'fs', title: 'Closing Time', levels: [{ levelMin: 1, levelMax: 1 }] }], by: { playerId: 'EMBER-7K2Q9F', displayName: 'Robin' },
    }
    friendsShelf.mockResolvedValue([shared])
    render(<Mythoi auth={auth} />)
    expect(await screen.findByText(NO_MYTHOS)).toBeInTheDocument()
    expect(await screen.findByText('By Robin · 1 Saga · 1 adventure · 1 entry')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Closing Time' })).toHaveAttribute('href', '/friends/EMBER-7K2Q9F/sagas/fs')
    expect(screen.getByRole('link', { name: 'Open The Fair' })).toHaveAttribute('href', '/friends/EMBER-7K2Q9F/mythos/f1')
    expect(screen.queryByText('New Saga here')).toBeNull()
  })

  it("still shows your own when your friends' can't load", async () => {
    shelf.mockResolvedValue([own()])
    friendsShelf.mockRejectedValue(new Error('Offline'))
    render(<Mythoi auth={auth} />)
    expect(await screen.findByRole('link', { name: 'The Isles' })).toBeInTheDocument()
    expect(await screen.findByRole('alert')).toHaveTextContent('Offline')
  })
})
