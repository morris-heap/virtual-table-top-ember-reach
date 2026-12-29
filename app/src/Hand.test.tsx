// The hand, the sleeve and the token stacks (VTTER-263): what each card offers and sends, for Emberreach's deck in a fight
// the engine runs, and for a made-up deck. TableScreen.test.tsx has a GameSet with neither, and the peeking hand.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import fights from '../../data/gamesets/fights.json'
import pocketwarden from '../../data/adventures/pocketwarden.json'
import pregens from '../../data/pregens.json'
import { parseSheet } from '../../api/src/sheet.ts'
import { sheetMaxima } from '../../api/src/sheet-maxima.ts'
import { tokensDefinition } from '../../api/src/tokens.ts'
import type { FightBody, FightView, Game, LiveView } from './api/types.ts'
import { faceOf } from './engine/cardFace.ts'
import { applyFight, buildFight, type Fight, fightView, loadFightRules, type Viewer } from './engine/gameset/fight.ts'
import Hand, { HandPeek } from './Hand.tsx'
import { TokenPeek, TokenStacks } from './TokenStacks.tsx'
import type { LiveTable as Live } from './useLiveTable.ts'

const rules = loadFightRules(fights.gameSets.emberreach)
const GM: Viewer = { id: 'gm', gm: true }
const ANA: Viewer = { id: 'ana', gm: false }
const said = (card: string) => faceOf(rules.def.labels, card).name

function seeded(seed: number) {
  let s = seed
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32)
}

/** Two characters and two foes, every hand drawn, then the hands set as the test needs. */
function dealt(hands: Record<string, { cards: string[]; sleeved?: string[] }>): Fight {
  const character = (id: string, name: string, owner: string) => {
    const sheet = parseSheet(pregens.heroes.find(h => h.name === name)) as unknown as Record<string, unknown>
    const maxima = sheetMaxima(sheet)
    return { id, name, owner, sheet, maxima, live: { grit: maxima.grit ?? 0, ember: maxima.ember ?? 0 } }
  }
  const block = pocketwarden.enemies.find(e => e.id === 'grubbin') as unknown as Record<string, unknown>
  let fight = buildFight(rules, {
    characters: [character('bram', 'Bram Ashguard', 'ana'), character('tally', 'Tally Brasswick', 'ben')],
    foes: [{ id: 'grubbin', name: 'Grubbin', count: 2, block }],
    table: { live: { dread: { white: 1, red: 0, blue: 0 } }, bag: { white: 10, red: 5, blue: 2 }, pot: { white: 1, red: 0, blue: 0 }, apartHeld: 0, apartPot: 0 },
    setup: { gmStyle: 'storyteller' },
  }, seeded(3))
  for (const hand of Object.keys(fight.state.cards!.hands)) fight = applyFight(rules, fight, { do: 'draw', hand }, GM, seeded(5))
  fight = structuredClone(fight)
  for (const hand of Object.values(fight.state.cards!.hands)) {
    const set = hands[hand.key] ?? (hand.side === rules.def.sides[1] ? hands.foes : undefined)
    Object.assign(hand, { cards: set?.cards ?? [], sleeved: set?.sleeved ?? [] })
  }
  return fight
}

const table = (change = vi.fn(async () => true), live: LiveView | null = null): Live =>
  ({ live, error: null, connected: true, busy: false, logTick: 0, change, end: vi.fn(async () => null), step: vi.fn(async () => true) })
const card = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) })
const menu = (name: string) => screen.getByRole('group', { name })

function show(view: FightView, own?: string) {
  const change = vi.fn<(change: { fight: FightBody }) => Promise<boolean>>(async () => true)
  render(<Hand view={view} table={table(change as never)} own={own} />)
  return { sent: () => change.mock.calls.map(c => c[0].fight) }
}

afterEach(cleanup)

describe('your hand, with Emberreach\'s deck', () => {
  it('names every card, marks the one that can be played, and plays it', () => {
    const { sent } = show(fightView(rules, dealt({ bram: { cards: ['A:spades', '7:hearts'] }, tally: { cards: ['3:clubs'] }, foes: { cards: ['2:clubs'] } }), ANA))
    expect(screen.getByRole('button', { name: 'Ace of Spades, ready to play' })).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Play' })).toBeNull()
    fireEvent.click(card(said('7:hearts')))
    expect(within(menu(said('7:hearts'))).queryByRole('button', { name: 'Play' })).toBeNull()
    fireEvent.click(card(said('A:spades')))
    fireEvent.click(within(menu(said('A:spades'))).getByRole('button', { name: 'Play' }))
    expect(sent()).toEqual([{ do: 'play', hand: 'bram', card: 'A:spades' }])
    expect(screen.queryByRole('group', { name: said('A:spades') })).toBeNull()
  })

  it('passes a card to a teammate, and puts one up an empty sleeve', () => {
    const { sent } = show(fightView(rules, dealt({ bram: { cards: ['9:spades'] }, tally: { cards: ['3:clubs'] }, foes: { cards: ['2:clubs'] } }), ANA))
    expect(within(menu('Your sleeve')).getByText('Empty')).toBeInTheDocument()
    fireEvent.click(card(said('9:spades')))
    fireEvent.click(screen.getByRole('button', { name: 'Pass to Tally Brasswick' }))
    fireEvent.click(card(said('9:spades')))
    fireEvent.click(screen.getByRole('button', { name: 'Put it up your sleeve' }))
    expect(sent()).toEqual([{ do: 'pass', hand: 'bram', card: '9:spades', to: 'tally' }, { do: 'hold', hand: 'bram', card: '9:spades' }])
  })

  it('says what a full sleeve gives up', () => {
    const { sent } = show(fightView(rules, dealt({ bram: { cards: ['9:spades'], sleeved: ['4:clubs'] }, foes: { cards: ['2:clubs'] } }), ANA))
    fireEvent.click(card(said('9:spades')))
    fireEvent.click(screen.getByRole('button', { name: /Put it up your sleeve and discard 4/ }))
    expect(sent()).toEqual([{ do: 'hold', hand: 'bram', card: '9:spades', replace: '4:clubs' }])
  })

  it('plays a combo from either card of it', () => {
    const view = fightView(rules, dealt({ bram: { cards: ['K:spades'] }, tally: { cards: ['K:hearts'] }, foes: { cards: ['2:clubs'] } }), ANA)
    expect(view.can.combos).not.toHaveLength(0)
    const { sent } = show(view)
    fireEvent.click(card(said('K:spades')))
    fireEvent.click(screen.getByRole('button', { name: `Combo: ${view.can.combos[0]!.text}` }))
    expect(sent()).toEqual([{ do: 'combo', cards: view.can.combos[0]!.cards }])
  })

  it('keeps the sleeve face down until you peek, and offers an interrupt without peeking', () => {
    let fight = dealt({ bram: { cards: [], sleeved: ['K:spades'] }, foes: { cards: ['9:clubs'] } })
    const foes = Object.values(fight.state.cards!.hands).find(h => h.side === rules.def.sides[1])!.key
    expect(show(fightView(rules, dealt({ bram: { cards: [], sleeved: ['2:clubs'] }, foes: { cards: ['9:clubs'] } }), ANA)).sent()).toEqual([])
    expect(screen.queryByRole('button', { name: 'Play now' })).toBeNull()
    cleanup()
    fight = applyFight(rules, fight, { do: 'play', hand: foes, card: '9:clubs' }, GM, seeded(1))
    const { sent } = show(fightView(rules, fight, ANA))
    expect(screen.queryByText(said('K:spades'))).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Peek at the card up your sleeve' }))
    expect(menu(said('K:spades'))).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: 'Turn it back over' }))
    fireEvent.click(screen.getByRole('button', { name: 'Play now' }))
    expect(sent()).toEqual([{ do: 'play', hand: 'bram', card: 'K:spades' }])
  })

  it('moves the focus into what a card can do, and back to the card on Escape; pointing elsewhere closes it', () => {
    show(fightView(rules, dealt({ bram: { cards: ['9:spades', '8:hearts'] }, foes: { cards: ['2:clubs'] } }), ANA))
    fireEvent.click(card(said('9:spades')))
    expect(menu(said('9:spades'))).toHaveFocus()
    expect(card(said('9:spades'))).toHaveAttribute('aria-expanded', 'true')
    fireEvent.keyDown(menu(said('9:spades')), { key: 'Escape' })
    expect(card(said('9:spades'))).toHaveFocus()
    expect(card(said('9:spades'))).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(card(said('8:hearts')))
    fireEvent.pointerDown(document.body)
    expect(screen.queryByRole('group', { name: said('8:hearts') })).toBeNull()
  })

  it('gives the GM the foes\' hands, and a way to switch', () => {
    show(fightView(rules, dealt({ bram: { cards: ['9:spades'] }, foes: { cards: ['Q:clubs'] } }), GM))
    expect(card(said('Q:clubs'))).toBeVisible()
    fireEvent.change(screen.getByRole('combobox', { name: 'Whose cards' }), { target: { value: 'bram' } })
    expect(card(said('9:spades'))).toBeVisible()
    expect(screen.queryByRole('button', { name: new RegExp(`^${said('Q:clubs')}`) })).toBeNull()
  })
})

const CAN: FightView['can'] = { draw: [], play: [], combos: [], begin: [], bonus: [], endTurn: false, finish: false, extra: [], endRound: false, actions: [], pass: [], hold: [], joker: [] }
/** A deck of another game: its own suits and ranks, no sleeves, no jokers held. */
const other = (hand: Partial<FightView['hands'][number]>, can: Partial<FightView['can']> = {}): FightView => ({
  round: 1, over: null, sides: ['crew', 'drones'], entities: [], playing: [], active: null, order: { turns: [], toDraw: [] }, waiting: null, game: [], byHand: [], conditions: [], correct: [], attacks: [], log: [], rolls: [],
  hands: [{ key: 'c1', side: 'crew', names: 'Ash', mine: true, drawn: true, cards: [], sleeved: [], jokers: 0, ...hand }],
  can: { ...CAN, ...can }, sleeves: 0,
  labels: {
    suits: { cog: '⚙' }, joker: 'Wild', draw: 'Deal me in', extraTurn: '', won: {},
    cards: { name: '{rank} in {suit}', ranks: { Captain: 'The Captain' }, suits: { cog: { name: 'Cogs', ink: '#224466' } } },
  },
})

describe('a made-up GameSet\'s deck', () => {
  it('draws its cards with its own words, and has no sleeve', () => {
    const { sent } = show(other({ cards: ['Captain:cog', '11:cog', 'joker:1'] }, { play: [{ hand: 'c1', card: 'Captain:cog', sleeved: false }] }))
    for (const name of ['The Captain in Cogs, ready to play', '11 in Cogs', 'Wild']) expect(screen.getByRole('button', { name })).toBeVisible()
    expect(screen.queryByRole('group', { name: 'Your sleeve' })).toBeNull()
    fireEvent.click(card('Wild'))
    expect(menu('Wild')).toHaveTextContent('Nothing to do with it right now.')
    fireEvent.click(card('The Captain in Cogs'))
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    expect(sent()).toEqual([{ do: 'play', hand: 'c1', card: 'Captain:cog' }])
  })

  it('draws a hand with its own word for it', () => {
    const { sent } = show(other({ drawn: false }, { draw: ['c1'] }))
    fireEvent.click(screen.getByRole('button', { name: 'Deal me in' }))
    expect(sent()).toEqual([{ do: 'draw', hand: 'c1' }])
  })

  it('says so when its player throws the dice for it (VTTER-360)', () => {
    const change = vi.fn(async () => true)
    const table = { live: null, error: null, connected: true, busy: false, logTick: 0, change, end: vi.fn(), step: vi.fn() } as unknown as Parameters<typeof Hand>[0]['table']
    render(<Hand view={other({ drawn: false }, { draw: ['c1'] })} table={table} byHand />)
    fireEvent.click(screen.getByRole('button', { name: 'Deal me in' }))
    expect(change).toHaveBeenCalledWith({ fight: { do: 'draw', hand: 'c1', byHand: true } })
  })

  it('peeks with the tops of the cards', () => {
    render(<HandPeek view={other({ cards: ['3:cog'], sleeved: ['5:cog'] }, { play: [{ hand: 'c1', card: '5:cog', sleeved: true }] })} />)
    expect(screen.getByText('Cards: 3⚙')).toBeInTheDocument()
    expect(screen.getByText('Play now')).toBeVisible()
    expect(screen.queryByText(/5/)).toBeNull()
  })
})

describe('your token stacks', () => {
  const { prop, gain } = tokensDefinition()!
  const [first, second] = prop.colours
  const game = { gameSet: undefined, members: [{ mine: true, character: { id: 'c1', name: 'Ash' } }] } as unknown as Game
  const live = (canEdit = true) => ({
    rev: 1, table: {}, canSetTable: false, stage: { map: false, rev: 0 }, lastChange: null, tokens: { bag: {}, lost: {}, apart: 0 },
    characters: [{ characterId: 'c1', canEdit, max: { [prop.id]: 6 }, state: { [prop.id]: { [first!.id]: 2, [second!.id]: 1 } } }],
  }) as unknown as LiveView

  it('shows a stack for each colour with its count, and the most you may hold', () => {
    render(<TokenStacks game={game} table={table(undefined, live())} />)
    expect(screen.getByRole('button', { name: `${first!.label}: 2` })).toBeVisible()
    expect(screen.getByRole('button', { name: `${second!.label}: 1` })).toBeVisible()
    expect(screen.getByText('3 / 6')).toBeVisible()
    cleanup()
    render(<TokenPeek game={game} table={table(undefined, live())} />)
    expect(screen.getByText(`${prop.label}: 3`)).toBeInTheDocument()
  })

  // What can't be done, by the API's word: everything else can.
  const NOTHING_ELSE = 'Not in this test'
  const only = (...can: string[]): Record<string, string> => {
    const def = tokensDefinition()!
    const keys = [
      ...def.spend.items.map(i => `spend:${i.id}`), ...def.menu.items.map(i => `menu:${i.id}`), 'allIn', 'crewAllIn',
      ...Object.entries(def.bet.colours).flatMap(([c, r]) => [`bet:${c}`, ...(r.also ?? []).map((_, i) => `bet:${c}:${i}`)]),
    ]
    return Object.fromEntries(keys.filter(k => !can.includes(k)).map(k => [k, NOTHING_ELSE]))
  }
  const told = (why: Record<string, string>, more: Record<string, unknown> = {}) => {
    const l = live() as unknown as { tokens: object; characters: object[] }
    return { ...l, ...more, tokens: { ...l.tokens, menu: { characterId: 'c1', why } }, characters: [{ ...l.characters[0], gmSets: [prop.id] }] } as unknown as LiveView
  }
  const def = tokensDefinition()!
  const spendOf = (c: string) => def.spend.items.filter(i => i.colour === c)
  const spendOnly = prop.colours.find(c => !def.bet.colours[c.id] || def.bet.colours[c.id]!.spendOnly)!
  const open = (label: string) => fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${label}: `) }))

  it('lists what one colour does, to spend or to gamble, says why not, and does what is chosen (VTTER-374)', () => {
    const change = vi.fn(async () => true)
    const free = spendOf(first!.id).find(i => i.action)!
    render(<TokenStacks game={game} table={table(change, told(only(`spend:${free.id}`)))} />)
    open(first!.label)
    const pop = screen.getByRole('group', { name: `${first!.label} ${prop.label.toLowerCase()}` })
    const spends = within(within(pop).getByRole('group', { name: def.spend.heading })).getAllByRole('button')
    expect(spends).toHaveLength(spendOf(first!.id).length)
    expect(spends[0]).toHaveTextContent(free.effect)
    expect(spends[0]).toBeEnabled()
    for (const no of spends.slice(1)) { expect(no).toBeDisabled(); expect(no).toHaveTextContent(NOTHING_ELSE) }
    expect(within(within(pop).getByRole('group', { name: def.bet.heading })).getAllByRole('button')[0]).toHaveTextContent(def.bet.label)
    // Nothing to give yourself one with.
    expect(within(pop).queryByRole('button', { name: /^(Raise|Lower)/ })).toBeNull()
    for (const g of gain) expect(screen.queryByRole('button', { name: g.label })).toBeNull()
    fireEvent.click(spends[0]!)
    expect(change).toHaveBeenCalledWith({ tokens: { action: 'use', characterId: 'c1', from: 'spend', id: free.id } })
    expect(screen.queryByRole('group', { name: def.spend.heading })).toBeNull()
  })

  it('has nothing to gamble a spend-only colour on', () => {
    render(<TokenStacks game={game} table={table(undefined, told(only()))} />)
    open(spendOnly.label)
    expect(screen.getByRole('group', { name: def.spend.heading })).toBeVisible()
    expect(screen.queryByRole('group', { name: def.bet.heading })).toBeNull()
    expect(screen.getByText(def.bet.none!)).toBeVisible()
  })

  it('aims the fight\'s own action in a fight, and leaves the result to the dice', () => {
    const change = vi.fn(async () => true)
    const choose = vi.fn()
    const own = { entity: 'c1', action: def.allIn.action!, label: def.allIn.label, targets: ['w'], many: false, anyTime: false }
    const fight = { can: { actions: [own] }, turn: null } as unknown as FightView
    const show = (why: Record<string, string>) => render(<TokenStacks game={game} table={table(change, told(why))} fight={fight} aiming={{ choose } as never} />)
    show(only('allIn'))
    fireEvent.click(screen.getByRole('button', { name: def.allIn.label }))
    const pop = screen.getByRole('group', { name: def.allIn.label })
    // The one for everybody is there only while it can be done.
    expect(within(pop).getAllByRole('button').map(b => b.textContent)).toEqual(['×', expect.stringContaining(def.allIn.label)])
    for (const word of [...Object.values(def.bet.results), ...Object.values(def.allIn.results)]) expect(within(pop).queryByRole('button', { name: word })).toBeNull()
    fireEvent.click(within(pop).getAllByRole('button')[1]!)
    expect(choose).toHaveBeenCalledWith(own, undefined)
    expect(change).not.toHaveBeenCalled()
    cleanup()
    show(only('allIn', 'crewAllIn'))
    fireEvent.click(screen.getByRole('button', { name: def.allIn.label }))
    expect(screen.getByRole('button', { name: new RegExp(`^${def.crewAllIn!.label}`) })).toBeEnabled()
  })

  it('gives the GM\'s own character a count to set', () => {
    const change = vi.fn(async () => true)
    const l = told(only())
    delete (l.characters[0] as { gmSets?: unknown }).gmSets
    render(<TokenStacks game={game} table={table(change, l)} />)
    open(second!.label)
    fireEvent.click(screen.getByRole('button', { name: `Raise Ash ${prop.label} ${second!.id}` }))
    expect(change).toHaveBeenLastCalledWith({ character: { id: 'c1', set: { [prop.id]: { [first!.id]: 2, [second!.id]: 2 } } } })
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.getByRole('button', { name: `${second!.label}: 1` })).toHaveAttribute('aria-expanded', 'false')
  })

  it('only shows them to someone who can\'t change them', () => {
    render(<TokenStacks game={game} table={table(undefined, live(false))} />)
    expect(screen.getByRole('button', { name: `${first!.label}: 2` })).toBeDisabled()
  })
})
