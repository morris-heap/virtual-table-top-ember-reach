// The built-in adventure page (VTTER-237): the summary first, the scenes only after the spoiler button.
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const summary = { id: 'cold-bell', title: 'The Cold Bell', summary: 'A bell rings under the lake.', levelMin: 1, levelMax: 2, hours: '3', soloPlayable: true }
const full = {
  ...summary,
  scenes: [{ id: 'bell', title: 'Under the lake', type: 'exploration', text: 'The bell is cursed.', enemies: [], npcs: [] }],
  hooks: ['The abbot lied.'], enemies: [], npcs: [],
}
const fetchFull = vi.fn(() => Promise.resolve(full))

vi.mock('./api/client.ts', () => {
  class ApiError extends Error { status = 404 }
  return {
    ApiError,
    profileApi: { get: () => Promise.resolve({ displayName: 'Kit', gameMaster: false }) },
    builtInsApi: {
      get: (slug: string) => slug === 'cold-bell' ? Promise.resolve(summary) : Promise.reject(new ApiError('Not found')),
      full: fetchFull,
    },
  }
})
vi.mock('./StartGame.tsx', () => ({ default: () => <button type="button">Play solo</button> }))
vi.mock('./Shell.tsx', () => ({
  default: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
  LoadState: () => <p>Loading</p>,
}))

const { default: AdventureView } = await import('./AdventureView.tsx')

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('a built-in adventure page', () => {
  it('shows the title, level range and summary, and fetches no scenes until asked', async () => {
    render(<AdventureView auth={{} as never} slug="cold-bell" />)
    expect(await screen.findByRole('heading', { name: 'The Cold Bell' })).toBeInTheDocument()
    expect(screen.getByText('A bell rings under the lake.')).toBeInTheDocument()
    expect(screen.getByText(/Levels 1–2/)).toBeInTheDocument()
    expect(screen.queryByText('The bell is cursed.')).not.toBeInTheDocument()
    expect(fetchFull).not.toHaveBeenCalled()
  })

  it('fetches and shows the full adventure when the spoiler button is pressed', async () => {
    render(<AdventureView auth={{} as never} slug="cold-bell" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Show the full adventure (spoilers)' }))
    // A scene's old one `text` field shows as GM notes (VTTER-222).
    expect(await screen.findByText(/The bell is cursed\./)).toHaveTextContent('GM notes: The bell is cursed.')
    expect(screen.getByText('The abbot lied.')).toBeInTheDocument()
    expect(fetchFull).toHaveBeenCalledOnce()
    expect(fetchFull).toHaveBeenCalledWith('cold-bell')
    expect(screen.queryByRole('button', { name: /spoilers/ })).not.toBeInTheDocument()
  })

  it('says so when there is no such adventure', async () => {
    render(<AdventureView auth={{} as never} slug="nope" />)
    expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't find that adventure.")
  })
})
