// The GM's Enemies part (VTTER-305): what may be added, what each button sends, and that the next tap on the map is the
// enemies' place.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { LiveView } from './api/types.ts'
import { registerLibrary } from './engine/library.ts'
import MapEnemies from './MapEnemies.tsx'
import type { LiveTable as Live } from './useLiveTable.ts'

type Enemies = NonNullable<LiveView['enemies']>
const enemies: Enemies = { types: [{ id: 'raider', label: 'Raider' }], foes: [{ id: 'eel', name: 'Eel' }], room: 50, removed: [], toBring: [] }
const rat = { id: 'e:rat', kind: 'entity' as const, name: 'Rat', at: 3, mine: false, canMove: true, shown: false, concealed: false, flags: [], links: {} }

function show(patch: Partial<Enemies> | null = {}, pieces: LiveView['pieces'] = [rat], more: Partial<LiveView> = {}) {
  const change = vi.fn(async () => true)
  const onPlace = vi.fn()
  const live = {
    rev: 1, gameSet: 'made-up', table: {}, canSetTable: true, stage: { map: true, rev: 0 }, characters: [], lastChange: null, pieces,
    ...(patch ? { enemies: { ...enemies, ...patch } } : {}), ...more,
  } as LiveView
  const table = { live, error: null, connected: true, busy: false, logTick: 0, change, end: vi.fn(), step: vi.fn() } as unknown as Live
  const { container } = render(<MapEnemies table={table} onPlace={onPlace} />)
  return { change, onPlace, container }
}

registerLibrary('made-up', { enemies: { hint: '', entries: [{ id: 'eel', name: 'Eel' }, { id: 'crab', name: 'Crab' }] as never }, npcs: { hint: '', entries: [] } })
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('enemies on the map', () => {
  it('offers the adventure’s foes and the game’s other ready-made ones, each once, and waits for a tap', () => {
    const { onPlace, change } = show()
    const pick = screen.getByRole('combobox', { name: 'Enemy' })
    expect(within(within(pick).getByRole('group', { name: 'This adventure' })).getAllByRole('option').map(o => o.textContent)).toEqual(['Eel'])
    expect(within(within(pick).getByRole('group', { name: 'The bestiary' })).getAllByRole('option').map(o => o.textContent)).toEqual(['Crab'])
    expect(screen.getByRole('button', { name: 'Place on the map' })).toBeDisabled()
    fireEvent.change(pick, { target: { value: 'crab' } })
    fireEvent.change(screen.getByRole('spinbutton', { name: 'How many' }), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Place on the map' }))
    expect(onPlace).toHaveBeenCalledWith({ type: 'raider', id: 'crab', name: 'Crab', count: 3 })
    expect(change).not.toHaveBeenCalled()
  })

  it('never asks for more than there is room for, and says so when there is none', () => {
    const { onPlace } = show({ room: 2 })
    fireEvent.change(screen.getByRole('combobox', { name: 'Enemy' }), { target: { value: 'eel' } })
    fireEvent.change(screen.getByRole('spinbutton', { name: 'How many' }), { target: { value: '9' } })
    fireEvent.click(screen.getByRole('button', { name: 'Place on the map' }))
    expect(onPlace).toHaveBeenCalledWith(expect.objectContaining({ count: 2 }))
    cleanup()
    show({ room: 0 })
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(screen.getByText(/holds no more added enemies/)).toBeInTheDocument()
  })

  it('asks which kind of token only where the game has more than one', () => {
    show()
    expect(screen.queryByRole('combobox', { name: 'Kind of token' })).toBeNull()
    cleanup()
    const { onPlace } = show({ types: [...enemies.types, { id: 'drone', label: 'Drone' }] })
    fireEvent.change(screen.getByRole('combobox', { name: 'Kind of token' }), { target: { value: 'drone' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'Enemy' }), { target: { value: 'eel' } })
    fireEvent.click(screen.getByRole('button', { name: 'Place on the map' }))
    expect(onPlace).toHaveBeenCalledWith(expect.objectContaining({ type: 'drone' }))
  })

  it('leaves them out of the fight under way unless the GM says so (VTTER-353)', () => {
    show()
    expect(screen.queryByRole('checkbox', { name: 'Add to the fight' })).toBeNull()
    cleanup()
    const { onPlace } = show({}, [rat], { joining: { when: 'next-round', foes: [], who: [] } })
    fireEvent.change(screen.getByRole('combobox', { name: 'Enemy' }), { target: { value: 'eel' } })
    fireEvent.click(screen.getByRole('button', { name: 'Place on the map' }))
    expect(onPlace).toHaveBeenLastCalledWith({ type: 'raider', id: 'eel', name: 'Eel', count: 1 })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Add to the fight' }))
    fireEvent.click(screen.getByRole('button', { name: 'Place on the map' }))
    expect(onPlace).toHaveBeenLastCalledWith({ type: 'raider', id: 'eel', name: 'Eel', count: 1, join: true })
  })

  it('puts back one that was taken off', () => {
    const { change } = show({ removed: [{ id: 'e:one', name: 'Eel 1' }] })
    fireEvent.click(screen.getByRole('button', { name: 'Put back Eel 1' }))
    expect(change).toHaveBeenCalledWith({ pieces: { do: 'restore', pieces: ['e:one'] } })
  })

  it('resets only once the GM says yes', () => {
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const { change } = show()
    fireEvent.click(screen.getByRole('button', { name: 'Reset to the saved map' }))
    expect(change).not.toHaveBeenCalled()
    ask.mockReturnValue(true)
    fireEvent.click(screen.getByRole('button', { name: 'Reset to the saved map' }))
    expect(change).toHaveBeenCalledWith({ pieces: { do: 'reset' } })
  })

  it('shows nothing with no map up, and nothing for a game with no enemies to add or put back', () => {
    expect(show(null).container).toBeEmptyDOMElement()
    expect(show({ types: [] }, []).container).toBeEmptyDOMElement()
  })
})
