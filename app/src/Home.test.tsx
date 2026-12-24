// Home (VTTER-320, VTTER-317): the Game being played now, everything you have, and the ways in for someone with nothing.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HomeGame, OwnMythosShelf } from './api/types.ts'
import { gameSettingsOf } from '../../api/src/game-settings.ts'
import { DEFAULT_GAME_SET, gameSets } from './engine/gameSets.ts'
import { premadeOf } from './engine/premade.ts'

const at = '2026-01-01T00:00:00Z'
const api = {
  games: vi.fn(), stageImage: vi.fn(), saveGame: vi.fn(), mythos: vi.fn(), maps: vi.fn(), builtIns: vi.fn(), profile: vi.fn(), update: vi.fn(), characters: vi.fn(), saveCharacter: vi.fn(),
}
const navigate = vi.fn()
vi.mock('./api/client.ts', () => ({
  ApiError: class extends Error {},
  profileApi: { get: () => api.profile(), update: (p: unknown) => api.update(p) },
  gamesApi: { listNow: () => api.games(), stageImage: (id: string) => api.stageImage(id), save: (id: string, g: unknown) => api.saveGame(id, g) },
  mythosApi: { home: () => api.mythos() },
  mapsApi: { listWithUses: () => api.maps(), get: () => new Promise(() => {}) },
  builtInsApi: { list: () => api.builtIns() },
}))
vi.mock('./characters/current.ts', () => ({
  characters: { list: () => api.characters(), save: (id: string, s: object) => api.saveCharacter(id, s) }, characterRepository: () => ({ flush: async () => {} }),
}))
vi.mock('./characters/portrait.ts', () => ({ portraitApi: { urls: () => Promise.resolve({ c: 'https://pictures.test/tally' }), upload: async () => {} } }))
vi.mock('./characters/CharacterTools.tsx', () => ({ default: () => <p>Character tools</p> }))
vi.mock('./Friends.tsx', () => ({ FriendsOnline: () => null }))
vi.mock('./nav.ts', async original => ({ ...(await original<object>()), navigate: (to: string) => navigate(to) }))
vi.mock('./Shell.tsx', () => ({
  default: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
  LoadState: ({ state, reload, what }: { state: { status: string }; reload: () => void; what: string }) =>
    state.status === 'loading' ? <p>Loading {what}</p> : <button type="button" onClick={reload}>Try {what} again</button>,
}))

const { default: Home } = await import('./Home.tsx')
const { GameContext } = await import('./gameContext.ts')

const LABEL = gameSets().find(g => g.id === DEFAULT_GAME_SET)!.label
const game = (id: string, name: string, now: Partial<HomeGame['now']> = {}, extra: Partial<HomeGame> = {}) => ({
  id, name, solo: false, visibility: 'private', role: 'player', memberCount: 3, updatedAt: at, gameSet: DEFAULT_GAME_SET,
  now: { status: 'new', pausedAt: null, characterId: null, online: [], image: false, ...now }, ...extra,
})
const world = (id: string, title: string, updatedAt: string, sagas: OwnMythosShelf['sagas'] = []) =>
  ({ id, title, summary: `About ${title}`, gameSet: DEFAULT_GAME_SET, visibility: 'private', entryCount: 0, updatedAt, sagas, adventureCount: 0, mapCount: 0, mapId: null })
const builtIn = { id: 'first', gameSet: DEFAULT_GAME_SET, title: 'A First Night', summary: 'It has gone cold.', levelMin: 1, levelMax: 1, hours: '3-4', soloPlayable: true, image: 'scenes/first/a.webp' }
const tally = { id: 'c', name: 'Tally', level: 2, updatedAt: at }
const show = () => render(<Home auth={{} as never} name="Kit" />)

beforeEach(() => {
  for (const f of [...Object.values(api), navigate]) f.mockReset()
  api.games.mockResolvedValue([]); api.characters.mockResolvedValue([]); api.maps.mockResolvedValue({ maps: [], limit: 3 })
  api.mythos.mockResolvedValue({ mythos: [], loose: { sagas: 0, adventures: 0 } })
  api.builtIns.mockResolvedValue([builtIn]); api.saveGame.mockResolvedValue({})
  api.profile.mockResolvedValue({ displayName: 'Kit', gameMaster: false, playerId: 'TABLE-234567' })
  api.update.mockImplementation(async p => ({ displayName: 'Kit', playerId: 'TABLE-234567', ...p }))
  api.saveCharacter.mockImplementation(async (id: string, s: object) => ({ id, ...s }))
})
afterEach(cleanup)

describe('Home with something on it', () => {
  it('leads with the Game being played now, one tap from its table', async () => {
    api.characters.mockResolvedValue([tally])
    api.games.mockResolvedValue([
      game('later', 'Tuesday table', {}, { role: 'gm' }),
      game('now', 'Friday Night', { status: 'running', characterId: 'c', online: [{ playerId: 'a', displayName: 'Robin' }], image: true }),
    ])
    api.stageImage.mockResolvedValue({ url: 'https://pictures.test/stage', expiresIn: 1 })
    const { container } = show()
    const banner = await screen.findByRole('region', { name: 'Friday Night' })
    expect(within(banner).getByRole('link', { name: 'Go to the table' })).toHaveAttribute('href', '/games/now')
    expect(banner).toHaveTextContent('You play Tally. Robin is already at the table.')
    await waitFor(() => expect(container.querySelector('.home-banner img')).toHaveAttribute('src', 'https://pictures.test/stage'))
    const others = screen.getByRole('region', { name: 'Your other Games' })
    expect(within(others).getAllByRole('listitem')).toHaveLength(1)
    expect(others).toHaveTextContent("You're the GM")
    expect(others).toHaveTextContent('Not started yet')
  })

  it('does without the picture when it can’t be had', async () => {
    api.games.mockResolvedValue([game('now', 'Friday Night', { status: 'running', image: true })])
    api.stageImage.mockRejectedValue(new Error('gone'))
    const { container } = show()
    expect(await screen.findByRole('link', { name: 'Go to the table' })).toBeInTheDocument()
    await waitFor(() => expect(api.stageImage).toHaveBeenCalled())
    expect(container.querySelector('.home-banner img')).toBeNull()
  })

  it('shows the newest Mythos with its Sagas in order, one tap to the next two, and what is in none', async () => {
    const saga = { id: 's', title: 'Cold Islands', levels: [{ levelMin: 1, levelMax: 2 }], adventures: [
      { source: 'own' as const, id: 'a1', title: 'The Mutiny', levelMin: 1, levelMax: 1 }, { source: 'builtin' as const, id: 'first', title: 'A First Night', levelMin: 2, levelMax: 2 },
    ] }
    api.mythos.mockResolvedValue({
      mythos: [world('m1', 'Oldest', '1'), world('m2', 'Older', '2'), world('m3', 'Old', '3'), world('m4', 'The Shelf', '4', [saga])], loose: { sagas: 1, adventures: 4 },
    })
    show()
    const part = await screen.findByRole('region', { name: 'Your Mythos' })
    await within(part).findByText('The Shelf')
    const to = (name: string | RegExp) => within(part).getByRole('link', { name }).getAttribute('href')
    expect(to('Open The Shelf')).toBe('/mythos/m4')
    expect([to('Old'), to('Older')]).toEqual(['/mythos/m3', '/mythos/m2'])
    expect(within(part).queryByText('Oldest')).toBeNull()
    expect(to('See all 4 Mythos')).toBe('/mythos')
    expect(to('New Mythos')).toBe('/mythos/new')
    expect(to('New Saga in The Shelf')).toBe('/mythos/m4/sagas/new')
    expect([to('Cold Islands'), to('The Mutiny'), to('A First Night')]).toEqual(['/sagas/s', '/adventures/a1', '/adventures/built-in/first'])
    expect(to('1 Saga in no Mythos')).toBe('/sagas')
    expect(to('4 adventures in no Saga')).toBe('/adventures')
  })

  it('names each thing’s game, and keeps every way to start something', async () => {
    api.games.mockResolvedValue([game('g', 'Friday Night')])
    api.characters.mockResolvedValue([tally])
    api.maps.mockResolvedValue({ maps: [{ id: 'm', name: 'Shrine', size: 'small', width: 30, height: 30, updatedAt: at, gameSet: DEFAULT_GAME_SET, usedIn: [] }], limit: 3 })
    api.mythos.mockResolvedValue({ mythos: [world('w', 'The Shelf', '1')], loose: { sagas: 0, adventures: 0 } })
    const { container } = show()
    for (const name of ['Friday Night', 'Tally', 'Shrine']) expect(within((await screen.findByText(name)).closest('li')!).getByText(LABEL)).toBeInTheDocument()
    expect(within(container.querySelector<HTMLElement>('.home-mythos')!).getByText(LABEL)).toBeInTheDocument()
    const links = Object.fromEntries(screen.getAllByRole('link').map(a => [a.textContent, a.getAttribute('href')]))
    expect(links).toMatchObject({
      'New Game': '/adventures', 'Browse Games': '/games', 'New character': '/characters/new', 'New adventure': '/adventures/new', 'New map': '/maps/new', 'Test roller': '/roller',
    })
    expect(screen.getByText('Character tools')).toBeInTheDocument()
  })

  it('shows only the game picked, and what waits in another (VTTER-343)', async () => {
    const OTHER = gameSets().find(g => g.id !== DEFAULT_GAME_SET)!
    const map = (id: string, name: string, gameSet: string) => ({ id, name, size: 'small', width: 30, height: 30, updatedAt: at, gameSet, usedIn: [] })
    api.games.mockResolvedValue([game('a', 'Friday Night', {}, { role: 'gm' }), game('b', 'Rust Bowl', {}, { gameSet: OTHER.id, role: 'gm' }), game('c', 'Come along')])
    api.characters.mockResolvedValue([tally])
    api.maps.mockResolvedValue({ maps: [map('m', 'Shrine', DEFAULT_GAME_SET), map('n', 'Arena', OTHER.id)], limit: 3 })
    api.mythos.mockResolvedValue({ mythos: [world('w', 'The Shelf', '1')], loose: { sagas: 2, adventures: 0, byGameSet: { [DEFAULT_GAME_SET]: { sagas: 2, adventures: 0 } } } })
    render(<GameContext value={{ current: OTHER.id, offered: [DEFAULT_GAME_SET, OTHER.id], ready: true, pick: () => {} }}><Home auth={{} as never} name="Kit" /></GameContext>)
    expect(await screen.findByText('Rust Bowl')).toBeInTheDocument()
    expect(await screen.findByText('Arena')).toBeInTheDocument()
    for (const gone of ['Friday Night', 'Tally', 'Shrine', 'The Shelf', /in no Mythos/]) expect(screen.queryByText(gone)).toBeNull()
    const waiting = screen.getByRole('region', { name: 'Waiting for you in another game' })
    expect(waiting).toHaveTextContent('Come along')
    expect(waiting).toHaveTextContent(LABEL)
    expect(screen.queryByRole('link', { name: 'New character' })).toBeNull()
  })

  it('says one part failed, with a retry, and leaves the rest working', async () => {
    api.games.mockResolvedValue([game('g', 'Friday Night')])
    api.mythos.mockRejectedValueOnce(new Error('down')).mockResolvedValue({ mythos: [world('w', 'The Shelf', '1')], loose: { sagas: 0, adventures: 0 } })
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'Try your Mythos again' }))
    expect(await screen.findByText('The Shelf')).toBeInTheDocument()
    expect(screen.getByText('Friday Night')).toBeInTheDocument()
  })

  it('never takes a failed read for having nothing', async () => {
    api.games.mockRejectedValue(new Error('down'))
    show()
    expect(await screen.findByRole('button', { name: 'Try your Games again' })).toBeInTheDocument()
    expect(screen.queryByText('Join a friend\'s Game')).toBeNull()
  })

  it('shows five Games, then the rest when asked', async () => {
    api.games.mockResolvedValue(Array.from({ length: 7 }, (_, i) => game(`g${i}`, `Game ${i}`)))
    show()
    const more = await screen.findByRole('button', { name: 'Show 2 more' })
    expect(screen.queryByText('Game 6')).toBeNull()
    fireEvent.click(more)
    expect(screen.getByText('Game 6')).toBeInTheDocument()
  })

  it('reads the Games again when you come back to the tab', async () => {
    api.games.mockResolvedValueOnce([game('g', 'Friday Night')]).mockResolvedValue([game('g', 'Friday Night', { status: 'running' })])
    show()
    await screen.findByText('Not started yet')
    document.dispatchEvent(new Event('visibilitychange'))
    expect(await screen.findByRole('link', { name: 'Go to the table' })).toBeInTheDocument()
  })
})

describe('Home with nothing yet', () => {
  it('offers every way in', async () => {
    show()
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Welcome, Kit')
    const first = await screen.findByRole('region', { name: 'A First Night' })
    expect(first).toHaveTextContent('It has gone cold.')
    expect(screen.getByText('TABLE-234567')).toBeInTheDocument()
    for (const [name, href] of [['Or browse public Games', '/games'], ['New Mythos', '/mythos/new'], ['Just write one adventure', '/adventures/new'], ['Draw a map', '/maps/new'], ['Test roller', '/roller'], ['Make my own', '/characters/new']])
      expect(screen.getByRole('link', { name })).toHaveAttribute('href', href)
  })

  it('starts the first adventure alone in one tap', async () => {
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'Play it alone now' }))
    await waitFor(() => expect(navigate).toHaveBeenCalledWith(expect.stringMatching(/^\/games\//)))
    expect(api.saveGame.mock.calls[0][1]).toMatchObject({ solo: true, adventure: { source: 'builtin', id: 'first' } })
    expect(api.update).not.toHaveBeenCalled()
  })

  it('makes you a Game Master to run it for friends, but only once you agree', async () => {
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'Run it for friends' }))
    expect(screen.getByText(/makes you a Game Master/)).toBeInTheDocument()
    expect(api.update).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Create' }))
    await waitFor(() => expect(api.saveGame).toHaveBeenCalled())
    expect(api.update).toHaveBeenCalledWith({ gameMaster: true })
    expect(api.saveGame.mock.calls[0][1]).toMatchObject({ solo: false, ...(gameSettingsOf(DEFAULT_GAME_SET).length ? { settings: expect.anything() } : {}) })
  })

  it('gives you a copy of a ready-made character', async () => {
    const [one] = premadeOf(DEFAULT_GAME_SET)
    show()
    fireEvent.click(await screen.findByRole('button', { name: new RegExp(String(one.sheet.name)) }))
    await waitFor(() => expect(navigate).toHaveBeenCalledWith(expect.stringMatching(/^\/characters\//)))
    expect(api.saveCharacter.mock.calls[0][1]).toEqual(one.sheet)
  })

  it('keeps the first adventure for someone who has a character but no Game', async () => {
    api.characters.mockResolvedValue([tally])
    show()
    expect(await screen.findByRole('button', { name: 'Play it alone now' })).toBeInTheDocument()
    expect(await screen.findByText('Tally')).toBeInTheDocument()
  })
})
