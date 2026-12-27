// What a signed-out visitor sees at a link that needs an account (VTTER-334).
import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from './App.tsx'
import type { Auth, AuthState } from './auth/useAuth.ts'
import { storageKey } from './product.ts'

const GAME = '/games/44444444-4444-4444-8444-444444444444'
const auth = vi.hoisted(() => ({ state: { status: 'signedOut' } as unknown }))
vi.mock('./auth/useAuth.ts', () => ({ useAuth: () => ({ state: auth.state, signIn: vi.fn(), signUp: vi.fn(), signInWith: vi.fn(), signOut: vi.fn() }) as Auth }))
vi.mock('./front/dive.ts', () => ({ startDive: () => ({ pause: vi.fn(), sound: vi.fn(), stop: vi.fn() }) }))
vi.mock('./Roller.tsx', () => ({ default: () => <p>The roller</p> }))
vi.mock('./GamePage.tsx', () => ({ default: ({ id }: { id: string }) => <p>Game {id}</p> }))
vi.mock('./GameProvider.tsx', () => ({ default: ({ children }: { children: React.ReactNode }) => children }))

function open(path: string, state: AuthState = { status: 'signedOut' }) {
  auth.state = state
  history.replaceState(null, '', path)
  return render(<App />)
}

beforeEach(() => {
  sessionStorage.clear()
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  vi.stubGlobal('scrollTo', vi.fn())
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); history.replaceState(null, '', '/') })

it('tells a visitor with a Game link to sign in to join, and nothing about the Game', () => {
  const fetcher = vi.fn()
  vi.stubGlobal('fetch', fetcher)
  open(GAME)
  expect(screen.getByText(/You were sent to a Game/)).toBeInTheDocument()
  expect(fetcher).not.toHaveBeenCalled()
})

it("says a friend's shared adventure needs an account", () => {
  open('/friends/EMBER-7K2Q9F/adventures/44444444-4444-4444-8444-444444444444')
  expect(screen.getByText(/The page you opened needs an account/)).toBeInTheDocument()
})

it('says nothing about a link on the front page itself', () => {
  open('/')
  expect(screen.getAllByRole('button', { name: 'Create free account' })).not.toHaveLength(0)
  expect(screen.queryByText(/You were sent|needs an account/)).not.toBeInTheDocument()
})

it('shows a failed sign-in beside the link it was for', () => {
  open(GAME, { status: 'signedOut', error: 'Sign-in cancelled or failed' })
  expect(screen.getByRole('alert')).toHaveTextContent('Sign-in cancelled or failed')
  expect(screen.getByText(/You were sent to a Game/)).toBeInTheDocument()
})

it('shows the front page for a link even to someone who was trying the roller, who can still go back to it', async () => {
  sessionStorage.setItem(storageKey('guest'), '1')
  open(GAME)
  expect(screen.queryByText('The roller')).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: /no account needed/ }))
  expect(screen.getByText('The roller')).toBeInTheDocument()
  expect(location.pathname).toBe('/')
})

it('opens the Game that sign-in put back in the address', () => {
  const { rerender } = open('/', { status: 'loading' })
  act(() => { history.replaceState(null, '', GAME); auth.state = { status: 'signedIn', user: { sub: 'me', name: 'Kit' } } })
  rerender(<App />)
  expect(screen.getByText(`Game ${GAME.split('/')[2]}`)).toBeInTheDocument()
})
