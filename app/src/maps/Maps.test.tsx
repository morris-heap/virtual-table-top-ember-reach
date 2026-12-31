// Making a map (VTTER-74): blank or generated, the seed, and the 3-map limit.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import mapData from '../../../data/map.json'

const save = vi.fn()
const copyBuiltIn = vi.fn()
const listWithUses = vi.fn()
const mythoi = vi.fn()
vi.mock('../api/client.ts', () => ({
  ApiError: class extends Error {},
  mapsApi: { save: (...a: unknown[]) => save(...a), copyBuiltIn: (...a: unknown[]) => copyBuiltIn(...a), listWithUses: () => listWithUses(), get: () => new Promise(() => {}), remove: vi.fn() },
  mythosApi: { list: () => mythoi() },
  friendsApi: { list: () => new Promise(() => {}) },
}))
vi.mock('../nav.ts', () => ({ navigate: vi.fn(), useRoute: () => ({ name: 'maps' }) }))

const { gameSetOf } = await import('../engine/gameSets.ts')
const { default: Maps, BuiltInMaps, NewMapForm } = await import('./Maps.tsx')
const { navigate } = await import('../nav.ts')

beforeEach(() => { save.mockReset(); copyBuiltIn.mockReset(); mythoi.mockReset().mockResolvedValue([]); vi.mocked(navigate).mockReset() })
afterEach(cleanup)

describe('a new map', () => {
  it('makes a blank map of the chosen size and opens it', async () => {
    save.mockResolvedValue({})
    render(<NewMapForm atLimit={false} limit={3} />)
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'The vent' } })
    fireEvent.change(screen.getByLabelText('Size'), { target: { value: 'medium' } })
    fireEvent.click(screen.getByRole('button', { name: 'Make the map' }))
    await vi.waitFor(() => expect(navigate).toHaveBeenCalled())
    const [id, body] = save.mock.calls[0]
    expect(id).toMatch(/^[0-9a-f-]{36}$/)
    expect(body).toMatchObject({ name: 'The vent', size: 'medium', width: 50, height: 50, objects: [], schemaVersion: mapData.schemaVersion })
    expect(navigate).toHaveBeenCalledWith(`/maps/${id}`)
  })

  it("sets the unit and scale, from the chosen game's own (VTTER-273)", async () => {
    save.mockResolvedValue({})
    render(<NewMapForm atLimit={false} limit={3} />)
    const [near, far] = gameSetOf('emberreach').units!
    expect(screen.getByLabelText('Unit')).toHaveValue(near.id)
    expect(screen.getByLabelText('One hex is')).toHaveValue(near.start)
    fireEvent.change(screen.getByLabelText('Unit'), { target: { value: far.id } })
    fireEvent.change(screen.getByLabelText('One hex is'), { target: { value: '6' } })
    fireEvent.click(screen.getByRole('button', { name: 'Make the map' }))
    await vi.waitFor(() => expect(save).toHaveBeenCalled())
    expect(save.mock.calls[0][1]).toMatchObject({ unit: far.id, scale: 6 })
    cleanup()
    render(<NewMapForm atLimit={false} limit={3} />)
    fireEvent.change(screen.getByLabelText(/^Game/), { target: { value: 'fissionbreak' } })
    const [own] = gameSetOf('fissionbreak').units!
    expect(screen.getByLabelText('Unit')).toHaveValue(own.id)
    expect(screen.getByLabelText('One hex is')).toHaveValue(own.start)
  })

  it('generates from a seed, and the same seed makes the same map', async () => {
    save.mockResolvedValue({})
    render(<NewMapForm atLimit={false} limit={3} />)
    fireEvent.change(screen.getByLabelText('Start from'), { target: { value: 'cave' } })
    fireEvent.change(screen.getByLabelText('Seed'), { target: { value: 'hearth' } })
    fireEvent.click(screen.getByRole('button', { name: 'Make the map' }))
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    cleanup()
    render(<NewMapForm atLimit={false} limit={3} />)
    fireEvent.change(screen.getByLabelText('Start from'), { target: { value: 'cave' } })
    fireEvent.change(screen.getByLabelText('Seed'), { target: { value: 'hearth' } })
    fireEvent.click(screen.getByRole('button', { name: 'Make the map' }))
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(2))
    const [a, b] = save.mock.calls.map(c => c[1])
    expect(a.objects.length).toBeGreaterThan(2)
    expect(a.objects.some((o: { type: string }) => o.type === 'start')).toBe(true)
    expect(b.objects).toEqual(a.objects)
  })

  it("offers only the chosen game's generators, and goes back to a blank map when it has none (VTTER-141)", async () => {
    save.mockResolvedValue({})
    render(<NewMapForm atLimit={false} limit={3} />)
    const start = screen.getByLabelText('Start from')
    fireEvent.change(start, { target: { value: 'rooms' } })
    expect(start).toHaveDisplayValue('A generated dungeon')
    fireEvent.change(screen.getByLabelText(/^Game/), { target: { value: 'fissionbreak' } })
    expect([...start.querySelectorAll('option')].map(o => o.textContent)).toEqual(['A blank map'])
    fireEvent.click(screen.getByRole('button', { name: 'Make the map' }))
    await vi.waitFor(() => expect(save).toHaveBeenCalled())
    expect(save.mock.calls[0][1]).toMatchObject({ gameSet: 'fissionbreak', objects: [] })
  })

  it("shows the API's refusal when a 4th map is refused", async () => {
    save.mockRejectedValue(new Error('You can have 3 maps. Delete one to make another.'))
    render(<NewMapForm atLimit={false} limit={3} />)
    fireEvent.click(screen.getByRole('button', { name: 'Make the map' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('You can have 3 maps. Delete one to make another.')
    expect(navigate).not.toHaveBeenCalled()
  })

  it('says why it can’t make one at the limit, instead of a form', () => {
    render(<NewMapForm atLimit limit={mapData.limits.mapsPerUser} />)
    expect(screen.getByRole('status')).toHaveTextContent(`You have ${mapData.limits.mapsPerUser} maps`)
    expect(screen.queryByRole('button', { name: 'Make the map' })).toBeNull()
  })
})

describe('the built-in maps (VTTER-225)', () => {
  const maps = [{ id: 'old-forge', name: 'The old forge', size: 'small', width: 20, height: 18, gameSet: 'emberreach' }]
  const copyButton = () => screen.getByRole('button', { name: 'Copy The old forge to my maps' })

  it('copies one under a new id and opens the copy', async () => {
    copyBuiltIn.mockResolvedValue({})
    render(<BuiltInMaps maps={maps} atLimit={false} limit={3} />)
    fireEvent.click(copyButton())
    await vi.waitFor(() => expect(navigate).toHaveBeenCalled())
    const [id, from] = copyBuiltIn.mock.calls[0]
    expect(id).toMatch(/^[0-9a-f-]{36}$/)
    expect(from).toBe('old-forge')
    expect(navigate).toHaveBeenCalledWith(`/maps/${id}`)
  })

  it('says why a copy was refused, and can be tried again', async () => {
    copyBuiltIn.mockRejectedValue(new Error('You can have 3 maps.'))
    render(<BuiltInMaps maps={maps} atLimit={false} limit={3} />)
    fireEvent.click(copyButton())
    expect(await screen.findByRole('alert')).toHaveTextContent('You can have 3 maps.')
    expect(copyButton()).toBeEnabled()
    expect(navigate).not.toHaveBeenCalled()
  })

  it('has no copy to offer someone with no room for one', () => {
    render(<BuiltInMaps maps={maps} atLimit limit={3} />)
    expect(copyButton()).toBeDisabled()
    expect(screen.getByText(/no room for a copy/)).toBeInTheDocument()
  })
})

describe('the Maps page (VTTER-340)', () => {
  const auth = { state: { status: 'signedIn', user: { name: 'Robin' } }, signIn: vi.fn(), signOut: vi.fn() } as never
  const map = (id: string, name: string, more = {}) => ({ id, name, size: 'small', width: 30, height: 30, updatedAt: 'u', gameSet: 'emberreach', mythosId: null, usedIn: [], ...more })
  const shelf = { id: 'm1', title: 'The Shelf', summary: '', gameSet: 'emberreach', visibility: 'private', entryCount: 0, updatedAt: 'u' }

  it('groups the maps by Mythos and says where each is used', async () => {
    mythoi.mockResolvedValue([shelf])
    listWithUses.mockResolvedValue({ limit: 3, maps: [
      map('a', 'Docks', { mythosId: 'm1', usedIn: [{ id: 'x', title: 'What the Goose Knew' }] }),
      map('b', 'Teapot deck'),
      map('c', 'Lost world', { mythosId: 'gone' }),
    ] })
    render(<Maps auth={auth} />)
    const inShelf = await screen.findByRole('region', { name: 'The Shelf' })
    expect(within(inShelf).getByRole('link', { name: 'Docks' })).toHaveAttribute('href', '/maps/a')
    expect(inShelf).toHaveTextContent('What the Goose Knew')
    const rest = screen.getByRole('region', { name: 'Not in a Mythos' })
    expect(within(rest).getAllByRole('listitem')).toHaveLength(2)
    expect(rest).toHaveTextContent('Not in an adventure yet')
    expect(screen.getByRole('link', { name: 'Maps' })).toHaveAttribute('aria-current', 'page')
  })

  it('starts a new map in the Mythos it was asked for in, and saves it there', async () => {
    mythoi.mockResolvedValue([shelf])
    save.mockResolvedValue({})
    listWithUses.mockResolvedValue({ limit: 3, maps: [map('a', 'Docks', { mythosId: 'm1' })] })
    const { rerender } = render(<Maps auth={auth} />)
    fireEvent.click(await screen.findByRole('button', { name: 'New map in The Shelf' }))
    expect(navigate).toHaveBeenCalledWith('/mythos/m1/maps/new')
    rerender(<Maps auth={auth} startNew mythosId="m1" />)
    expect(await screen.findByRole('option', { name: 'The Shelf' })).toBeInTheDocument()
    expect(screen.getByLabelText(/^Mythos/)).toHaveValue('m1')
    fireEvent.click(screen.getByRole('button', { name: 'Make the map' }))
    await vi.waitFor(() => expect(save).toHaveBeenCalled())
    expect(save.mock.calls[0][1]).toMatchObject({ mythosId: 'm1' })
  })

  it('still shows the maps when the Mythoi fail to load', async () => {
    mythoi.mockRejectedValue(new Error('No luck.'))
    listWithUses.mockResolvedValue({ limit: 3, maps: [map('a', 'Docks', { mythosId: 'm1' })] })
    render(<Maps auth={auth} />)
    expect(await screen.findByRole('link', { name: 'Docks' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('No luck.')
  })
})
