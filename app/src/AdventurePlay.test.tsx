// Where a Game is in its adventure (VTTER-230): what each member reads, and the GM's steps.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { gamesApi } from './api/client.ts'
import type { Game, LiveView } from './api/types.ts'
import { AdventureProgress, PlayBar } from './AdventurePlay.tsx'
import type { LiveTable } from './useLiveTable.ts'

vi.mock('./api/client.ts', () => ({
  gamesApi: { upNext: vi.fn(async () => ({ sagas: [{ saga: 'The Drift', adventure: { source: 'own', id: 'o2' }, title: 'The long way down' }] })) },
  builtInsApi: { list: vi.fn(async () => [{ id: 'b1', title: 'The Cold Bell', soloPlayable: false }, { id: 'b2', title: 'Alone', soloPlayable: true }, { id: 'b3', title: 'Mechs', gameSet: 'other', soloPlayable: true }]) },
  adventuresApi: { list: vi.fn(async () => [{ id: 'o1', title: 'Mine' }, { id: 'o2', title: 'The long way down' }]) },
  ApiError: class extends Error {},
}))

type Play = NonNullable<LiveView['play']>
const game = (role: 'gm' | 'player', patch: Partial<Game> = {}): Game => ({
  id: 'g1', name: 'Friday', role, solo: false, members: [
    { playerId: 'P0', displayName: 'Gia', role: 'gm', mine: role === 'gm', character: null },
    { playerId: 'P1', displayName: 'Ana', role: 'player', mine: role === 'player', character: { id: 'c1', name: 'Ash', level: 1 } },
    { playerId: 'P2', displayName: 'Ben', role: 'player', mine: false, character: null },
  ], ...patch,
} as unknown as Game)
const table = (play: Partial<Play>, patch: Partial<LiveTable> = {}): LiveTable => ({
  live: { rev: 1, gameSet: 'emberreach', table: {}, characters: [], play: { status: 'new', session: 0, played: [], ...play } } as unknown as LiveView,
  error: null, connected: true, busy: false, logTick: 0, change: vi.fn(async () => true), end: vi.fn(async () => null), step: vi.fn(async () => true), ...patch,
})
const played = [{ title: 'The Pocketwarden', startedAt: '2026-12-01T12:00:00Z', endedAt: '2026-12-15T12:00:00Z' }]
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const press = (name: string | RegExp) => act(async () => { fireEvent.click(button(name)) })

afterEach(cleanup)

describe('PlayBar', () => {
  it('is out of the way while a session runs, and with an API that says nothing', () => {
    expect(render(<PlayBar game={game('gm')} table={table({ status: 'running', session: 1 })} />).container.textContent).toBe('')
    expect(render(<PlayBar game={game('gm')} table={{ ...table({}), live: { rev: 1 } as LiveView }} />).container.textContent).toBe('')
  })

  it('tells a player where the Game is and gives them no step to take', () => {
    for (const [play, says] of [
      [{ status: 'new' }, 'Waiting for the Game Master to start the adventure.'],
      [{ status: 'paused', session: 1 }, 'Paused until the Game Master resumes.'],
      [{ status: 'finished', played }, 'The Pocketwarden is finished. The Game Master chooses what comes next.'],
    ] as [Partial<Play>, string][]) {
      render(<PlayBar game={game('player')} table={table(play)} />)
      expect(screen.getByRole('status').textContent).toBe(says)
      expect(screen.queryByRole('button')).toBeNull()
      cleanup()
    }
  })

  it('shows the GM who brought whom before the start, and starts anyway', async () => {
    const t = table({})
    render(<PlayBar game={game('gm')} table={t} />)
    await press('Start adventure…')
    expect(t.step).not.toHaveBeenCalled()
    expect(screen.getByText('Ash')).toBeTruthy()
    expect(screen.getByText(/Without a character: Ben\./)).toBeTruthy()
    await press('Start')
    expect(t.step).toHaveBeenCalledWith('start')
  })

  it('lets the GM resume', async () => {
    const t = table({ status: 'paused', session: 2 })
    render(<PlayBar game={game('gm')} table={t} />)
    expect(screen.getByRole('status').textContent).toContain('Paused after session 2')
    await press('Resume')
    expect(t.step).toHaveBeenCalledWith('resume')
  })

  it('offers the next adventure in a Saga first, then the others for the same game', async () => {
    const t = table({ status: 'finished', played })
    render(<PlayBar game={game('gm')} table={t} />)
    await press('Choose the next adventure…')
    expect(vi.mocked(gamesApi.upNext)).toHaveBeenCalledWith('g1')
    expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['Pick an adventure', 'The long way down (The Drift)', 'The Cold Bell', 'Alone', 'Mine'])
    await press('Choose it')
    expect(t.step).toHaveBeenLastCalledWith('next', { source: 'own', id: 'o2' })
  })

  it('offers a solo player only what can be played solo', async () => {
    vi.mocked(gamesApi.upNext).mockResolvedValueOnce({ sagas: [] })
    render(<PlayBar game={game('gm', { solo: true })} table={table({ status: 'finished', played })} />)
    await press('Choose the next adventure…')
    expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['Pick an adventure', 'Alone'])
    expect((button('Choose it') as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('AdventureProgress', () => {
  it('gives only the GM the session’s end, and everyone what was played', async () => {
    const t = table({ status: 'running', session: 3, played })
    render(<AdventureProgress game={game('player')} table={t} />)
    expect(screen.getByText('Session 3')).toBeTruthy()
    expect(screen.getByText('The Pocketwarden')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
    cleanup()
    render(<AdventureProgress game={game('gm')} table={t} />)
    await press('End session')
    expect(t.step).toHaveBeenCalledWith('pause')
  })

  it('asks before it ends the adventure, then shows what was written back once the Game is finished', async () => {
    const result = { characters: [{ characterId: 'c1', name: 'Ash', changes: [{ property: 'wounds', gained: 1 }, { property: 'supplyDie', steps: 1 }] }], live: {} as LiveView }
    const t = table({ status: 'running', session: 1 }, { end: vi.fn(async () => result) })
    const { rerender } = render(<AdventureProgress game={game('gm')} table={t} />)
    await press(/End the adventure/)
    expect(t.end).not.toHaveBeenCalled()
    await press('End it and write back')
    expect(t.end).toHaveBeenCalledTimes(1)
    rerender(<AdventureProgress game={game('gm')} table={table({ status: 'finished', session: 1, played })} />)
    expect(screen.getByText('Ash: Wounds +1, Supply die 1 step lower')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /End the adventure/ })).toBeNull()
  })
})
