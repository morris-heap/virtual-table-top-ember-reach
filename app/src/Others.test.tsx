// What everyone holds (VTTER-264): the Others toggle beside the stage on a computer, the same rows in the Table panel on a phone
// and from the turn bar, for a player and the GM, and for a made-up GameSet with tokens and no cards.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readLiveDefinition, registerLiveDefinition } from '../../api/src/live-props.ts'
import { readTokens, registerTokensDefinition, tokensDefinition } from '../../api/src/tokens.ts'
import type { FightView, Game, LiveView } from './api/types.ts'
import { DEFAULT_GAME_SET } from './engine/gameSets.ts'
import { rowsOf } from './engine/others.ts'
import { PHONE } from './engine/tableScreen.ts'
import Others from './Others.tsx'
import type { LiveTable } from './useLiveTable.ts'

vi.mock('./maps/StageMap.tsx', () => ({ default: () => <p>The staged map</p> }))
vi.mock('./api/client.ts', () => ({
  gamesApi: { log: vi.fn(async () => ({ entries: [], hasMore: false })), characterPortrait: vi.fn(async () => null), characterSheet: vi.fn(), live: vi.fn(), portraits: vi.fn(async () => ({ pieces: {}, fighters: {}, people: {}, expiresIn: 300 })) },
  friendsApi: { list: vi.fn(async () => ({ friends: [] })) }, mapsApi: {}, profileApi: {}, ApiError: class extends Error {},
}))
vi.mock('./characters/current.ts', () => ({ characters: { list: vi.fn(async () => []), get: vi.fn(async () => { throw new Error('No sheet here.') }) }, characterRepository: () => ({}) }))
const { PlayView } = await import('./GamePage.tsx')

let matching: string[] = []
beforeEach(() => {
  matching = []
  localStorage.clear()
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: matching.includes(query), addEventListener: () => {}, removeEventListener: () => {} }))
})
afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals() })

const { prop, pot } = tokensDefinition(DEFAULT_GAME_SET)!
const [first] = prop.colours
const NAMES = ['Ash', 'Bryn', 'Cole', 'Dara', 'Edda', 'Finn']
const game = (role: 'gm' | 'player', count = 2): Game => ({
  id: 'g1', name: 'Friday', gameSet: DEFAULT_GAME_SET, role, solo: false, visibility: 'private', listed: false, adventure: { source: 'own', id: 'a' },
  adventureInfo: { title: 'The Cold Bell', summary: 'A bell rings.', levelMin: 1, levelMax: 2 }, adventureContent: null,
  members: [
    ...(role === 'gm' ? [{ playerId: 'G', displayName: 'Gia', role: 'gm', mine: true, character: null }] : []),
    ...NAMES.slice(0, count).map((name, i) => ({ playerId: `P${i}`, displayName: `Player ${i}`, role: 'player', mine: role === 'player' && i === 0, character: { id: `c${i}`, name, level: 1 } })),
  ],
} as unknown as Game)
type Hand = FightView['hands'][number]
const hand = (key: string, side: string, names: string, patch: Partial<Hand> = {}): Hand => ({ key, side, members: [key], names, mine: false, drawn: true, cards: [], sleeved: [], jokers: 0, ...patch })
const fightOf = (hands: Hand[], count = 2): FightView => ({
  round: 1, over: null, sides: ['us', 'them'],
  entities: [...NAMES.slice(0, count).map((name, i) => ({ id: `c${i}`, name, side: 'us' })), { id: 'w1', name: 'Wolf 1', side: 'them' }, { id: 'w2', name: 'Wolf 2', side: 'them' }]
    .map(e => ({ ...e, inPlay: true, mine: false, active: false, conditions: [], values: [] })),
  hands, order: { turns: [{ who: ['c1'], due: ['c1'], cards: ['7:x'] }, { who: ['w1', 'w2'], due: ['w1', 'w2'], cards: [null] }], toDraw: [] },
  playing: [], active: null, waiting: null, game: [], byHand: [], conditions: [], correct: [], attacks: [], log: [], rolls: [],
  can: { draw: [], play: [], combos: [], begin: [], bonus: [], endTurn: false, finish: false, extra: [], endRound: false, actions: [], pass: [], hold: [], joker: [] },
  sleeves: 1, labels: { joker: 'Joker', draw: 'Draw', suits: { x: '×' } } as unknown as FightView['labels'],
})
const BRYN = hand('c1', 'us', 'Bryn', { cards: ['7:x', '4:x'], sleeved: [null] })
const WOLVES = hand('pack', 'them', 'Wolf 1, Wolf 2', { members: ['w1', 'w2'], cards: [null] })
const live = (fight: FightView | null, patch: Partial<LiveView> = {}, count = 2): LiveView => ({
  rev: 1, gameSet: DEFAULT_GAME_SET, table: { [pot!.id]: { [first!.id]: 2 } }, canSetTable: false, stage: { map: false, rev: 0 }, lastChange: null, fight,
  characters: NAMES.slice(0, count).map((_, i) => ({ characterId: `c${i}`, canEdit: i === 0, max: { [prop.id]: 6 }, state: { [prop.id]: { [first!.id]: i + 1 } } })), ...patch,
})
const table = (view: LiveView): LiveTable => ({ live: view, error: null, connected: true, busy: false, logTick: 0, change: vi.fn(async () => true), end: vi.fn(async () => null), step: vi.fn(async () => true) })
const view = (g: Game, l: LiveView) => <PlayView game={g} table={table(l)} maps={null} onChange={() => {}} />
async function open(g: Game, l: LiveView) {
  const r = render(view(g, l))
  await act(async () => {})
  return { show: async (next: LiveView) => { r.rerender(view(g, next)); await act(async () => {}) } }
}
const toggle = () => screen.getByRole('button', { name: 'Others' })
const list = () => screen.queryByRole('list', { name: 'What everyone holds' })
const names = () => [...list()!.children].map(li => li.getAttribute('aria-label'))
const row = (name: string) => within(list()!).getByRole('listitem', { name })

describe('on a computer', () => {
  it('shows a player everyone else once they turn it on, keeps up with changes, and remembers it', async () => {
    const mine = hand('c0', 'us', 'Ash', { mine: true, cards: ['9:x'] })
    const { show } = await open(game('player'), live(fightOf([mine, BRYN, WOLVES])))
    expect(list()).toBeNull()
    fireEvent.click(toggle())
    expect(toggle()).toHaveAttribute('aria-pressed', 'true')
    expect(names()).toEqual(['Bryn', 'Wolf 1, Wolf 2', 'Game Master'])
    expect(row('Bryn')).toHaveTextContent('Hand: 7×, 4×')
    expect(row('Bryn')).toHaveTextContent('Sleeve: 1 face-down card')
    expect(row('Bryn')).toHaveTextContent(`${prop.label} 2 / 6`)
    expect(row('Wolf 1, Wolf 2')).toHaveTextContent('Hand: 1 face-down card')
    expect(row('Wolf 1, Wolf 2')).toHaveTextContent('Sleeve: empty')
    expect(row('Game Master')).toHaveTextContent(`${pot!.label} 2`)

    await show(live(fightOf([mine, { ...BRYN, cards: ['4:x'], sleeved: [] }, WOLVES]), { rev: 2 }))
    expect(row('Bryn')).toHaveTextContent('Sleeve: empty')
    expect(row('Bryn')).not.toHaveTextContent('7×')

    cleanup()
    await open(game('player'), live(null))
    // Outside a fight, tokens only.
    expect(names()).toEqual(['Bryn', 'Game Master'])
    expect(list()).not.toHaveTextContent(/Hand|Sleeve/)
    fireEvent.click(toggle())
    expect(list()).toBeNull()
  })

  it('leaves out what is the GM\'s own, which is along the bottom', async () => {
    await open(game('gm'), live(fightOf([hand('c0', 'us', 'Ash', { mine: true, drawn: false }), { ...BRYN, mine: true }, { ...WOLVES, mine: true }]), { canSetTable: true }))
    fireEvent.click(toggle())
    expect(names()).toEqual(['Ash', 'Bryn'])
    expect(row('Ash')).toHaveTextContent('Still to draw')
  })

  it('opens a sheet from a name, and changes nothing else', async () => {
    await open(game('player'), live(null))
    fireEvent.click(toggle())
    expect(within(list()!).getAllByRole('button')).toHaveLength(1)
    fireEvent.click(within(list()!).getByRole('button', { name: 'Bryn, sheet' }))
    expect(screen.getByRole('region', { name: "Bryn's sheet" })).toBeVisible()
  })
})

describe('on a phone', () => {
  beforeEach(() => { matching = [PHONE] })
  const panel = () => screen.queryByRole('group', { name: 'Table' })
  const list = () => within(panel()!).getByRole('list', { name: 'At the table' })
  const names = () => [...list().children].map(li => li.getAttribute('aria-label'))
  const row = (name: string) => within(list()).getByRole('listitem', { name })

  it('goes from the turn bar to someone\'s row in one tap, and back to the stage in one more', async () => {
    await open(game('player'), live(fightOf([hand('c0', 'us', 'Ash', { mine: true }), BRYN, WOLVES])))
    expect(panel()).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^Bryn: next/ }))
    expect(panel()).toBeVisible()
    expect(row('Bryn')).toHaveFocus()
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Close panel' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close panel' }))
    expect(panel()).toBeNull()
    expect(screen.queryByRole('group', { name: 'Bryn' })).toBeNull()
    // Any of a group's fighters leads to the group's one row.
    fireEvent.click(screen.getByRole('button', { name: /^Wolf 1, Wolf 2: 2 turns/ }))
    expect(row('Wolf 1, Wolf 2')).toHaveFocus()
  })

  it('hides only the rows when turned off, and the turn bar then opens no panel', async () => {
    await open(game('player'), live(fightOf([BRYN, WOLVES])))
    fireEvent.click(within(screen.getByRole('group', { name: 'Panels' })).getByRole('button', { name: 'Table' }))
    // Once each, with what they have and what they hold (VTTER-312).
    expect(within(panel()!).getAllByText('Bryn')).toHaveLength(1)
    expect(row('Bryn')).toHaveTextContent(`${prop.label} 2 / 6`)
    expect(row('Bryn')).toHaveTextContent('Hand: 7×, 4×')
    expect(row('Bryn')).toHaveTextContent(`${first!.label}: 2`)
    const everyone = names()
    fireEvent.click(toggle())
    expect(names()).toEqual(everyone)
    expect(list()).not.toHaveTextContent(/Hand|Sleeve/)
    expect(list()).not.toHaveTextContent(`${first!.label}: `)
    expect(row('Bryn')).toHaveTextContent(`${prop.label} 2 / 6`)
    expect(row('Game Master')).toHaveTextContent(`${pot!.label} 2`)
    fireEvent.click(screen.getByRole('button', { name: 'Close panel' }))
    fireEvent.click(screen.getByRole('button', { name: /^Bryn: next/ }))
    expect(panel()).toBeNull()
  })

  it('has a row for each of six characters and two groups, then the pot', async () => {
    const hands = [...NAMES.map((n, i) => hand(`c${i}`, 'us', n)), hand('w1', 'them', 'Wolf 1', { cards: [null] }), hand('w2', 'them', 'Wolf 2', { cards: [null] })]
    await open(game('gm', 6), live(fightOf(hands, 6), { canSetTable: true }, 6))
    fireEvent.click(within(screen.getByRole('group', { name: 'Panels' })).getByRole('button', { name: 'Table' }))
    expect(names()).toEqual([...NAMES, 'Wolf 1', 'Wolf 2', 'Game Master'])
  })
})

describe('another GameSet', () => {
  it('has tokens and no cards or sleeves where that is what it has, and its pot that is a number is the GM\'s alone', () => {
    const colours = [{ id: 'brass', label: 'Brass', worth: 2 }]
    const none = { label: 'x', items: [] }
    const undoLive = registerLiveDefinition(readLiveDefinition('favourset', {
      leftPlay: { causes: [] }, live: { properties: [{ id: 'favours', label: 'Favours', type: 'tokens', colours, max: 'cap' }] },
      table: { properties: [{ id: 'trouble', label: 'Trouble', type: 'count', limit: 10 }] },
    }))
    const undoTokens = registerTokensDefinition(readTokens('favourset', {
      property: 'favours', pot: 'trouble', colours, bag: { brass: 6 }, sessionDraw: 1, cap: { base: 4, perLevel: 0, levels: { min: 1, max: 1 } },
      gain: [], spend: none, menu: none, villainMenu: none, session: { label: 'Muster' }, loot: { label: 'Collect' },
      bet: { label: 'Wager', spendLabel: 'use', results: { won: 'w', rode: 'r', lost: 'l' }, colours: { brass: { text: 'x' } } },
      allIn: { label: 'Everything', min: 1, text: 'x', results: { won: 'w', lost: 'l' } },
      gamble: { label: 'Press', spendLabel: 'use', results: { kept: 'k', hit: 'h', missed: 'm' }, colours: { brass: { text: 'x' } } },
    }))
    try {
      // A fight whose turns aren't cards has no hands.
      const l = live({ ...fightOf([]), sleeves: 0 }, {
        gameSet: 'favourset', table: { trouble: 3 }, characters: [{ characterId: 'c1', canEdit: false, max: { favours: 4 }, state: { favours: { brass: 2 } } }],
      })
      render(<Others rows={rowsOf(game('player'), l)} fight={l.fight} onOpen={() => {}} />)
      expect(names()).toEqual(['Bryn'])
      expect(row('Bryn')).toHaveTextContent('Favours 2 / 4Brass: 2')
      expect(list()).not.toHaveTextContent(/Hand|Sleeve|draw/)
      expect(rowsOf(game('gm'), { ...l, canSetTable: true }).at(-1)).toMatchObject({ own: true, tokens: { label: 'Trouble', total: 3 } })
    } finally {
      undoTokens()
      undoLive()
    }
  })

  it('has no toggle with neither cards nor tokens', async () => {
    const plain = { ...live(null), gameSet: 'no-such-set' }
    expect(rowsOf(game('player'), plain)).toEqual([])
    // Cards alone make a row, with no tokens in it.
    const cards = rowsOf(game('player'), { ...plain, fight: fightOf([BRYN, WOLVES]) })
    expect(cards.map(r => [r.name, r.tokens])).toEqual([['Bryn', undefined], ['Wolf 1, Wolf 2', undefined]])
  })
})
