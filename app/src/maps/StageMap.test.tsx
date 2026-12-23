// Tokens on the stage (VTTER-112): selecting one, moving it with a tap, and what only the GM gets.
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { LiveView } from '../api/types.ts'
import { addObject, newMap } from '../engine/mapModel.ts'
import { encodeRuns } from '../engine/runs.ts'

// A floor all over but the bottom row, which has nothing drawn on it.
const doc = { ...addObject(newMap('The vent', 'small', 12, 12, 'emberreach'), 'earth', { at: encodeRuns(Array.from({ length: 132 }, (_, i) => i)) }).map, id: 'm1', updatedAt: '' }
const hex = (col: number, row: number) => row * 12 + col
let tap = 0

vi.mock('../api/client.ts', () => ({ gamesApi: { stageMap: async () => doc } }))
vi.mock('./MapCanvas.tsx', () => ({ default: ({ onPick }: { onPick: (i: number) => void }) => <button type="button" onClick={() => onPick(tap)}>board</button> }))

const { default: StageMap } = await import('./StageMap.tsx')
afterEach(() => cleanup())

type Piece = NonNullable<LiveView['pieces']>[number]
const mine: Piece = { id: 'c:a', kind: 'character', name: 'Mara Vell', at: hex(2, 8), speed: 2, mine: true, canMove: true, flags: [], links: {} }
const rat: Piece = { id: 'e:rat', kind: 'entity', name: 'Bilge Rat', at: hex(2, 5), mine: false, canMove: false, flags: [], links: {} }

const show = (props: Partial<Parameters<typeof StageMap>[0]>) => {
  const change = vi.fn(async () => true)
  render(<StageMap gameId="g" rev={1} pieces={[mine, rat]} change={change} {...props} />)
  return change
}

describe('tokens on the stage', () => {
  it('measures range from a selected token and moves it with a tap', async () => {
    const change = show({})
    fireEvent.click(await screen.findByRole('button', { name: /Mara Vell/ }))
    expect(screen.getByText('Far')).toBeInTheDocument()
    tap = hex(2, 6)
    fireEvent.click(screen.getByRole('button', { name: 'board' }))
    expect(change).toHaveBeenCalledWith({ move: { piece: 'c:a', to: hex(2, 6) } })
  })

  it('says what the adventure says of a character now', async () => {
    show({ pieces: [{ ...mine, tags: ['Held fast'] }, rat] })
    expect((await screen.findByText('Held fast')).closest('li')).toHaveTextContent('Mara Vell')
  })

  it('shows a band’s note beside its name', async () => {
    show({ pieces: [mine, { ...rat, at: hex(2, 2) }] })
    fireEvent.click(await screen.findByRole('button', { name: /Mara Vell/ }))
    expect(screen.getByText('Extreme (Longshot\'s Steady Aim only)')).toBeInTheDocument()
  })

  it('says who is acting and what the turn bar points at, and tells it which token is picked (VTTER-262)', async () => {
    const onPicked = vi.fn()
    show({ turn: { acting: ['c:a'], lit: ['e:rat'], onPicked } })
    expect((await screen.findByText('Acting now')).closest('li')).toHaveTextContent('Mara Vell')
    expect(screen.getByRole('button', { name: /Bilge Rat/ }).closest('li')).toHaveClass('lit')
    fireEvent.click(screen.getByRole('button', { name: /Bilge Rat/ }))
    expect(onPicked).toHaveBeenLastCalledWith('e:rat')
    fireEvent.click(screen.getByRole('button', { name: /Bilge Rat/ }))
    expect(onPicked).toHaveBeenLastCalledWith(null)
  })

  it('does not send a player a move farther than their Speed', async () => {
    const change = show({})
    fireEvent.click(await screen.findByRole('button', { name: /Mara Vell/ }))
    tap = hex(2, 1)
    fireEvent.click(screen.getByRole('button', { name: 'board' }))
    expect(change).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent('farther than one Move')
  })

  it('does not send a player onto a hex with nothing drawn on it, but does send the GM (VTTER-304)', async () => {
    const at = hex(2, 10)
    tap = hex(2, 11)
    const player = show({ pieces: [{ ...mine, at }] })
    fireEvent.click(await screen.findByRole('button', { name: /Mara Vell/ }))
    fireEvent.click(screen.getByRole('button', { name: 'board' }))
    expect(player).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent('the way is blocked')
    cleanup()
    const gm = show({ gm: true, pieces: [{ ...mine, at }] })
    fireEvent.click(await screen.findByRole('button', { name: /Mara Vell/ }))
    fireEvent.click(screen.getByRole('button', { name: 'board' }))
    expect(gm).toHaveBeenCalledWith({ move: { piece: 'c:a', to: tap } })
  })

  it('gives a player no show or mark controls', async () => {
    show({})
    fireEvent.click(await screen.findByRole('button', { name: /Bilge Rat/ }))
    expect(screen.queryByRole('button', { name: /^Show/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  })

  it('lets the GM show a foe and set a mark', async () => {
    const change = show({ gm: true, pieces: [{ ...mine, mine: false }, { ...rat, canMove: true, shown: false, concealed: false }] })
    fireEvent.click(await screen.findByRole('button', { name: 'Show Bilge Rat' }))
    expect(change).toHaveBeenCalledWith({ show: { pieces: ['e:rat'], shown: true } })
    fireEvent.click(screen.getByRole('button', { name: /Mara Vell/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Counter active' }))
    expect(change).toHaveBeenCalledWith({ mark: { piece: 'c:a', mark: 'counter', value: true } })
  })

  // --- VTTER-306 ---
  const down = { ...rat, flags: ['defeated'] }

  it('says in the list, and reads out, that a token is out, and that it is back', async () => {
    const table = (pieces: Piece[]) => <StageMap gameId="g" rev={1} pieces={pieces} change={vi.fn(async () => true)} />
    const { rerender, container } = render(table([mine, rat]))
    await screen.findByRole('button', { name: /Bilge Rat/ })
    const news = container.querySelector('[aria-live]')!
    expect(news).toHaveTextContent('')
    rerender(table([mine, down]))
    expect(screen.getByText('Defeated').closest('li')).toHaveTextContent('Bilge Rat')
    expect(news).toHaveTextContent('Bilge Rat: Defeated')
    rerender(table([mine, rat]))
    expect(screen.queryByText('Defeated')).not.toBeInTheDocument()
    expect(news).toHaveTextContent('Bilge Rat: no longer Defeated')
  })

  it('lets a player stop where one lies, and picks it when that is too far', async () => {
    tap = hex(2, 6)
    const change = show({ pieces: [mine, { ...down, at: tap }] })
    fireEvent.click(await screen.findByRole('button', { name: /Mara Vell/ }))
    fireEvent.click(screen.getByRole('button', { name: 'board' }))
    expect(change).toHaveBeenCalledWith({ move: { piece: 'c:a', to: tap } })
    cleanup()
    tap = hex(2, 1)
    const far = show({ pieces: [mine, { ...down, at: tap }] })
    fireEvent.click(await screen.findByRole('button', { name: /Mara Vell/ }))
    fireEvent.click(screen.getByRole('button', { name: 'board' }))
    expect(far).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: /Bilge Rat/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('lets the GM mark one by hand, but not a fighter\'s token during a fight', async () => {
    const change = show({ gm: true })
    fireEvent.click(await screen.findByRole('button', { name: /Bilge Rat/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Defeated' }))
    expect(change).toHaveBeenCalledWith({ mark: { piece: 'e:rat', mark: 'defeated', value: true } })
    cleanup()
    show({ gm: true, turn: { acting: [], lit: [], fighting: ['e:rat'], onPicked: vi.fn() } })
    fireEvent.click(await screen.findByRole('button', { name: /Bilge Rat/ }))
    expect(screen.getByRole('checkbox', { name: /Defeated/ })).toBeDisabled()
    expect(screen.getByRole('checkbox', { name: 'Counter active' })).toBeEnabled()
  })
})
