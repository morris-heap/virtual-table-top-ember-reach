// The map canvas's gestures (VTTER-123). jsdom draws nothing, so the zoom is read from the canvas's data-zoom.
// A phone sends several pointer moves before React renders; the pinch must still zoom the right way when they
// are handled together, which is what went wrong before (the zoom factor was read after later moves changed it).
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { newMap } from '../engine/mapModel.ts'
import { paintOf } from '../engine/mapView.ts'
import MapCanvas from './MapCanvas.tsx'

beforeAll(() => {
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as HTMLCanvasElement['getContext']
})
afterEach(cleanup)

function open() {
  const map = newMap('Pinch', 'small')
  render(
    <MapCanvas map={map} mapId="m1" showGrid={false} paint={paintOf(map)} selectedId={null} edgeTarget={false} tool="select"
      onStroke={() => {}} onStrokeEnd={() => {}} onPick={() => {}} />,
  )
  return screen.getByRole('img', { name: /Hex map/ })
}

const zoom = (c: HTMLElement) => Number(c.getAttribute('data-zoom'))

/** Two fingers on a line through (200, 200), `from` px apart, moved in steps to `to` px apart, all in one render. */
function pinch(c: HTMLElement, from: number, to: number, steps = 6) {
  const at = (id: number, d: number) => ({ pointerId: id, clientX: 200 + (id === 1 ? -d : d) / 2, clientY: 200, button: 0 })
  fireEvent.pointerDown(c, at(1, from))
  fireEvent.pointerDown(c, at(2, from))
  act(() => {
    for (let k = 1; k <= steps; k++) {
      const d = from + ((to - from) * k) / steps
      fireEvent.pointerMove(c, at(1, d))
      fireEvent.pointerMove(c, at(2, d))
    }
  })
  fireEvent.pointerUp(c, at(1, to))
  fireEvent.pointerUp(c, at(2, to))
}

describe('pinch zoom on the map', () => {
  it('zooms in when the fingers spread apart', () => {
    const c = open()
    const before = zoom(c)
    pinch(c, 40, 120)
    expect(zoom(c)).toBeGreaterThan(before)
  })

  it('zooms out when the fingers pinch together', () => {
    const c = open()
    pinch(c, 40, 160) // zoom in first, so there is room to zoom out
    const before = zoom(c)
    pinch(c, 160, 40)
    expect(zoom(c)).toBeLessThan(before)
  })

  it('zooms by the ratio of the finger distances', () => {
    const c = open()
    const before = zoom(c)
    pinch(c, 50, 100)
    expect(zoom(c) / before).toBeCloseTo(2, 1)
  })
})

describe('the Grid button (VTTER-346)', () => {
  const map = newMap('Grid', 'small')
  const canvas = (props: object) => (
    <MapCanvas map={map} mapId="m1" showGrid={false} paint={paintOf(map)} selectedId={null} edgeTarget={false} tool="select"
      onStroke={() => {}} onStrokeEnd={() => {}} onPick={() => {}} {...props} />
  )

  it('says whether the grid is on and asks for the change, and is there only when someone can', () => {
    const onGrid = vi.fn()
    const { rerender } = render(canvas({ gridOn: true, onGrid }))
    const button = screen.getByRole('button', { name: 'Grid' })
    expect(button).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(button)
    expect(onGrid).toHaveBeenCalledOnce()
    rerender(canvas({}))
    expect(screen.queryByRole('button', { name: 'Grid' })).not.toBeInTheDocument()
  })
})

describe('the arrow to whoever an action was aimed at (VTTER-240)', () => {
  /** The rings drawn: jsdom has no canvas, so this one notes each arc and does nothing else. */
  function arcs(aimed?: string[]) {
    const drawn: string[] = []
    const none = () => ({ addColorStop: () => {}, width: 0, setTransform: () => {} })
    const ctx: Record<string, unknown> = new Proxy({}, {
      get: (own: Record<string, unknown>, key: string) => own[key] ?? (key === 'arc' ? (x: number, y: number) => drawn.push(`${x},${y}`) : none),
    })
    const was = HTMLCanvasElement.prototype.getContext
    vi.stubGlobal('Path2D', class { constructor() { return new Proxy(this, { get: () => () => {} }) } })
    HTMLCanvasElement.prototype.getContext = (() => ctx) as unknown as HTMLCanvasElement['getContext']
    try {
      const map = newMap('Aim', 'small')
      const token = (id: string, hex: number) => ({ id, hex, label: id, colour: '#123', square: true })
      render(<MapCanvas map={map} mapId="m1" showGrid={false} paint={paintOf(map)} selectedId={null} edgeTarget={false} tool="select"
        onStroke={() => {}} onStrokeEnd={() => {}} onPick={() => {}} tokens={[token('a', 0), token('b', 3)]} aimed={aimed} />)
    } finally {
      HTMLCanvasElement.prototype.getContext = was
      vi.unstubAllGlobals()
      cleanup()
    }
    return drawn
  }

  it('rings the target, and nothing when either end is not on the map', () => {
    const plain = arcs().length
    expect(arcs(['a', 'b']).length).toBeGreaterThan(plain)
    expect(arcs(['a', 'hidden']).length).toBe(plain)
    expect(arcs(['hidden', 'b']).length).toBe(plain)
  })
})
