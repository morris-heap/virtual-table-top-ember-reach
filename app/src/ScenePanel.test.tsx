// The GM's scene panel (VTTER-156): the scene they run, its end, and every way on from it.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Game, LiveView } from './api/types.ts'
import { emptyScene, LIMITS, rulesOf } from './engine/adventure.ts'
import { DEFAULT_GAME_SET } from './engine/gameSets.ts'
import ScenePanel from './ScenePanel.tsx'
import type { LiveTable } from './useLiveTable.ts'

afterEach(cleanup)

const scenes = ['Dock', 'Market', 'Tower'].map((title, i) => ({ ...emptyScene(`s${i}`), title, readAloud: `${title} aloud`, gmNotes: `${title} notes` }))
const off = { id: '~5', title: 'Rooftops', readAloud: '', gmNotes: 'Loose tiles', after: 's0' }

function show(over: Partial<LiveView> = {}, { role = 'gm', endFirst = true, status = 'running' } = {}) {
  const live = {
    rev: 4, gameSet: DEFAULT_GAME_SET, table: {}, stage: { map: false, rev: 0, sceneId: 's0' }, fight: null, characters: [{ characterId: 'c1' }],
    play: { status, session: 1, played: [] }, improvised: [], sceneEnded: false, ...over,
  } as unknown as LiveView
  const change = vi.fn(async () => true)
  const onMove = vi.fn()
  const onEndFirst = vi.fn()
  const table = { live, busy: false, change, end: vi.fn(async () => null) } as unknown as LiveTable
  const game = { role, gameSet: DEFAULT_GAME_SET, members: [], adventureContent: role === 'gm' ? { scenes } : null } as unknown as Game
  render(<ScenePanel game={game} table={table} mapName={() => undefined} endFirst={endFirst} onEndFirst={onEndFirst} onMove={onMove} />)
  return { change, onMove, onEndFirst }
}
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))

describe('the scene panel', () => {
  it('keeps the read-aloud text and the notes apart, and shows a player nothing', () => {
    show()
    expect(screen.getByText('Dock aloud').closest('blockquote')).toBeInTheDocument()
    expect(screen.getByText('Dock notes').closest('blockquote')).toBeNull()
    cleanup()
    show({}, { role: 'player' })
    expect(screen.queryByRole('heading', { name: 'Scene' })).not.toBeInTheDocument()
  })

  it('goes to the next scene or any other', () => {
    const p = show()
    click('Next: Market')
    fireEvent.change(screen.getByLabelText('Go to any scene'), { target: { value: 's2' } })
    expect(p.onMove.mock.calls).toEqual([['s1'], ['s2']])
    fireEvent.click(screen.getByLabelText('End this scene as you move on'))
    expect(p.onEndFirst).toHaveBeenCalledWith(false)
  })

  it('opens an improvised scene, and picks the story up from it', async () => {
    const p = show()
    click('Improvise a scene…')
    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: ' Rooftops ' } })
    click('Open it')
    expect(p.change).toHaveBeenCalledWith({ scene: { do: 'open', end: true, title: 'Rooftops', readAloud: '', gmNotes: '' } })
    cleanup()
    const q = show({ stage: { map: false, rev: 1, sceneId: off.id }, improvised: [off] })
    expect(screen.getByText('Loose tiles')).toBeInTheDocument()
    click('Back to Dock')
    click('Next: Market')
    expect(q.onMove.mock.calls).toEqual([['s0'], ['s1']])
    click('Edit')
    fireEvent.change(screen.getByLabelText('GM notes'), { target: { value: 'Slippery' } })
    click('Save')
    expect(q.change).toHaveBeenCalledWith({ scene: { do: 'edit', id: off.id, title: 'Rooftops', readAloud: '', gmNotes: 'Slippery' } })
  })

  it('makes room when the Game keeps no more improvised scenes', () => {
    const p = show({ improvised: Array.from({ length: LIMITS.maxImprovisedScenes }, (_, i) => ({ ...off, id: `~${i + 1}`, title: `Off ${i}` })) })
    expect(screen.getByRole('button', { name: 'Improvise a scene…' })).toBeDisabled()
    click('Delete Off 3')
    expect(p.change).toHaveBeenCalledWith({ scene: { do: 'remove', id: '~4' } })
  })

  it('ends the scene, asking first when a fight would end with it', () => {
    const p = show()
    click('End the scene')
    expect(p.change).toHaveBeenCalledWith({ scene: { do: 'end' } })
    cleanup()
    const q = show({ fight: { over: null } as unknown as LiveView['fight'] })
    click('End the scene')
    expect(q.change).not.toHaveBeenCalled()
    click('End both')
    expect(q.change).toHaveBeenCalledWith({ scene: { do: 'end' } })
  })

  it('offers the GameSet\'s rests once it has ended', () => {
    const p = show({ sceneEnded: true })
    const { rests, sceneEnd } = rulesOf(DEFAULT_GAME_SET)
    expect(screen.getByRole('status')).toHaveTextContent(sceneEnd!.help!)
    const buttons = within(screen.getByRole('group', { name: 'Offer a rest' })).getAllByRole('button')
    expect(buttons).toHaveLength(rests!.length)
    fireEvent.click(buttons[0])
    expect(p.change).toHaveBeenCalledWith({ rest: { do: 'offer', id: rests![0].id } })
    expect(screen.queryByRole('button', { name: 'End the scene' })).not.toBeInTheDocument()
  })

  it('brings the scene\'s foes into a fight in one step', () => {
    const scene = [{ id: 'rat', count: 3 }]
    const p = show({ fightSetup: { setup: [{ game: 'mood', label: 'Mood', options: [{ id: 'calm', label: 'Calm' }] }], foes: [{ id: 'rat', name: 'Dock rat' }], scene } })
    expect(screen.getByText(/3 Dock rat/)).toBeInTheDocument()
    click('Start the fight')
    expect(p.change).toHaveBeenCalledWith({ fight: { do: 'start', foes: scene, setup: { mood: 'calm' } } })
  })

  it('starts it from the tokens on the map, and counts only the rest (VTTER-306)', () => {
    const token = (id: string, entry: string) => ({ id, entry, name: id, shown: true })
    const p = show({ fightSetup: { setup: [], foes: [{ id: 'rat', name: 'Dock rat' }], scene: [{ id: 'rat', count: 3 }], tokens: [token('e:a', 'rat'), token('e:b', 'rat'), token('e:x', 'eel')] } })
    click('Start the fight')
    expect(p.change).toHaveBeenCalledWith({ fight: { do: 'start', foes: [{ id: 'rat', count: 1 }], tokens: ['e:a', 'e:b'], setup: {} } })
  })

  it('offers the adventure\'s end with its last scene, and nothing before it starts', () => {
    show()
    expect(screen.queryByRole('button', { name: 'End the adventure…' })).not.toBeInTheDocument()
    cleanup()
    show({ stage: { map: false, rev: 0, sceneId: 's2' } })
    expect(screen.getByRole('button', { name: 'End the adventure…' })).toBeInTheDocument()
    cleanup()
    show({}, { status: 'new' })
    expect(screen.queryByRole('heading', { name: 'Scene' })).not.toBeInTheDocument()
  })
})
