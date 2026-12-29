// A Game's table screen (VTTER-259): what is where in each mode, for a player and the GM, how panels open and close, and
// that a GameSet with no cards, tokens or fights leaves nothing behind.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readLiveDefinition, registerLiveDefinition } from '../../api/src/live-props.ts'
import { tokensDefinition } from '../../api/src/tokens.ts'
import { gamesApi } from './api/client.ts'
import type { FightView, Game, LiveView, LogEntry } from './api/types.ts'
import { DEFAULT_GAME_SET } from './engine/gameSets.ts'
import { emptyStageOf } from './engine/emptyStage.ts'
import { PHONE, SHORT } from './engine/tableScreen.ts'
import type { LiveTable } from './useLiveTable.ts'

// Only what the map is told: a button for each token it marks, for a tap on it.
vi.mock('./maps/StageMap.tsx', () => ({
  default: ({ turn, placing }: { turn?: import('./maps/StageMap.tsx').TurnLights; placing?: import('./maps/StageMap.tsx').PlacingHere | null }) => (
    <>
      {placing && <button type="button" onClick={() => placing.onPlace(7)}>{`put ${placing.label}`}</button>}
      {placing && <button type="button" onClick={placing.onCancel}>call it off</button>}
      {turn?.joins?.tokens.map(id => <button key={id} type="button" onClick={() => turn.joins!.onJoin(id)}>{`${id} may join`}</button>)}
      <p>The staged map</p>
      {Object.entries(turn?.aim?.marks ?? {}).map(([id, mark]) => <button key={id} type="button" onClick={() => turn!.aim!.onToken(id)}>{`${id} ${mark}`}</button>)}
      {turn?.aim && <button type="button" onClick={() => turn.aim!.onToken(null)}>bare ground</button>}
      {turn?.aim && <button type="button" onClick={() => turn.aim!.onToken('e:In')}>one in it</button>}
    </>
  ),
}))
vi.mock('./api/client.ts', () => ({
  gamesApi: { log: vi.fn(), characterPortrait: vi.fn(async () => null), characterSheet: vi.fn(), live: vi.fn(), portraits: vi.fn(async () => ({ pieces: {}, fighters: {}, people: {}, expiresIn: 300 })), stageImage: vi.fn(async () => ({ url: 'https://bucket.test/a', expiresIn: 300 })) }, friendsApi: { list: vi.fn(async () => ({ friends: [] })) }, mapsApi: {}, profileApi: {}, ApiError: class extends Error {},
}))
vi.mock('./characters/current.ts', () => ({ characters: { list: vi.fn(async () => []), get: vi.fn(async () => { throw new Error('No sheet here.') }) }, characterRepository: () => ({}) }))

const { GameSettings, PlayView } = await import('./GamePage.tsx')
const log = vi.mocked(gamesApi.log)

/** Which media queries match: an upright phone, a phone on its side, or neither. */
// jsdom draws no modal dialogs.
HTMLDialogElement.prototype.showModal = function () { this.open = true }
HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')) }
let matching: string[] = []
const listeners = new Set<() => void>()
const resize = (...queries: string[]) => act(() => { matching = queries; listeners.forEach(f => f()) })

beforeEach(() => {
  matching = []
  log.mockResolvedValue({ entries: [], hasMore: false })
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() { return matching.includes(query) },
    addEventListener: (_: string, f: () => void) => listeners.add(f), removeEventListener: (_: string, f: () => void) => listeners.delete(f),
  }))
})
afterEach(() => { cleanup(); localStorage.clear(); listeners.clear(); vi.unstubAllGlobals() })

const info = { title: 'The Cold Bell', summary: 'A bell rings.', levelMin: 1, levelMax: 2 }
const game = (role: 'gm' | 'player', gameSet = DEFAULT_GAME_SET): Game => ({
  id: 'g1', name: 'Friday', gameSet, role, solo: false, visibility: 'private', listed: false, adventure: { source: 'own', id: 'a' }, adventureInfo: info,
  adventureContent: null, members: [
    { playerId: 'P1', displayName: 'Ana', role, mine: true, character: role === 'player' ? { id: 'c1', name: 'Ash', level: 1 } : null },
    { playerId: 'P2', displayName: 'Ben', role: 'player', mine: false, character: { id: 'c2', name: 'Bryn', level: 1 } },
  ],
} as unknown as Game)
const live = (patch: Partial<LiveView> = {}): LiveView => ({
  rev: 1, gameSet: DEFAULT_GAME_SET, table: {}, canSetTable: false, stage: { map: false, rev: 0 }, lastChange: null, fight: null,
  characters: [{ characterId: 'c1', canEdit: true, max: {}, state: {} }, { characterId: 'c2', canEdit: false, max: {}, state: {} }], ...patch,
})
const fight: FightView = {
  round: 2, over: null, sides: ['us', 'them'], entities: [{ id: 'c1', name: 'Ash', side: 'us', inPlay: true, mine: true, active: false, conditions: [], values: [] },
    { id: 'w', name: 'Wolf', side: 'them', inPlay: true, mine: false, active: false, conditions: [], values: [] }],
  hands: [
    { key: 'c1', side: 'us', names: 'Ash', mine: true, drawn: true, cards: ['7:x'], sleeved: [], jokers: 0 },
    { key: 'foe', side: 'them', names: 'Wolf', mine: false, drawn: true, cards: [null], sleeved: [], jokers: 0 },
  ],
  order: { turns: [{ who: ['c1'], due: ['c1'], cards: ['7:x'] }, { who: ['w'], due: ['w'], cards: [null] }], toDraw: [] },
  playing: [], active: null, waiting: null, game: [], byHand: [], conditions: [], correct: [], attacks: [], log: [], rolls: [],
  can: { draw: [], play: [{ hand: 'c1', card: '7:x', sleeved: false }], combos: [], begin: [], bonus: [], endTurn: false, finish: false, extra: [], endRound: false, actions: [], pass: [], hold: [], joker: [] },
  sleeves: 1, labels: { joker: 'Joker', draw: 'Draw', suits: { x: '×' } } as unknown as FightView['labels'],
}
const table = (view: LiveView, patch: Partial<LiveTable> = {}): LiveTable => ({ live: view, error: null, connected: true, busy: false, logTick: 0, change: vi.fn(async () => true), end: vi.fn(async () => null), step: vi.fn(async () => true), ...patch })
const view = (g: Game, t: LiveTable) => <PlayView game={g} table={t} maps={null} onChange={() => {}} />
const settle = () => act(async () => {})
async function open(g: Game, l: LiveView) {
  const r = render(view(g, table(l)))
  await settle()
  return { ...r, show: async (next: LiveView, patch?: Partial<LiveTable>) => { r.rerender(view(g, table(next, patch))); await settle() } }
}
const tab = (name: string) => within(screen.getByRole('group', { name: 'Panels' })).getByRole('button', { name: new RegExp(`^${name}`) })
const panel = (name: string) => screen.queryByRole('group', { name })
const turn = () => screen.queryByRole('group', { name: 'Turn' })
const tokens = tokensDefinition(DEFAULT_GAME_SET)!.prop

it('goes from a card in the turn bar to that person\'s row in the Table panel (VTTER-262)', async () => {
  matching = [PHONE]
  await open(game('player'), live({ fight }))
  fireEvent.click(screen.getByRole('button', { name: /^Ash: next/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Ash in the Table panel' }))
  expect(panel('Table')).toBeVisible()
  expect(document.activeElement).toHaveAttribute('data-row', 'c1')
})

describe.each(['player', 'gm'] as const)('each mode, for a %s', role => {
  it('exploring: the map and the sheet, with no turn bar or hand', async () => {
    await open(game(role), live({ stage: { map: true, rev: 1 } }))
    expect(screen.getByRole('region', { name: 'Stage' })).toHaveTextContent('The staged map')
    expect(panel('Sheet')).toBeVisible()
    expect(panel('Chat')).toBeNull()
    expect(turn()).toBeNull()
    expect(screen.queryByText('Your cards')).toBeNull()
  })

  it('nothing staged: the same, with the placeholder', async () => {
    await open(game(role), live())
    expect(within(screen.getByRole('region', { name: 'Stage' })).getByRole('img', { name: emptyStageOf(DEFAULT_GAME_SET).logo.alt })).toBeVisible()
    expect(panel('Sheet')).toBeVisible()
  })

  it('a fight adds the turn bar and the hand, and they go when it ends', async () => {
    const { show } = await open(game(role), live())
    fireEvent.click(tab('Table'))
    await show(live({ fight }))
    expect(turn()).toHaveTextContent('Round 2')
    expect(screen.getByRole('button', { name: '7×, ready to play' })).toBeVisible()
    expect(within(turn()!).getByRole('button', { name: 'Wolf: 2 turns away, a face-down card' })).toBeVisible()
    expect(within(panel('Table')!).getByRole('list', { name: 'At the table' })).toHaveTextContent('Wolf')
    expect(panel('Table')).toBeVisible()
    await show(live())
    expect(turn()).toBeNull()
    expect(panel('Table')).toBeVisible()
    expect(panel('Table')).not.toHaveTextContent('Wolf')
  })
})

describe('who gets what', () => {
  it("puts a player's own controls in Sheet, and the whole party in Table to read", async () => {
    await open(game('player'), live())
    expect(panel('Sheet')).toHaveTextContent('Ash')
    fireEvent.click(tab('Table'))
    expect(panel('Table')).toHaveTextContent('Bryn')
    expect(within(panel('Table')!).getByRole('listitem', { name: 'Ash' })).toHaveTextContent('you')
    expect(within(panel('Table')!).queryByRole('button', { name: /^(Raise|Lower)/ })).toBeNull()
  })

  it('gives only the GM the picker for the stage', async () => {
    await open(game('player'), live())
    expect(screen.queryByRole('combobox', { name: 'On the stage' })).toBeNull()
    cleanup()
    await open(game('gm'), live())
    expect(screen.getByRole('combobox', { name: 'On the stage' })).toBeVisible()
  })

  it('keeps your tokens along the bottom outside a fight, and keeps the GM’s on the top bar, once', async () => {
    const { container } = await open(game('player'), live())
    expect(container.querySelector('.ts-bottom')).toHaveTextContent(tokens.colours[0].label)
    cleanup()
    const gm = (await open(game('gm'), live())).container
    expect(gm.querySelector('.ts-bottom .stacks')).toBeNull()
    expect(gm.querySelectorAll('.pot-now')).toHaveLength(1)
    expect(gm.querySelector('.ts-bottom .pot-now')).toBeNull()
  })

  it('moves members, invites and Delete Game to the settings', async () => {
    await open(game('gm'), live())
    expect(screen.queryByRole('button', { name: 'Delete Game' })).toBeNull()
    cleanup()
    render(<GameSettings game={game('gm')} myPlayerId="P1" onChange={() => {}} onGone={() => {}} />)
    await settle()
    for (const name of ['Delete Game', 'Invite', 'Remove']) expect(screen.getByRole('button', { name })).toBeVisible()
    cleanup()
    render(<GameSettings game={game('player')} myPlayerId="P1" onChange={() => {}} onGone={() => {}} />)
    expect(screen.getByRole('button', { name: 'Leave' })).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Delete Game' })).toBeNull()
  })
})

describe('the People button on the stage (VTTER-373)', () => {
  const button = () => within(screen.getByRole('region', { name: 'Stage' })).getByRole('button', { name: 'People' })

  it.each([['a map', { map: true, rev: 1 }], ['nothing', { map: false, rev: 0 }]])('is there for everyone with %s on the stage', async (_, stage) => {
    for (const role of ['player', 'gm'] as const) {
      await open(game(role), live({ stage }))
      expect(button()).toBeVisible()
      cleanup()
    }
  })

  it.each([[[]], [[PHONE]], [[SHORT]]])('leaves the open panel and what is typed in it alone (%s)', async queries => {
    matching = queries
    await open(game('player'), live())
    fireEvent.click(tab('Chat'))
    const box = within(panel('Chat')!).getByRole('textbox')
    fireEvent.change(box, { target: { value: 'half a thought' } })
    fireEvent.click(button())
    const list = screen.getByRole('dialog', { name: 'People' })
    expect(list).toHaveTextContent('Bryn')
    fireEvent.keyDown(list, { key: 'Escape' })
    fireEvent.click(within(list).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog', { name: 'People' })).toBeNull()
    expect(panel('Chat')).toBeVisible()
    expect(box).toHaveValue('half a thought')
  })
})

describe('a computer: one panel, with its tabs over it (VTTER-344)', () => {
  const isOn = (name: string) => tab(name).getAttribute('aria-pressed') === 'true'

  it('starts on the sheet and shows only the panel whose tab is on, which pressing again never closes', async () => {
    await open(game('gm'), live())
    const names = ['Sheet', 'Dice', 'Chat', 'Table', 'GM']
    expect(within(screen.getByRole('group', { name: 'Panels' })).getAllByRole('button').map(b => b.textContent)).toEqual(names)
    expect(panel('Sheet')).toBeVisible()
    for (const name of [...names, 'GM']) {
      fireEvent.click(tab(name))
      expect(names.filter(n => panel(n))).toEqual([name])
      expect(names.filter(isOn)).toEqual([name])
    }
  })

  it('has the tabs before the panels, and leaves the keyboard on the one pressed', async () => {
    await open(game('player'), live())
    const chat = tab('Chat')
    expect(chat.compareDocumentPosition(panel('Sheet')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    chat.focus()
    fireEvent.click(chat)
    expect(chat).toHaveFocus()
    fireEvent.keyDown(chat, { key: 'Escape' })
    expect(panel('Chat')).toBeVisible()
  })

  it('goes to the Sheet tab for a sheet opened from the party or the turn bar', async () => {
    await open(game('player'), live({ fight }))
    fireEvent.click(tab('Table'))
    fireEvent.click(screen.getByRole('button', { name: 'Bryn: open the sheet' }))
    expect(panel('Table')).toBeNull()
    expect(panel('Sheet')).toHaveFocus()
    expect(within(panel('Sheet')!).getByRole('region', { name: "Bryn's sheet" })).toBeVisible()
    fireEvent.click(tab('Chat'))
    fireEvent.click(within(turn()!).getByRole('button', { name: /^Ash: next/ }))
    fireEvent.click(within(turn()!).getByRole('button', { name: 'Ash: open the sheet' }))
    expect(within(panel('Sheet')!).getByRole('region', { name: "Ash's sheet" })).toBeVisible()
    // A foe is nobody's character, so there is no sheet to open.
    fireEvent.click(within(turn()!).getByRole('button', { name: /^Wolf: 2 turns/ }))
    expect(within(turn()!).getByRole('button', { name: 'Wolf in the Table panel' })).toBeVisible()
    expect(within(turn()!).queryByRole('button', { name: 'Wolf: open the sheet' })).toBeNull()
  })

  it('keeps a half-written message while another tab is open', async () => {
    await open(game('player'), live())
    fireEvent.click(tab('Chat'))
    fireEvent.change(screen.getByLabelText('Message to the table'), { target: { value: 'half a tho' } })
    fireEvent.click(tab('Dice'))
    expect(screen.getByLabelText('Message to the table')).not.toBeVisible()
    fireEvent.click(tab('Chat'))
    expect(screen.getByLabelText('Message to the table')).toHaveValue('half a tho')
  })

  it('has a panel open again when a phone with none is turned into a wide window', async () => {
    matching = [PHONE]
    await open(game('player'), live())
    fireEvent.click(tab('Chat'))
    fireEvent.click(tab('Chat'))
    expect(panel('Chat')).toBeNull()
    resize()
    expect(panel('Sheet')).toBeVisible()
  })
})

describe('your dice on the stage (VTTER-345)', () => {
  const die = () => screen.getAllByRole('button', { name: /^Add a / })[0]!
  const kind = () => die().getAttribute('aria-label')!.slice(6)
  const rollButton = () => within(panel('Your dice')!).getByRole('button', { name: 'Roll' })

  it.each([
    ['out of a fight', live()], ['on someone else\'s turn', live({ fight: { ...fight, active: 'w' } as FightView })],
    ['between sessions', live({ play: { status: 'paused', session: 1, played: [] } as unknown as LiveView['play'] })],
  ])('rolls them %s, whichever tab is open, and keeps what you picked', async (_, l) => {
    const t = table(l)
    render(view(game('player'), t))
    await settle()
    for (const name of ['Sheet', 'Chat', 'Dice', 'Table']) {
      fireEvent.click(tab(name))
      fireEvent.click(die())
    }
    fireEvent.click(rollButton())
    await settle()
    expect(t.change).toHaveBeenCalledWith({ dice: { throw: { [kind()]: 4 } } })
    expect(panel('Your dice')).toHaveTextContent(`4${kind()}`)
  })

  it('gives way to the dice a fight asks you to throw, then comes back with what you had picked', async () => {
    const r = await open(game('player'), live({ fight }))
    fireEvent.click(die())
    const picked = `1${kind()}`
    await r.show(live({ fight: { ...fight, waiting: { kind: 'throw', entity: 'Ash', label: 'Strike', dice: [{ sides: 20, count: 1 }] } as unknown as FightView['waiting'] } }))
    expect(panel('Your dice')).toBeNull()
    expect(panel('Dice in your hand')).toBeVisible()
    await r.show(live({ fight }))
    expect(panel('Your dice')).toHaveTextContent(picked)
  })
})

describe('an upright phone', () => {
  it('starts with no panel, and has one open at a time', async () => {
    matching = [PHONE]
    await open(game('player'), live())
    for (const p of ['Sheet', 'Chat', 'Dice', 'Table']) expect(panel(p)).toBeNull()
    fireEvent.click(tab('Sheet'))
    expect(panel('Sheet')).toBeVisible()
    fireEvent.click(tab('Dice'))
    expect(screen.getByText(/Roll dice across the stage/)).toBeVisible()
    expect(panel('Sheet')).toBeNull()
    fireEvent.click(tab('Dice'))
    expect(panel('Dice')).toBeNull()
    expect(screen.getByText(/Roll dice across the stage/)).not.toBeVisible()
  })

  it('starts with your dice folded away, and remembers when you open them (VTTER-345)', async () => {
    matching = [PHONE]
    const { unmount } = await open(game('player'), live())
    expect(panel('Your dice')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Open your dice' }))
    expect(panel('Your dice')).toHaveFocus()
    unmount()
    await open(game('player'), live())
    expect(panel('Your dice')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Fold your dice away' }))
    expect(screen.getByRole('button', { name: 'Open your dice' })).toHaveFocus()
  })

  it("opens someone's sheet from the table in the Sheet panel (VTTER-261)", async () => {
    matching = [PHONE]
    await open(game('player'), live())
    fireEvent.click(tab('Table'))
    fireEvent.click(screen.getByRole('button', { name: 'Bryn: open the sheet' }))
    expect(panel('Table')).toBeNull()
    expect(panel('Sheet')).toHaveFocus()
    expect(within(panel('Sheet')!).getByRole('region', { name: "Bryn's sheet" })).toBeVisible()
  })

  it('moves the focus into a panel, and back to its tab on Escape or Close', async () => {
    matching = [PHONE]
    await open(game('player'), live())
    fireEvent.click(tab('Chat'))
    expect(panel('Chat')).toHaveFocus()
    expect(tab('Chat')).toHaveAttribute('aria-expanded', 'true')
    fireEvent.keyDown(panel('Chat')!, { key: 'Escape' })
    expect(panel('Chat')).toBeNull()
    expect(tab('Chat')).toHaveFocus()
    fireEvent.click(tab('Table'))
    fireEvent.click(screen.getByRole('button', { name: 'Close panel' }))
    expect(tab('Table')).toHaveFocus()
  })

  it('opens the hand from a bar that says when it is your move, in place of a panel', async () => {
    matching = [PHONE]
    await open(game('player'), live({ fight }))
    const peek = () => screen.getByRole('button', { name: /Cards: 7×.*Your move/ })
    expect(screen.queryByRole('button', { name: '7×, ready to play' })).toBeNull()
    expect(turn()).toHaveTextContent('Your move')
    fireEvent.click(tab('Chat'))
    fireEvent.click(peek())
    expect(screen.getByRole('button', { name: '7×, ready to play' })).toBeVisible()
    expect(panel('Chat')).toBeNull()
    fireEvent.keyDown(screen.getByRole('button', { name: '7×, ready to play' }), { key: 'Escape' })
    expect(peek()).toHaveFocus()
    expect(screen.queryByRole('button', { name: '7×, ready to play' })).toBeNull()
  })

  it('opens the hand by dragging it up and puts it away by dragging it down, and a tap still works', async () => {
    matching = [PHONE]
    await open(game('player'), live({ fight }))
    const bar = document.querySelector('.ts-peek')!
    const drag = (from: number, to: number) => {
      fireEvent.pointerDown(bar, { clientY: from })
      fireEvent.pointerMove(bar, { clientY: to })
      fireEvent.pointerUp(bar, { clientY: to })
      fireEvent.click(bar, { detail: 1 })
    }
    const isOpen = () => bar.getAttribute('aria-expanded')
    drag(700, 690)
    expect(isOpen()).toBe('true')
    drag(700, 690)
    expect(isOpen()).toBe('false')
    drag(700, 640)
    expect(isOpen()).toBe('true')
    drag(640, 580)
    expect(isOpen()).toBe('true')
    drag(640, 700)
    expect(isOpen()).toBe('false')
  })

  it('keeps the open panel and its draft when the phone turns on its side', async () => {
    matching = [PHONE]
    await open(game('player'), live())
    fireEvent.click(tab('Chat'))
    fireEvent.change(screen.getByLabelText('Message to the table'), { target: { value: 'half a tho' } })
    resize(SHORT)
    expect(panel('Chat')).toBeVisible()
    expect(screen.getByLabelText('Message to the table')).toHaveValue('half a tho')
    expect(tab('Sheet')).toBeVisible()
  })
})

describe('unread chat', () => {
  const said = (second: number, patch: Partial<LogEntry> = {}): LogEntry => ({ id: `2026-12-19T12:00:0${second}.000Z#a`, type: 'message', mine: false, author: 'Ben', text: 'hi', createdAt: '2026-12-19T12:00:00.000Z', ...patch })
  const dot = () => screen.queryByRole('img', { name: 'New messages' })

  it("marks the Chat tab for someone else's message while it is closed, until it opens", async () => {
    matching = [PHONE]
    log.mockResolvedValue({ entries: [said(1)], hasMore: false })
    const { show } = await open(game('player'), live())
    expect(dot()).toBeNull()
    log.mockResolvedValue({ entries: [said(1), said(2, { mine: true }), said(3, { type: 'event' })], hasMore: false })
    await show(live(), { logTick: 1 })
    expect(dot()).toBeNull()
    log.mockResolvedValue({ entries: [said(1), said(4)], hasMore: false })
    await show(live(), { logTick: 2 })
    expect(tab('Chat')).toContainElement(dot())
    fireEvent.click(tab('Chat'))
    expect(dot()).toBeNull()
    fireEvent.click(tab('Chat'))
    expect(dot()).toBeNull()
  })
})

it('marks the Chat tab on a computer for a message that comes in while the Sheet tab is open (VTTER-344)', async () => {
  const said = (n: number): LogEntry => ({ id: `2026-12-19T12:00:0${n}.000Z#a`, type: 'message', mine: false, author: 'Ben', text: 'hi', createdAt: '2026-12-19T12:00:00.000Z' })
  log.mockResolvedValue({ entries: [said(1)], hasMore: false })
  const { show } = await open(game('player'), live())
  log.mockResolvedValue({ entries: [said(1), said(2)], hasMore: false })
  await show(live(), { logTick: 1 })
  expect(within(tab('Chat')).getByRole('img', { name: 'New messages' })).toBeVisible()
  fireEvent.click(tab('Chat'))
  expect(screen.queryByRole('img', { name: 'New messages' })).toBeNull()
})

describe('everyone at the table, as portraits (VTTER-348)', () => {
  const row = () => screen.queryByRole('list', { name: 'Who is at the table' })
  const names = () => within(row()!).getAllByRole('listitem').map(li => li.title)
  const online = (g: Game, ...ids: string[]): Game => ({ ...g, members: g.members.map(m => ({ ...m, online: ids.includes(m.playerId) })) })

  it('changes as people come and go, without reading the Game again', async () => {
    const t = table(live())
    const { rerender } = render(view(game('gm'), t))
    await settle()
    expect(names()).toEqual(['Ana · Game Master'])
    rerender(view(online(game('gm'), 'P2'), t))
    expect(names()).toEqual(['Ana · Game Master', 'Bryn · Ben'])
    rerender(view(game('gm'), t))
    expect(names()).toEqual(['Ana · Game Master'])
  })

  it.each([[[] as string[]], [[PHONE]], [[SHORT]]])('opens a character’s sheet, and nothing from the GM’s (%s)', async queries => {
    matching = queries
    await open(online(game('gm'), 'P2'), live())
    fireEvent.click(tab('Table'))
    expect(within(row()!).getAllByRole('button')).toHaveLength(1)
    fireEvent.click(within(row()!).getByRole('button', { name: 'Bryn, played by Ben: open the sheet' }))
    expect(panel('Sheet')).toBeVisible()
    expect(panel('Sheet')).toHaveTextContent('Bryn')
  })

  it('marks whose turn it is', async () => {
    const { show } = await open(game('player'), live({ fight }))
    expect(row()!.querySelector('[aria-current]')).toBeNull()
    await show(live({ fight: { ...fight, active: 'c1' } }))
    expect(within(row()!).getByRole('button', { name: 'Ash, played by you, whose turn it is: open the sheet' }).closest('li')).toHaveAttribute('aria-current', 'true')
  })

  it('hides from the Table panel, and this device remembers', async () => {
    await open(game('player'), live())
    fireEvent.click(tab('Table'))
    const toggle = () => screen.getByRole('button', { name: 'Portraits' })
    expect(toggle()).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(toggle())
    expect(row()).toBeNull()
    cleanup()
    await open(game('player'), live())
    expect(row()).toBeNull()
    fireEvent.click(tab('Table'))
    fireEvent.click(toggle())
    expect(row()).toBeVisible()
  })

  it('makes way for the open hand on an upright phone', async () => {
    matching = [PHONE]
    const { container } = await open(game('player'), live({ fight }))
    expect(row()).toBeVisible()
    const peek = container.querySelector('.ts-peek')!
    fireEvent.click(peek)
    expect(row()).toBeNull()
    fireEvent.click(peek)
    expect(row()).toBeVisible()
  })

  it('shows the portrait, and initials when there is none or it won’t load', async () => {
    vi.mocked(gamesApi.characterPortrait).mockImplementation(async (_, id) => (id === 'c1' ? 'data:image/webp;base64,AQID' : null))
    await open(online(game('player'), 'P2'), live())
    const image = row()!.querySelector('img')!
    expect(image).toHaveAttribute('src', 'data:image/webp;base64,AQID')
    expect(row()).toHaveTextContent('BR')
    fireEvent.error(image)
    expect(row()!.querySelector('img')).toBeNull()
    expect(row()).toHaveTextContent('AS')
    vi.mocked(gamesApi.characterPortrait).mockImplementation(async () => null)
  })
})

describe('a made-up GameSet with no cards, tokens or fights', () => {
  it.each([[[] as string[]], [[PHONE]], [[SHORT]]])('leaves out the turn bar, the hand and the tokens (%s)', async queries => {
    const undo = registerLiveDefinition(readLiveDefinition('plainset', {
      leftPlay: { causes: [] }, live: { properties: [{ id: 'hull', label: 'Hull', type: 'count' }] }, table: { properties: [] },
    }))
    try {
      matching = queries
      const plain = live({ gameSet: 'plainset', fight: undefined, characters: [{ characterId: 'c1', canEdit: true, max: {}, state: { hull: 2 } }] })
      const { container } = await open(game('player', 'plainset'), plain)
      expect(container.querySelector('.ts-top, .ts-own')).toBeNull()
      expect(within(screen.getByRole('group', { name: 'Panels' })).getAllByRole('button').map(b => b.textContent)).toEqual(['Sheet', 'Chat', 'Table'])
      expect(screen.queryByRole('group', { name: 'Your dice' }) ?? screen.queryByRole('button', { name: 'Open your dice' })).toBeNull()
      if (queries[0] === PHONE) fireEvent.click(tab('Sheet'))
      expect(screen.getByLabelText('Ash Hull 2')).toBeVisible()
      fireEvent.click(tab('Table'))
      expect(within(panel('Table')!).queryByRole('heading', { name: 'Fight' })).toBeNull()
    } finally {
      undo()
    }
  })

  it('holds a fight as it was left while the Game is paused (VTTER-230)', () => {
    const play = { status: 'paused' as const, session: 1, played: [] }
    render(view(game('player'), table(live({ fight, play }))))
    expect(screen.getByText('Paused until the Game Master resumes.')).toBeTruthy()
    expect(screen.getByRole('group', { name: 'Turn' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^7/ }))
    for (const b of screen.queryAllByRole('button', { name: /^Play/ })) expect((b as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('a check the GM called for (VTTER-228)', () => {
  const prompt = { n: 3, characterId: 'c1', who: 'Ash', attribute: 'Wits', skill: '', ups: 0, downs: 0, weighs: [] }
  const asked = live({ calls: { prompts: [prompt], helps: [] } })
  const roll = { check: { do: 'roll', n: 3, characterId: 'c1' } }

  it('comes up over the stage, clears a phone\'s panel out of its way, and rolls on a press', async () => {
    matching = [PHONE]
    const r = await open(game('player'), live({ calls: { prompts: [], helps: [] } }))
    fireEvent.click(tab('Chat'))
    expect(panel('Chat')).toBeVisible()
    const change = vi.fn(async () => true)
    await r.show(asked, { change })
    expect(panel('Chat')).toBeNull()
    fireEvent.click(within(screen.getByRole('group', { name: 'The Game Master asks' })).getByRole('button', { name: 'Roll' }))
    expect(change).toHaveBeenCalledWith(roll)
  })

  it('puts the dice in your hand when you throw your own, and takes them away when the GM takes it back', async () => {
    localStorage.clear()
    const r = await open(game('player'), asked)
    fireEvent.click(tab('Dice'))
    const motion = screen.getByLabelText(/Roll dice across the stage/)
    if (!(motion as HTMLInputElement).checked) fireEvent.click(motion)
    fireEvent.click(screen.getByLabelText(/^(I throw my own|Throw my own dice)/))
    const change = vi.fn(async () => true)
    await r.show(asked, { change })
    fireEvent.click(within(screen.getByRole('group', { name: 'The Game Master asks' })).getByRole('button', { name: 'Roll' }))
    expect(change).not.toHaveBeenCalled()
    expect(screen.getByRole('group', { name: 'Dice in your hand' })).toHaveTextContent('Wits.')
    expect(screen.queryByRole('group', { name: 'The Game Master asks' })).toBeNull()
    await r.show(live({ calls: { prompts: [], helps: [] } }), { change })
    expect(screen.queryByRole('group', { name: 'Dice in your hand' })).toBeNull()
    localStorage.clear()
  })
})

describe('the GM calls a check from the stage (VTTER-347)', () => {
  const seat = { characterId: 'c2', who: 'Bryn' }
  const made = { n: 7, label: '', what: 'Wits', kind: 'single' as const, dc: 12, seats: [seat] }
  const running = (called: object[] = [], patch: Partial<LiveView> = {}) => live({ calls: { prompts: [], helps: [], called: called as never }, ...patch })
  const button = () => screen.queryByRole('button', { name: 'Call a check' })
  const form = () => screen.queryByRole('dialog')
  beforeEach(() => sessionStorage.clear())

  it('calls for everyone in a press more than opening it, then shows who has rolled, here and on the portraits', async () => {
    const g = game('gm')
    g.members[1].online = true
    const r = await open(g, running())
    const change = vi.fn(async () => true)
    await r.show(running(), { change })
    fireEvent.click(button()!)
    expect(within(form()!).getByRole('heading', { name: 'Call a check' })).toHaveFocus()
    fireEvent.click(within(form()!).getByRole('button', { name: 'Everyone rolls' }))
    await settle()
    expect(change).toHaveBeenCalledWith({ check: { do: 'call', call: expect.objectContaining({ characterIds: ['c1', 'c2'] }) } })
    await r.show(running([made]), { change })
    expect(form()).toHaveTextContent('0 of 1 rolled')
    expect(screen.getByRole('button', { name: /^Bryn, .*asked: open the sheet/ })).toHaveTextContent('Asked')
    const result = { total: 14, natural: 12, degree: 'Fine', tone: 'success', hint: '', succeeded: true }
    await r.show(running([{ ...made, seats: [{ ...seat, result }] }]), { change })
    expect(form()).toHaveTextContent('Bryn 14: Fine')
    expect(screen.getByRole('button', { name: /^Bryn, .*rolled 14: open the sheet/ })).toBeVisible()
    // Escape puts it away, hands the focus back, and takes a finished check off the portraits.
    fireEvent.keyDown(form()!, { key: 'Escape' })
    expect(form()).toBeNull()
    expect(button()).toHaveFocus()
    expect(screen.queryByText('Rolled 14')).toBeNull()
    fireEvent.click(button()!)
    fireEvent.click(within(form()!).getByRole('button', { name: 'Results' }))
    expect(form()).toHaveTextContent('Bryn 14: Fine')
  })

  it('stays put when the API refuses, so nothing typed is lost', async () => {
    const r = await open(game('gm'), running())
    await r.show(running(), { change: vi.fn(async () => false) })
    fireEvent.click(button()!)
    fireEvent.click(within(form()!).getByRole('button', { name: 'Everyone rolls' }))
    await settle()
    expect(within(form()!).getByRole('button', { name: 'Everyone rolls' })).toBeVisible()
  })

  it.each([[[]], [[PHONE]], [[SHORT]]])('is there in a fight and out of one, whichever panel is open: %j', async layout => {
    matching = layout
    const r = await open(game('gm'), running())
    for (const name of ['Chat', 'GM']) { fireEvent.click(tab(name)); expect(button()).not.toBeNull() }
    fireEvent.click(button()!)
    expect(form()).not.toBeNull()
    // On an upright phone it has the stage to itself.
    if (layout[0] === PHONE) expect(panel('GM')).toBeNull()
    await r.show(running([], { fight }))
    expect(button()).not.toBeNull()
  })

  it('is no player\'s, nor there between sessions, in the players\' view or in a game with no checks', async () => {
    await open(game('player'), live({ calls: { prompts: [], helps: [] } }))
    expect(button()).toBeNull()
    cleanup()
    await open(game('gm'), live({ play: { status: 'paused', session: 1, played: [] } }))
    expect(button()).toBeNull()
    cleanup()
    await open(game('gm'), live())
    expect(button()).toBeNull()
  })

  it('starts from the last one called, except that it isn\'t secret again', async () => {
    const r = await open(game('gm'), running())
    fireEvent.click(button()!)
    const f = within(form()!)
    fireEvent.change(f.getByLabelText('Other'), { target: { value: '17' } })
    fireEvent.click(f.getByRole('checkbox', { name: 'A character' }))
    fireEvent.click(f.getByRole('button', { name: 'More' }))
    fireEvent.click(f.getByRole('checkbox', { name: /^Secret/ }))
    fireEvent.click(f.getByRole('button', { name: 'Ask Bryn' }))
    await settle()
    r.unmount()
    const change = vi.fn(async () => true)
    render(view(game('gm'), table(running(), { change })))
    await settle()
    fireEvent.click(button()!)
    fireEvent.click(within(form()!).getByRole('button', { name: 'Ask Bryn' }))
    expect(change).toHaveBeenCalledWith({ check: { do: 'call', call: expect.objectContaining({ dc: 17, characterIds: ['c2'] }) } })
    expect(change).toHaveBeenCalledWith({ check: { do: 'call', call: expect.not.objectContaining({ secret: true }) } })
  })

  it('lets a player choose to have the dice roll at once, kept for them by the API', async () => {
    const calls = { prompts: [], helps: [] }
    const r = await open(game('player'), live({ calls, autoRoll: false }))
    const change = vi.fn(async () => true)
    await r.show(live({ calls, autoRoll: false }), { change })
    fireEvent.click(tab('Dice'))
    expect(screen.getByLabelText(/^Ask me first/)).toBeChecked()
    fireEvent.click(screen.getByLabelText(/^Roll for me/))
    expect(change).toHaveBeenCalledWith({ rolling: { auto: true } })
    // A GM with no character is never asked to roll.
    cleanup()
    await open(game('gm'), running([], { autoRoll: false }))
    fireEvent.click(tab('Dice'))
    expect(screen.queryByLabelText(/^Roll for me/)).toBeNull()
  })
})

describe('a fight that runs itself (VTTER-360)', () => {
  const end = () => screen.queryByRole('button', { name: 'End combat' })
  const over = { n: 9, text: 'The crew wins', rolls: [], cards: [], log: [{ n: 4 }], labels: {} }

  it.each([[[]], [[PHONE]], [[SHORT]]])('lets the GM end it from the stage, once they are sure: %j', async layout => {
    matching = layout
    const change = vi.fn(async () => true)
    const r = await open(game('gm'), live({ fight }))
    await r.show(live({ fight }), { change })
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true)
    fireEvent.click(end()!)
    expect(change).not.toHaveBeenCalled()
    fireEvent.click(end()!)
    expect(change).toHaveBeenCalledWith({ fight: { do: 'end' } })
    confirm.mockRestore()
    // Dice in the GM's own hand don't put it away.
    await r.show(live({ fight: { ...fight, waiting: { kind: 'throw', entity: 'Wolf', label: 'Bite', cancel: false, dice: [{ sides: 20, count: 1 }] } } }), { change })
    expect(end()).toBeVisible()
    await r.show(live())
    expect(end()).toBeNull()
  })

  it('has no such button for a player, nor between sessions', async () => {
    await open(game('player'), live({ fight }))
    expect(end()).toBeNull()
    cleanup()
    await open(game('gm'), live({ fight, play: { status: 'paused', session: 1, played: [] } }))
    expect(end()).toBeNull()
  })

  it.each(['gm', 'player'] as const)('tells a %s who was there how it ended, until they clear it', async role => {
    const r = await open(game(role), live({ fight }))
    await r.show(live({ ended: over }))
    expect(screen.getByText('The crew wins')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Clear how the fight ended' }))
    expect(screen.queryByText('The crew wins')).toBeNull()
    cleanup()
    // Someone who opens the page later isn't told of an old one.
    await open(game(role), live({ ended: over }))
    expect(screen.queryByText('The crew wins')).toBeNull()
  })

  it('has the GM take or pass a further turn, which is all a round waits for', async () => {
    const change = vi.fn(async () => true)
    const waits = { ...fight, can: { ...fight.can, play: [], extra: [{ hand: 'foe', text: 'Overtime' }], endRound: true } }
    const r = await open(game('gm'), live({ fight: waits }))
    await r.show(live({ fight: waits }), { change })
    expect(screen.getAllByRole('button', { name: 'Overtime' })[0]).toBeVisible()
    fireEvent.click(screen.getAllByRole('button', { name: 'Pass, and start the next round' })[0]!)
    expect(change).toHaveBeenCalledWith({ fight: { do: 'endRound' } })
  })

  it('sends a player\'s choice of who draws their hand, and asks nobody with none', async () => {
    const change = vi.fn(async () => true)
    const r = await open(game('player'), live({ autoDraw: false }))
    await r.show(live({ autoDraw: false }), { change })
    fireEvent.click(tab('Dice'))
    fireEvent.click(screen.getByLabelText(/^Draw it for me/))
    expect(change).toHaveBeenCalledWith({ rolling: { draw: true } })
    cleanup()
    await open(game('gm'), live({ autoDraw: false }))
    fireEvent.click(tab('Dice'))
    expect(screen.queryByLabelText(/^Draw it for me/)).toBeNull()
  })
})

describe('the GM starts a fight from the stage (VTTER-352)', () => {
  type Setup = NonNullable<LiveView['fightSetup']>
  type Skip = 'out' | 'concealed' | 'ally'
  const token = (id: string, entry: string, skip?: Skip) => ({ id, entry, name: id.slice(2), shown: false, ...(skip ? { skip } : {}) })
  const setup: Setup = {
    setup: [], foes: [{ id: 'rat', name: 'Rat' }, { id: 'eel', name: 'Eel' }], scene: [],
    tokens: [token('e:Ann', 'rat'), token('e:Bob', 'rat'), token('e:Cy', 'eel'), token('e:Spy', 'eel', 'concealed'), token('e:Pal', 'rat', 'ally')],
  }
  // A made-up GameSet: nothing here is a shipped game's.
  const ready = (patch: Partial<Setup> = {}, more: Partial<LiveView> = {}) =>
    live({ gameSet: 'made-up', stage: { map: true, rev: 1, sceneId: 's1', mapId: 'm1' }, pieces: [], fightSetup: { ...setup, ...patch }, ...more })
  const button = () => screen.queryByRole('button', { name: 'Start combat' })
  const form = () => screen.queryByRole('form', { name: 'Start combat' })
  const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
  async function start(l: LiveView, change = vi.fn(async () => true)) {
    const r = await open(game('gm', 'made-up'), l)
    await r.show(l, { change })
    return { ...r, change }
  }

  it('takes one press in a scene with enemies', async () => {
    // Pal is one of the three rats, and fights for the characters.
    const { change } = await start(ready({ scene: [{ id: 'rat', count: 3 }] }))
    press('Start combat')
    expect(change).toHaveBeenCalledExactlyOnceWith({ fight: { do: 'start', foes: [], tokens: ['e:Ann', 'e:Bob'], show: true, setup: {} } })
    expect(form()).toBeNull()
  })

  it('has the GM tap who fights where the scene has nobody, and sends nothing before that', async () => {
    const { change } = await start(ready())
    expect(screen.queryByRole('button', { name: 'Choose who' })).toBeNull()
    press('Start combat')
    expect(screen.getByText('Tap the enemies who fight.')).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Start' })).toBeDisabled()
    press('e:Ann in')
    press('e:Bob in')
    press('e:Cy in')
    expect(screen.getByRole('button', { name: 'Start with 3' })).toBeEnabled()
    press('e:Bob picked')
    expect(form()).toHaveTextContent('Bob is out.')
    // Neither of these can be picked, and the ground is nobody.
    press('e:Spy far')
    expect(form()).toHaveTextContent('Spy is GM only')
    press('e:Pal far')
    expect(form()).toHaveTextContent('Pal is on the characters\' side')
    press('bare ground')
    expect(change).not.toHaveBeenCalled()
    press('Start with 2')
    expect(change).toHaveBeenCalledExactlyOnceWith({ fight: { do: 'start', foes: [], tokens: ['e:Ann', 'e:Cy'], show: true, setup: {} } })
  })

  it('has the same pick in a list, without those who stay out', async () => {
    await start(ready())
    press('Start combat')
    fireEvent.click(within(form()!).getByText('Pick from a list'))
    const boxes = within(form()!).getAllByRole('checkbox')
    expect(boxes.map(b => b.closest('label')!.textContent)).toEqual(['Ann', 'Bob', 'Cy'])
    fireEvent.click(boxes[1]!)
    expect(screen.getByRole('button', { name: 'e:Bob picked' })).toBeVisible()
  })

  it('leaves everything as it was on Cancel or Escape, and hands the focus back', async () => {
    const { change } = await start(ready())
    for (const leave of [() => press('Cancel'), () => fireEvent.keyDown(form()!, { key: 'Escape' })]) {
      press('Start combat')
      press('e:Ann in')
      leave()
      expect(form()).toBeNull()
      expect(screen.queryByText(/^e:Ann/)).toBeNull()
      expect(button()).toHaveFocus()
    }
    expect(change).not.toHaveBeenCalled()
  })

  it('opens with the scene\'s enemies picked for Choose who, and says when the map has too many', async () => {
    const { change } = await start(ready({ scene: [{ id: 'rat', count: 3 }] }))
    press('Choose who')
    press('e:Ann picked')
    press('Start with 1')
    expect(change).toHaveBeenCalledWith({ fight: { do: 'start', foes: [], tokens: ['e:Bob'], show: true, setup: {} } })
    cleanup()
    const crowd = await start(ready({ scene: [{ id: 'rat', count: 1 }] }))
    press('Start combat')
    expect(crowd.change).not.toHaveBeenCalled()
    expect(form()).toHaveTextContent('The map has 2 × Rat and this scene has 1.')
  })

  it('asks for a setup choice first', async () => {
    const { change } = await start(ready({ scene: [{ id: 'eel', count: 1 }], setup: [{ game: 'mood', label: 'Mood', options: [{ id: 'calm', label: 'Calm' }, { id: 'wild', label: 'Wild' }] }] }))
    press('Start combat')
    fireEvent.change(screen.getByLabelText('Mood'), { target: { value: 'wild' } })
    press('Start with 1')
    expect(change).toHaveBeenCalledExactlyOnceWith({ fight: { do: 'start', foes: [], tokens: ['e:Cy'], show: true, setup: { mood: 'wild' } } })
  })

  it('has a list to count from with no map up', async () => {
    const { change } = await start(ready({ tokens: undefined }, { stage: { map: false, rev: 1 }, pieces: undefined }))
    press('Start combat')
    fireEvent.change(screen.getByLabelText('How many: Eel'), { target: { value: '2' } })
    press('Start with 2')
    expect(change).toHaveBeenCalledWith({ fight: { do: 'start', foes: [{ id: 'eel', count: 2 }], setup: {} } })
  })

  it('brings nobody by itself once the scene has ended, and lets go of the pick when the stage changes', async () => {
    const { show, change } = await start(ready({ scene: [{ id: 'eel', count: 1 }] }, { sceneEnded: true }))
    press('Start combat')
    expect(change).not.toHaveBeenCalled()
    press('e:Ann in')
    await show(ready({}, { stage: { map: true, rev: 2, sceneId: 's2', mapId: 'm1' } }))
    expect(form()).toBeNull()
  })

  it('isn\'t there for a player, in a fight, between sessions, in a game with no fights, or in the players\' view', async () => {
    const { show } = await start(ready())
    expect(button()).toBeVisible()
    await show(ready({}, { fight, fightSetup: undefined }))
    expect(button()).toBeNull()
    await show(ready({}, { play: { status: 'paused', session: 1, played: [] } as never }))
    expect(button()).toBeNull()
    await show(ready({}, { fight: undefined, fightSetup: undefined }))
    expect(button()).toBeNull()
    await show(ready({ foes: [], tokens: [] }))
    expect(button()).toBeNull()
    cleanup()
    await open(game('player', 'made-up'), live({ gameSet: 'made-up' }))
    expect(button()).toBeNull()
  })
})

describe('the GM adds to the fight under way (VTTER-353)', () => {
  type Joining = NonNullable<LiveView['joining']>
  const token = (id: string, skip?: 'concealed') => ({ id, entry: 'rat', name: id.slice(2), shown: false, ...(skip ? { skip } : {}) })
  const joining: Joining = {
    when: 'next-round', foes: [{ id: 'rat', name: 'Rat' }, { id: 'eel', name: 'Eel' }],
    who: [{ id: 'c2', name: 'Bryn' }, { id: 'pal', name: 'Pal', ally: true }], tokens: [token('e:Ann'), token('e:Spy', 'concealed')],
  }
  const late = { id: 'c:c2', kind: 'character', name: 'Bryn', at: 4, mine: false, canMove: true, flags: [], links: {} }
  // A made-up GameSet: nothing here is a shipped game's.
  const under = (patch: Partial<Joining> = {}, more: Partial<LiveView> = {}) => live({
    gameSet: 'made-up', stage: { map: true, rev: 1, sceneId: 's1', mapId: 'm1' }, pieces: [late] as never, fight, joining: { ...joining, ...patch },
    enemies: { types: [{ id: 'raider', label: 'Raider' }], foes: joining.foes, room: 9, removed: [], toBring: [] }, ...more,
  })
  const button = () => within(turn()!).queryByRole('button', { name: 'Add to the fight' })
  const form = () => screen.queryByRole('form', { name: 'Add to the fight' })
  const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
  const enter = (more: object) => ({ fight: { do: 'enter', tokens: [], foes: [], who: [], show: true, ...more } })
  async function start(l: LiveView, change = vi.fn(async () => true)) {
    const r = await open(game('gm', 'made-up'), l)
    await r.show(l, { change })
    return { ...r, change }
  }

  it('adds those tapped on the map, a late character among them, and hands the focus back', async () => {
    const { change } = await start(under())
    fireEvent.click(button()!)
    expect(within(form()!).getByRole('status')).toHaveFocus()
    expect(form()).toHaveTextContent('They act from the next round.')
    expect(within(form()!).getByRole('button', { name: 'Add' })).toBeDisabled()
    press('e:Ann in')
    press('c:c2 in')
    expect(form()).toHaveTextContent('Bryn is in.')
    press('e:Spy far')
    expect(form()).toHaveTextContent('Spy is GM only')
    press('one in it')
    expect(form()).toHaveTextContent('That one is in the fight already.')
    expect(change).not.toHaveBeenCalled()
    press('Add 2')
    await settle()
    expect(change).toHaveBeenCalledExactlyOnceWith(enter({ tokens: ['e:Ann'], who: ['c2'] }))
    expect(form()).toBeNull()
    expect(button()).toHaveFocus()
  })

  it('has everyone in lists too, and adds two foes who weren\'t on the map in one step', async () => {
    const { change } = await start(under({ when: 'this-round' }))
    fireEvent.click(button()!)
    expect(form()).toHaveTextContent('They act this round.')
    fireEvent.click(within(form()!).getByText('Pick from a list'))
    expect(within(form()!).getAllByRole('checkbox').map(b => b.closest('label')!.textContent)).toEqual(['Bryn', 'Pal', 'Ann'])
    fireEvent.click(screen.getByRole('checkbox', { name: 'Pal' }))
    fireEvent.change(screen.getByLabelText('How many: Eel'), { target: { value: '2' } })
    press('Add 3')
    expect(change).toHaveBeenCalledExactlyOnceWith(enter({ foes: [{ id: 'eel', count: 2 }], who: ['pal'] }))
    await settle()
  })

  it('puts the counted foes where the GM taps, and goes back to the pick when that is called off', async () => {
    const { change } = await start(under())
    fireEvent.click(button()!)
    expect(screen.queryByRole('button', { name: 'Place on the map' })).toBeNull()
    fireEvent.change(screen.getByLabelText('How many: Eel'), { target: { value: '2' } })
    press('Place on the map')
    press('call it off')
    expect(screen.getByLabelText('How many: Eel')).toHaveValue(2)
    press('Place on the map')
    expect(form()).toBeNull()
    press('put 2 × Eel')
    expect(change).toHaveBeenCalledExactlyOnceWith(enter({ foes: [{ id: 'eel', count: 2 }], place: { type: 'raider', at: 7 } }))
    await settle()
    expect(form()).toBeNull()
  })

  it('keeps what was picked when the API refuses', async () => {
    await start(under(), vi.fn(async () => false))
    fireEvent.click(button()!)
    press('e:Ann in')
    press('Add 1')
    await settle()
    expect(screen.getByRole('button', { name: 'Add 1' })).toBeEnabled()
  })

  it('leaves everything as it was on Cancel or Escape', async () => {
    const { change } = await start(under())
    for (const leave of [() => press('Cancel'), () => fireEvent.keyDown(form()!, { key: 'Escape' })]) {
      fireEvent.click(button()!)
      press('e:Ann in')
      leave()
      expect(form()).toBeNull()
      expect(button()).toHaveFocus()
    }
    expect(change).not.toHaveBeenCalled()
  })

  it('offers a token on the map by itself', async () => {
    const { change } = await start(under())
    press('e:Ann may join')
    expect(change).toHaveBeenLastCalledWith(enter({ tokens: ['e:Ann'] }))
    press('c:c2 may join')
    expect(change).toHaveBeenLastCalledWith(enter({ who: ['c2'] }))
    expect(screen.queryByRole('button', { name: 'e:Spy may join' })).toBeNull()
  })

  it('waits while the fight waits for a roll', async () => {
    await start(under({}, { fight: { ...fight, waiting: { kind: 'other', text: 'Ash rolls.' } as never } }))
    fireEvent.click(button()!)
    press('e:Ann in')
    expect(form()).toHaveTextContent('waiting for a roll')
    expect(screen.getByRole('button', { name: 'Add 1' })).toBeDisabled()
  })

  it('takes a foe out from its turn', async () => {
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const { change } = await start(under())
    fireEvent.click(within(turn()!).getByRole('button', { name: /^Wolf:/ }))
    press('Take Wolf out of the fight')
    // The only foe, so the GM is asked first.
    expect(ask).toHaveBeenCalledOnce()
    expect(change).toHaveBeenCalledExactlyOnceWith({ fight: { do: 'leave', entity: 'w' } })
    fireEvent.click(within(turn()!).getByRole('button', { name: /^Ash:/ }))
    expect(screen.queryByRole('button', { name: /out of the fight/ })).toBeNull()
    ask.mockRestore()
  })

  it('isn\'t there for a player, between sessions, once the fight is over, in the players\' view or with nobody to add', async () => {
    const { show } = await start(under())
    expect(button()).toBeVisible()
    await show(under({}, { play: { status: 'paused', session: 1, played: [] } as never }))
    expect(button()).toBeNull()
    await show(under({}, { fight: { ...fight, over: { winner: null, text: 'Over' } } }))
    expect(button()).toBeNull()
    await show(under({ foes: [], who: [], tokens: [] }))
    expect(button()).toBeNull()
    cleanup()
    await open(game('player', 'made-up'), under({}, { joining: undefined }))
    expect(button()).toBeNull()
    fireEvent.click(within(turn()!).getByRole('button', { name: /^Wolf:/ }))
    expect(screen.queryByRole('button', { name: /out of the fight|may join/ })).toBeNull()
  })
})
