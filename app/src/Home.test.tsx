// Home (VTTER-144): Games, characters, adventures, Sagas (VTTER-236) and maps, each labeled with its GameSet.
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const at = '2026-01-01T00:00:00Z'
vi.mock('./api/client.ts', () => ({
  ApiError: class extends Error {},
  profileApi: { get: () => Promise.resolve({ displayName: 'Kit', gameMaster: false }) },
  gamesApi: { list: () => Promise.resolve([{ id: 'g', name: 'Friday Night', solo: true, visibility: 'private', memberCount: 1 }]) },
  adventuresApi: { list: () => Promise.resolve([{ id: 'a', title: 'The vent', levelMin: 1, levelMax: 2, visibility: 'private', updatedAt: at }]) },
  sagasApi: { list: () => Promise.resolve([{ id: 's', title: 'The Long Dark', summary: '', gameSet: 'emberreach', visibility: 'private', adventureCount: 2, updatedAt: at }]) },
  mapsApi: { list: () => Promise.resolve({ maps: [{ id: 'm', name: 'Shrine', size: 'small', width: 30, height: 30, updatedAt: at }], limit: 3 }) },
}))
vi.mock('./characters/current.ts', () => ({
  characters: { list: () => Promise.resolve([{ id: 'c', name: 'Ursa', level: 1, ancestry: 'Wildkin', calling: 'Driftchaser', updatedAt: at }]) },
}))
vi.mock('./characters/portrait.ts', () => ({ portraitApi: { urls: () => Promise.resolve({}) } }))
vi.mock('./characters/CharacterTools.tsx', () => ({ default: () => null }))
vi.mock('./Friends.tsx', () => ({ FriendsOnline: () => null }))
vi.mock('./Shell.tsx', () => ({
  default: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
  LoadState: () => <p>Loading</p>,
}))

const { default: Home } = await import('./Home.tsx')

afterEach(cleanup)

describe('Home', () => {
  it('lists each Game, character, adventure, Saga and map with its game', async () => {
    render(<Home auth={{} as never} name="Kit" />)
    for (const name of ['Friday Night', 'Ursa', 'The vent', 'The Long Dark', 'Shrine']) {
      const row = (await screen.findByText(name)).closest('li')!
      expect(within(row).getByText('Emberreach')).toBeInTheDocument()
    }
  })

  it('starts a new map and a new character from Home', () => {
    render(<Home auth={{} as never} name="Kit" />)
    expect(screen.getByRole('link', { name: 'New map' })).toHaveAttribute('href', '/maps/new')
    expect(screen.getByRole('link', { name: 'New character' })).toHaveAttribute('href', '/characters/new')
    expect(screen.getByRole('link', { name: 'New Saga' })).toHaveAttribute('href', '/sagas/new')
  })
})
