// The fight tracker on a Game page (VTTER-36): what a player and the GM are offered, and what each click sends. The views
// are real ones, built by the table engine from Emberreach's fight rules, as the API builds them.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import fights from '../../data/gamesets/fights.json'
import pocketwarden from '../../data/adventures/pocketwarden.json'
import pregens from '../../data/pregens.json'
import { parseSheet } from '../../api/src/sheet.ts'
import { sheetMaxima } from '../../api/src/sheet-maxima.ts'
import type { FightView, LiveView, Game } from './api/types.ts'
import { applyFight, buildFight, type Fight, fightView, loadFightRules, type Viewer } from './engine/gameset/fight.ts'
import { FightBar, FightControls, FightMoves } from './FightTracker.tsx'
import Hand from './Hand.tsx'
import TablePanel from './TablePanel.tsx'
import type { LiveTable as Live } from './useLiveTable.ts'

const rules = loadFightRules(fights.gameSets.emberreach)
const GM: Viewer = { id: 'gm', gm: true }
const ANA: Viewer = { id: 'ana', gm: false }

function seeded(seed: number) {
  let s = seed
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32)
}

function newFight(gmStyle = 'storyteller'): Fight {
  const s = parseSheet(pregens.heroes.find(h => h.name === 'Bram Ashguard')) as unknown as Record<string, unknown>
  const maxima = sheetMaxima(s)
  const block = pocketwarden.enemies.find(e => e.id === 'grubbin') as unknown as Record<string, unknown>
  return buildFight(rules, {
    characters: [{ id: 'bram', name: 'Bram Ashguard', owner: 'ana', sheet: s, maxima, live: { grit: maxima.grit ?? 0, ember: maxima.ember ?? 0 } }],
    foes: [{ id: 'grubbin', name: 'Grubbin', count: 2, block }],
    table: { live: { dread: { white: 1, red: 0, blue: 0 } }, bag: { white: 10, red: 5, blue: 2 }, pot: { white: 1, red: 0, blue: 0 }, apartHeld: 0, apartPot: 0 },
    setup: { gmStyle },
  }, seeded(3))
}

const live = (patch: Partial<LiveView>): LiveView => ({
  rev: 1, gameSet: 'emberreach', table: { dread: { white: 1, red: 0, blue: 0 } }, canSetTable: false, stage: { map: false, rev: 0 }, characters: [], lastChange: null, ...patch,
})
const table = (view: LiveView, change = vi.fn(async () => true)): Live => ({ live: view, error: null, connected: true, busy: false, logTick: 0, change, end: vi.fn(async () => null), step: vi.fn(async () => true) })

afterEach(cleanup)

/** Every part of the fight, as the table screen places them (TableScreen.test.tsx checks where). */
const Whole = (p: { table: Live; isGm: boolean }) => {
  const view = p.table.live?.fight
  return <>{view && <FightBar view={view} live={p.table.live!} />}{view && <Hand view={view} table={p.table} />}{view && <FightMoves view={view} table={p.table} />}<TablePanel game={{ gameSet: 'emberreach', role: p.isGm ? 'gm' : 'player', members: [] } as unknown as Game} table={p.table} onOpen={() => {}} />{p.isGm && <FightControls table={p.table} />}</>
}

describe('dice thrown by hand (VTTER-301)', () => {
  const view = fightView(rules, newFight(), GM)

  it('asks for them only on what makes a roll, and only when it is on', () => {
    const open = { ...view, waiting: { kind: 'roll' as const, label: 'Dodge', text: 'Dodge it', cancel: false } }
    for (const byHand of [false, true]) {
      const change = vi.fn(async () => true)
      render(<FightMoves view={open} table={table(live({ fight: open }), change)} byHand={byHand} />)
      fireEvent.click(screen.getByRole('button', { name: 'Dodge' }))
      expect(change).toHaveBeenCalledWith({ fight: { do: 'roll', ...(byHand ? { byHand } : {}) } })
      cleanup()
    }
  })

  it('lets the GM roll for someone who is away, and nobody else', () => {
    const waits = (roll?: true) => ({ ...view, can: { ...view.can, begin: [] }, waiting: { kind: 'other' as const, text: 'Waiting for Bram to roll', cancel: false, ...(roll ? { roll } : {}) } })
    const change = vi.fn(async () => true)
    render(<FightMoves view={waits(true)} table={table(live({}), change)} byHand />)
    fireEvent.click(screen.getByRole('button', { name: 'Roll for them' }))
    expect(change).toHaveBeenCalledWith({ fight: { do: 'throw' } })
    cleanup()
    render(<FightMoves view={waits()} table={table(live({}), change)} />)
    expect(screen.queryByRole('button', { name: 'Roll for them' })).toBeNull()
  })
})

describe('what a Spark asks for in a fight (VTTER-359)', () => {
  const base = fightView(rules, newFight(), GM)
  const show = (waiting: FightView['waiting'], actions: FightView['can']['actions'] = []) => {
    const change = vi.fn(async () => true)
    const view = { ...base, waiting, can: { ...base.can, begin: [], actions } }
    render(<FightMoves view={view} table={table(live({ fight: view }), change)} />)
    return change
  }

  it('says to tap where someone goes, and can leave them there', () => {
    const change = show({ kind: 'place', entity: 'Grubbin 1', who: 'grubbin-1', hexes: [3], cancel: false })
    expect(screen.getByRole('status')).toHaveTextContent('Tap where Grubbin 1 goes on the map.')
    fireEvent.click(screen.getByRole('button', { name: 'Leave Grubbin 1 there' }))
    expect(change).toHaveBeenCalledWith({ fight: { do: 'answer', value: 'stay' } })
    cleanup()
    show({ kind: 'place', entity: 'Grubbin 1', who: 'grubbin-1', hexes: [], cancel: false })
    expect(screen.getByRole('status')).toHaveTextContent('There is nowhere for Grubbin 1 to go.')
  })

  const shield = { entity: 'bram', action: 'swallow', label: 'Swallow', cost: 'Reaction, 1 Ember', targets: ['ben'], many: false, anyTime: true }
  it.each([
    ['your own roll', { kind: 'roll' as const, label: 'Dodge', text: 'Dodge it', cancel: false }], ['another\'s roll', { kind: 'other' as const, text: 'Waiting for Ben', cancel: false }],
  ])('offers what can be done before %s, aimed at the one attacked', (_whose, waiting) => {
    const change = show(waiting, [shield])
    fireEvent.click(within(screen.getByRole('group', { name: 'Before the roll' })).getByRole('button', { name: /Swallow/ }))
    expect(change).toHaveBeenCalledWith({ fight: { do: 'act', entity: 'bram', action: 'swallow', target: 'ben' } })
  })

  it('shows nothing of another\'s roll with nothing to do before it', () => {
    show({ kind: 'other', text: 'Waiting for Ben', cancel: false })
    expect(screen.queryByRole('status')).toBeNull()
  })
})

describe('undoing the last action (VTTER-337)', () => {
  const undo = (patch: Partial<LiveView>, change = vi.fn(async () => true)) => {
    render(<FightControls table={table(live(patch), change)} />)
    return change
  }

  it('names what it takes back, and sends the number it was shown with', () => {
    const change = undo({ fight: fightView(rules, newFight(), GM), undo: { n: 12, label: 'Bram Ashguard: Attack → Grubbin 1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Undo: Bram Ashguard: Attack → Grubbin 1' }))
    expect(change).toHaveBeenCalledWith({ undo: { n: 12 } })
  })

  it('says when nothing is left, stays once the fight has ended, and isn\'t there without one', () => {
    undo({ fight: fightView(rules, newFight(), GM), undo: null })
    expect(screen.getByRole('button', { name: 'Nothing left to undo' })).toBeDisabled()
    cleanup()
    undo({ fight: null, undo: { n: 3, label: 'The fight ends' } })
    expect(screen.getByRole('button', { name: 'Undo: The fight ends' })).toBeEnabled()
    cleanup()
    undo({ fight: null })
    expect(screen.queryByRole('button', { name: /undo/i })).toBeNull()
  })
})

describe('FightTracker', () => {
  it('shows nothing for a game with no fights', () => {
    const { container } = render(<Whole table={table(live({}))} isGm={false} />)
    expect(container.querySelector('.fight, .fight-bar, .table-row.active')).toBeNull()
  })

  it('lets the GM start a fight with the scene\'s foes and a setup choice', () => {
    const change = vi.fn(async () => true)
    const setup = {
      setup: [{ game: 'gmStyle', label: 'GM style', options: [{ id: 'storyteller', label: 'Storyteller' }, { id: 'dice', label: 'Dice' }] }],
      foes: [{ id: 'grubbin', name: 'Grubbin' }, { id: 'bloatmice', name: 'Bloatmice' }],
      scene: [{ id: 'grubbin', count: 4 }],
    }
    render(<Whole table={table(live({ fight: null, fightSetup: setup }), change)} isGm />)
    expect((screen.getByLabelText('How many: Grubbin') as HTMLInputElement).value).toBe('4')
    fireEvent.change(screen.getByLabelText('How many: Bloatmice'), { target: { value: '1' } })
    fireEvent.change(screen.getByLabelText('GM style'), { target: { value: 'dice' } })
    fireEvent.click(screen.getByRole('button', { name: 'Start the fight' }))
    expect(change).toHaveBeenCalledWith({ fight: { do: 'start', foes: [{ id: 'grubbin', count: 4 }, { id: 'bloatmice', count: 1 }], setup: { gmStyle: 'dice' } } })
  })

  it('offers the enemies on the map, ticked, and doesn\'t count them again (VTTER-306)', () => {
    const change = vi.fn(async () => true)
    const token = (id: string, name: string, more = {}) => ({ id, entry: 'grubbin', name, shown: true, ...more })
    const setup = {
      setup: [], foes: [{ id: 'grubbin', name: 'Grubbin' }], scene: [{ id: 'grubbin', count: 3 }],
      tokens: [token('e:a', 'Grubbin 1'), token('e:b', 'Grubbin 2', { shown: false }), token('e:c', 'Grubbin 3', { skip: 'out' as const })],
    }
    render(<Whole table={table(live({ fight: null, fightSetup: setup }), change)} isGm />)
    const map = within(screen.getByRole('group', { name: 'On the map' }))
    expect(map.getAllByRole('checkbox').map(b => (b as HTMLInputElement).checked)).toEqual([true, true, false])
    expect(map.getByText('Defeated').closest('li')).toHaveTextContent('Grubbin 3')
    expect(map.getByText('Not shown yet').closest('li')).toHaveTextContent('Grubbin 2')
    expect((screen.getByLabelText('How many: Grubbin') as HTMLInputElement).value).toBe('0')
    fireEvent.click(map.getByRole('checkbox', { name: 'Grubbin 1' }))
    fireEvent.click(screen.getByRole('button', { name: 'Start the fight' }))
    expect(change).toHaveBeenCalledWith({ fight: { do: 'start', foes: [], tokens: ['e:b'], setup: {} } })
    // With nobody left to fight, there is nothing to start.
    fireEvent.click(map.getByRole('checkbox', { name: 'Grubbin 2' }))
    expect(screen.getByRole('button', { name: 'Start the fight' })).toBeDisabled()
  })

  it('offers a player their own draw, and no foe values', () => {
    let fight = newFight()
    const foeHand = Object.values(fight.state.cards!.hands).find(h => h.side === rules.def.sides[1])!.key
    fight = applyFight(rules, fight, { do: 'draw', hand: foeHand }, GM, seeded(4))
    const change = vi.fn(async () => true)
    render(<Whole table={table(live({ fight: fightView(rules, fight, ANA) }), change)} isGm={false} />)
    const grubbin = screen.getByRole('listitem', { name: /Grubbin 1/ })
    expect(grubbin.textContent).not.toMatch(/Grit|Defense/)
    expect(screen.queryByRole('button', { name: 'End the round' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: rules.def.labels.draw }))
    expect(change).toHaveBeenCalledWith({ fight: { do: 'draw', hand: 'bram' } })
  })

  it('asks the target\'s player to roll a foe\'s attack, and only them', () => {
    let fight = newFight()
    for (const hand of Object.keys(fight.state.cards!.hands)) fight = applyFight(rules, fight, { do: 'draw', hand }, GM, seeded(5))
    // Play cards until a Grubbin's turn comes, then have it attack Bram.
    for (let i = 0; i < 20 && !fight.pending; i++) {
      const gm = fightView(rules, fight, GM)
      const attack = gm.can.actions.find(a => a.entity.startsWith('grubbin') && !a.anyTime && a.targets?.includes('bram') && /attack/.test(a.action))
      const step = attack ? { do: 'act' as const, entity: attack.entity, action: attack.action, target: 'bram' }
        : gm.can.play[0] ? { do: 'play' as const, hand: gm.can.play[0].hand, card: gm.can.play[0].card }
          : gm.can.begin[0] ? { do: 'begin' as const, entity: gm.can.begin[0] }
            : gm.active ? { do: 'endTurn' as const } : gm.can.finish ? { do: 'finish' as const } : { do: 'endRound' as const }
      fight = applyFight(rules, fight, step, GM, seeded(6 + i))
    }
    expect(fight.pending?.kind).toBe('roll')
    const change = vi.fn(async () => true)
    render(<Whole table={table(live({ fight: fightView(rules, fight, ANA) }), change)} isGm={false} />)
    fireEvent.click(screen.getByRole('button', { name: rules.def.targetRolls!.label }))
    expect(change).toHaveBeenCalledWith({ fight: { do: 'roll' } })
    cleanup()
    render(<Whole table={table(live({ fight: fightView(rules, fight, GM) }))} isGm />)
    expect(screen.queryByRole('button', { name: rules.def.targetRolls!.label })).toBeNull()
    expect(screen.getByText('Waiting for Bram Ashguard')).toBeTruthy()
  })

  it('aims an action at a target before sending it', () => {
    const view: FightView = {
      ...fightView(rules, newFight(), ANA),
      active: 'bram',
    }
    view.can = { ...view.can, actions: [{ entity: 'bram', action: 'attack', label: 'Attack', targets: ['grubbin-1', 'grubbin-2'], many: false, anyTime: false }] }
    const change = vi.fn(async () => true)
    render(<Whole table={table(live({ fight: view }), change)} isGm={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Attack' }))
    fireEvent.click(within(screen.getByRole('group', { name: 'Aim Attack' })).getByRole('button', { name: 'Grubbin 2' }))
    expect(change).toHaveBeenCalledWith({ fight: { do: 'act', entity: 'bram', action: 'attack', target: 'grubbin-2' } })
  })

  it('shows a player their attacks, and changes weapon with a tap (VTTER-89)', () => {
    const view = fightView(rules, newFight(), ANA)
    const [sword] = view.attacks
    view.attacks = [{ ...sword, warnings: ['Damage: check it.'] }, { ...sword, row: 'bram-2', name: 'Bow', inHand: false, can: true }]
    view.can = { ...view.can, extra: [{ hand: 'bram', text: 'Another turn' }] }
    const change = vi.fn(async () => true)
    render(<Whole table={table(live({ fight: view }), change)} isGm={false} />)
    const group = within(screen.getByRole('group', { name: 'Bram Ashguard\'s attacks' }))
    expect(group.getByRole('button', { name: /Sword · d20 \+ 6 · d8 \+ 4/ }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByText('Damage: check it.')).toBeTruthy()
    fireEvent.click(group.getByRole('button', { name: /Bow/ }))
    expect(change).toHaveBeenCalledWith({ fight: { do: 'act', entity: 'bram', action: sword.action, row: 'bram-2' } })
  })

  it('lets the GM put a foe\'s value right, even once the fight is over, and never a player (VTTER-89)', () => {
    const change = vi.fn(async () => true)
    const view = { ...fightView(rules, newFight(), GM), over: { winner: 'characters', text: 'Won' } }
    render(<Whole table={table(live({ fight: view }), change)} isGm />)
    fireEvent.change(screen.getByLabelText('Correct a value'), { target: { value: 'grubbin-2 grit' } })
    fireEvent.change(screen.getByLabelText(/^Grit now/), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Set Grit' }))
    expect(change).toHaveBeenCalledWith({ fight: { do: 'correct', entity: 'grubbin-2', property: 'grit', value: 2 } })
    cleanup()
    render(<Whole table={table(live({ fight: fightView(rules, newFight(), ANA) }))} isGm={false} />)
    expect(screen.queryByLabelText('Correct a value')).toBeNull()
  })
})

describe('a foe taken out of the fight (VTTER-353)', () => {
  const joining = { when: 'next-round' as const, foes: [], who: [] }

  it('is on each foe still in it, for the GM', () => {
    const change = vi.fn(async () => true)
    const fight = fightView(rules, newFight(), GM)
    const foes = fight.entities.filter(e => e.side !== fight.sides[0])
    render(<FightControls table={table(live({ fight, joining }), change)} />)
    const buttons = screen.getAllByRole('button', { name: /out of the fight$/ })
    expect(buttons).toHaveLength(foes.length)
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    fireEvent.click(buttons[0]!)
    expect(change).toHaveBeenCalledWith({ fight: { do: 'leave', entity: foes[0]!.id } })
  })

  it('asks before the last one, and keeps it if the GM says no', () => {
    const change = vi.fn(async () => true)
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const fight = fightView(rules, newFight(), GM)
    const [first] = fight.entities.filter(e => e.side !== fight.sides[0])
    const alone = { ...fight, entities: fight.entities.filter(e => e.side === fight.sides[0] || e.id === first!.id) }
    render(<FightControls table={table(live({ fight: alone, joining }), change)} />)
    fireEvent.click(screen.getByRole('button', { name: /out of the fight$/ }))
    expect(ask).toHaveBeenCalledOnce()
    expect(change).not.toHaveBeenCalled()
  })

  it('isn\'t offered between sessions or once it is over', () => {
    render(<FightControls table={table(live({ fight: fightView(rules, newFight(), GM) }))} />)
    expect(screen.queryByRole('button', { name: /out of the fight$/ })).toBeNull()
  })
})
