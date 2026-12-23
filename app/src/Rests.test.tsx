// Between scenes on the table screen (VTTER-232): a player takes the rest on offer and rolls for their own character, and the
// GM offers rests, sees how everyone feels and counts what the adventure counts. The rests and attitudes are the GameSet's.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Game, LiveView } from './api/types.ts'
import { rulesOf } from './engine/adventure.ts'
import { DEFAULT_GAME_SET } from './engine/gameSets.ts'
import { withChanges } from './engine/live.ts'
import { Allies, RestPrompt, SheetRests } from './Rests.tsx'
import StoryPanel from './StoryPanel.tsx'

afterEach(cleanup)

const rules = rulesOf(DEFAULT_GAME_SET)
const [short] = rules.rests!
const [cold, , , warm] = rules.attitudes!.options
type Seat = NonNullable<LiveView['rest']>['seats'][number]
type CastRow = NonNullable<LiveView['cast']>[number]
const view = (over: Partial<LiveView> = {}): LiveView => ({
  rev: 4, gameSet: DEFAULT_GAME_SET, table: {}, canSetTable: false, stage: { map: false, rev: 0 }, lastChange: null, fight: null,
  characters: ['c1', 'c2'].map(characterId => ({ characterId, canEdit: true, max: {}, numbers: [], state: {} })), ...over,
}) as unknown as LiveView
const game = (role: 'gm' | 'player', solo = false) => ({
  gameSet: DEFAULT_GAME_SET, role, solo, members: [{ character: { id: 'c1', name: 'Ash' } }, { character: { id: 'c2', name: 'Bryn' } }],
}) as unknown as Game
const offer = (mine: Partial<Seat> = {}, theirs: Partial<Seat> = {}) => ({
  n: 7, label: short.label, help: short.help, seats: [{ characterId: 'c1', done: false, can: true, ...mine }, { characterId: 'c2', done: false, can: false, ...theirs }],
}) as LiveView['rest']

describe('a player', () => {
  const show = (v: LiveView) => {
    const change = vi.fn(async () => true)
    const all = (busy = false) => <><RestPrompt view={v} own="c1" busy={busy} change={change} /><SheetRests view={v} own="c1" busy={busy} change={change} /></>
    const { rerender } = render(all())
    return { change, busy: () => rerender(all(true)) }
  }

  it('is offered the rest over the stage and takes it for their own character', () => {
    const p = show(view({ rest: offer() }))
    const box = screen.getByRole('group', { name: 'A rest is on offer' })
    expect(box).toHaveTextContent(short.label)
    fireEvent.click(within(box).getByRole('button', { name: 'Take the rest' }))
    expect(p.change).toHaveBeenCalledWith({ rest: { do: 'take', n: 7, characterId: 'c1' } })
    p.busy()
    expect(within(box).getByRole('button', { name: 'Take the rest' })).toBeDisabled()
  })

  it('can put it off, and still find it by their sheet', () => {
    show(view({ rest: offer() }))
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(screen.queryByRole('group', { name: 'A rest is on offer' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Take the rest' })).toBeEnabled()
  })

  it('answers what the rest asks, from its options or as a number', () => {
    const p = show(view({ rest: offer({ ask: { label: 'Which heals?', options: ['might', 'wits'] } }) }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Wits' })[0])
    expect(p.change).toHaveBeenCalledWith({ rest: { do: 'answer', n: 7, characterId: 'c1', value: 'wits' } })
    cleanup()
    const q = show(view({ rest: offer({ ask: { label: 'How many?', min: 1, max: 3 } }) }))
    fireEvent.change(screen.getAllByRole('spinbutton')[0], { target: { value: '2' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'OK' })[0])
    expect(q.change).toHaveBeenCalledWith({ rest: { do: 'answer', n: 7, characterId: 'c1', value: 2 } })
  })

  it('isn\'t asked again once it is taken', () => {
    show(view({ rest: offer({ done: true, can: false }) }))
    expect(screen.queryByRole('group', { name: 'A rest is on offer' })).not.toBeInTheDocument()
    expect(screen.getByText('Taken')).toBeInTheDocument()
  })

  it('makes only their own rolls, and sees who is with them', () => {
    const { action, label } = rules.rolls![0]
    const p = show(view({ rolls: ['c1', 'c2'].map(characterId => ({ characterId, action, label })), allies: [{ name: 'Moss', characterId: 'c1', fights: true }, { name: 'Fern', characterId: 'c2', fights: true }] }))
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    expect(p.change).toHaveBeenCalledWith({ rest: { do: 'roll', characterId: 'c1', action } })
    expect(screen.getByText('Moss is with you and fights beside you.')).toBeInTheDocument()
    expect(screen.queryByText(/Fern/)).not.toBeInTheDocument()
  })

  it('sees nothing in a game with none of it, and never the GM\'s panel', () => {
    const { container } = render(<><RestPrompt view={view()} own="c1" busy={false} change={vi.fn()} /><SheetRests view={view()} own="c1" busy={false} change={vi.fn()} /><Allies game={game('player')} view={view()} />
      <StoryPanel game={game('player')} view={view()} running busy={false} change={vi.fn()} /></>)
    expect(container).toBeEmptyDOMElement()
  })

  it('sees whose side everyone is on', () => {
    render(<Allies game={game('player')} view={view({ allies: [{ name: 'Fern', characterId: 'c2', fights: true }] })} />)
    expect(screen.getByRole('region', { name: 'Allies' })).toHaveTextContent('Fern is with Bryn')
  })
})

describe('the GM', () => {
  const show = (over: Partial<LiveView> = {}, { running = true, solo = false } = {}) => {
    const change = vi.fn(async () => true)
    render(<StoryPanel game={game('gm', solo)} view={view(over)} running={running} busy={false} change={change} />)
    return change
  }
  const someone = (over: Partial<CastRow> = {}): CastRow => ({ list: 'npcs', id: 'oss', name: 'Oss', attitude: cold.id, shown: false, willing: false, fights: false, with: [], ...over })

  it('offers each of the GameSet\'s rests', () => {
    const change = show()
    for (const r of rules.rests!) {
      fireEvent.click(screen.getByRole('button', { name: `Offer: ${r.label}` }))
      expect(change).toHaveBeenLastCalledWith({ rest: { do: 'offer', id: r.id } })
    }
  })

  it('sees who has rested, takes it for anyone, and ends it', () => {
    const change = show({ rest: offer({ done: true, can: false }, { can: true }) })
    const rests = screen.getByRole('region', { name: 'Rests' })
    expect(rests).toHaveTextContent('AshRested')
    fireEvent.click(within(rests).getByRole('button', { name: 'Rest Bryn' }))
    expect(change).toHaveBeenLastCalledWith({ rest: { do: 'take', n: 7, characterId: 'c2' } })
    fireEvent.click(within(rests).getByRole('button', { name: 'End the rest' }))
    expect(change).toHaveBeenLastCalledWith({ rest: { do: 'close' } })
  })

  it('offers no rest during a fight or between sessions', () => {
    show({ fight: {} as never })
    expect(screen.queryByRole('button', { name: /^Offer/ })).not.toBeInTheDocument()
    cleanup()
    show({}, { running: false })
    expect(screen.queryByRole('region', { name: 'Rests' })).not.toBeInTheDocument()
  })

  it('changes how someone feels, and whether the players know', () => {
    const change = show({ cast: [someone()] })
    fireEvent.change(screen.getByLabelText('Attitude of Oss'), { target: { value: warm.id } })
    expect(change).toHaveBeenLastCalledWith({ cast: { list: 'npcs', id: 'oss', attitude: warm.id } })
    fireEvent.click(screen.getByLabelText('Players know how Oss feels'))
    expect(change).toHaveBeenLastCalledWith({ cast: { list: 'npcs', id: 'oss', shown: true } })
    expect(screen.queryByLabelText('Oss joins')).not.toBeInTheDocument()
  })

  it('has someone willing join a character, or leave', () => {
    const change = show({ cast: [someone({ list: 'enemies', id: 'rat', name: 'Rat', attitude: warm.id, willing: true, fights: true, with: ['c1'] })] })
    const joins = screen.getByLabelText('Rat joins')
    expect(within(joins).getAllByRole('option').map(o => o.textContent)).toEqual(['Joins a character…', 'Bryn'])
    fireEvent.change(joins, { target: { value: 'c2' } })
    expect(change).toHaveBeenLastCalledWith({ cast: { list: 'enemies', id: 'rat', ally: { characterId: 'c2', on: true } } })
    fireEvent.click(screen.getByRole('button', { name: 'Rat leaves Ash' }))
    expect(change).toHaveBeenLastCalledWith({ cast: { list: 'enemies', id: 'rat', ally: { characterId: 'c1', on: false } } })
  })

  it('steps a counter between 0 and its end, with what it brings', () => {
    const counters = [{ id: 'storm', label: 'Storm', value: 3, max: 3, notes: [{ at: 2, text: 'Rain.' }] }]
    const change = show({ counters })
    expect(screen.getByRole('button', { name: 'Raise Storm' })).toBeDisabled()
    expect(screen.getByText('At 2: Rain.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Lower Storm' }))
    expect(change).toHaveBeenCalledWith({ counter: { id: 'storm', value: 2 } })
    // A click shows at once; what a rest gives back waits for the API.
    expect(withChanges(view({ counters }), [{ counter: { id: 'storm', value: 2 } }]).counters![0].value).toBe(2)
    const before = view()
    expect(withChanges(before, [{ rest: { do: 'close' } }, { cast: { list: 'npcs', id: 'oss', shown: true } }])).toBe(before)
  })
})
