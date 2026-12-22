// The live table on a Game page (VTTER-87): who sees which controls, and how the page follows the socket.
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, gamesApi } from './api/client.ts'
import type { Game, LiveCharacter, LiveView } from './api/types.ts'
import LiveTable from './LiveTable.tsx'
import { PotStack } from './TokenStacks.tsx'
import { readTokens, registerTokensDefinition, tokensDefinition } from '../../api/src/tokens.ts'
import { readLiveDefinition, registerLiveDefinition } from '../../api/src/live-props.ts'
import { HEARTBEAT_MS } from './engine/presence.ts'
import { useLiveTable, type LiveTable as Live } from './useLiveTable.ts'
import core from '../../data/core.json'

vi.mock('./api/client.ts', () => ({
  gamesApi: { live: vi.fn(), changeLive: vi.fn(), liveTicket: vi.fn(), endAdventure: vi.fn() },
  ApiError: class extends Error {
    status: number
    constructor(message: string, status: number) { super(message); this.status = status }
  },
}))
const api = vi.mocked(gamesApi)

/** The GM's chips. */
const pile = (white = 0, red = 0, blue = 0) => ({ white, red, blue })
const ANA_CHARACTER = 'h-ana'
const BEN_CHARACTER = 'h-ben'
const row = (characterId: string, canEdit: boolean, chips = { white: 0, red: 0, blue: 0, mythic: 0 }): LiveCharacter => ({
  characterId, canEdit, max: { grit: 12, ember: 3, wounds: 3, chips: 6 },
  state: { grit: 12, ember: 3, wounds: [], deathFails: 0, down: false, stable: false, supplyDie: 'd8', chips, conditions: [], oathSpent: false, oathbreaks: 0, leftPlay: null },
})
const view = (patch: Partial<LiveView> = {}): LiveView => ({
  rev: 1, gameSet: 'emberreach', table: { dread: pile(2) }, canSetTable: false, stage: { map: false, rev: 0 }, characters: [row(ANA_CHARACTER, true), row(BEN_CHARACTER, false)], lastChange: null, ...patch,
})
const game = {
  id: 'g1', members: [
    { playerId: 'EMBER-AAAAA', displayName: 'Ana', role: 'player', mine: true, character: { id: ANA_CHARACTER, name: 'Ash', level: 1, ancestry: 'Human', calling: 'Anchor' } },
    { playerId: 'EMBER-BBBBB', displayName: 'Ben', role: 'player', mine: false, character: { id: BEN_CHARACTER, name: 'Bryn', level: 1, ancestry: 'Human', calling: 'Anchor' } },
  ],
} as unknown as Game
const table = (live: LiveView, change = vi.fn(async () => true)): Live => ({ live, error: null, connected: true, busy: false, logTick: 0, change, end: vi.fn(async () => null) })

afterEach(cleanup)

describe('LiveTable', () => {
  it('gives a player controls for their own character only, and no Dread controls', () => {
    render(<LiveTable game={game} table={table(view())} />)
    expect(screen.getByRole('button', { name: 'Raise Ash Grit' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Raise Bryn Grit' })).toBeNull()
    expect(screen.getByLabelText('Bryn Grit 12')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Raise Dread/ })).toBeNull()
    expect(screen.getByLabelText('Dread white 2')).toBeTruthy()
  })

  it('gives the GM Dread controls and every character', () => {
    const gm = view({ canSetTable: true, tokens: { bag: { white: 20, red: 0, blue: 8 }, lost: pile(), apart: 0 }, characters: [row(ANA_CHARACTER, true), row(BEN_CHARACTER, true)] })
    const change = vi.fn(async () => true)
    render(<LiveTable game={game} table={table(gm, change)} />)
    fireEvent.click(screen.getByRole('button', { name: 'Raise Dread white' }))
    expect(change).toHaveBeenCalledWith({ table: { dread: pile(3) } })
    // None is left in the bag to take.
    expect((screen.getByRole('button', { name: 'Raise Dread red' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByRole('button', { name: 'Raise Bryn Grit' })).toBeTruthy()
  })

  it('sends a chip change for the character, and greys out a chip at the cap', () => {
    const change = vi.fn(async () => true)
    const full = view({ characters: [row(ANA_CHARACTER, true, { white: 6, red: 0, blue: 0, mythic: 0 })] })
    render(<LiveTable game={game} table={table(full, change)} />)
    expect((screen.getByRole('button', { name: 'Raise Ash Chips red' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Raise Ash Chips mythic' }) as HTMLButtonElement).disabled).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Lower Ash Chips white' }))
    expect(change).toHaveBeenCalledWith({ character: { id: ANA_CHARACTER, set: { chips: { white: 5, red: 0, blue: 0, mythic: 0 } } } })
  })

  it('stops Grit at its maximum', () => {
    render(<LiveTable game={game} table={table(view())} />)
    expect((screen.getByRole('button', { name: 'Raise Ash Grit' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('keeps the controls usable while a change is on its way', () => {
    render(<LiveTable game={game} table={{ ...table(view()), busy: true }} />)
    expect((screen.getByRole('button', { name: 'Raise Ash Chips red' }) as HTMLButtonElement).disabled).toBe(false)
    expect((screen.getByRole('button', { name: 'Lower Ash Grit' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('names who made the last change', () => {
    render(<LiveTable game={game} table={table(view({ lastChange: { playerId: 'EMBER-BBBBB', what: 'Dread set to 2', at: 't' } }))} />)
    expect(screen.getByText(/Dread set to 2 \(by Ben\)/)).toBeTruthy()
  })
})

describe('token actions (VTTER-217)', () => {
  const bag = { bag: { white: 20, red: 15, blue: 8 }, lost: { white: 0, red: 0, blue: 0 }, apart: 0 }
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

  it('lets a player act for their own character only, saying what happened', () => {
    const change = vi.fn(async () => true)
    const live = view({ tokens: bag, characters: [row(ANA_CHARACTER, true, { white: 3, red: 0, blue: 0, mythic: 0 }), row(BEN_CHARACTER, false)] })
    render(<LiveTable game={game} table={table(live, change)} />)
    expect(screen.queryByText(/Bryn: chips actions/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Start a session' })).toBeNull()
    click('Bet: Lost')
    expect(change).toHaveBeenLastCalledWith({ tokens: { action: 'bet', characterId: ANA_CHARACTER, colour: 'white', result: 'lost' } })
    click('All in: miss')
    expect(change).toHaveBeenLastCalledWith({ tokens: { action: 'allIn', characterId: ANA_CHARACTER, result: 'lost' } })
    click('Stoke 2')
    expect(change).toHaveBeenLastCalledWith({ tokens: { action: 'gain', characterId: ANA_CHARACTER, colour: 'red' } })
  })

  it('shows everyone the bag, and keeps the pot’s actions out of the table', () => {
    render(<LiveTable game={game} table={table(view({ canSetTable: true, tokens: bag }))} />)
    expect(screen.getByText(/In the bag: 20 white, 15 red, 8 blue/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Start a session' })).toBeNull()
  })

  const rules = tokensDefinition('emberreach')!
  const crew = rules.crewAllIn!
  const gmView = (patch: Partial<LiveView> = {}) => view({ canSetTable: true, table: { dread: pile(2, 1) }, tokens: { ...bag, apart: 1 }, ...patch })
  const disabled = (name: string) => (screen.getByRole('button', { name }) as HTMLButtonElement).disabled
  const choose = (name: string | RegExp, value: string) => fireEvent.change(screen.getByRole('combobox', { name }), { target: { value } })

  it('shows a player the GM’s chips by colour, and nothing to change them with (VTTER-281)', () => {
    const change = vi.fn(async () => true)
    render(<PotStack game={game} table={table(gmView({ canSetTable: false }), change)} />)
    const pot = screen.getByRole('group', { name: 'Dread' })
    const stacks = [...pot.querySelectorAll('button')]
    expect(stacks.map(b => b.getAttribute('aria-label'))).toEqual(['White: 2', 'Red: 1', 'Blue: 0'])
    expect(stacks.every(b => b.disabled)).toBe(true)
    stacks.forEach(b => fireEvent.click(b))
    expect(screen.queryByRole('group', { name: 'Dread actions' })).toBeNull()
    expect(change).not.toHaveBeenCalled()
  })

  it('gives the GM the chips, with the session, the gambles and the loot', () => {
    const change = vi.fn(async () => true)
    render(<PotStack game={game} table={table(gmView(), change)} />)
    click('White: 2')
    click('Raise Dread white')
    expect(change).toHaveBeenLastCalledWith({ table: { dread: pile(3, 1) } })
    click('Start a session')
    expect(change).toHaveBeenLastCalledWith({ tokens: { action: 'session' } })
    const gamble = rules.gamble!
    choose(/target/, ANA_CHARACTER)
    choose(gamble.label, 'red')
    click('Foe missed')
    expect(change).toHaveBeenLastCalledWith({ tokens: { action: 'gamble', colour: 'red', result: 'missed', characterId: ANA_CHARACTER } })
    // The GM holds no blue, which is only ever spent.
    choose(gamble.label, 'blue')
    expect(screen.queryByRole('button', { name: 'Foe missed' })).toBeNull()
    expect(disabled(`Blue: ${gamble.spendLabel}`)).toBe(true)
    // Escape closes it even when the focus was lost to a button that greyed out, and puts the focus back.
    ;(document.activeElement as HTMLElement | null)?.blur()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(screen.queryByRole('combobox', { name: gamble.label })).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'White: 2' }))
    click('White: 2')
    click("Villain's Mythic: Seize the moment")
    expect(change).toHaveBeenLastCalledWith({ tokens: { action: 'villain', id: 'seize' } })
    click(rules.loot!.label)
    expect(change).toHaveBeenLastCalledWith({ tokens: { action: 'loot' } })
  })

  it('has the GM spend by colour, gain and award', () => {
    const change = vi.fn(async () => true)
    render(<PotStack game={game} table={table(gmView(), change)} />)
    click('Red: 1')
    const { spend, gain } = rules.potRules!
    const of = (colour: string) => spend!.items.find(i => i.colour === colour)!.id
    choose(spend!.label, of('red'))
    click('Spend')
    expect(change).toHaveBeenLastCalledWith({ tokens: { action: 'potSpend', id: of('red') } })
    // Two whites and a red never add up to a blue.
    choose(spend!.label, of('blue'))
    expect(disabled('Spend')).toBe(true)
    click(gain![1]!.label)
    expect(change).toHaveBeenLastCalledWith({ tokens: { action: 'potGain', colour: gain![1]!.colour } })
    choose(rules.award!.label, BEN_CHARACTER)
    click(rules.award!.label)
    expect(change).toHaveBeenLastCalledWith({ tokens: { action: 'award', characterId: BEN_CHARACTER } })
    click(rules.award!.potLabel)
    expect(change).toHaveBeenLastCalledWith({ tokens: { action: 'award' } })
  })

  it('has the GM set off the crew all in: whoever attacks, if everyone has enough, once an adventure', () => {
    const change = vi.fn(async () => true)
    const hands = (ben: number) => [row(ANA_CHARACTER, true, { white: 3, red: 0, blue: 0, mythic: 0 }), row(BEN_CHARACTER, true, { white: ben, red: 0, blue: 0, mythic: 1 })]
    const show = (patch: Partial<LiveView>) => { cleanup(); render(<PotStack game={game} table={table(gmView(patch), change)} />); click('White: 2') }
    const hit = `${crew.label}: ${crew.results.won}`
    show({ characters: hands(crew.min) })
    choose(`${crew.label}: who attacks`, BEN_CHARACTER)
    click(hit)
    expect(change).toHaveBeenLastCalledWith({ tokens: { action: 'crewAllIn', characterId: BEN_CHARACTER, result: 'won' } })
    show({ characters: hands(crew.min - 1) })
    expect(disabled(hit)).toBe(true)
    expect(screen.getByText('Too few chips: Bryn.')).toBeTruthy()
    show({ characters: hands(crew.min), tokens: { ...bag, used: ['crewAllIn'] } })
    expect(disabled(hit)).toBe(true)
    cleanup()
    render(<LiveTable game={game} table={table(gmView({ canSetTable: false, tokens: { ...bag, used: ['crewAllIn'] } }))} />)
    expect(screen.getByText(new RegExp(`${crew.label}: already used this adventure`))).toBeTruthy()
  })
})

describe('a made-up GameSet’s pot', () => {
  const colours = [{ id: 'brass', label: 'Brass', worth: 2 }]
  /** A game whose pot is a number, or that has none, with nothing of Emberreach's. */
  function made(pot: boolean) {
    const live = registerLiveDefinition(readLiveDefinition('potset', {
      leftPlay: { causes: [] },
      live: { properties: [{ id: 'favours', label: 'Favours', type: 'tokens', colours, max: 'cap' }] },
      table: { properties: pot ? [{ id: 'trouble', label: 'Trouble', type: 'count', limit: 10 }] : [] },
    }))
    const none = { label: 'x', items: [] }
    const rules = registerTokensDefinition(readTokens('potset', {
      property: 'favours', colours, bag: { brass: 6 }, sessionDraw: 1, cap: { base: 4, perLevel: 0, levels: { min: 1, max: 1 } },
      gain: [], spend: none, menu: none, villainMenu: none, session: { label: 'Muster' },
      bet: { label: 'Wager', spendLabel: 'use', results: { won: 'w', rode: 'r', lost: 'l' }, colours: { brass: { text: 'x' } } },
      allIn: { label: 'Everything', min: 1, text: 'x', results: { won: 'w', lost: 'l' } },
      ...(pot ? { pot: 'trouble', loot: { label: 'Collect' }, gamble: { label: 'Press', spendLabel: 'use', results: { kept: 'k', hit: 'h', missed: 'm' }, colours: { brass: { text: 'x' } } } } : {}),
    }))
    return () => { rules(); live() }
  }
  const at = (over: Partial<LiveView>) => view({
    gameSet: 'potset', characters: [{ characterId: ANA_CHARACTER, canEdit: true, max: { favours: 4 }, state: { favours: { brass: 1 } } }],
    tokens: { bag: { brass: 5 }, lost: { brass: 0 }, apart: 0 }, ...over,
  })

  it('that is a number stays the GM’s alone, one stack that costs a gamble its worth', () => {
    const undo = made(true)
    try {
      const change = vi.fn(async () => true)
      const { container } = render(<PotStack game={game} table={table(at({ table: { trouble: 1 } }))} />)
      expect(container.innerHTML).toBe('')
      cleanup()
      render(<PotStack game={game} table={table(at({ table: { trouble: 1 }, canSetTable: true }), change)} />)
      fireEvent.click(screen.getByRole('button', { name: 'Trouble: 1' }))
      expect((screen.getByRole('button', { name: 'k' }) as HTMLButtonElement).disabled).toBe(true)
      expect(screen.queryByRole('button', { name: 'Spend' })).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: 'Raise Trouble' }))
      expect(change).toHaveBeenLastCalledWith({ table: { trouble: 2 } })
    } finally {
      undo()
    }
  })

  it('that isn’t there shows nothing', () => {
    const undo = made(false)
    try {
      const { container } = render(<PotStack game={game} table={table(at({ table: {}, canSetTable: true }))} />)
      expect(container.innerHTML).toBe('')
    } finally {
      undo()
    }
  })
})

describe('a GameSet with no token rules', () => {
  it('offers no token actions', () => {
    const undo = registerLiveDefinition(readLiveDefinition('plainset', {
      leftPlay: { causes: [] }, live: { properties: [{ id: 'hull', label: 'Hull', type: 'count' }] }, table: { properties: [] },
    }))
    try {
      const plain = view({ gameSet: 'plainset', table: {}, canSetTable: true, characters: [{ characterId: ANA_CHARACTER, canEdit: true, max: {}, state: { hull: 2 } }] })
      const { container } = render(<LiveTable game={{ ...game, gameSet: 'plainset' }} table={table(plain)} />)
      expect(screen.getByLabelText('Ash Hull 2')).toBeTruthy()
      expect(container.querySelector('.token-actions, .token-table')).toBeNull()
    } finally {
      undo()
    }
  })
})

/** A stand-in for the browser's WebSocket, so a test can open it, send it messages and close it. */
class FakeSocket {
  static OPEN = 1
  static all: FakeSocket[] = []
  readyState = 0
  sent: string[] = []
  onopen: (() => void) | null = null
  onmessage: ((e: { data: string }) => void) | null = null
  onclose: (() => void) | null = null
  url: string
  constructor(url: string) {
    this.url = url
    FakeSocket.all.push(this)
  }
  send(data: string) { this.sent.push(data) }
  close() { this.readyState = 3; this.onclose?.() }
  open() { this.readyState = 1; this.onopen?.() }
  message(data: unknown) { this.onmessage?.({ data: JSON.stringify(data) }) }
}

const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(0) })

describe('useLiveTable', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.resetAllMocks()
    FakeSocket.all = []
    vi.stubGlobal('WebSocket', FakeSocket)
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    api.live.mockResolvedValue(view())
    api.liveTicket.mockResolvedValue({ ticket: 'abc', url: 'wss://live.test/live', expiresIn: 30 })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('reads the table and opens the socket with a ticket', async () => {
    const { result } = renderHook(() => useLiveTable('g1', () => {}))
    await settle()
    expect(result.current.live?.rev).toBe(1)
    expect(FakeSocket.all[0].url).toBe('wss://live.test/live?ticket=abc')
    act(() => FakeSocket.all[0].open())
    expect(result.current.connected).toBe(true)
  })

  it('reads again on a newer change, and not on one it already has', async () => {
    renderHook(() => useLiveTable('g1', () => {}))
    await settle()
    act(() => FakeSocket.all[0].open())
    await settle()
    api.live.mockClear()
    api.live.mockResolvedValue(view({ rev: 2, table: { dread: pile(5) } }))
    act(() => FakeSocket.all[0].message({ type: 'changed', rev: 1 }))
    await settle()
    expect(api.live).not.toHaveBeenCalled()
    act(() => FakeSocket.all[0].message({ type: 'changed', rev: 2 }))
    await settle()
    expect(api.live).toHaveBeenCalledTimes(1)
  })

  it('reloads the Game on a roster change', async () => {
    const onRoster = vi.fn()
    renderHook(() => useLiveTable('g1', onRoster))
    await settle()
    act(() => FakeSocket.all[0].message({ type: 'roster' }))
    expect(onRoster).toHaveBeenCalledTimes(1)
  })

  it('reconnects with a fresh ticket after the socket closes', async () => {
    renderHook(() => useLiveTable('g1', () => {}))
    await settle()
    act(() => FakeSocket.all[0].close())
    await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
    expect(api.liveTicket).toHaveBeenCalledTimes(2)
    expect(FakeSocket.all).toHaveLength(2)
  })

  it('sends a change from its current number, and on 409 shows the fresh table with a note', async () => {
    const { result } = renderHook(() => useLiveTable('g1', () => {}))
    await settle()
    api.changeLive.mockRejectedValueOnce(new ApiError('conflict', 409))
    api.live.mockResolvedValue(view({ rev: 4 }))
    await act(async () => { await result.current.change({ table: { dread: pile(3) } }) })
    expect(api.changeLive).toHaveBeenCalledWith('g1', 1, { table: { dread: pile(3) } })
    expect(result.current.live?.rev).toBe(4)
    expect(result.current.error).toMatch(/same moment/)
  })

  it('reads the log again after your own throw, without waiting for the socket', async () => {
    const { result } = renderHook(() => useLiveTable('g1', () => {}))
    await settle()
    const before = result.current.logTick
    api.changeLive.mockResolvedValue(view({ rev: 2 }))
    await act(async () => { await result.current.change({ dice: { throw: { d6: 1 } } }) })
    expect(result.current.logTick).toBe(before + 1)
  })

  it('shows a change at once, before the API answers', async () => {
    const { result } = renderHook(() => useLiveTable('g1', () => {}))
    await settle()
    let answer!: (v: LiveView) => void
    api.changeLive.mockReturnValueOnce(new Promise(r => { answer = r }))
    act(() => { void result.current.change({ table: { dread: pile(3) } }) })
    expect(result.current.live?.table.dread).toEqual(pile(3))
    expect(result.current.busy).toBe(true)
    await act(async () => { answer(view({ rev: 2, table: { dread: pile(3) } })) })
    expect(result.current.live).toMatchObject({ rev: 2, table: { dread: pile(3) } })
    expect(result.current.busy).toBe(false)
  })

  it('sends quick clicks one at a time, each from the number the last came back with', async () => {
    const { result } = renderHook(() => useLiveTable('g1', () => {}))
    await settle()
    const answers: ((v: LiveView) => void)[] = []
    api.changeLive.mockImplementation(() => new Promise(r => { answers.push(r) }))
    const chips = (red: number) => ({ character: { id: ANA_CHARACTER, set: { chips: { white: 0, red, blue: 0, mythic: 0 } } } })
    act(() => {
      void result.current.change(chips(1))
      void result.current.change(chips(2))
      void result.current.change(chips(3))
    })
    expect((result.current.live!.characters[0].state.chips as Record<string, number>).red).toBe(3)
    expect(api.changeLive).toHaveBeenCalledTimes(1)
    expect(api.changeLive).toHaveBeenLastCalledWith('g1', 1, chips(1))
    const after = (rev: number, red: number) => view({ rev, characters: [row(ANA_CHARACTER, true, { white: 0, red, blue: 0, mythic: 0 }), row(BEN_CHARACTER, false)] })
    await act(async () => { answers[0](after(2, 1)) })
    // The read for the first click must not take the later two off the screen.
    expect((result.current.live!.characters[0].state.chips as Record<string, number>).red).toBe(3)
    expect(api.changeLive).toHaveBeenLastCalledWith('g1', 2, chips(2))
    await act(async () => { answers[1](after(3, 2)) })
    expect(api.changeLive).toHaveBeenLastCalledWith('g1', 3, chips(3))
    await act(async () => { answers[2](after(4, 3)) })
    expect(api.changeLive).toHaveBeenCalledTimes(3)
    expect(result.current.live).toMatchObject({ rev: 4 })
    expect((result.current.live!.characters[0].state.chips as Record<string, number>).red).toBe(3)
  })

  it('keeps a change on its way showing when someone else’s change is read meanwhile', async () => {
    const { result } = renderHook(() => useLiveTable('g1', () => {}))
    await settle()
    act(() => FakeSocket.all[0].open())
    await settle()
    api.changeLive.mockReturnValueOnce(new Promise(() => {}))
    act(() => { void result.current.change({ table: { dread: pile(3) } }) })
    api.live.mockResolvedValue(view({ rev: 2, characters: [row(ANA_CHARACTER, true), row(BEN_CHARACTER, false, { white: 1, red: 0, blue: 0, mythic: 0 })] }))
    act(() => FakeSocket.all[0].message({ type: 'changed', rev: 2 }))
    await settle()
    expect((result.current.live!.characters[1].state.chips as Record<string, number>).white).toBe(1)
    expect(result.current.live?.table.dread).toEqual(pile(3))
  })

  it("shows a scene's image as soon as the API answers a move to that scene (VTTER-223)", async () => {
    const { result } = renderHook(() => useLiveTable('g1', () => {}))
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    const stage = { map: false, rev: 6, sceneId: 's1', mapId: null, image: true, slides: { count: 2, at: 0, shown: false } }
    api.changeLive.mockResolvedValueOnce(view({ rev: 6, stage }))
    await act(async () => { await result.current.change({ stage: { sceneId: 's1' } }) })
    expect(result.current.live?.stage).toEqual(stage)
  })

  it('puts a refused change back as the API holds it, with the reason', async () => {
    const { result } = renderHook(() => useLiveTable('g1', () => {}))
    await settle()
    api.changeLive.mockRejectedValueOnce(new ApiError('Grit is above the maximum', 400))
    await act(async () => { await result.current.change({ table: { dread: pile(9) } }) })
    expect(result.current.live?.table.dread).toEqual(pile(2))
    expect(result.current.error).toBe('Grit is above the maximum')
    expect(result.current.busy).toBe(false)
  })

  it('with no socket available, stops asking for tickets and re-reads every heartbeat', async () => {
    api.liveTicket.mockRejectedValue(new ApiError('not here', 503))
    renderHook(() => useLiveTable('g1', () => {}))
    await settle()
    expect(FakeSocket.all).toHaveLength(0)
    api.live.mockClear()
    await act(async () => { await vi.advanceTimersByTimeAsync(HEARTBEAT_MS) })
    expect(api.live).toHaveBeenCalledTimes(1)
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000) })
    expect(api.liveTicket).toHaveBeenCalledTimes(1)
  })
})

describe('LiveTable: conditions, the Oath and the end of the adventure (VTTER-229)', () => {
  const cap = (id: string) => id[0].toUpperCase() + id.slice(1)

  it('lets the owner toggle a condition and set Oathbreaks up to the maximum in /data', () => {
    const change = vi.fn(async () => true)
    const broken = view({ characters: [{ ...row(ANA_CHARACTER, true), state: { ...row(ANA_CHARACTER, true).state, oathbreaks: core.oathbreaks.max } }] })
    render(<LiveTable game={game} table={table(broken, change)} />)
    fireEvent.click(screen.getByRole('checkbox', { name: cap(core.conditions[0]) }))
    expect(change).toHaveBeenCalledWith({ character: { id: ANA_CHARACTER, set: { conditions: [core.conditions[0]] } } })
    expect((screen.getByRole('button', { name: 'Raise Ash Oathbreaks' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Oath spent' }))
    expect(change).toHaveBeenCalledWith({ character: { id: ANA_CHARACTER, set: { oathSpent: true } } })
  })

  it('shows another player’s conditions read-only', () => {
    const v = view({ characters: [row(ANA_CHARACTER, true), { ...row(BEN_CHARACTER, false), state: { ...row(BEN_CHARACTER, false).state, conditions: ['prone'] } }] })
    render(<LiveTable game={game} table={table(v)} />)
    expect(screen.getByLabelText('Bryn Conditions').textContent).toContain('Prone')
    expect(screen.queryByRole('button', { name: 'Raise Bryn Oathbreaks' })).toBeNull()
    expect(screen.queryByLabelText('Bryn Left play')).toBeNull()
  })

  it('gives only the GM the end of the adventure, which asks first and then shows what was written back', async () => {
    const { unmount } = render(<LiveTable game={game} table={table(view())} />)
    expect(screen.queryByRole('button', { name: /End the adventure/ })).toBeNull()
    unmount()

    const gm = { ...table(view({ canSetTable: true })), end: vi.fn(async () => ({
      characters: [{ characterId: ANA_CHARACTER, name: 'Ash', changes: [{ property: 'wounds', gained: 1 }, { property: 'supplyDie', steps: 1 }] }],
      live: view({ canSetTable: true }),
    })) }
    render(<LiveTable game={game} table={gm} />)
    fireEvent.click(screen.getByRole('button', { name: /End the adventure/ }))
    expect(gm.end).not.toHaveBeenCalled()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'End it and write back' })) })
    expect(gm.end).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Ash: Wounds +1, Supply die 1 step lower')).toBeTruthy()
  })
})
