// The editor's shape tools (VTTER-216): which tools an object offers, drawing a rectangle and a wall line on the
// canvas, and asking before painting hexes over a drawn shape. The canvas draws nothing in jsdom, but its pointer
// handling still runs, so a drag or a tap reaches the editor as a shape.
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { newMap, type MapDoc } from '../engine/mapModel.ts'
import { shapeAgrees } from '../engine/mapShape.ts'
import { decodeRuns } from '../engine/runs.ts'
import { DROP_SHAPE, Editor, MODE_KEY } from './MapEditor.tsx'

beforeAll(() => {
  // These tests drive the Advanced editor; Simple mode, the default, has its own (MapEditorSimple.test.tsx).
  localStorage.setItem(MODE_KEY, 'advanced')
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as HTMLCanvasElement['getContext']
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

const blank = (): MapDoc => ({ ...newMap('Shrine', 'small'), id: 'm1', updatedAt: '2026-12-15T00:00:00Z' })

function open() {
  const onSave = vi.fn(async (m: Omit<MapDoc, 'id' | 'updatedAt'>) => ({ ...m, id: 'm1', updatedAt: 'now' }))
  render(<Editor initial={blank()} onSave={onSave} />)
  return { onSave, canvas: screen.getByRole('img', { name: /Hex map/ }) }
}

const addKind = (kind: string, type: string) => {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(kind) }))
  fireEvent.change(screen.getByLabelText('Type', { selector: '.map-type select' }), { target: { value: type } })
  fireEvent.click(screen.getByRole('button', { name: /^Add / }))
}

const at = (x: number, y: number) => ({ clientX: x, clientY: y, button: 0, pointerId: 1 })
function drag(canvas: HTMLElement, from: [number, number], to: [number, number]) {
  fireEvent.pointerDown(canvas, at(...from))
  fireEvent.pointerMove(canvas, at(...to))
  fireEvent.pointerUp(canvas, at(...to))
}
function tap(canvas: HTMLElement, p: [number, number]) {
  fireEvent.pointerDown(canvas, at(...p))
  fireEvent.pointerUp(canvas, at(...p))
}

async function saved(onSave: ReturnType<typeof open>['onSave']) {
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await vi.waitFor(() => expect(onSave).toHaveBeenCalled())
  return onSave.mock.calls.at(-1)![0]
}

describe('drawing shapes in the map editor (VTTER-216)', () => {
  it('offers the area tools for a room and only the wall line for a wall, and none for a door', () => {
    open()
    addKind('Enclosure', 'room')
    for (const name of ['Rectangle', 'Ellipse', 'Polygon']) expect(screen.getByRole('button', { name })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Wall line' })).toBeNull()
    addKind('Route', 'wall')
    expect(screen.getByRole('button', { name: 'Wall line' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Rectangle' })).toBeNull()
    addKind('Portal', 'door')
    expect(screen.queryByRole('button', { name: 'Wall line' })).toBeNull()
  })

  it('drags out a rectangle, stores it, and works out the hexes under it', async () => {
    const { onSave, canvas } = open()
    addKind('Enclosure', 'room')
    fireEvent.click(screen.getByRole('button', { name: 'Rectangle' }))
    expect(screen.getByText(/Drag to draw a rectangle/)).toBeInTheDocument()
    drag(canvas, [150, 120], [320, 260])
    const map = await saved(onSave)
    const room = map.objects.find(o => o.type === 'room')!
    expect(room.shape?.t).toBe('rect')
    expect(decodeRuns(room.at).length).toBeGreaterThan(4)
    expect(shapeAgrees(map, room)).toBe(true)
  })

  it('taps out a wall line and ends it with a double-click; the wall blocks the edges it crosses', async () => {
    const { onSave, canvas } = open()
    addKind('Route', 'wall')
    fireEvent.click(screen.getByRole('button', { name: 'Wall line' }))
    tap(canvas, [120, 100])
    tap(canvas, [340, 300])
    fireEvent.doubleClick(canvas)
    const map = await saved(onSave)
    const wall = map.objects.find(o => o.type === 'wall')!
    expect(wall.shape?.t).toBe('line')
    expect(wall.at.length).toBeGreaterThan(0)
    expect(shapeAgrees(map, wall)).toBe(true)
  })

  it('asks before painting hexes over a drawn shape, and keeps the shape if the author says no', async () => {
    const { onSave, canvas } = open()
    addKind('Enclosure', 'room')
    fireEvent.click(screen.getByRole('button', { name: 'Rectangle' }))
    drag(canvas, [150, 120], [320, 260])
    fireEvent.click(screen.getByRole('button', { name: 'Paint' }))
    expect(screen.getByText(/It has a drawn shape, which painting removes/)).toBeInTheDocument()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    tap(canvas, [200, 180])
    expect(confirm).toHaveBeenCalledWith(DROP_SHAPE)
    expect((await saved(onSave)).objects.find(o => o.type === 'room')!.shape?.t).toBe('rect')
  })

  it('drops the shape when the author goes on painting', async () => {
    const { onSave, canvas } = open()
    addKind('Enclosure', 'room')
    fireEvent.click(screen.getByRole('button', { name: 'Rectangle' }))
    drag(canvas, [150, 120], [320, 260])
    fireEvent.click(screen.getByRole('button', { name: 'Paint' }))
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    tap(canvas, [200, 180])
    const room = (await saved(onSave)).objects.find(o => o.type === 'room')!
    expect(room.shape).toBeUndefined()
    expect(room.at.length).toBeGreaterThan(0)
  })

  it('undoes a drawn shape in one step', () => {
    const { canvas } = open()
    addKind('Enclosure', 'room')
    fireEvent.click(screen.getByRole('button', { name: 'Rectangle' }))
    drag(canvas, [150, 120], [320, 260])
    fireEvent.click(screen.getByRole('button', { name: 'Select' }))
    expect(screen.getByText(/Drag a handle to change/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(screen.queryByText(/Drag a handle to change/)).toBeNull()
  })
})
