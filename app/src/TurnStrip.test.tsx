// A turn on the table screen (VTTER-311): what is left to spend along the bottom, what opens for whoever is tapped, and what
// each press sends. The game's words are made up, but for its tokens' colours, which come from the shipped GameSet.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { tokensDefinition } from '../../api/src/tokens.ts'
import type { FightView, Game, LiveView } from './api/types.ts'
import { DEFAULT_GAME_SET } from './engine/gameSets.ts'
import { PHONE } from './engine/tableScreen.ts'
import type { TurnLights } from './maps/StageMap.tsx'
import type { LiveTable } from './useLiveTable.ts'

let map: TurnLights | undefined
vi.mock('./maps/StageMap.tsx', () => ({ default: ({ turn }: { turn?: TurnLights }) => { map = turn; return <p>The staged map</p> } }))
vi.mock('./api/client.ts', () => ({
  gamesApi: { log: vi.fn(async () => ({ entries: [], hasMore: false })), characterPortrait: vi.fn(async () => null), characterSheet: vi.fn(), live: vi.fn(), portraits: vi.fn(async () => ({ pieces: {}, fighters: {}, people: {}, expiresIn: 300 })) },
  friendsApi: { list: vi.fn(async () => ({ friends: [] })) }, mapsApi: {}, profileApi: {}, ApiError: class extends Error {},
}))
vi.mock('./characters/current.ts', () => ({ characters: { list: vi.fn(async () => []), get: vi.fn(async () => { throw new Error('No sheet here.') }) }, characterRepository: () => ({}) }))
const { PlayView } = await import('./GamePage.tsx')

let phone = false
beforeEach(() => vi.stubGlobal('matchMedia', (query: string) => ({ matches: phone && query === PHONE, addEventListener: () => {}, removeEventListener: () => {} })))
afterEach(() => { cleanup(); vi.unstubAllGlobals(); phone = false; map = undefined })

const colour = tokensDefinition(DEFAULT_GAME_SET)!.prop.colours[0]!
type Action = FightView['can']['actions'][number]
const doing = (action: string, more: Partial<Action> = {}): Action => ({ entity: 'c1', action, label: action, targets: null, many: false, anyTime: false, ...more })
const entity = (id: string, name: string, side: string) => ({ id, name, side, inPlay: true, mine: id === 'c1', active: id === 'c1', conditions: [], values: [] })
const ACTIONS = [
  doing('Jab', { targets: ['w'], cost: 'Power', spends: ['power'] }), doing('Net', { targets: [], far: [{ id: 'w', why: 'Too close' }] }),
  doing('Boom', { targets: ['w', 'x'], many: true }), doing('Scan', { spends: ['power'], cost: 'Power' }), doing('Drift', { spends: ['thrust'] }),
  doing('Cheer', { anyTime: true }), doing('Dare', { anyTime: true }),
]
const fight = (patch: Partial<FightView> = {}, can: Partial<FightView['can']> = {}): FightView => ({
  round: 2, over: null, sides: ['us', 'them'], entities: [entity('c1', 'Ash', 'us'), entity('w', 'Wolf', 'them'), entity('x', 'Fox', 'them')],
  hands: [{ key: 'c1', side: 'us', names: 'Ash', mine: true, drawn: true, cards: [], sleeved: [], jokers: 0 }],
  order: { turns: [{ who: ['c1'], due: ['c1'], cards: ['7:x'] }], toDraw: [] }, playing: [], active: 'c1', waiting: null,
  game: [{ label: 'Table style', value: 'Loud', setting: 'style' }], byHand: [], conditions: [], correct: [], log: [], rolls: [],
  attacks: [{ entity: 'c1', row: 'claw', name: 'Claw', hit: '2d6', deals: 'd4', warnings: [], action: 'arm', inHand: true, can: true, strike: 'Jab' }],
  turn: { entity: 'c1', spends: [{ id: 'power', label: 'Power', left: 1, usable: true }, { id: 'thrust', label: 'Thrust', left: 1, usable: true }], move: 'Drift',
    beside: { label: 'Dare it', options: [{ action: 'Dare', label: 'A dare', is: colour.id, on: false, can: true }] } },
  grid: { width: 12, height: 12 }, tokens: { c1: 'c:c1', w: 'e:w' }, sleeves: 1, labels: { joker: 'Joker', draw: 'Draw', suits: { x: '×' } } as unknown as FightView['labels'], ...patch,
  can: { draw: [], play: [], combos: [], begin: [], bonus: [], endTurn: false, finish: false, extra: [], endRound: false, actions: ACTIONS, pass: [], hold: [], joker: [], ...can },
})
const piece = (id: string, at: number, canMove: boolean) => ({ id, kind: 'entity' as const, name: id, at, mine: canMove, canMove, flags: [], links: {} })
async function open(view = fight(), role: 'gm' | 'player' = 'player') {
  const game = {
    id: 'g1', name: 'Friday', gameSet: DEFAULT_GAME_SET, role, solo: false, visibility: 'private', listed: false, adventure: { source: 'own', id: 'a' }, adventureInfo: { title: 'A', summary: '', levelMin: 1, levelMax: 1 }, adventureContent: null,
    members: [{ playerId: 'P1', displayName: 'Ana', role, mine: true, character: role === 'player' ? { id: 'c1', name: 'Ash', level: 1 } : null }],
  } as unknown as Game
  const change = vi.fn(async () => true)
  const table = (f: FightView): LiveTable => ({
    live: { rev: 1, gameSet: DEFAULT_GAME_SET, table: {}, canSetTable: role === 'gm', stage: { map: true, rev: 1 }, lastChange: null, fight: f, characters: [{ characterId: 'c1', canEdit: true, max: {}, state: {} }], pieces: [piece('c:c1', 40, true), piece('e:w', 41, false)] } as unknown as LiveView,
    error: null, connected: true, busy: false, logTick: 0, change, end: vi.fn(async () => null), step: vi.fn(async () => true),
  })
  const at = (f: FightView) => <PlayView game={game} table={table(f)} maps={null} onChange={() => {}} />
  const r = render(at(view))
  await act(async () => {})
  return { change, show: async (f: FightView) => { r.rerender(at(f)); await act(async () => {}) } }
}
const strip = () => screen.getByRole('group', { name: 'Your turn' })
const sheet = () => screen.queryByRole('dialog')
const press = (name: string | RegExp, where: HTMLElement = document.body) => fireEvent.click(within(where).getByRole('button', { name }))
const tapToken = (token: string | null) => act(async () => map!.onPicked(token))

describe('the strip', () => {
  it('says whose turn it is and what is left, with no End turn button, and puts the hand away', async () => {
    const { show } = await open()
    expect(within(strip()).getAllByRole('button').map(b => b.getAttribute('aria-label') ?? b.textContent)).toEqual(['Power: left. Skip it', 'Thrust: left. Skip it', 'Options', 'Your hand'])
    expect(screen.queryByRole('group', { name: 'Your hand' })).toBeNull()
    expect(screen.queryByRole('button', { name: /end the turn/i })).toBeNull()
    const v = fight()
    await show({ ...v, turn: { ...v.turn!, spends: [{ ...v.turn!.spends[0]!, left: 0 }, v.turn!.spends[1]!] } })
    expect(within(strip()).getByRole('button', { name: 'Power: spent' })).toBeDisabled()
  })

  it('skips what is left once asked, and says when that ends the turn', async () => {
    const { change, show } = await open()
    press('Thrust: left. Skip it')
    expect(sheet()).toHaveTextContent('Skip your Thrust?')
    expect(sheet()).not.toHaveTextContent('Ends the turn')
    press('Close')
    expect(change).not.toHaveBeenCalled()
    const v = fight()
    await show({ ...v, turn: { ...v.turn!, spends: [{ ...v.turn!.spends[0]!, left: 0 }, v.turn!.spends[1]!] } })
    press('Thrust: left. Skip it')
    press(/^Skip it/, sheet()!)
    expect(change).toHaveBeenCalledWith({ fight: { do: 'skip', property: 'thrust' } })
    expect(sheet()).toBeNull()
  })

  it('opens the hand from the strip, which puts away again', async () => {
    await open()
    press('Your hand')
    expect(screen.getByRole('group', { name: 'Your hand' })).toBeInTheDocument()
    press(/^Put away/)
    expect(screen.queryByRole('group', { name: 'Your hand' })).toBeNull()
  })

  it('offers what still belongs to the turn, and Done, when nothing else is left', async () => {
    const again = doing('Again', { anyTime: true, now: true, targets: ['w'] })
    const { change } = await open(fight({}, { endTurn: true, actions: [again] }))
    expect(within(strip()).getByRole('button', { name: 'Again' })).toBeInTheDocument()
    press('Done', strip())
    expect(change).toHaveBeenCalledWith({ fight: { do: 'endTurn' } })
  })

  it('shows what is asked in place of the rest', async () => {
    const { change } = await open(fight({ waiting: { kind: 'question', entity: 'Ash', label: 'Which way', options: ['Left', 'Right'], cancel: false } }))
    expect(within(strip()).queryByRole('button', { name: /Power/ })).toBeNull()
    press('Left')
    expect(change).toHaveBeenCalledWith({ fight: { do: 'answer', value: 'Left' } })
  })

  it('names whoever the GM is acting for', async () => {
    await open(fight(), 'gm')
    expect(screen.getByRole('group', { name: 'Ash\'s turn' })).toBeInTheDocument()
  })

  it('puts a roll asked of you where a phone always shows it', async () => {
    phone = true
    const { change } = await open(fight({ turn: null, active: 'w', waiting: { kind: 'roll', label: 'Dodge', text: 'The wolf leaps.', cancel: false } }, { actions: [] }))
    press('Dodge')
    expect(change).toHaveBeenCalledWith({ fight: { do: 'roll' } })
  })

  it('leaves a game whose turns end by hand as it was', async () => {
    await open(fight({ turn: null }, { endTurn: true }))
    expect(screen.queryByRole('group', { name: 'Your turn' })).toBeNull()
    expect(screen.getByRole('button', { name: 'End the turn' })).toBeInTheDocument()
    expect(map!.taking).toBeUndefined()
  })
})

describe('tapping someone', () => {
  it('opens what you can do to them, the attack in hand first, and sends it at them', async () => {
    const { change } = await open()
    await tapToken('e:w')
    expect(sheet()).toHaveTextContent('Wolf')
    expect(sheet()).toHaveTextContent('Next to you')
    expect(within(sheet()!).getAllByRole('button').map(b => b.getAttribute('aria-label') ?? b.textContent)).toEqual(['Close', 'Jab: ClawRoll 2d6, deal d4Power', 'Boom', 'NetToo close', 'A dare'])
    expect(within(sheet()!).getByRole('button', { name: /Net/ })).toBeDisabled()
    press(/^Jab/, sheet()!)
    expect(change).toHaveBeenCalledWith({ fight: { do: 'act', entity: 'c1', action: 'Jab', target: 'w' } })
    expect(sheet()).toBeNull()
    expect(map!.taking).toMatchObject({ token: 'c:c1', open: false, release: 1 })
  })

  it('puts something on the attack without closing', async () => {
    const { change } = await open()
    await tapToken('e:w')
    press('A dare')
    expect(change).toHaveBeenCalledWith({ fight: { do: 'act', entity: 'c1', action: 'Dare' } })
    expect(sheet()).not.toBeNull()
  })

  it('goes on to pick the rest of them for an action with many targets', async () => {
    const { change } = await open()
    await tapToken('e:w')
    press('Boom', sheet()!)
    expect(change).not.toHaveBeenCalled()
    // One of them has no token, so they are listed too.
    fireEvent.click(within(strip()).getByRole('button', { name: /^Fox/ }))
    press('Go', strip())
    expect(change).toHaveBeenCalledWith({ fight: { do: 'act', entity: 'c1', action: 'Boom', targets: ['w', 'x'] } })
  })

  it('opens your own moves on yourself, without the one the map makes, and names who has no token', async () => {
    const { change } = await open()
    await tapToken('c:c1')
    expect(sheet()).toHaveTextContent('Tap a hex on the map to move')
    expect(within(sheet()!).queryByRole('button', { name: 'Drift' })).toBeNull()
    press('Fox', sheet()!)
    expect(sheet()).toHaveTextContent('Fox')
    press('Close')
    press('Options')
    press('Scan', sheet()!)
    expect(change).toHaveBeenCalledWith({ fight: { do: 'act', entity: 'c1', action: 'Scan' } })
  })

  it('lists the move and everyone when no map is up', async () => {
    await open(fight({ tokens: undefined, grid: undefined }))
    press('Options')
    for (const name of ['Drift', 'Wolf', 'Fox']) expect(within(sheet()!).getByRole('button', { name })).toBeInTheDocument()
  })

  it('closes on Escape, and once the turn passes', async () => {
    const { show } = await open()
    press('Options')
    fireEvent.keyDown(sheet()!, { key: 'Escape' })
    expect(sheet()).toBeNull()
    press('Options')
    await show(fight({ turn: null, active: 'w' }, { actions: [] }))
    expect(sheet()).toBeNull()
  })

  it('lets the GM close it and keep the token picked, to mark or move it', async () => {
    await open(fight(), 'gm')
    await tapToken('e:w')
    press('Close')
    expect(sheet()).toBeNull()
    expect(map!.taking).toMatchObject({ open: false, release: 0 })
  })
})

it('keeps the choice made before the fight out of the top row, and says it in the Table panel', async () => {
  await open()
  expect(screen.getByRole('group', { name: 'Turn' })).not.toHaveTextContent('Loud')
  fireEvent.click(within(screen.getByRole('group', { name: 'Panels' })).getByRole('button', { name: 'Table' }))
  expect(screen.getByText('Table style: Loud')).toBeInTheDocument()
})
