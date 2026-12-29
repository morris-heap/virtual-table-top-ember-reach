// Aiming an action from the list or the map (VTTER-240): both make the same pick, and what each sends.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { FightView, LiveView } from './api/types.ts'
import { bandName, pieceRulesOf } from './engine/pieces.ts'
import { FightMoves } from './FightTracker.tsx'
import { mapAgainst, mapAim, mapPlace, sender, useAim, type Action } from './useAim.ts'
import type { LiveTable as Live } from './useLiveTable.ts'

afterEach(cleanup)

const grid = { width: 12, height: 12 }
const hex = (col: number, row: number) => row * grid.width + col
const { ranges } = pieceRulesOf('emberreach')!
const [close, near, far] = ranges as [typeof ranges[0], typeof ranges[0], typeof ranges[0]]
const action = (more: Partial<Action> & { action: string }): Action => ({ entity: 'ana', label: more.action, targets: null, many: false, anyTime: false, ...more })
const ACTIONS = [
  action({ action: 'Strike', rangeName: bandName(close), targets: ['rat-1', 'rat-3'], far: [{ id: 'rat-2', why: 'Too far away' }], unsure: ['rat-3'] }),
  action({ action: 'Boom', rangeName: bandName(far), targets: ['rat-1', 'rat-2', 'rat-3'], many: true, unsure: ['rat-3'], area: { kind: 'burst', hexes: 1, reach: far.id } }),
  action({ action: 'Fan', rangeName: bandName(near), targets: ['rat-1', 'rat-2'], many: true, area: { kind: 'cone', angle: 60, reach: near.id } }),
  action({ action: 'Fence', rangeName: bandName(near), area: { kind: 'strip', hexes: 3, reach: near.id } }),
  action({ action: 'Rest' }),
  action({ action: 'Curse', rangeName: null, targets: ['rat-1', 'rat-2', 'rat-3'], many: true }),
]
const entity = (id: string, name: string) => ({ id, name, side: 'x', inPlay: true, mine: false, active: false, conditions: [], values: [] })
const view = {
  active: 'ana', over: null, waiting: null, attacks: [], labels: { joker: 'Joker' }, grid, sides: ['x', 'y'],
  entities: [entity('ana', 'Ana'), entity('rat-1', 'Rat 1'), entity('rat-2', 'Rat 2'), entity('rat-3', 'Rat 3')],
  // The third has no token this member may see.
  tokens: { ana: 'c:ana', 'rat-1': 'e:1', 'rat-2': 'e:2' },
  can: { draw: [], play: [], combos: [], begin: [], bonus: [], endTurn: true, finish: false, extra: [], endRound: false, actions: ACTIONS, pass: [], hold: [], joker: [] },
} as unknown as FightView
const piece = (id: string, at: number) => ({ id, kind: 'entity' as const, name: id, at, mine: false, canMove: false, flags: [], links: {} })
const pieces = [piece('c:ana', hex(5, 6)), piece('e:1', hex(5, 5)), piece('e:2', hex(5, 3))]

function Table({ change, picked = null, listed }: { change: Live['change']; picked?: string | null; listed: boolean }) {
  const live = { gameSet: 'emberreach', pieces, fight: view } as unknown as LiveView
  const table = { live, busy: false, change } as unknown as Live
  const aiming = useAim(view, table, sender(table, false))
  const map = mapAim(view, aiming, ranges, pieces)
  const facing = mapAgainst(view, aiming, picked)
  return (
    <>
      <FightMoves view={view} table={table} aim={aiming} offMap={listed ? undefined : map?.offMap} />
      {facing && <div role="group" aria-label={`Against ${facing.name}`}>{facing.options.map(o => <button key={o.key} type="button" disabled={o.why !== undefined} onClick={o.choose}>{o.label}{o.why}</button>)}</div>}
      <output aria-label="map">{map ? JSON.stringify({ says: map.says, marks: map.marks, cells: map.cells.length, on: map.cells, onMap: map.onMap, offMap: map.offMap, near: map.near }) : 'none'}</output>
      {map && ['e:1', 'e:2'].map(t => <button key={t} type="button" onClick={() => map.onToken(t)}>tap {t}</button>)}
      {map && <button type="button" onClick={() => map.onHex(hex(5, 4))}>tap between</button>}
      {map && <button type="button" onClick={() => map.onHex(hex(0, 0))}>tap the corner</button>}
      {map && <button type="button" onClick={() => map.onOver?.(hex(5, 4), false)}>point between</button>}
      {map && <button type="button" onClick={() => map.onOver?.(hex(5, 9), false)}>point behind</button>}
      {map && <button type="button" onClick={() => map.onOver?.(hex(5, 9), true)}>drag behind</button>}
      {map && <button type="button" onClick={() => map.onOver?.(hex(5, 6), false)}>point at Ana</button>}
      {map && <button type="button" onClick={() => map.onOver?.(hex(5, 7), true)}>drag beside Ana</button>}
      {map && <button type="button" onClick={() => map.onHex(hex(5, 6))}>tap Ana's hex</button>}
    </>
  )
}
/** `listed`: with no map to tap, so everyone is in the list. */
const setUp = (picked?: string, listed = true) => {
  const change = vi.fn(async () => true)
  render(<Table change={change} picked={picked} listed={listed} />)
  return change
}
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const map = () => JSON.parse(screen.getByLabelText('map').textContent!)

describe('aiming an action', () => {
  it('marks who it reaches on the map and is finished by a tap there', () => {
    const change = setUp()
    click('Strike')
    expect(map().marks).toEqual({ 'e:1': 'in', 'e:2': 'far' })
    click('tap e:2')
    expect(change).not.toHaveBeenCalled()
    expect(map().says).toBe('Rat 2: Too far away.')
    click('tap e:1')
    expect(change).toHaveBeenCalledWith({ fight: { do: 'act', entity: 'ana', action: 'Strike', target: 'rat-1' } })
    expect(screen.getByLabelText('map')).toHaveTextContent('none')
  })

  it('names only those with no token while the map is up, folded away, and comes close on who can be tapped (VTTER-375)', () => {
    const change = setUp(undefined, false)
    click('Strike')
    expect(map()).toMatchObject({ onMap: true, offMap: ['rat-3'], near: [hex(5, 5), hex(5, 6)] })
    const fold = screen.getByText('Not on the map (1)').closest('details')!
    expect(fold).not.toHaveAttribute('open')
    expect(screen.queryByRole('button', { name: /Rat [12]/ })).toBeNull()
    fireEvent.click(within(fold).getByText('Rat 3'))
    expect(change).toHaveBeenCalledWith({ fight: { do: 'act', entity: 'ana', action: 'Strike', target: 'rat-3' } })
  })

  it('is finished from the list just the same, with why another can\'t be picked', () => {
    const change = setUp()
    click('Strike')
    const list = within(screen.getByRole('group', { name: 'Aim Strike' }))
    expect(list.getByRole('button', { name: /Rat 2/ })).toBeDisabled()
    expect(list.getByRole('button', { name: /Rat 2/ })).toHaveTextContent('Too far away')
    // Nobody can tell where the third stands, so it can be picked.
    expect(list.getByRole('button', { name: /Rat 3/ })).toHaveTextContent('range not known')
    fireEvent.click(list.getByRole('button', { name: /Rat 3/ }))
    expect(change).toHaveBeenCalledWith({ fight: { do: 'act', entity: 'ana', action: 'Strike', target: 'rat-3' } })
  })

  it('places an area on a hex, lists who it catches, and sends the hex', () => {
    const change = setUp()
    click('Boom')
    expect(screen.getByRole('button', { name: 'Go' })).toBeDisabled()
    click('tap between')
    expect(map()).toMatchObject({ says: 'It catches Rat 1, Rat 2.', marks: { 'e:1': 'picked', 'e:2': 'picked' }, cells: 7 })
    expect(screen.getByText('Catches Rat 1, Rat 2.')).toBeInTheDocument()
    click('tap the corner')
    expect(map().says).toMatch(`reaches ${far.label}`)
    expect(screen.getByRole('button', { name: 'Go' })).toBeDisabled()
    click('tap between')
    click(/Rat 3/)
    click('Go')
    expect(change).toHaveBeenCalledWith({ fight: { do: 'act', entity: 'ana', action: 'Boom', hex: hex(5, 4), targets: ['rat-3'] } })
  })

  it('shows an area before it is set down, on the nearest it could catch, and follows the pointer until then', () => {
    const change = setUp()
    click('Boom')
    expect(map()).toMatchObject({ says: expect.stringContaining('tap a hex to set it down. It catches Rat 1.'), cells: 7, marks: { 'e:1': 'picked' } })
    click('point between')
    expect(map().marks).toEqual({ 'e:1': 'picked', 'e:2': 'picked' })
    click('point behind')
    expect(map().marks).toEqual({})
    // Nothing can go until it is set down.
    expect(screen.getByRole('button', { name: 'Go' })).toBeDisabled()
    click('tap between')
    click('point behind')
    expect(map().marks).toEqual({ 'e:1': 'picked', 'e:2': 'picked' })
    click('drag behind')
    expect(map().marks).toEqual({})
    click('tap between')
    click('Go')
    expect(change).toHaveBeenCalledWith({ fight: { do: 'act', entity: 'ana', action: 'Boom', hex: hex(5, 4), targets: [] } })
  })

  it('turns a cone from whoever acts, and keeps its direction while the pointer is over them', () => {
    const change = setUp()
    click('Fan')
    expect(map()).toMatchObject({ says: expect.stringContaining('Fan: turn it, then tap a hex to set it down. It catches Rat 1.'), cells: 5 })
    click('point behind')
    expect(map()).toMatchObject({ cells: 5, marks: {} })
    click('point at Ana')
    expect(map()).toMatchObject({ cells: 5, marks: {} })
    click('tap between')
    click('Go')
    expect(change).toHaveBeenCalledWith({ fight: { do: 'act', entity: 'ana', action: 'Fan', hex: hex(5, 4), targets: [] } })
  })

  it('starts a wall where it is tapped, turns it, and sends both', () => {
    const change = setUp()
    click('Fence')
    // Three hexes to look at from the start, and nothing sent.
    expect(map()).toMatchObject({ says: 'Fence: tap the hex it starts in.', cells: 3 })
    expect(screen.getByRole('button', { name: 'Go' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Turn it' })).toBeNull()
    click('point between')
    expect(map().on[0]).toBe(hex(5, 4))
    click('tap the corner')
    expect(map().says).toMatch(`reaches ${near.label}`)
    expect(screen.getByRole('button', { name: 'Go' })).toBeDisabled()
    click('tap between')
    expect(map()).toMatchObject({ says: 'Fence: tap a hex to turn it that way.', cells: 3 })
    const across = map().on
    click('point behind')
    expect(map().on).toEqual([hex(5, 4), hex(5, 5), hex(5, 6)])
    click('tap the corner')
    expect(map().says).toBe('Fence: tap a hex to turn it again, or its first hex to move it.')
    const set = map().on
    click('point behind')
    expect(map().on).toEqual(set)
    // Dragged, it starts again from there.
    click('drag beside Ana')
    expect(map().on[0]).toBe(hex(5, 7))
    click("tap Ana's hex")
    expect(map().on).toEqual([hex(5, 7), hex(5, 6), hex(5, 5)])
    expect(across).not.toEqual(set)
    click('Go')
    expect(change).toHaveBeenCalledExactlyOnceWith({ fight: { do: 'act', entity: 'ana', action: 'Fence', hex: hex(5, 7), towards: hex(5, 6) } })
  })

  it('lets go of a wall\'s first hex when it is tapped again', () => {
    setUp()
    click('Fence')
    click('tap between')
    click('tap between')
    expect(map().says).toBe('Fence: tap the hex it starts in.')
  })

  it('places a wall from the list too, all the way round', () => {
    const change = setUp()
    click('Fence')
    const list = within(screen.getByRole('group', { name: 'Aim Fence' }))
    expect(list.queryByRole('button', { name: 'Ana' })).toBeNull()
    fireEvent.click(list.getByRole('button', { name: 'Rat 1' }))
    const seen = new Set<string>()
    for (let n = 0; n < 6; n++) { click('Turn it'); seen.add(String(map().on)) }
    expect(seen.size).toBe(6)
    click('Go')
    expect(change).toHaveBeenCalledWith({ fight: { do: 'act', entity: 'ana', action: 'Fence', hex: hex(5, 5), towards: expect.any(Number) } })
  })

  it('centres an area on someone from the list', () => {
    const change = setUp()
    click('Boom')
    click('Rat 2')
    expect(screen.getByText('Catches Rat 2.')).toBeInTheDocument()
    click('Go')
    expect(change).toHaveBeenCalledWith({ fight: { do: 'act', entity: 'ana', action: 'Boom', hex: hex(5, 3), targets: [] } })
  })

  it('picks several one by one where there is no area, and says the range isn\'t known', () => {
    const change = setUp()
    click('Curse')
    expect(screen.getByText('The app can\'t tell how far it reaches.')).toBeInTheDocument()
    expect(map().marks).toEqual({ 'e:1': 'unknown', 'e:2': 'unknown' })
    click('tap e:1')
    click('tap e:2')
    click('tap e:1')
    click('Go')
    expect(change).toHaveBeenCalledWith({ fight: { do: 'act', entity: 'ana', action: 'Curse', targets: ['rat-2'] } })
  })

  it('starts from the token picked on the map: what can be done to it, and why the rest can\'t', () => {
    const change = setUp('e:2')
    const list = within(screen.getByRole('group', { name: 'Against Rat 2' }))
    expect(list.queryByRole('button', { name: 'Rest' })).toBeNull()
    expect(list.getByRole('button', { name: /Strike/ })).toBeDisabled()
    expect(list.getByRole('button', { name: /Strike/ })).toHaveTextContent('Too far away')
    // An area starts on them, and still waits to go.
    fireEvent.click(list.getByRole('button', { name: 'Boom' }))
    expect(change).not.toHaveBeenCalled()
    expect(map().says).toBe('It catches Rat 2.')
    cleanup()
    const now = setUp('e:1')
    fireEvent.click(within(screen.getByRole('group', { name: 'Against Rat 1' })).getByRole('button', { name: 'Strike' }))
    expect(now).toHaveBeenCalledWith({ fight: { do: 'act', entity: 'ana', action: 'Strike', target: 'rat-1' } })
  })

  it('takes an action aimed at nobody at once, and lets go on Cancel', () => {
    const change = setUp()
    click('Strike')
    click('Cancel')
    expect(screen.getByLabelText('map')).toHaveTextContent('none')
    click('Rest')
    expect(change).toHaveBeenCalledWith({ fight: { do: 'act', entity: 'ana', action: 'Rest' } })
  })
})

describe('where a token a rule moves goes (VTTER-359)', () => {
  const asked = { ...view, waiting: { kind: 'place', entity: 'Rat 1', who: 'rat-1', hexes: [4, 5], cancel: false } } as FightView

  it('marks the token and sends a tap on a hex it can go to, and no other', () => {
    const send = vi.fn()
    const map = mapPlace(asked, send)!
    expect(map).toMatchObject({ marks: { 'e:1': 'picked' }, reach: [4, 5], placing: true })
    map.onHex(6)
    expect(send).not.toHaveBeenCalled()
    map.onHex(5)
    expect(send).toHaveBeenCalledWith({ do: 'answer', value: 5 })
    map.cancel()
    expect(send).toHaveBeenLastCalledWith({ do: 'answer', value: 'stay' })
  })

  it('is nothing while the fight asks something else', () => {
    expect([mapPlace(view, vi.fn()), mapPlace(null, vi.fn())]).toEqual([undefined, undefined])
  })
})
