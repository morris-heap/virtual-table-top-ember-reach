// The stage on a Game page (VTTER-222): the GM moves to a scene in one click; every member sees the map the GM put up,
// read from the API, which sends each member the view they may see. A player never learns which scene is current.
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Game, LiveView } from './api/types.ts'
import type { LiveTable } from './useLiveTable.ts'

vi.mock('./maps/StageMap.tsx', () => ({ default: ({ rev }: { rev: number }) => <p>Stage map at {rev}</p> }))
vi.mock('./api/client.ts', () => ({ gamesApi: {}, friendsApi: {}, mapsApi: {}, profileApi: {}, ApiError: class extends Error {} }))
vi.mock('./characters/current.ts', () => ({ characters: {}, characterRepository: () => ({}) }))

const { AdventureBlock, Stage } = await import('./GamePage.tsx')

afterEach(() => cleanup())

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
const table = (stage: LiveView['stage']): LiveTable => ({ live: live(stage), error: null, connected: true, busy: false, logTick: 0, change: vi.fn(async () => true), end: vi.fn(async () => null) })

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

  it('says so while the stage is empty, with no picker for a player', () => {
    render(<Stage game={game('player')} table={table({ map: false, rev: 0 })} maps={null} />)
    expect(screen.getByText('Nothing is on the stage.')).toBeInTheDocument()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })

  it('says over the stage why a change was refused', () => {
    render(<Stage game={game('player')} table={{ ...table({ map: false, rev: 0 }), error: 'Not yours' }} maps={null} />)
    expect(screen.getByRole('alert')).toHaveTextContent('Not yours')
  })

  it('lets the GM put another of their maps up, or none, without losing the scene', () => {
    const t = table({ map: false, rev: 0, sceneId: 'village', mapId: null })
    render(<Stage game={game('gm')} table={t} maps={[{ id: 'm2', name: 'The lair' }]} />)
    expect(screen.getByText('Nothing is on the stage.')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'm2' } })
    expect(t.change).toHaveBeenCalledWith({ stage: { sceneId: 'village', mapId: 'm2' } })
  })
})
