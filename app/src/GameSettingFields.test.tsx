// The GM style and any other setting a GameSet gives a Game (VTTER-220): asked for when a GM creates one, changed in Game
// settings, and shown to every member.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { gameSettingsOf } from '../../api/src/game-settings.ts'
import type { Game } from './api/types.ts'

const save = vi.fn(async (_id: string, draft: object) => draft)
vi.mock('./api/client.ts', () => ({
  gamesApi: { save }, friendsApi: { list: () => new Promise(() => {}) }, mapsApi: {}, profileApi: {}, ApiError: class extends Error {},
}))
vi.mock('./characters/current.ts', () => ({ characters: {}, characterRepository: () => ({}) }))
vi.mock('./nav.ts', async original => ({ ...(await original<object>()), navigate: vi.fn() }))

const { default: StartGame } = await import('./StartGame.tsx')
const { GameSettings } = await import('./GamePage.tsx')
const { GameSettingLines } = await import('./GameSettingFields.tsx')

afterEach(() => { cleanup(); save.mockClear() })

const [setting] = gameSettingsOf()
const other = setting.options.find(o => o.id !== setting.default)!
const adventure = { source: 'builtin' as const, id: 'pocketwarden' }
const game = (role: 'gm' | 'player', settings?: Record<string, string>) => ({
  id: 'g1', name: 'Friday', role, members: [], solo: false, visibility: 'private', listed: false, adventure, settings,
} as unknown as Game)
const settingsPage = (role: 'gm' | 'player', fighting = false) =>
  render(<GameSettings game={game(role)} myPlayerId="P1" fighting={fighting} onChange={() => {}} onGone={() => {}} />)

describe('creating a Game', () => {
  it('asks the GM for the settings first, at their defaults', async () => {
    render(<StartGame adventure={adventure} title="The Pocketwarden" canSolo isGm />)
    fireEvent.click(screen.getByRole('button', { name: 'Create game' }))
    expect(save).not.toHaveBeenCalled()
    const pick = screen.getByRole('combobox', { name: new RegExp(setting.label) })
    expect(pick).toHaveValue(setting.default)
    fireEvent.change(pick, { target: { value: other.id } })
    fireEvent.click(screen.getByRole('button', { name: 'Create' }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    expect(save.mock.calls[0]![1]).toMatchObject({ solo: false, settings: { [setting.id]: other.id } })
  })

  it('starts at once where there is nothing to pick: a solo Game, or a GameSet with no settings', async () => {
    render(<StartGame adventure={adventure} title="The Pocketwarden" canSolo isGm />)
    fireEvent.click(screen.getByRole('button', { name: 'Play solo' }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    expect(save.mock.calls[0]![1]).not.toHaveProperty('settings')
    cleanup()
    render(<StartGame adventure={adventure} gameSet="fissionbreak" title="Other" canSolo={false} isGm />)
    fireEvent.click(screen.getByRole('button', { name: 'Create game' }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2))
  })
})

describe('Game settings', () => {
  it('lets the GM change one, and sends the rest of the Game back unchanged', async () => {
    settingsPage('gm')
    fireEvent.change(screen.getByRole('combobox', { name: new RegExp(setting.label) }), { target: { value: other.id } })
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    expect(save.mock.calls[0]![1]).toMatchObject({ name: 'Friday', listed: false, settings: { [setting.id]: other.id } })
  })

  it('holds it while a fight is under way, and says why', () => {
    settingsPage('gm', true)
    expect(screen.getByRole('combobox', { name: new RegExp(setting.label) })).toBeDisabled()
    expect(screen.getByText(/A fight is under way/)).toBeVisible()
  })

  it('leaves one that may change at any time open in a fight (VTTER-333)', async () => {
    settingsPage('gm', true)
    const open = gameSettingsOf().find(s => s.anyTime)!
    const to = open.options.find(o => o.id !== open.default)!.id
    const pick = screen.getByRole('combobox', { name: new RegExp(open.label) })
    expect(pick).toBeEnabled()
    fireEvent.change(pick, { target: { value: to } })
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    expect(save.mock.calls[0]![1]).toMatchObject({ settings: { [open.id]: to } })
  })

  it('only tells a player', () => {
    settingsPage('player')
    expect(screen.queryByRole('combobox', { name: new RegExp(setting.label) })).toBeNull()
    expect(screen.getByText(new RegExp(`^${setting.label}: `))).toBeVisible()
  })

  it('shows the one picked', () => {
    render(<GameSettingLines game={game('player', { [setting.id]: other.id })} />)
    expect(screen.getByText(`${setting.label}: ${other.label}`)).toBeVisible()
  })
})
