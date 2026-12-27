// A friend's Saga (VTTER-236): shared adventures link to the friend's copy, unshared ones are a bare placeholder.
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const ID = '11111111-1111-4111-8111-111111111111'
const ADV = '44444444-4444-4444-8444-444444444444'
const WORLD = '22222222-2222-4222-8222-222222222222'
vi.mock('./api/client.ts', () => ({
  ApiError: class extends Error {},
  friendsApi: {
    saga: () => Promise.resolve({
      id: ID, title: 'The Long Dark', summary: 'Three islands', gameSet: 'emberreach', visibility: 'friends', updatedAt: 'x',
      mythosId: WORLD, mythos: { id: WORLD, title: 'The Shattered Isles' },
      adventures: [
        { source: 'own', id: ADV, title: 'Shared one', summary: '', levelMin: 1, levelMax: 2 },
        { hidden: true },
        { source: 'builtin', id: 'pocketwarden', title: 'The Pocketwarden', summary: '', levelMin: 1, levelMax: 10 },
      ],
    }),
  },
}))
vi.mock('./Shell.tsx', () => ({
  default: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
  LoadState: () => <p>Loading</p>,
}))

const { default: FriendSaga } = await import('./FriendSaga.tsx')

afterEach(cleanup)

describe('FriendSaga', () => {
  it('shows shared adventures with their levels and a placeholder for the rest', async () => {
    render(<FriendSaga auth={{} as never} playerId="EMBER-AAAAB" id={ID} />)
    expect(await screen.findByRole('heading', { name: 'The Long Dark' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Shared one' })).toHaveAttribute('href', `/friends/EMBER-AAAAB/adventures/${ADV}`)
    expect(screen.getByText('Levels 1–2')).toBeInTheDocument()
    expect(screen.getByText('Not shared with you')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'The Pocketwarden' })).toHaveAttribute('href', '/adventures/built-in/pocketwarden')
    expect(screen.getByText('Any level')).toBeInTheDocument()
    // Only its author can export it (VTTER-324).
    expect(screen.queryByRole('button', { name: 'Export' })).not.toBeInTheDocument()
  })

  it('links the world it is set in, when the friend shared it (VTTER-239)', async () => {
    render(<FriendSaga auth={{} as never} playerId="EMBER-AAAAB" id={ID} />)
    expect(await screen.findByRole('link', { name: 'The Shattered Isles' })).toHaveAttribute('href', `/friends/EMBER-AAAAB/mythos/${WORLD}`)
  })
})
