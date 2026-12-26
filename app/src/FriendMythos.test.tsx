// A friend's Mythos (VTTER-239): read-only, grouped by type. The API sends no GM notes, so none can show.
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const ID = '11111111-1111-4111-8111-111111111111'
vi.mock('./api/client.ts', () => ({
  ApiError: class extends Error {},
  friendsApi: {
    mythos: () => Promise.resolve({
      id: ID, title: 'The Shattered Isles', summary: 'Islands adrift', gameSet: 'emberreach', visibility: 'friends', updatedAt: 'x',
      entries: [
        { id: 'tide-court', type: 'faction', name: 'The Tide Court', text: 'Rulers of the shallows' },
        { id: 'ashfall', type: 'region', name: 'Ashfall', text: 'Grey shores' },
      ],
    }),
  },
}))
vi.mock('./Shell.tsx', () => ({
  default: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
  LoadState: () => <p>Loading</p>,
}))

const { default: FriendMythos } = await import('./FriendMythos.tsx')

afterEach(cleanup)

describe('FriendMythos', () => {
  it('shows the entries grouped by type, read-only, with no GM notes', async () => {
    render(<FriendMythos auth={{} as never} playerId="EMBER-AAAAB" id={ID} />)
    expect(await screen.findByRole('heading', { name: 'The Shattered Isles' })).toBeInTheDocument()
    // Only its author can export it (VTTER-324).
    expect(screen.queryByRole('button', { name: 'Export' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 3 }).map(h => h.textContent)).toEqual(['Region', 'Faction'])
    expect(screen.getByText('Rulers of the shallows')).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.queryByText(/GM notes/)).toBeNull()
  })
})
