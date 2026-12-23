// The party's rows, the sheet they open, the GM panel and the GM's look at the players' view (VTTER-233).
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { readLiveDefinition, registerLiveDefinition } from '../../api/src/live-props.ts'
import { sheetDefinition } from '../../api/src/sheet-definition.ts'
import { parseSheet, sharedSheet, type CharacterRecord } from '../../api/src/sheet.ts'
import pregens from '../../data/pregens.json'
import { gamesApi } from './api/client.ts'
import type { Game, LiveView } from './api/types.ts'
import { DEFAULT_GAME_SET } from './engine/gameSets.ts'
import { PHONE, tabsOf } from './engine/tableScreen.ts'
import TablePanel from './TablePanel.tsx'
import type { LiveTable } from './useLiveTable.ts'

vi.mock('./maps/StageMap.tsx', () => ({ default: ({ gm, asPlayer }: { gm: boolean; asPlayer: boolean }) => <p>Map for {gm ? 'the GM' : 'a player'}{asPlayer && ', asked for as a player'}</p> }))
vi.mock('./api/client.ts', () => ({
  gamesApi: {
    log: vi.fn(async () => ({ entries: [], hasMore: false })), live: vi.fn(), characterSheet: vi.fn(), characterPortrait: vi.fn(),
    portraits: vi.fn(async () => ({ pieces: {}, fighters: {}, people: {}, expiresIn: 300 })), stageImage: vi.fn(async () => ({ url: 'https://bucket.test/a', expiresIn: 300 })),
  },
  friendsApi: {}, mapsApi: {}, profileApi: {}, adventuresApi: {}, builtInsApi: {}, ApiError: class extends Error {},
}))
vi.mock('./characters/current.ts', () => ({ characters: { list: vi.fn(async () => []) }, characterRepository: () => ({}) }))
const { PlayView } = await import('./GamePage.tsx')
const api = vi.mocked(gamesApi)

let matching: string[] = []
beforeAll(() => {
  // jsdom draws no modal dialogs.
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')) }
  Element.prototype.scrollIntoView = vi.fn()
})
beforeEach(() => {
  matching = []
  api.characterPortrait.mockResolvedValue(null)
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: matching.includes(q), addEventListener: () => {}, removeEventListener: () => {} }))
})
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals() })

const tableOf = (live: LiveView, change = vi.fn(async () => true)): LiveTable => ({ live, error: null, connected: true, busy: false, logTick: 0, change, end: vi.fn(async () => null), step: vi.fn(async () => true) })
const scene = (id: string, title: string) => ({ id, title, type: 'exploration', readAloud: `${title} aloud`, gmNotes: `${title} secret notes`, checks: [], rewards: [], enemies: [], npcs: [], stage: { kind: 'none' } })
const info = { title: 'The Cold Bell', summary: 'A bell rings.', levelMin: 1, levelMax: 2 }
const game = (role: 'gm' | 'player', patch: Partial<Game> = {}): Game => ({
  id: 'g1', name: 'Friday', gameSet: DEFAULT_GAME_SET, role, solo: false, visibility: 'private', listed: false, adventure: { source: 'own', id: 'a' }, adventureInfo: info,
  adventureContent: role === 'gm' ? { ...info, scenes: [scene('vent', 'The vent'), scene('dock', 'The dock')], hooks: [], enemies: [], npcs: [] } : null,
  members: [
    { playerId: 'P1', displayName: 'Ana', role, mine: true, character: role === 'player' ? { id: 'c1', name: 'Ash', level: 1 } : null },
    { playerId: 'P2', displayName: 'Ben', role: 'player', mine: false, character: { id: 'c2', name: 'Bryn', level: 1 } },
  ], ...patch,
} as unknown as Game)
const live = (patch: Partial<LiveView> = {}): LiveView => ({
  rev: 1, gameSet: DEFAULT_GAME_SET, table: {}, canSetTable: false, stage: { map: false, rev: 0 }, lastChange: null, fight: null,
  characters: [{ characterId: 'c2', canEdit: false, max: {}, state: {} }], ...patch,
})
/** What the GM alone is sent, each with a word to look for. */
const gmLive = (patch: Partial<LiveView> = {}): LiveView => live({
  canSetTable: true, stage: { map: true, rev: 3, sceneId: 'vent', mapId: 'm' }, characters: [{ characterId: 'c2', canEdit: true, max: {}, state: {} }],
  people: [{ key: 'k1', name: 'Mara the traitor', personId: 'mara', shown: false }],
  counters: [{ id: 'doom', label: 'Doom clock', value: 2, max: 6, notes: [] }], calls: { prompts: [], helps: [], called: [] },
  fightSetup: { scene: [], foes: [{ id: 'eel', name: 'Lurking eel' }], setup: [] }, ...patch,
} as unknown as Partial<LiveView>)
const SECRETS = /secret notes|aloud|Mara|Doom clock|Lurking eel|The dock/

async function open(g: Game, l: LiveView, change = vi.fn(async () => true)) {
  const show = (next: LiveView) => <PlayView game={g} table={tableOf(next, change)} maps={null} onChange={() => {}} />
  const r = render(show(l))
  await act(async () => {})
  return { change, show: async (next: LiveView) => { r.rerender(show(next)); await act(async () => {}) } }
}
const tabs = () => within(screen.getByRole('group', { name: 'Panels' }))
const tab = (name: string) => fireEvent.click(tabs().getByRole('button', { name }))
const panel = (name: string) => screen.getByRole('group', { name })

describe('the party’s rows', () => {
  it('draw a made-up GameSet’s own live values, with no change to the page', () => {
    const undo = registerLiveDefinition(readLiveDefinition('stripset', {
      leftPlay: { causes: [] },
      live: { properties: [
        { id: 'hull', label: 'Hull', type: 'count', max: 'hull' }, { id: 'leaks', label: 'Leaks', type: 'count' }, { id: 'debts', label: 'Debts', type: 'count' },
        { id: 'adrift', label: 'Adrift', type: 'flag' }, { id: 'docked', label: 'Docked', type: 'flag' },
        { id: 'moods', label: 'Moods', type: 'set', options: ['giddy', 'grim'] as unknown as string },
      ] },
      table: { properties: [{ id: 'tide', label: 'Tide', type: 'count' }] },
    }))
    try {
      const view = live({
        gameSet: 'stripset', table: { tide: 4 },
        characters: [{ characterId: 'c2', canEdit: true, max: { hull: 9 }, state: { hull: 0, leaks: 2, debts: 0, adrift: true, docked: false, moods: ['giddy'] }, numbers: [{ label: 'Draught', value: 7 }] }],
      })
      render(<TablePanel game={game('player', { gameSet: 'stripset' })} table={tableOf(view)} onOpen={() => {}} />)
      const row = screen.getByRole('listitem', { name: 'Bryn' })
      // One with a maximum always shows; the rest only once they are more than nothing.
      for (const text of ['Hull 0 / 9', 'Leaks 2', 'Adrift', 'Giddy', 'Draught 7', 'Ben']) expect(row).toHaveTextContent(text)
      for (const text of ['Debts', 'Docked', 'Grim']) expect(row).not.toHaveTextContent(text)
      expect(screen.getByLabelText('Tide 4')).toBeVisible()
      expect(screen.queryByRole('button', { name: /^(Raise|Lower)/ })).toBeNull()
    } finally { undo() }
  })

  it('show each portrait the API gives, read once, and say who changed something last', async () => {
    api.characterPortrait.mockResolvedValue('data:image/webp;base64,AQID')
    const l = live({ lastChange: { playerId: 'P2', what: 'Something happened', at: 't' } })
    const { show } = await open(game('player'), l)
    tab('Table')
    const row = screen.getByRole('listitem', { name: 'Bryn' })
    expect(row.querySelector('img')).toHaveAttribute('src', 'data:image/webp;base64,AQID')
    await show({ ...l, rev: 2 })
    expect(api.characterPortrait).toHaveBeenCalledTimes(1)
    expect(panel('Table')).toHaveTextContent('Something happened (by Ben)')
  })
})

describe('what is folded away (VTTER-312)', () => {
  const fold = (title: string) => within(panel('Table')).queryByText(title)?.closest('details')

  it('says in one line who is in the scene and which session it is, and holds the rest', async () => {
    const l = live({
      people: [{ key: 'k2', name: 'Old Pim' }], allies: [{ name: 'Tock', characterId: 'c2' }],
      play: { status: 'running', session: 3, played: [] }, lastChange: { playerId: 'P2', what: 'Something happened', at: 't' },
    } as unknown as Partial<LiveView>)
    await open(game('player'), l)
    tab('Table')
    const scene = fold('This scene')!
    expect(scene).not.toHaveAttribute('open')
    expect(scene.querySelector('summary')).toHaveTextContent('Old Pim and Tock are here')
    const rest = fold('Adventure and settings')!
    expect(rest.querySelector('summary')).toHaveTextContent('Session 3')
    for (const text of [info.title, info.summary, 'Something happened (by Ben)']) expect(rest).toHaveTextContent(text)
    fireEvent.click(within(rest).getByText('Adventure and settings'))
    expect(within(rest).getByText(info.summary)).toBeVisible()
  })

  it('leaves out a scene with nobody in it, and the adventure for the GM, who has it in the GM panel', async () => {
    await open(game('player'), live())
    tab('Table')
    expect(fold('This scene')).toBeUndefined()
    cleanup()
    await open(game('gm'), gmLive())
    tab('Table')
    expect(fold('Adventure and settings')).toBeUndefined()
    expect(panel('Table')).not.toHaveTextContent(SECRETS)
  })
})

describe('a sheet opened from its row', () => {
  const kept = sheetDefinition().fields.find(f => f.private)!
  const record = { ...parseSheet(pregens.heroes[0]), [kept.id]: 'A quiet secret', id: 'c2', ownerId: 'sub', createdAt: '', updatedAt: '' } as CharacterRecord

  it('is there to read, says what is kept back, and closes', async () => {
    api.characterSheet.mockResolvedValue(sharedSheet(record, false))
    await open(game('player'), live())
    tab('Table')
    fireEvent.click(screen.getByRole('button', { name: 'Bryn: open the sheet' }))
    expect(panel('Sheet')).toHaveFocus()
    fireEvent.click(within(within(panel('Sheet')).getByRole('region', { name: "Bryn's sheet" })).getByRole('button', { name: 'Full sheet' }))
    const dialog = await screen.findByRole('dialog', { name: 'Bryn: full sheet' })
    expect(await within(dialog).findByRole('heading', { name: record.name })).toBeVisible()
    expect(api.characterSheet).toHaveBeenCalledWith('g1', 'c2')
    expect(dialog).toHaveTextContent(`Only Bryn's player can read: ${kept.label}`)
    expect(dialog).not.toHaveTextContent('A quiet secret')
    expect(within(dialog).queryByRole('link', { name: 'Edit your sheet' })).toBeNull()
    expect(within(dialog).queryByRole('textbox')).toBeNull()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('leads to editing only when it is yours', async () => {
    api.characterSheet.mockResolvedValue(sharedSheet(record, true))
    await open(game('player'), live({ characters: [{ characterId: 'c1', canEdit: true, max: {}, state: {} }] }))
    tab('Table')
    fireEvent.click(screen.getByRole('button', { name: 'Ash: open the sheet' }))
    fireEvent.click(screen.getByRole('button', { name: 'Full sheet' }))
    const dialog = await screen.findByRole('dialog', { name: 'Ash: full sheet' })
    expect(await within(dialog).findByRole('link', { name: 'Edit your sheet' })).toHaveAttribute('href', expect.stringContaining('/characters/'))
    expect(dialog).toHaveTextContent('A quiet secret')
  })
})

describe('the GM panel', () => {
  it('is the GM’s alone: a fifth tab on a phone, and nothing at all for a player', async () => {
    expect(tabsOf('phone', true)).toHaveLength(5)
    matching = [PHONE]
    await open(game('player'), live())
    expect(tabs().getAllByRole('button').map(b => b.textContent)).toEqual(['Sheet', 'Chat', 'Dice', 'Table'])
    cleanup()
    await open(game('gm'), gmLive())
    expect(tabs().getAllByRole('button').map(b => b.textContent)).toEqual(['Sheet', 'Chat', 'Dice', 'Table', 'GM'])
  })

  it('never shows a player anything of the GM’s, in any panel', async () => {
    await open(game('player'), live({ people: [{ key: 'k2', name: 'Old Pim' }] }))
    for (const name of ['Dice', 'Table', 'Chat']) tab(name)
    expect(document.body).not.toHaveTextContent(SECRETS)
    expect(document.body).toHaveTextContent('Old Pim')
    for (const name of [/End session/, /End the adventure/, /Start the fight/, /Show to players/, /players' view/i, /Move here/]) expect(screen.queryByRole('button', { name })).toBeNull()
  })

  it('holds the scene, checks, the fight, every live value, the counters and the adventure, each a press away', async () => {
    await open(game('gm'), gmLive({ play: { status: 'running', session: 1, played: [] } }))
    tab('GM')
    const gm = panel('GM')
    expect(gm).toHaveTextContent('The vent secret notes')
    expect(gm).toHaveTextContent('The vent aloud')
    for (const name of ['Next: The dock', 'Show Mara the traitor', 'Call for it', 'Start the fight', 'Raise Doom clock', 'End session', 'End the adventure…']) {
      expect(within(gm).getAllByRole('button', { name }).length, name).toBeGreaterThan(0)
    }
    expect(within(gm).getAllByRole('button', { name: /^Raise Bryn / }).length).toBeGreaterThan(0)
    const go = within(within(gm).getByRole('group', { name: 'Go to' }))
    expect(go.getAllByRole('button').map(b => b.textContent)).toEqual(['Scene', 'Checks', 'Fight', 'Values', 'Story', 'Adventure'])
    fireEvent.click(go.getByRole('button', { name: 'Fight' }))
    expect(within(gm).getByRole('group', { name: 'Fight' })).toHaveFocus()
  })

  it('shows and steps through a scene’s images from the scene, too', async () => {
    const { change } = await open(game('gm'), gmLive({ stage: { map: false, rev: 1, sceneId: 'vent', mapId: null, image: true, slides: { count: 3, at: 0, shown: false } } }))
    tab('GM')
    const images = within(within(panel('GM')).getByRole('group', { name: "This scene's images" }))
    fireEvent.click(images.getByRole('button', { name: 'Show to players' }))
    fireEvent.click(images.getByRole('button', { name: 'Next slide' }))
    expect(change.mock.calls).toEqual([[{ slide: { shown: true } }], [{ slide: { at: 1 } }]])
  })

  it('leaves out what the game has none of', async () => {
    const undo = registerLiveDefinition(readLiveDefinition('barest', { leftPlay: { causes: [] }, live: { properties: [{ id: 'hull', label: 'Hull', type: 'count' }] }, table: { properties: [] } }))
    try {
      await open(game('gm', { gameSet: 'barest' }), gmLive({ gameSet: 'barest', fight: undefined, fightSetup: undefined, calls: undefined, counters: undefined, people: [] }))
      tab('GM')
      const go = within(screen.getByRole('group', { name: 'Go to' }))
      for (const name of ['Checks', 'Fight']) expect(go.queryByRole('button', { name })).toBeNull()
      expect(go.getByRole('button', { name: 'Values' })).toBeVisible()
    } finally { undo() }
  })
})

describe('the players’ view', () => {
  const look = () => fireEvent.click(screen.getByRole('button', { name: "Players' view" }))
  const stage = () => screen.getByRole('region', { name: 'Stage' })

  it('shows the GM what the API sends a player, follows the table, and goes back', async () => {
    api.live.mockResolvedValue(live({ stage: { map: true, rev: 3 }, people: [{ key: 'k2', name: 'Old Pim' }] }))
    const { show } = await open(game('gm'), gmLive())
    expect(await within(stage()).findByText('Map for the GM')).toBeVisible()
    tab('Table')
    look()
    expect(await within(stage()).findByText('Map for a player, asked for as a player')).toBeVisible()
    expect(api.live).toHaveBeenCalledWith('g1', true)
    expect(screen.queryByRole('combobox', { name: 'On the stage' })).toBeNull()
    expect(panel('Table')).toHaveTextContent('Old Pim')
    expect(document.body).not.toHaveTextContent(SECRETS)
    await show(gmLive({ rev: 2 }))
    expect(api.live).toHaveBeenCalledTimes(2)
    fireEvent.click(screen.getByRole('button', { name: 'Back to your view' }))
    expect(await within(stage()).findByText('Map for the GM')).toBeVisible()
    expect(panel('Table')).not.toHaveTextContent('Old Pim')
  })

  it('never falls back to the GM’s own view when it can’t be read', async () => {
    api.live.mockRejectedValue(new Error('No connection'))
    await open(game('gm'), gmLive())
    look()
    await waitFor(() => expect(within(stage()).getByRole('alert')).toHaveTextContent('No connection'))
    expect(stage()).not.toHaveTextContent('Map for')
  })

  it('isn’t offered in a solo Game, or to a player', async () => {
    await open(game('gm', { solo: true }), gmLive())
    expect(screen.queryByRole('button', { name: "Players' view" })).toBeNull()
  })
})
