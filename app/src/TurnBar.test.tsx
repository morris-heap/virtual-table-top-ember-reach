// The turn bar (VTTER-262): the turns to come as cards, what pointing at one says and lights, and what a token picked on the map
// marks. Emberreach's fight is a real one from the table engine; the other game is made up, and its turns aren't cards.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import fights from '../../data/gamesets/fights.json'
import pocketwarden from '../../data/adventures/pocketwarden.json'
import pregens from '../../data/pregens.json'
import { parseSheet } from '../../api/src/sheet.ts'
import { sheetMaxima } from '../../api/src/sheet-maxima.ts'
import type { FightView, LiveView } from './api/types.ts'
import { faceOf } from './engine/cardFace.ts'
import { applyFight, buildFight, type Fight, fightView, loadFightRules } from './engine/gameset/fight.ts'
import { FightBar } from './FightTracker.tsx'
import TurnBar from './TurnBar.tsx'

const rules = loadFightRules(fights.gameSets.emberreach)
const GM = { id: 'gm', gm: true }
const ANA = { id: 'ana', gm: false }
const rng = () => 0.6

function emberreach(cards?: Record<string, string[]>): Fight {
  const s = parseSheet(pregens.heroes.find(h => h.name === 'Bram Ashguard')) as unknown as Record<string, unknown>
  const maxima = sheetMaxima(s)
  const block = pocketwarden.enemies.find(e => e.id === 'grubbin') as unknown as Record<string, unknown>
  const fight = buildFight(rules, {
    characters: [{ id: 'bram', name: 'Bram Ashguard', owner: 'ana', sheet: s, maxima, live: { grit: maxima.grit ?? 0, ember: maxima.ember ?? 0 } }],
    foes: [{ id: 'grubbin', name: 'Grubbin', count: 4, block }],
    table: { live: {}, bag: { white: 10, red: 5, blue: 2 }, pot: { white: 1, red: 0, blue: 0 }, apartHeld: 0, apartPot: 0 },
    setup: {},
  }, rng)
  if (cards) for (const h of Object.values(fight.state.cards!.hands)) Object.assign(h, { drawn: true, cards: cards[h.side] })
  return fight
}
const [us, them] = rules.def.sides
const CARDS = { [us]: ['9:spades', '3:clubs'], [them]: ['7:hearts', '5:hearts'] }
const TOKENS = { bram: 'c:bram', 'grubbin-1': 'e:a', 'grubbin-2': 'e:b' }
const piece = (id: string, name: string, kind: 'character' | 'entity') => ({ id, name, kind, at: 1, mine: false, canMove: false, flags: [], links: {}, ...(kind === 'entity' ? { tone: 'hostile' } : {}) })
const live = {
  characters: [{ characterId: 'bram', canEdit: false, max: {}, state: {} }],
  pieces: [piece('c:bram', 'Bram Ashguard', 'character'), piece('e:a', 'Grubbin 3', 'entity'), piece('e:b', 'Grubbin 2', 'entity')],
} as unknown as Pick<LiveView, 'characters' | 'pieces'>

afterEach(cleanup)
const turns = () => within(screen.getByRole('list', { name: 'Turns left this round' })).getAllByRole('button').map(b => b.getAttribute('aria-label'))
const said = (card: string) => faceOf(rules.def.labels, card).name

describe('with cards', () => {
  const player = (fight = emberreach(CARDS), tokens = TOKENS): FightView => ({ ...fightView(rules, fight, ANA), tokens })

  it('ends with whoever joins next round, for everyone (VTTER-353)', () => {
    const view = player()
    render(<TurnBar view={{ ...view, order: { ...view.order, joining: ['grubbin-2'] } }} live={live} />)
    expect(turns().at(-1)).toBe('Grubbin 2: joins next round')
  })

  it('has a card for each turn left, in order, a foe\'s as open as yours (VTTER-360), each saying whose it is and how far off', () => {
    render(<TurnBar view={player()} live={live} />)
    const pack = 'Grubbin 1, Grubbin 2, Grubbin 3, Grubbin 4'
    expect(turns()).toEqual([
      `Bram Ashguard: next, ${said('9:spades')}`, `${pack}: 2 turns away, ${said('7:hearts')}`,
      `${pack}: 3 turns away, ${said('5:hearts')}, bonus action only`, `Bram Ashguard: 4 turns away, ${said('3:clubs')}`,
    ])
    // A big group shows a few of its tokens and a number for the rest.
    expect(screen.getAllByText('+1')).toHaveLength(2)
    // The same initials as on the map, where the token has another number.
    expect(screen.getAllByText('G3').length).toBeGreaterThan(0)
  })

  it('marks the turn under way in words, and tells a screen reader when it changes', () => {
    let fight = emberreach(CARDS)
    const { rerender } = render(<FightBar view={player(fight)} live={live} />)
    expect(screen.getAllByRole('status')[0]).toHaveTextContent('')
    fight = applyFight(rules, fight, { do: 'play', hand: 'bram', card: '9:spades' }, ANA, rng)
    fight = applyFight(rules, fight, { do: 'begin', entity: 'bram' }, ANA, rng)
    rerender(<FightBar view={player(fight)} live={live} />)
    expect(screen.getAllByRole('status')[0]).toHaveTextContent("Bram Ashguard's turn")
    expect(turns()[0]).toBe(`Bram Ashguard: now, ${said('9:spades')}`)
    expect(turns()[1]).toMatch(/: next, /)
    expect(screen.getByText('Now').closest('li')).toHaveAttribute('aria-current', 'true')
  })

  it('lights everyone still to act on a card, by mouse, by keyboard and by tap, and stops', () => {
    const onLight = vi.fn()
    render(<TurnBar view={player()} live={live} onLight={onLight} />)
    const pack = screen.getAllByRole('button', { name: /^Grubbin 1/ })[0]!
    fireEvent.pointerEnter(pack, { pointerType: 'mouse' })
    expect(onLight).toHaveBeenLastCalledWith(['e:a', 'e:b'])
    fireEvent.pointerLeave(pack)
    expect(onLight).toHaveBeenLastCalledWith([])
    fireEvent.focus(pack)
    expect(onLight).toHaveBeenLastCalledWith(['e:a', 'e:b'])
    fireEvent.blur(pack)
    fireEvent.click(pack)
    fireEvent.pointerLeave(pack)
    expect(onLight).toHaveBeenLastCalledWith(['e:a', 'e:b'])
    fireEvent.keyDown(pack, { key: 'Escape' })
    expect(onLight).toHaveBeenLastCalledWith([])
  })

  it('opens on a tap with the way to each one\'s row', () => {
    const onRow = vi.fn()
    render(<TurnBar view={player()} live={live} onRow={onRow} />)
    fireEvent.click(screen.getAllByRole('button', { name: /^Grubbin 1/ })[0]!)
    expect(screen.getByText('Grubbin 1 is Grubbin 3 on the map')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Grubbin 2 in the Table panel' }))
    expect(onRow).toHaveBeenCalledWith('grubbin-2')
    expect(screen.queryByRole('button', { name: /in the Table panel/ })).toBeNull()
  })

  it('marks every card of a token picked on the map', () => {
    render(<TurnBar view={player()} live={live} picked="e:b" />)
    expect(turns().map(t => t!.endsWith('picked on the map'))).toEqual([false, true, true, false])
  })

  it('works the same with no map up, lighting nothing', () => {
    const onLight = vi.fn()
    render(<TurnBar view={fightView(rules, emberreach(CARDS), ANA)} live={{ characters: live.characters }} onLight={onLight} />)
    fireEvent.focus(screen.getAllByRole('button', { name: /^Grubbin 1/ })[0]!)
    expect(turns()).toHaveLength(4)
    for (const [tokens] of onLight.mock.calls) expect(tokens).toEqual([])
  })

  it('shows who has still to draw between rounds', () => {
    render(<TurnBar view={player(applyFight(rules, emberreach(), { do: 'draw', hand: 'bram' }, GM, rng))} live={live} />)
    const list = within(screen.getByRole('list', { name: 'Still to draw' }))
    expect(list.getAllByRole('button').map(b => b.getAttribute('aria-label'))).toEqual(['Grubbin 1, Grubbin 2, Grubbin 3, Grubbin 4: still to draw'])
  })

  it('shows a combo as two cards with both who play it', () => {
    const view = player()
    view.order = { toDraw: [], turns: [{ who: ['bram', 'grubbin-1'], due: ['bram', 'grubbin-1'], playing: true, cards: ['K:spades', 'K:hearts'] }] }
    const { container } = render(<TurnBar view={view} live={live} />)
    expect(turns()).toEqual([`Bram Ashguard, Grubbin 1: now, combo of ${said('K:spades')} and ${said('K:hearts')}`])
    expect(container.querySelectorAll('.turn .card')).toHaveLength(2)
  })
})

describe('a game whose turns aren\'t cards', () => {
  const entity = (id: string, name: string, side: string) => ({ id, name, side, inPlay: true, mine: false, active: false, conditions: [], values: [] })
  const view = {
    ...fightView(rules, emberreach(), ANA), sides: ['crew', 'drones'], labels: { suits: {}, joker: '', draw: '', extraTurn: '', won: {} },
    entities: [entity('ash', 'Ash', 'crew'), entity('bo', 'Bo', 'crew'), entity('d1', 'Drone', 'drones')],
    order: { toDraw: [], turns: [{ who: ['d1'], due: ['d1'], playing: true }, { who: ['ash', 'bo'], due: ['ash', 'bo'], oneOf: true }] },
    tokens: { d1: 'e:d1' },
  } as unknown as FightView

  it('gets the same bar with names and no card faces, and lights its tokens', () => {
    const onLight = vi.fn()
    const { container } = render(<TurnBar view={view} live={{ characters: [] }} onLight={onLight} />)
    expect(turns()).toEqual(['Drone: now', 'One of Ash, Bo: next'])
    expect(container.querySelector('.card')).toBeNull()
    expect(screen.getByText('Drone')).toBeInTheDocument()
    fireEvent.focus(screen.getByRole('button', { name: 'Drone: now' }))
    expect(onLight).toHaveBeenLastCalledWith(['e:d1'])
  })
})
