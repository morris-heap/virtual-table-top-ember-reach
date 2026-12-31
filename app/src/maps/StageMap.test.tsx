// Tokens on the stage (VTTER-112): selecting one, moving it with a tap, and what only the GM gets.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { LiveView } from '../api/types.ts'
import { findGameSet, registerGameSet } from '../engine/gameSets.ts'
import { addObject, newMap } from '../engine/mapModel.ts'
import { gameSetOf } from '../engine/gameSets.ts'
import { pieceRulesOf } from '../engine/pieces.ts'
import { edgeBetween, edgeSegment } from '../engine/hex.ts'
import { encodeRuns } from '../engine/runs.ts'

// A floor all over but the bottom row, which has nothing drawn on it.
const hex = (col: number, row: number) => row * 12 + col
const floor = addObject(newMap('The vent', 'small', 12, 12, 'emberreach'), 'earth', { at: encodeRuns(Array.from({ length: 132 }, (_, i) => i)) }).map
// A door south of where Mara stands, and a chest to her side.
const edge = edgeBetween(floor, hex(2, 8), hex(2, 9))!
const withDoor = addObject(floor, 'door', { at: [edge, 1] })
const withChest = addObject(withDoor.map, 'chest', { at: [hex(3, 8), 1] })
const doc = { ...withChest.map, id: 'm1', updatedAt: '' }
let tap = 0

const read = vi.fn(async () => doc)
vi.mock('../api/client.ts', () => ({ gamesApi: { stageMap: () => read() } }))
let point: [number, number] | undefined
vi.mock('./MapCanvas.tsx', () => ({ default: ({ onPick, showGrid, gridOn, onGrid, scale }: { scale?: { text: string; fights: string | null }; onPick: (i: number, at?: [number, number]) => void; showGrid: boolean; gridOn?: boolean; onGrid?: () => void }) => (
  <>
    <button type="button" data-grid={showGrid} onClick={() => onPick(tap, point)}>board</button>
    {onGrid && <button type="button" aria-pressed={gridOn} onClick={onGrid}>Grid</button>}
    {scale && <p>{scale.text}. {scale.fights ?? 'As in a fight'}</p>}
  </>
) }))

const { default: StageMap } = await import('./StageMap.tsx')
afterEach(() => { cleanup(); localStorage.clear(); point = undefined; read.mockClear() })

type Piece = NonNullable<LiveView['pieces']>[number]
const mine: Piece = { id: 'c:a', kind: 'character', name: 'Mara Vell', at: hex(2, 8), speed: 2, mine: true, canMove: true, flags: [], links: {} }
const rat: Piece = { id: 'e:rat', kind: 'entity', name: 'Bilge Rat', at: hex(2, 5), mine: false, canMove: false, flags: [], links: {} }

const show = (props: Partial<Parameters<typeof StageMap>[0]>) => {
  const change = vi.fn(async () => true)
  render(<StageMap gameId="g" rev={1} pieces={[mine, rat]} change={change} {...props} />)
  return change
}

describe('a token that may join the fight (VTTER-353)', () => {
  it('is offered once picked, and nobody else is', async () => {
    const onJoin = vi.fn()
    show({ gm: true, turn: { acting: [], lit: [], onPicked: () => {}, joins: { tokens: ['e:rat'], onJoin } } })
    fireEvent.click(await screen.findByRole('button', { name: /Mara Vell/ }))
    expect(screen.queryByRole('button', { name: /to the fight/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Bilge Rat/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Add Bilge Rat to the fight' }))
    expect(onJoin).toHaveBeenCalledExactlyOnceWith('e:rat')
    expect(screen.queryByRole('button', { name: /to the fight/ })).toBeNull()
  })
})

describe('the grid over the stage map (VTTER-346)', () => {
  const grid = () => screen.getByRole('button', { name: 'board' }).getAttribute('data-grid')
  const button = () => screen.findByRole('button', { name: 'Grid' })

  it('is off at first, and still shows while a token is picked or an enemy is being placed', async () => {
    show({})
    expect(await button()).toHaveAttribute('aria-pressed', 'false')
    expect(grid()).toBe('false')
    fireEvent.click(screen.getByRole('button', { name: /Mara Vell/ }))
    expect(grid()).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: /Mara Vell/ }))
    expect(grid()).toBe('false')
    cleanup()
    show({ gm: true, placing: { label: 'a rat', onPlace: () => {}, onCancel: () => {} } })
    await button()
    expect(grid()).toBe('true')
  })

  it('once on, stays on when a token is let go, for the next map and after a reload', async () => {
    const at = (rev: number) => <StageMap gameId="g" rev={rev} pieces={[mine, rat]} />
    const { rerender } = render(at(1))
    fireEvent.click(await button())
    fireEvent.click(screen.getByRole('button', { name: /Mara Vell/ }))
    fireEvent.click(screen.getByRole('button', { name: /Mara Vell/ }))
    expect(grid()).toBe('true')
    read.mockResolvedValueOnce({ ...doc, id: 'm2', name: 'The hold' })
    rerender(at(2))
    expect(await screen.findByText('The hold')).toBeInTheDocument()
    expect(grid()).toBe('true')
    cleanup()
    show({})
    expect(await button()).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(await button())
    expect(grid()).toBe('false')
  })

  it('has no button on a map with no grid', async () => {
    const base = findGameSet('emberreach')!
    const undo = registerGameSet({ ...base, id: 'free', pieces: { ...(base.pieces as object), movement: 'free' } })
    read.mockResolvedValueOnce({ ...doc, gameSet: 'free' })
    show({})
    fireEvent.click(await screen.findByRole('button', { name: /Mara Vell/ }))
    expect(screen.queryByRole('button', { name: 'Grid' })).not.toBeInTheDocument()
    expect(grid()).toBe('false')
    undo()
  })
})

describe("the stage map's scale (VTTER-273)", () => {
  const [near, far] = gameSetOf('emberreach').units!

  it('shows for everyone, an older map in its game’s own', async () => {
    const { unit: _u, scale: _s, ...old } = doc
    read.mockResolvedValueOnce(old as typeof doc)
    show({})
    expect(await screen.findByText(`1 hex = ${near.start} ${near.label}. As in a fight`)).toBeInTheDocument()
  })

  it('says what a hex counts as in a fight where that is not the same', async () => {
    read.mockResolvedValueOnce({ ...doc, unit: far.id, scale: 2 })
    show({ gm: true })
    expect(await screen.findByText(`1 hex = 2 ${far.label}. ${near.start} ${near.label}`)).toBeInTheDocument()
  })
})

describe('tokens on the stage', () => {
  it('measures range from a selected token and moves it with a tap', async () => {
    const change = show({})
    fireEvent.click(await screen.findByRole('button', { name: /Mara Vell/ }))
    expect(screen.getByText('Far (20 ft)')).toBeInTheDocument()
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
    expect(screen.getByText('Extreme (35 ft, Longshot\'s Steady Aim only)')).toBeInTheDocument()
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

describe('aiming on the map (VTTER-240)', () => {
  const aim = (more = {}) => ({
    says: 'Attack: tap who it is aimed at.', marks: { 'e:rat': 'in' as const }, why: {}, reach: [], cells: [], placing: false, onMap: true, offMap: [],
    onHex: vi.fn(), onToken: vi.fn(), cancel: vi.fn(), ...more,
  })
  const turn = (a: ReturnType<typeof aim>) => ({ acting: [], lit: [], onPicked: vi.fn(), aim: a })
  const tapOn = async (h: number) => { tap = h; fireEvent.click(await screen.findByRole('button', { name: 'board' })) }

  it('sends a tap on a token to the aim, moves nobody, and tells a tap on nothing apart', async () => {
    const a = aim()
    const change = show({ turn: turn(a) })
    expect(await screen.findByText(/tap who it is aimed at/)).toBeInTheDocument()
    await tapOn(hex(2, 5))
    expect(a.onToken).toHaveBeenLastCalledWith('e:rat')
    await tapOn(hex(2, 7))
    expect(a.onToken).toHaveBeenLastCalledWith(null)
    // Not a target of this action, so not one to pick.
    await tapOn(hex(2, 8))
    expect(a.onToken).toHaveBeenLastCalledWith(null)
    expect(change).not.toHaveBeenCalled()
  })

  it('says in the list of tokens who is in range and why another is not, and picks from there too', async () => {
    const other = { ...rat, id: 'e:far', name: 'Far Rat', at: hex(2, 0) }
    const a = aim({ marks: { 'e:rat': 'in', 'e:far': 'far' }, why: { 'e:far': 'Far. This attack reaches Near' } })
    show({ pieces: [mine, rat, other], turn: turn(a) })
    expect((await screen.findByText('In range')).closest('li')).toHaveTextContent('Bilge Rat')
    expect(screen.getByText('Far. This attack reaches Near').closest('li')).toHaveTextContent('Far Rat')
    fireEvent.click(screen.getByRole('button', { name: /Bilge Rat/ }))
    expect(a.onToken).toHaveBeenCalledWith('e:rat')
  })

  it('places an area by its hex, then goes or cancels', async () => {
    const go = vi.fn()
    const a = aim({ placing: true, go })
    show({ turn: turn(a) })
    await tapOn(hex(4, 4))
    expect(a.onHex).toHaveBeenCalledWith(hex(4, 4))
    fireEvent.click(screen.getByRole('button', { name: 'Go' }))
    expect(go).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(a.cancel).toHaveBeenCalled()
  })

  it('says who the last action was aimed at, for someone who can\'t see the line', async () => {
    show({ turn: { acting: [], lit: [], onPicked: vi.fn(), aimed: ['c:a', 'e:rat'] } })
    expect((await screen.findByText('Aimed at by Mara Vell')).closest('li')).toHaveTextContent('Bilge Rat')
  })

  it('offers what can be done to the token picked, with why the rest can\'t', async () => {
    const choose = vi.fn()
    show({ gm: true, pieces: [mine, { ...rat, canMove: true }], turn: { acting: [], lit: [], onPicked: vi.fn(), against: { name: 'Bilge Rat', options: [{ key: 'a', label: 'Attack', choose }, { key: 'b', label: 'Slam', why: 'Far. This attack reaches Reach', choose }] } } })
    fireEvent.click(await screen.findByRole('button', { name: /Bilge Rat/ }))
    expect(screen.getByRole('group', { name: 'Against Bilge Rat' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Slam/ })).toBeDisabled()
    // The GM can still move it from here.
    expect(screen.getByText(/Tap a hex to move Bilge Rat/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Slam/ })).toHaveTextContent('This attack reaches Reach')
    fireEvent.click(screen.getByRole('button', { name: 'Attack' }))
    expect(choose).toHaveBeenCalledOnce()
  })
})

describe('enemies the GM puts on the map and takes off it (VTTER-305)', () => {
  const foe = (n: number, more: Partial<Piece> = {}): Piece => ({ ...rat, id: `e:${n}`, name: `Bilge Rat ${n}`, at: hex(n, 5), shown: false, concealed: false, canMove: true, ...more })
  const eel: Piece = { ...foe(9), id: 'e:eel', name: 'Eel' }

  it('sends the next tap to whoever is being placed, on a free hex or not, and lets the GM call it off', async () => {
    const [onPlace, onCancel] = [vi.fn(), vi.fn()]
    const change = show({ gm: true, placing: { label: '3 × Eel', onPlace, onCancel } })
    expect(await screen.findByText(/Tap where to put 3 × Eel/)).toHaveAttribute('role', 'status')
    tap = hex(2, 5)
    fireEvent.click(screen.getByRole('button', { name: 'board' }))
    expect(onPlace).toHaveBeenCalledWith(hex(2, 5))
    expect(change).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalled()
  })

  it('shows every one of a kind at once', async () => {
    const change = show({ gm: true, pieces: [mine, foe(1), foe(2), foe(3, { shown: true }), eel] })
    fireEvent.click(await screen.findByRole('button', { name: 'Show 2 × Bilge Rat' }))
    expect(change).toHaveBeenCalledWith({ show: { pieces: ['e:1', 'e:2'], shown: true } })
    expect(screen.queryByRole('button', { name: /× Eel/ })).toBeNull()
  })

  it('takes an enemy off, never a character, and asks first about one in the fight', async () => {
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const change = show({ gm: true, pieces: [mine, foe(1), foe(2)], turn: { acting: [], lit: [], fighting: ['e:2'], onPicked: () => {} } })
    const pick = async (name: RegExp) => fireEvent.click(await screen.findByRole('button', { name }))
    await pick(/Mara Vell/)
    expect(screen.queryByRole('button', { name: /off the map/ })).toBeNull()
    await pick(/^Bilge Rat 1/)
    fireEvent.click(await screen.findByRole('button', { name: 'Take Bilge Rat 1 off the map' }))
    expect(ask).not.toHaveBeenCalled()
    expect(change).toHaveBeenLastCalledWith({ pieces: { do: 'remove', piece: 'e:1' } })
    await pick(/^Bilge Rat 2/)
    fireEvent.click(screen.getByRole('button', { name: 'Take Bilge Rat 2 off the map' }))
    expect(change).toHaveBeenCalledTimes(1)
    ask.mockReturnValue(true)
    fireEvent.click(screen.getByRole('button', { name: 'Take Bilge Rat 2 off the map' }))
    expect(change).toHaveBeenLastCalledWith({ pieces: { do: 'remove', piece: 'e:2' } })
    ask.mockRestore()
  })

  it('offers a player none of it', async () => {
    show({ pieces: [mine, rat] })
    await screen.findByRole('button', { name: /Mara Vell/ })
    expect(screen.queryByRole('button', { name: /off the map/ })).toBeNull()
  })
})

describe('a turn taken on the map (VTTER-311)', () => {
  const taking = (more = {}) => ({ acting: ['c:a'], lit: [], onPicked: () => {}, taking: { token: 'c:a', open: false, release: 0, ...more } })
  const board = () => fireEvent.click(screen.getByRole('button', { name: 'board' }))

  it('moves whoever\'s turn it is with one tap, no further than one Move', async () => {
    const change = show({ turn: taking() })
    await screen.findByRole('button', { name: 'board' })
    tap = hex(2, 1)
    board()
    expect(change).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent('farther than one Move')
    tap = hex(2, 7)
    board()
    expect(change).toHaveBeenCalledWith({ move: { piece: 'c:a', to: hex(2, 7) } })
  })

  it('picks a token rather than moving, and a tap beside it then only lets go', async () => {
    const onPicked = vi.fn()
    const change = show({ turn: { ...taking(), onPicked } })
    await screen.findByRole('button', { name: 'board' })
    tap = rat.at!
    board()
    expect(onPicked).toHaveBeenLastCalledWith('e:rat')
    tap = hex(2, 7)
    board()
    expect(onPicked).toHaveBeenLastCalledWith(null)
    expect(change).not.toHaveBeenCalled()
  })

  it('never moves one with no Move left, nor sends the GM\'s far off by a stray tap', async () => {
    tap = hex(2, 7)
    const spent = show({ pieces: [{ ...mine, canMove: false }, rat], turn: taking() })
    await screen.findByRole('button', { name: 'board' })
    board()
    expect(spent).not.toHaveBeenCalled()
    cleanup()
    tap = hex(2, 1)
    const gm = show({ gm: true, turn: taking() })
    await screen.findByRole('button', { name: 'board' })
    board()
    expect(gm).not.toHaveBeenCalled()
    // Picked first, the GM moves it anywhere.
    fireEvent.click(screen.getByRole('button', { name: /Mara Vell/ }))
    board()
    expect(gm).toHaveBeenCalledWith({ move: { piece: 'c:a', to: hex(2, 1) } })
  })
})

describe('walls on the stage (VTTER-372)', () => {
  const ice = { id: 'w1', label: 'Ice', by: 'Ash', cells: [hex(2, 7), hex(3, 7), hex(1, 7)], does: 'blocks' as const, hostile: false, left: 2 }

  it('holds a player back, says why, and lists what stands', async () => {
    const change = show({ walls: [ice] })
    fireEvent.click(await screen.findByRole('button', { name: /Mara Vell/ }))
    tap = hex(2, 7)
    fireEvent.click(screen.getByRole('button', { name: 'board' }))
    expect(change).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent('Ice, raised by Ash: nobody can enter it, for 2 rounds.')
    const list = within(screen.getByRole('list', { name: 'Walls' }))
    expect(list.getByRole('listitem')).toHaveTextContent('Ice raised by Ash: nobody can enter it, for 2 rounds')
    expect(list.queryByRole('button')).toBeNull()
  })

  it('lets the GM move someone in, and take it down', async () => {
    const change = show({ gm: true, walls: [ice] })
    fireEvent.click(await screen.findByRole('button', { name: /Mara Vell/ }))
    tap = hex(2, 7)
    fireEvent.click(screen.getByRole('button', { name: 'board' }))
    expect(change).toHaveBeenCalledWith({ move: { piece: 'c:a', to: hex(2, 7) } })
    fireEvent.click(screen.getByRole('button', { name: 'Take down Ice, raised by Ash' }))
    expect(change).toHaveBeenLastCalledWith({ raised: { do: 'remove', id: 'w1' } })
  })

  it('says what one is when a hex of it is tapped', async () => {
    show({ walls: [ice] })
    await screen.findByRole('button', { name: 'board' })
    tap = hex(3, 7)
    fireEvent.click(screen.getByRole('button', { name: 'board' }))
    expect(screen.getByRole('status')).toHaveTextContent('Ice, raised by Ash')
  })
})

describe('doors on the stage (VTTER-209)', () => {
  type Door = NonNullable<LiveView['doors']>[number]
  const door: Door = { id: withDoor.id, label: 'Oak door', open: false, barred: false, can: ['open'] }
  const chest: Door = { id: withChest.id, label: 'Chest', open: false, barred: true, can: ['try'] }
  const onDoor = () => {
    const [[x1, y1], [x2, y2]] = edgeSegment(doc, edge, 1)
    tap = hex(2, 9)
    point = [(x1 + x2) / 2, (y1 + y2) / 2]
  }

  it('offers what can be done to the door that is tapped, and sends it', async () => {
    const change = show({ doors: [door, chest] })
    const board = await screen.findByRole('button', { name: 'board' })
    onDoor()
    fireEvent.click(board)
    const bar = screen.getByRole('group', { name: 'Oak door' })
    expect(bar).toHaveTextContent('Oak door: Shut')
    fireEvent.click(within(bar).getByRole('button', { name: 'Open: Oak door' }))
    expect(change).toHaveBeenCalledWith({ openable: { id: withDoor.id, do: 'open' } })
    expect(screen.queryByRole('group', { name: 'Oak door' })).toBeNull()
  })

  it('uses the GameSet\'s words for a lock, and still lets a token move to a chest\'s hex', async () => {
    const change = show({ doors: [door, chest] })
    fireEvent.click(await screen.findByRole('button', { name: /Mara Vell/ }))
    tap = hex(3, 8)
    fireEvent.click(screen.getByRole('button', { name: 'board' }))
    const bar = screen.getByRole('group', { name: 'Chest' })
    expect(within(bar).getByRole('button', { name: `${pieceRulesOf('emberreach')!.doors!.tryLock}: Chest` })).toBeEnabled()
    fireEvent.click(within(bar).getByRole('button', { name: 'Move here' }))
    expect(change).toHaveBeenCalledWith({ move: { piece: 'c:a', to: hex(3, 8) } })
  })

  it('leaves a tap on a door they can do nothing to as a tap on the map', async () => {
    const change = show({ doors: [{ ...door, can: [] }] })
    fireEvent.click(await screen.findByRole('button', { name: /Mara Vell/ }))
    onDoor()
    fireEvent.click(screen.getByRole('button', { name: 'board' }))
    expect(screen.queryByRole('group', { name: 'Oak door' })).toBeNull()
    // Round the shut door is still one Move.
    expect(change).toHaveBeenCalledWith({ move: { piece: 'c:a', to: hex(2, 9) } })
  })

  it('lets a token through once the door is open', async () => {
    const change = show({ doors: [{ ...door, open: true, can: [] }] })
    fireEvent.click(await screen.findByRole('button', { name: /Mara Vell/ }))
    tap = hex(2, 9)
    fireEvent.click(screen.getByRole('button', { name: 'board' }))
    expect(change).toHaveBeenCalledWith({ move: { piece: 'c:a', to: hex(2, 9) } })
  })

  it('lists for the GM what is hidden too, to show it', async () => {
    const change = show({ gm: true, doors: [{ id: 'room', label: 'Secret room', hidden: true, can: ['reveal'] }] })
    const list = await screen.findByRole('list', { name: 'Doors and hidden places', hidden: true })
    expect(list).toHaveTextContent('Hidden from players')
    fireEvent.click(within(list).getByRole('button', { name: 'Show to players: Secret room', hidden: true }))
    expect(change).toHaveBeenCalledWith({ openable: { id: 'room', do: 'reveal' } })
  })

  it('reads the map again when something on it is found, and keeps it up meanwhile', async () => {
    const at = (found?: number) => <StageMap gameId="g" rev={1} found={found} pieces={[mine]} change={vi.fn(async () => true)} />
    const { rerender } = render(at())
    await screen.findByRole('button', { name: 'board' })
    expect(read).toHaveBeenCalledTimes(1)
    rerender(at(7))
    expect(screen.getByRole('button', { name: 'board' })).toBeInTheDocument()
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2))
  })
})
