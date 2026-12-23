// The stage on a Game page (VTTER-222): the GM moves to a scene in one click; every member sees the map the GM put up,
// read from the API, which sends each member the view they may see. A player never learns which scene is current.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Game, LiveView } from './api/types.ts'
import type { LiveTable } from './useLiveTable.ts'

vi.mock('./maps/StageMap.tsx', () => ({ default: ({ rev }: { rev: number }) => <p>Stage map at {rev}</p> }))
const stageImage = vi.fn(async () => ({ url: 'https://bucket.test/a', expiresIn: 300 }))
vi.mock('./api/client.ts', () => ({ gamesApi: { stageImage }, friendsApi: {}, mapsApi: {}, profileApi: {}, ApiError: class extends Error {} }))
vi.mock('./characters/current.ts', () => ({ characters: {}, characterRepository: () => ({}) }))

const { default: AdventureBlock } = await import('./AdventureBlock.tsx')
const { Stage } = await import('./GamePage.tsx')
const { DEFAULT_EMPTY_STAGE, emptyStageOf, registerEmptyStage } = await import('./engine/emptyStage.ts')

afterEach(() => { cleanup(); vi.clearAllMocks() })

const scene = (id: string, title: string) => ({
  id, title, type: 'exploration', readAloud: '', gmNotes: `${title} notes`, checks: [], rewards: [], enemies: [], npcs: [], stage: { kind: 'none' as const },
})
const info = { title: 'The Cold Bell', summary: 'A bell rings.', levelMin: 1, levelMax: 2 }
const game = (role: 'gm' | 'player'): Game => ({
  id: 'g1', name: 'Friday', role, members: [], solo: false, visibility: 'private', listed: false,
  adventure: { source: 'own', id: 'a' }, adventureInfo: info,
  adventureContent: role === 'gm' ? { ...info, scenes: [scene('vent', 'The vent'), scene('village', 'The village')], hooks: [], enemies: [], npcs: [] } : null,
} as unknown as Game)
const live = (stage: LiveView['stage']): LiveView => ({ rev: 4, gameSet: 'emberreach', table: { dread: { white: 2, red: 0, blue: 0 } }, canSetTable: true, stage, characters: [], lastChange: null })
const table = (stage: LiveView['stage']): LiveTable => ({ live: live(stage), error: null, connected: true, busy: false, logTick: 0, change: vi.fn(async () => true), end: vi.fn(async () => null), step: vi.fn(async () => true) })

const emptyLogo = () => screen.getByRole('img', { name: emptyStageOf('emberreach').logo.alt })

describe("the GM's scenes", () => {
  it('marks the current scene and moves to another in one click', () => {
    const t = table({ map: true, rev: 3, sceneId: 'vent', mapId: 'm1' })
    render(<AdventureBlock game={game('gm')} table={t} mapName={() => undefined} />)
    expect(screen.getAllByRole('button', { name: 'Move here' })).toHaveLength(1)
    expect(screen.getByText('Now')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Move here' }))
    expect(t.change).toHaveBeenCalledWith({ stage: { sceneId: 'village' } })
  })

  it('shows a player no scenes and no Move here button', () => {
    render(<AdventureBlock game={game('player')} table={table({ map: true, rev: 3 })} mapName={() => undefined} />)
    expect(screen.queryByRole('button', { name: 'Move here' })).not.toBeInTheDocument()
    expect(screen.queryByText(/notes/)).not.toBeInTheDocument()
    expect(screen.queryByText('The vent')).not.toBeInTheDocument()
    expect(screen.getByText('Your Game Master tells the story and shows you things on the stage.')).toBeInTheDocument()
  })
})

describe('the stage', () => {
  it("shows a player the map once one is up, read again at the stage's change number", async () => {
    render(<Stage game={game('player')} table={table({ map: true, rev: 3 })} maps={null} />)
    expect(await screen.findByText('Stage map at 3')).toBeInTheDocument()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })

  it('offers the GM a built-in map only while the scene that uses it is current (VTTER-225)', () => {
    const g = game('gm')
    g.adventureContent!.scenes[0].stage = { kind: 'map', map: { source: 'builtin', id: 'old-forge' } }
    const maps = [{ id: 'm1', name: 'Mine' }, { id: 'old-forge', name: 'The old forge', builtIn: true }, { id: 'mill', name: 'The mill', builtIn: true }]
    const options = () => screen.getAllByRole('option').map(o => o.textContent)
    const t = table({ map: false, rev: 3, sceneId: 'vent', mapId: null })
    render(<Stage game={g} table={t} maps={maps} />)
    expect(options()).toEqual(['Nothing', 'Map: Mine', 'Built-in map: The old forge'])
    fireEvent.change(screen.getByLabelText('On the stage'), { target: { value: 'old-forge' } })
    expect(t.change).toHaveBeenCalledWith({ stage: { sceneId: 'vent', mapId: 'old-forge' } })
    cleanup()
    render(<Stage game={g} table={table({ map: false, rev: 4, sceneId: 'village', mapId: null })} maps={maps} />)
    expect(options()).toEqual(['Nothing', 'Map: Mine'])
  })

  it("shows the GameSet's logo while the stage is empty, with no picker for a player (VTTER-260)", () => {
    render(<Stage game={game('player')} table={table({ map: false, rev: 0 })} maps={null} />)
    expect(emptyLogo()).toHaveAttribute('src', `/${emptyStageOf('emberreach').logo.image}`)
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })

  it("shows a made-up GameSet's own logo and backdrop, and the app's own for one that has none", () => {
    const remove = registerEmptyStage('made-up', { empty: {
      logo: { image: 'gamesets/made-up/crab.svg', alt: 'A crab' }, backdrop: { light: ['#ffffff', '#eeeeee'], dark: ['#000000'] },
    } })
    const of = (gameSet: string) => ({ ...game('player'), gameSet })
    const { rerender } = render(<Stage game={of('made-up')} table={table({ map: false, rev: 0 })} maps={null} />)
    const logo = screen.getByRole('img', { name: 'A crab' })
    expect(logo).toHaveAttribute('src', '/gamesets/made-up/crab.svg')
    expect(logo.parentElement!.style.getPropertyValue('--stage-light')).toContain('#ffffff, #eeeeee')
    expect(logo.parentElement!.style.getPropertyValue('--stage-dark')).toBe('#000000')
    remove()
    rerender(<Stage game={of('has-none')} table={table({ map: false, rev: 0 })} maps={null} />)
    expect(screen.getByRole('img', { name: DEFAULT_EMPTY_STAGE.logo.alt })).toHaveAttribute('src', `/${DEFAULT_EMPTY_STAGE.logo.image}`)
  })

  it('looks the same to a player whether or not the GM is on a scene, or has an image waiting', () => {
    const shown = (stage: LiveView['stage'], role: 'gm' | 'player' = 'player') => {
      const { container } = render(<Stage game={game(role)} table={table(stage)} maps={null} />)
      const html = container.querySelector('.stage-logo')!.outerHTML
      cleanup()
      return html
    }
    const before = shown({ map: false, rev: 0 })
    expect(shown({ map: false, rev: 9 })).toBe(before)
    expect(shown({ map: false, rev: 9, sceneId: 'vent', mapId: null }, 'gm')).toBe(before)
  })

  it('says over the stage why a change was refused', () => {
    render(<Stage game={game('player')} table={{ ...table({ map: false, rev: 0 }), error: 'Not yours' }} maps={null} />)
    expect(screen.getByRole('alert')).toHaveTextContent('Not yours')
  })

  it('lets the GM put another of their maps up, or none, without losing the scene', () => {
    const t = table({ map: false, rev: 0, sceneId: 'village', mapId: null })
    render(<Stage game={game('gm')} table={t} maps={[{ id: 'm2', name: 'The lair' }]} />)
    expect(emptyLogo()).toBeInTheDocument()
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'm2' } })
    expect(t.change).toHaveBeenCalledWith({ stage: { sceneId: 'village', mapId: 'm2' } })
  })
})

describe('an image on the stage (VTTER-223)', () => {
  const slides = (at: number, shown: boolean, count = 3) => ({ map: false, rev: 5, sceneId: 'vent', mapId: null, image: true, slides: { count, at, shown } })

  it('shows a player only the image, and asks for the link again only when the stage changes', async () => {
    const g = game('player')
    const { rerender } = render(<Stage game={g} table={table({ map: false, rev: 5, image: true })} maps={null} />)
    expect(await screen.findByRole('img')).toHaveAttribute('src', 'https://bucket.test/a')
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    rerender(<Stage game={g} table={table({ map: false, rev: 5, image: true })} maps={null} />)
    expect(stageImage).toHaveBeenCalledTimes(1)
    stageImage.mockResolvedValueOnce({ url: 'https://bucket.test/b', expiresIn: 300 })
    rerender(<Stage game={g} table={table({ map: false, rev: 6, image: true })} maps={null} />)
    await waitFor(() => expect(screen.getByRole('img')).toHaveAttribute('src', 'https://bucket.test/b'))
    expect(stageImage).toHaveBeenCalledTimes(2)
  })

  it('asks for nothing while no image is shown', () => {
    render(<Stage game={game('player')} table={table({ map: false, rev: 5 })} maps={null} />)
    expect(emptyLogo()).toBeInTheDocument()
    expect(stageImage).not.toHaveBeenCalled()
  })

  it('lets the GM show it, hide it and step through the deck, no further than its ends', async () => {
    const t = table(slides(0, false))
    const { rerender } = render(<Stage game={game('gm')} table={t} maps={[]} />)
    await screen.findByRole('img')
    expect(screen.getByText('1 of 3')).toBeInTheDocument()
    expect(screen.getByText('Only you see it')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Previous slide' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Show to players' }))
    expect(t.change).toHaveBeenCalledWith({ slide: { shown: true } })
    fireEvent.click(screen.getByRole('button', { name: 'Next slide' }))
    expect(t.change).toHaveBeenCalledWith({ slide: { at: 1 } })
    const last = table(slides(2, true))
    rerender(<Stage game={game('gm')} table={last} maps={[]} />)
    expect(screen.getByRole('button', { name: 'Next slide' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Hide from players' }))
    expect(last.change).toHaveBeenCalledWith({ slide: { shown: false } })
  })

  it("asks for the next slide's link only once the step is saved", async () => {
    const g = game('gm')
    const { rerender } = render(<Stage game={g} table={table(slides(0, false))} maps={[]} />)
    await screen.findByRole('img')
    rerender(<Stage game={g} table={{ ...table(slides(1, false)), busy: true }} maps={[]} />)
    expect(screen.getByText('2 of 3')).toBeInTheDocument()
    expect(stageImage).toHaveBeenCalledTimes(1)
    stageImage.mockResolvedValueOnce({ url: 'https://bucket.test/b', expiresIn: 300 })
    rerender(<Stage game={g} table={table(slides(1, false))} maps={[]} />)
    await waitFor(() => expect(screen.getByRole('img')).toHaveAttribute('src', 'https://bucket.test/b'))
    expect(stageImage).toHaveBeenCalledTimes(2)
  })

  it('has no steps for one image, and nothing to show or hide in a solo Game', async () => {
    render(<Stage game={game('gm')} table={table(slides(0, false, 1))} maps={[]} />)
    await screen.findByRole('img')
    expect(screen.queryByRole('button', { name: 'Next slide' })).not.toBeInTheDocument()
    cleanup()
    render(<Stage game={{ ...game('gm'), solo: true }} table={table(slides(0, true, 1))} maps={[]} />)
    await screen.findByRole('img')
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('says so when the image is gone', async () => {
    stageImage.mockRejectedValueOnce(new Error('404'))
    render(<Stage game={game('player')} table={table({ map: false, rev: 5, image: true })} maps={null} />)
    expect(await screen.findByText("The image isn't available.")).toBeInTheDocument()
  })

  it("lets the GM bring the scene's images back after another pick", () => {
    const g = game('gm')
    g.adventureContent!.scenes[0].stage = { kind: 'image', imageId: 'img-1' }
    const t = table({ map: false, rev: 5, sceneId: 'vent', mapId: null })
    render(<Stage game={g} table={t} maps={[]} />)
    const pick = screen.getByRole('combobox')
    expect(pick).toHaveValue('')
    fireEvent.change(pick, { target: { value: 'images' } })
    expect(t.change).toHaveBeenCalledWith({ stage: { sceneId: 'vent' } })
  })
})
