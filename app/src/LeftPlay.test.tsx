// A character who has left play (VTTER-159, decision 2026-12-18): its own group on the Characters list, out of the Game
// character picker, and a Return to play on its page that clears the mark after a confirm.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseSheet } from '../../api/src/sheet.ts'

const at = '2026-01-01T00:00:00Z'
const died = { cause: 'died', at: '2026-12-18T19:00:00.000Z' }
const lost = { cause: 'lost-to-chaos', at: '2026-12-18T19:00:00.000Z' }
const summary = (id: string, name: string, leftPlay?: object) =>
  ({ id, name, level: 2, ancestry: 'Wildkin', calling: 'Driftchaser', updatedAt: at, ...(leftPlay ? { leftPlay } : {}) })

const list = vi.fn()
const save = vi.fn()
vi.mock('./characters/current.ts', () => ({
  characters: { list: () => list(), get: vi.fn(), save: (...a: unknown[]) => save(...a), remove: vi.fn() },
  characterRepository: () => ({ flush: async () => {} }),
}))
vi.mock('./api/client.ts', () => ({
  ApiError: class extends Error {},
  gamesApi: { setCharacter: vi.fn(), clearCharacter: vi.fn() }, friendsApi: {}, profileApi: {},
}))
vi.mock('./characters/portrait.ts', () => ({ portraitApi: { urls: () => Promise.resolve({}) } }))
vi.mock('./characters/CharacterTools.tsx', () => ({ default: () => null }))
vi.mock('./characters/SheetEditor.tsx', () => ({ default: ({ character }: { character: { name: string } }) => <p>Sheet of {character.name}</p> }))
vi.mock('./LiveTable.tsx', () => ({ default: () => null }))
vi.mock('./Shell.tsx', () => ({
  default: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
  LoadState: () => <p>Loading</p>,
}))

const { default: Characters } = await import('./Characters.tsx')
const { MyCharacter } = await import('./GamePage.tsx')
const { default: CharacterPage } = await import('./CharacterPage.tsx')
const { characters } = await import('./characters/current.ts')

beforeEach(() => { list.mockReset(); save.mockReset() })
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('the Characters list', () => {
  it('shows characters out of play in their own group below, tagged with the cause, still openable', async () => {
    list.mockResolvedValue([summary('a', 'Ursa'), summary('b', 'Bram', died), summary('c', 'Cael', lost)])
    render(<Characters auth={{} as never} />)
    const group = await screen.findByRole('region', { name: 'No longer in play' })
    expect(within(group).getByRole('link', { name: 'Bram' })).toHaveAttribute('href', expect.stringContaining('/characters/b'))
    expect(within(within(group).getByText('Bram').closest('li')!).getByText('Died')).toBeInTheDocument()
    expect(within(within(group).getByText('Cael').closest('li')!).getByText('Lost to chaos')).toBeInTheDocument()
    const active = screen.getByRole('region', { name: 'Characters' })
    expect(within(active).getByText('Ursa')).toBeInTheDocument()
    expect(within(active).queryByText('Bram')).toBeNull()
    // The group comes after the active list.
    expect(active.compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('hides the group when every character is in play', async () => {
    list.mockResolvedValue([summary('a', 'Ursa')])
    render(<Characters auth={{} as never} />)
    await screen.findByText('Ursa')
    expect(screen.queryByText('No longer in play')).toBeNull()
  })
})

describe('the Game character picker', () => {
  const game = { id: 'g', members: [{ playerId: 'P', displayName: 'Kit', role: 'player', character: null, mine: true }] } as never

  it('leaves out a character who is no longer in play', async () => {
    list.mockResolvedValue([summary('a', 'Ursa'), summary('b', 'Bram', died)])
    render(<MyCharacter game={game} onChange={() => {}} />)
    await screen.findByRole('option', { name: /Ursa/ })
    expect(screen.queryByRole('option', { name: /Bram/ })).toBeNull()
  })

  it('says so when none of your characters is in play', async () => {
    list.mockResolvedValue([summary('b', 'Bram', died)])
    render(<MyCharacter game={game} onChange={() => {}} />)
    expect(await screen.findByText(/None of your characters is still in play/)).toBeInTheDocument()
    expect(screen.queryByRole('combobox')).toBeNull()
  })
})

describe('the character page', () => {
  const character = { ...parseSheet({ name: 'Bram' }), id: '07d4aa30-1872-4329-a58c-f65830eb5c25', createdAt: at, updatedAt: at }

  it('shows the cause, and Return to play clears the mark only after a confirm', async () => {
    vi.mocked(characters.get).mockResolvedValueOnce({ ...character, leftPlay: died }).mockResolvedValue(character)
    save.mockResolvedValue(character)
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    render(<CharacterPage auth={{} as never} id={character.id} />)

    expect(await screen.findByText('Died')).toBeInTheDocument()
    expect(screen.getByText('Sheet of Bram')).toBeInTheDocument() // still readable
    const button = screen.getByRole('button', { name: 'Return to play' })

    fireEvent.click(button)
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(save).not.toHaveBeenCalled()

    fireEvent.click(button)
    await waitFor(() => expect(save).toHaveBeenCalledWith(character.id, expect.objectContaining({ leftPlay: null })))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Return to play' })).toBeNull())
  })

  it('shows no banner for a character in play', async () => {
    vi.mocked(characters.get).mockResolvedValue(character)
    render(<CharacterPage auth={{} as never} id={character.id} />)
    await screen.findByText('Sheet of Bram')
    expect(screen.queryByRole('button', { name: 'Return to play' })).toBeNull()
  })
})
