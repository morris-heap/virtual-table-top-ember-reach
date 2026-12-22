// The editor's shape tools (VTTER-216): which tools an object offers, drawing a rectangle and a wall line on the
// canvas, and asking before painting hexes over a drawn shape. The canvas draws nothing in jsdom, but its pointer
// handling still runs, so a drag or a tap reaches the editor as a shape.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { addObject, migrateMap, newMap, type MapDoc } from '../engine/mapModel.ts'
import { shapeAgrees, SHAPE_POINTS_MAX } from '../engine/mapShape.ts'
import { decodeRuns } from '../engine/runs.ts'
import { DROP_HEXES, DROP_SHAPES, Editor } from './MapEditor.tsx'

beforeAll(() => {
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as HTMLCanvasElement['getContext']
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

const blank = (): MapDoc => ({ ...newMap('Shrine', 'small'), id: 'm1', updatedAt: '2026-12-15T00:00:00Z' })

function open(map = blank()) {
  const onSave = vi.fn(async (m: Omit<MapDoc, 'id' | 'updatedAt'>) => ({ ...m, id: 'm1', updatedAt: 'now' }))
  render(<Editor initial={map} onSave={onSave} />)
  return { onSave, canvas: screen.getByRole('img', { name: /Hex map/ }) }
}

const addKind = (kind: string, type: string) => {
  fireEvent.click(screen.getByRole('button', { name: kind }))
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
    expect(room.shapes?.[0].t).toBe('rect')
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
    expect(wall.shapes?.[0].t).toBe('line')
    expect(wall.at.length).toBeGreaterThan(0)
    expect(shapeAgrees(map, wall)).toBe(true)
  })

  it('asks before painting hexes over a drawn shape, and keeps the shape if the author says no', async () => {
    const { onSave, canvas } = open()
    addKind('Enclosure', 'room')
    fireEvent.click(screen.getByRole('button', { name: 'Rectangle' }))
    drag(canvas, [150, 120], [320, 260])
    fireEvent.click(screen.getByRole('button', { name: 'Paint' }))
    expect(screen.getByText(/It has drawn shapes, which painting removes/)).toBeInTheDocument()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    tap(canvas, [200, 180])
    expect(confirm).toHaveBeenCalledWith(DROP_SHAPES)
    expect((await saved(onSave)).objects.find(o => o.type === 'room')!.shapes?.[0].t).toBe('rect')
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
    expect(room.shapes).toBeUndefined()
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

describe('drawing on the current layer (VTTER-269)', () => {
  const RECTS: [[number, number], [number, number]][] = [[[160, 80], [240, 160]], [[220, 140], [320, 240]], [[380, 280], [440, 340]]]
  const drawRects = (canvas: HTMLElement, n = 3) => {
    fireEvent.click(screen.getByRole('button', { name: 'Rectangle' }))
    for (const [a, b] of RECTS.slice(0, n)) drag(canvas, a, b)
  }
  const middle = ([a, b]: [[number, number], [number, number]]): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]

  it('keeps every shape drawn in a row, and they survive saving and opening again', async () => {
    const { onSave, canvas } = open()
    addKind('Enclosure', 'room')
    drawRects(canvas)
    const map = await saved(onSave)
    const [room] = map.objects
    expect(room.shapes).toHaveLength(3)
    expect(shapeAgrees(map, room)).toBe(true)
    const reopened = migrateMap(JSON.parse(JSON.stringify({ ...map, id: 'm1', updatedAt: 'now' })))
    expect(reopened.objects).toEqual(map.objects)
  })

  it('marks and names the current layer, and says when there is none', () => {
    open()
    expect(screen.getByText('No current layer')).toBeInTheDocument()
    addKind('Enclosure', 'room')
    addKind('Enclosure', 'corridor')
    expect(screen.getByText(/^Current layer:/)).toHaveTextContent('Current layer: Corridor')
    const row = (name: RegExp) => within(screen.getByRole('tree', { name: 'Layers' })).getByRole('button', { name })
    expect(row(/^Corridor/)).toHaveTextContent('Current')
    expect(row(/^Room/)).not.toHaveTextContent('Current')
    fireEvent.click(row(/^Room/))
    expect(screen.getByText(/^Current layer:/)).toHaveTextContent('Current layer: Room')
    expect(row(/^Room/)).toHaveAttribute('aria-current', 'true')
  })

  it('draws on a new layer once one is added, keeping the tool, and leaves the earlier one alone', async () => {
    const { onSave, canvas } = open()
    addKind('Enclosure', 'room')
    drawRects(canvas, 2)
    const before = (await saved(onSave)).objects[0]
    addKind('Enclosure', 'corridor')
    expect(screen.getByRole('button', { name: 'Rectangle' })).toHaveAttribute('aria-pressed', 'true')
    drag(canvas, ...RECTS[2])
    onSave.mockClear()
    const [room, corridor] = (await saved(onSave)).objects
    expect(room).toEqual(before)
    expect(corridor.shapes).toHaveLength(1)
  })

  it('undoes only the last shape drawn', async () => {
    const { onSave, canvas } = open()
    addKind('Enclosure', 'room')
    drawRects(canvas)
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    const map = await saved(onSave)
    expect(map.objects[0].shapes).toHaveLength(2)
    expect(shapeAgrees(map, map.objects[0])).toBe(true)
  })

  it('keeps every shape when the layer\'s material changes', async () => {
    const { onSave, canvas } = open()
    addKind('Enclosure', 'room')
    drawRects(canvas)
    const panel = screen.getByRole('complementary', { name: 'Properties' })
    fireEvent.change(within(panel).getByLabelText('Material'), { target: { value: 'ice' } })
    const [room] = (await saved(onSave)).objects
    expect(room.material).toBe('ice')
    expect(room.shapes).toHaveLength(3)
  })

  it('taps one shape to delete it, or to move its corner, and leaves the rest', async () => {
    const { onSave, canvas } = open()
    addKind('Enclosure', 'room')
    drawRects(canvas)
    const all = (await saved(onSave)).objects[0].shapes!
    fireEvent.click(screen.getByRole('button', { name: 'Select' }))
    tap(canvas, middle(RECTS[0]))
    expect(screen.getByRole('button', { name: 'Rectangle 1' })).toHaveAttribute('aria-pressed', 'true')
    drag(canvas, RECTS[0][0], [145, 60])
    onSave.mockClear()
    const moved = (await saved(onSave)).objects[0].shapes!
    expect(moved[0]).not.toEqual(all[0])
    expect(moved.slice(1)).toEqual(all.slice(1))
    fireEvent.click(screen.getByRole('button', { name: 'Delete shape' }))
    onSave.mockClear()
    const map = await saved(onSave)
    expect(map.objects[0].shapes).toEqual(all.slice(1))
    expect(shapeAgrees(map, map.objects[0])).toBe(true)
  })

  it('asks before a shape replaces hexes painted by hand', async () => {
    const { onSave, canvas } = open()
    addKind('Enclosure', 'room')
    tap(canvas, [200, 180])
    const painted = (await saved(onSave)).objects[0]
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    drawRects(canvas, 1)
    expect(confirm).toHaveBeenCalledWith(DROP_HEXES)
    onSave.mockClear()
    expect((await saved(onSave)).objects[0]).toEqual(painted)
    confirm.mockReturnValue(true)
    drag(canvas, ...RECTS[0])
    drag(canvas, ...RECTS[1])
    expect(confirm).toHaveBeenCalledTimes(2)
    onSave.mockClear()
    expect((await saved(onSave)).objects[0].shapes).toHaveLength(2)
  })

  it('says so when a shape would take the layer past its points', async () => {
    const shape = { t: 'rect' as const, x: 3, y: 3, w: 4, h: 4 }
    const r = addObject(blank(), 'room', { shapes: Array.from({ length: SHAPE_POINTS_MAX / 2 }, () => shape) })
    const { onSave, canvas } = open(r.map)
    fireEvent.click(within(screen.getByRole('tree', { name: 'Layers' })).getByRole('button', { name: /^Room/ }))
    drawRects(canvas, 1)
    expect(screen.getByText(/That shape doesn't fit/)).toBeInTheDocument()
    expect((await saved(onSave)).objects[0].shapes).toHaveLength(SHAPE_POINTS_MAX / 2)
  })
})
