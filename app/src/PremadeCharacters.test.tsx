// Starting from a pre-made character (VTTER-227), with made-up GameSets: one that has two and one that has none.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readSheetDefinition, registerSheetDefinition } from '../../api/src/sheet-definition.ts'
import { DEFAULT_GAME_SET } from './engine/gameSets.ts'
import { premadeOf, registerPremade } from './engine/premade.ts'

const mocks = vi.hoisted(() => ({ list: vi.fn(), save: vi.fn(), flush: vi.fn(), upload: vi.fn(), setCharacter: vi.fn(), navigate: vi.fn() }))
vi.mock('./characters/current.ts', () => ({
  characters: { list: mocks.list, save: mocks.save, get: vi.fn(), remove: vi.fn() },
  characterRepository: () => ({ flush: mocks.flush }),
}))
vi.mock('./api/client.ts', () => ({
  ApiError: class extends Error {},
  gamesApi: { setCharacter: mocks.setCharacter, clearCharacter: vi.fn() }, friendsApi: {}, profileApi: {},
}))
vi.mock('./characters/portrait.ts', () => ({ portraitApi: { urls: () => Promise.resolve({}), upload: mocks.upload } }))
vi.mock('./characters/CharacterTools.tsx', () => ({ default: () => null }))
vi.mock('./characters/SheetEditor.tsx', () => ({ default: () => null }))
vi.mock('./LiveTable.tsx', () => ({ default: () => null }))
vi.mock('./nav.ts', () => ({ navigate: mocks.navigate }))
vi.mock('./Shell.tsx', () => ({
  default: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
  LoadState: () => <p>Loading</p>,
}))

const { default: PremadeCharacters } = await import('./PremadeCharacters.tsx')
const { default: Characters } = await import('./Characters.tsx')
const { default: CharacterPage } = await import('./CharacterPage.tsx')
const { MyCharacter } = await import('./GamePage.tsx')

const sheetOf = (gameSet: string) => readSheetDefinition(gameSet, {
  rulesVersion: '7', levels: { min: 2, max: 3 }, summary: ['frame'],
  fields: [{ id: 'frame', label: 'Frame', type: 'text' }, { id: 'log', label: 'Log', type: 'text' }],
})
const TWO = {
  characters: [
    { id: 'kestrel', pitch: 'Fast and fragile.', tag: 'Quirk: Hums', sheet: { name: 'Kestrel', frame: 'Scout' }, adds: { log: ['Quirk: Hums', 'It never stops.'] } },
    { id: 'anvil', pitch: 'Slow and sure.', portrait: 'portraits/anvil.webp', sheet: { name: 'Anvil', level: 3, frame: 'Hauler', log: 'Rusty.' } },
  ],
}
const undo: (() => void)[] = []
const choose = (name: string) => fireEvent.click(screen.getByRole('button', { name: `Choose ${name}` }))

beforeEach(() => {
  undo.push(registerSheetDefinition(sheetOf('two')), registerPremade('two', TWO), registerSheetDefinition(sheetOf('none')))
  mocks.save.mockImplementation(async (id: string, sheet: object) => ({ ...sheet, id, updatedAt: 'now' }))
})
afterEach(() => {
  cleanup()
  vi.resetAllMocks()
  vi.unstubAllGlobals()
  for (const back of undo.splice(0).reverse()) back()
})

describe('the list of pre-made characters', () => {
  it('shows each one of a GameSet that has two, in that game’s own words', () => {
    render(<PremadeCharacters gameSet="two" open onCreated={() => {}} />)
    const [kestrel, anvil, ...more] = screen.getAllByRole('listitem')
    expect(more).toEqual([])
    for (const text of ['Kestrel', 'Level 2 · Scout', 'Fast and fragile.', 'Quirk: Hums']) expect(within(kestrel).getByText(text)).toBeInTheDocument()
    expect(within(anvil).getByText('Level 3 · Hauler')).toBeInTheDocument()
  })

  it('is not there for a GameSet that has none', () => {
    const { container } = render(<PremadeCharacters gameSet="none" open onCreated={() => {}} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('saves a copy under a new id each time, with nothing marking it as pre-made', async () => {
    const created = vi.fn()
    render(<PremadeCharacters gameSet="two" open onCreated={created} />)
    choose('Kestrel')
    await waitFor(() => expect(created).toHaveBeenCalledTimes(1))
    choose('Kestrel')
    await waitFor(() => expect(created).toHaveBeenCalledTimes(2))
    const [[first, sheet], [second]] = mocks.save.mock.calls
    expect(first).not.toBe(second)
    expect(sheet).toEqual({ rulesVersion: '7', name: 'Kestrel', level: 2, frame: 'Scout', log: 'Quirk: Hums\nIt never stops.' })
    expect(mocks.upload).not.toHaveBeenCalled()
  })

  it('copies the portrait of one that has it, once the character is saved, and does without if that fails', async () => {
    const fetched = vi.fn(async (_url: string) => ({ blob: async () => new Blob(['x'], { type: 'image/webp' }) }))
    vi.stubGlobal('fetch', fetched)
    mocks.upload.mockRejectedValueOnce(new Error('No store'))
    const created = vi.fn()
    render(<PremadeCharacters gameSet="two" open onCreated={created} />)
    choose('Anvil')
    await waitFor(() => expect(created).toHaveBeenCalled())
    expect(fetched).toHaveBeenCalledWith('/portraits/anvil.webp')
    expect(mocks.upload).toHaveBeenCalledWith(mocks.save.mock.calls[0][0], expect.objectContaining({ type: 'image/webp' }))
    expect(mocks.flush.mock.invocationCallOrder[0]).toBeLessThan(mocks.upload.mock.invocationCallOrder[0])
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('says why a copy failed, and lets you try again', async () => {
    mocks.save.mockRejectedValueOnce(new Error('Storage is full'))
    const created = vi.fn()
    render(<PremadeCharacters gameSet="two" open onCreated={created} />)
    choose('Kestrel')
    expect(await screen.findByRole('alert')).toHaveTextContent('Storage is full')
    expect(created).not.toHaveBeenCalled()
    choose('Kestrel')
    await waitFor(() => expect(created).toHaveBeenCalled())
  })
})

describe('where they are offered', () => {
  const premade = premadeOf(DEFAULT_GAME_SET)
  const { name } = premade[0].sheet
  const list = () => screen.queryByText('Start from a pre-made character')?.closest('details') ?? null

  it('is on Characters, open while you have none, and opens the copy', async () => {
    mocks.list.mockResolvedValue([])
    render(<Characters auth={{} as never} />)
    await screen.findByText('Start from a pre-made character')
    expect(list()).toHaveAttribute('open')
    expect(within(list()!).getAllByRole('listitem')).toHaveLength(premade.length)
    choose(name)
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith(`/characters/${mocks.save.mock.calls[0][0]}`))
  })

  it('is folded away on Characters once you have one', async () => {
    mocks.list.mockResolvedValue([{ id: 'a', name: 'Ursa', level: 1, updatedAt: 'now' }])
    render(<Characters auth={{} as never} />)
    await screen.findByText('Ursa')
    expect(list()).not.toHaveAttribute('open')
  })

  it('is on the new character page, unless the GameSet has none', () => {
    render(<CharacterPage auth={{} as never} id="new" />)
    expect(list()).toHaveAttribute('open')
    cleanup()
    undo.push(registerPremade(DEFAULT_GAME_SET, { characters: [] }))
    render(<CharacterPage auth={{} as never} id="new" />)
    expect(list()).toBeNull()
    expect(screen.queryByRole('region', { name: 'Pre-made characters' })).toBeNull()
  })

  describe('in a Game', () => {
    const game = (gameSet: string) => ({ id: 'g', gameSet, members: [{ playerId: 'P', displayName: 'Kit', role: 'player', character: null, mine: true }] }) as never

    it('brings the copy to the table in one click, once the API has it', async () => {
      mocks.list.mockResolvedValue([])
      mocks.setCharacter.mockResolvedValue('the changed Game')
      const onChange = vi.fn()
      render(<MyCharacter game={game('two')} onChange={onChange} />)
      await screen.findByText('Start from a pre-made character')
      choose('Kestrel')
      await waitFor(() => expect(onChange).toHaveBeenCalledWith('the changed Game'))
      expect(mocks.setCharacter).toHaveBeenCalledWith('g', mocks.save.mock.calls[0][0])
      expect(mocks.flush.mock.invocationCallOrder[0]).toBeLessThan(mocks.setCharacter.mock.invocationCallOrder[0])
    })

    it('leaves the copy there to pick when bringing it fails', async () => {
      mocks.list.mockResolvedValue([])
      mocks.setCharacter.mockRejectedValue(new Error('This Game is full'))
      render(<MyCharacter game={game('two')} onChange={() => {}} />)
      await screen.findByText('Start from a pre-made character')
      choose('Kestrel')
      expect(await screen.findByRole('alert')).toHaveTextContent('This Game is full')
      expect(screen.getByRole('option', { name: /Kestrel/ })).toBeInTheDocument()
      expect(mocks.save).toHaveBeenCalledTimes(1)
    })

    it('offers the Game’s own GameSet’s, and none to a player who has a character', async () => {
      mocks.list.mockResolvedValue([])
      render(<MyCharacter game={game('none')} onChange={() => {}} />)
      await screen.findByText(/You have no characters yet/)
      expect(list()).toBeNull()
      cleanup()
      mocks.list.mockResolvedValue([{ id: 'a', name: 'Ursa', level: 2, updatedAt: 'now' }])
      render(<MyCharacter game={game('two')} onChange={() => {}} />)
      await screen.findByRole('option', { name: /Ursa/ })
      expect(list()).toBeNull()
    })
  })
})
