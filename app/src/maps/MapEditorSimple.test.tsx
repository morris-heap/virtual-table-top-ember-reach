// The map editor's Simple mode (VTTER-120): brushes, tap to select, plain words, switching modes, the player preview.
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import core from '../../../data/core.json'
import { addObject, mapWarnings, newMap, onEdges, type MapDoc } from '../engine/mapModel.ts'
import { blockRect, rectShape, withShape } from '../engine/mapShape.ts'
import { Editor, MODE_KEY } from './MapEditor.tsx'

beforeAll(() => {
  // jsdom has no canvas; the editor draws nothing and everything else still works.
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as HTMLCanvasElement['getContext']
})
beforeEach(() => localStorage.clear())
afterEach(() => { cleanup(); vi.restoreAllMocks() })

const blank = (): MapDoc => ({ ...newMap('Shrine', 'small'), id: 'm1', updatedAt: '2026-12-15T00:00:00Z' })

function open(initial = blank()) {
  const onSave = vi.fn(async (m: Omit<MapDoc, 'id' | 'updatedAt'>) => ({ ...m, id: 'm1', updatedAt: 'now' }))
  render(<Editor initial={initial} onSave={onSave} />)
  return { onSave, canvas: screen.getByRole('img', { name: /Hex map/ }) }
}

const at = (x: number, y: number) => ({ clientX: x, clientY: y, button: 0, pointerId: 1 })
function drag(canvas: HTMLElement, from: [number, number], to: [number, number]) {
  fireEvent.pointerDown(canvas, at(...from))
  fireEvent.pointerMove(canvas, at(...to))
  fireEvent.pointerUp(canvas, at(...to))
}
/** A drag the way a hand makes one: many small moves, so it touches every hex on the way. */
function sweep(canvas: HTMLElement, from: [number, number], to: [number, number]) {
  fireEvent.pointerDown(canvas, at(...from))
  const steps = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 3)
  for (let k = 1; k <= steps; k++) fireEvent.pointerMove(canvas, at(from[0] + ((to[0] - from[0]) * k) / steps, from[1] + ((to[1] - from[1]) * k) / steps))
  fireEvent.pointerUp(canvas, at(...to))
}
function tap(canvas: HTMLElement, p: [number, number]) {
  fireEvent.pointerDown(canvas, at(...p))
  fireEvent.pointerUp(canvas, at(...p))
}
const brush = (name: string) => fireEvent.click(screen.getByRole('button', { name: new RegExp(`${name}$`) }))

async function saved(onSave: ReturnType<typeof open>['onSave']) {
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await vi.waitFor(() => expect(onSave).toHaveBeenCalled())
  return onSave.mock.calls.at(-1)![0]
}

/** A map with a drawn room, a GM-only chest, a foe and some water: what switching and previewing must keep apart. */
function busyMap(): MapDoc {
  let map = blank()
  const room = addObject(map, 'room', { name: 'Shrine room' })
  map = room.map
  map = { ...map, objects: map.objects.map(o => (o.id === room.id ? withShape(map, o, rectShape(blockRect(2, 2, 5, 4))) : o)) }
  map = addObject(map, 'chest', { on: room.id, at: [40, 1], gmOnly: true, name: 'Hidden hoard' }).map
  map = addObject(map, 'foe', { on: room.id, at: [41, 1], name: 'Warden' }).map
  map = addObject(map, 'water', { at: [200, 3] }).map
  return map
}

describe('Simple mode (VTTER-120)', () => {
  it('is the default, with brushes and no Select, Paint or Erase switch', () => {
    open()
    expect(screen.getByRole('button', { name: 'Simple' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('toolbar', { name: 'Brushes' })).toBeInTheDocument()
    for (const name of ['Select', 'Paint', 'Erase', 'Rectangle']) expect(screen.queryByRole('button', { name })).toBeNull()
    expect(screen.getByRole('button', { name: /Eraser$/ })).toBeInTheDocument()
    expect(screen.queryByRole('tree', { name: 'Layers' })).toBeNull()
  })

  it('never names the model’s kinds', async () => {
    const { canvas } = open(busyMap())
    tap(canvas, [10, 10])
    brush('Wall')
    drag(canvas, [300, 200], [312, 200])
    fireEvent.click(screen.getByRole('button', { name: 'More' }))
    const text = document.body.textContent ?? ''
    for (const word of ['kind', 'Enclosure', 'Portal', 'Route']) expect(text, word).not.toMatch(new RegExp(`\\b${word}\\b`, 'i'))
  })

  it('creates an object with a drag, grows it with a touching stroke, and makes another for a stroke apart', async () => {
    const { onSave, canvas } = open()
    brush('Water')
    drag(canvas, [150, 150], [158, 150])
    drag(canvas, [158, 150], [166, 150])
    let map = await saved(onSave)
    expect(map.objects.filter(o => o.type === 'water')).toHaveLength(1)
    drag(canvas, [420, 330], [428, 330])
    map = await saved(onSave)
    expect(map.objects.filter(o => o.type === 'water')).toHaveLength(2)
  })

  it('merges two objects a stroke joins', async () => {
    const { onSave, canvas } = open()
    brush('Mud')
    drag(canvas, [150, 150], [158, 150])
    drag(canvas, [420, 330], [428, 330])
    sweep(canvas, [150, 150], [428, 330])
    const map = await saved(onSave)
    expect(map.objects.filter(o => o.type === 'mud')).toHaveLength(1)
    expect(mapWarnings(map)).toEqual([])
  })

  it('snaps the Wall brush to edges', async () => {
    const { onSave, canvas } = open()
    brush('Wall')
    drag(canvas, [200, 200], [230, 200])
    const map = await saved(onSave)
    const wall = map.objects.find(o => o.type === 'wall')!
    expect(onEdges(wall)).toBe(true)
    expect(wall.at.length).toBeGreaterThan(0)
  })

  it('selects with a tap and says what acts now in plain words, the rest behind More', () => {
    const { canvas } = open()
    brush('Trees')
    drag(canvas, [200, 200], [208, 200])
    tap(canvas, [200, 200])
    const cost = Math.min(core.movement.difficultCost, core.movement.difficultCap)
    expect(screen.getByText(`Difficult: costs ${cost} to enter`)).toBeInTheDocument()
    expect(screen.queryByLabelText('GM note')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'More' }))
    expect(screen.getByLabelText('GM note')).toBeInTheDocument()
  })

  it('puts a Start down with a tap', async () => {
    const { onSave, canvas } = open()
    brush('Start')
    tap(canvas, [250, 220])
    const map = await saved(onSave)
    expect(map.objects.filter(o => o.type === 'start')).toHaveLength(1)
  })

  it('erases what it paints', async () => {
    const { onSave, canvas } = open()
    brush('Water')
    drag(canvas, [200, 200], [208, 200])
    brush('Eraser')
    drag(canvas, [200, 200], [208, 200])
    const map = await saved(onSave)
    expect(map.objects).toEqual([])
  })

  it('switches to Advanced and back without losing anything, a drawn shape included, and remembers the choice', async () => {
    const initial = busyMap()
    const { onSave } = open(initial)
    fireEvent.click(screen.getByRole('button', { name: 'Advanced' }))
    expect(screen.getByRole('tree', { name: 'Layers' })).toBeInTheDocument()
    expect(localStorage.getItem(MODE_KEY)).toBe('advanced')
    fireEvent.click(screen.getByRole('button', { name: 'Simple' }))
    fireEvent.change(screen.getByLabelText('Map name'), { target: { value: 'Shrine' } })
    const map = await saved(onSave)
    expect(map.objects).toEqual(initial.objects)
    expect(map.objects[0].shape?.t).toBe('rect')
  })

  it('previews what players see: no GM-only things and no foes, and no editing', () => {
    const { canvas } = open(busyMap())
    fireEvent.click(screen.getByRole('button', { name: 'Player preview' }))
    // The room and the water show; the GM-only chest and the foe don't.
    expect(screen.getByText(/Players see 2 of 4 things/)).toBeInTheDocument()
    expect(screen.queryByRole('toolbar', { name: 'Brushes' })).toBeNull()
    tap(canvas, [10, 10])
    expect(screen.queryByRole('heading', { name: 'Water' })).toBeNull()
  })
})
