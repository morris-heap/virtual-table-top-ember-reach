// The docked character sheet (VTTER-261): the trackers, tags and rolls of your own character, someone else's read-only, the
// whole sheet over the table, and a made-up GameSet with other stats and nothing to tag.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { liveDefinition, readLiveDefinition, registerLiveDefinition } from '../../api/src/live-props.ts'
import { registerSheetDefinition, readSheetDefinition } from '../../api/src/sheet-definition.ts'
import { parseSheet } from '../../api/src/sheet.ts'
import { sheetMaxima } from '../../api/src/sheet-maxima.ts'
import pregens from '../../data/pregens.json'
import type { FightView, Game, LiveCharacter, LiveView } from './api/types.ts'
import { rulesOf } from './engine/adventure.ts'
import { OTHER, otherScreen, otherSheet } from './engine/fixtures/otherGame.ts'
import { DEFAULT_GAME_SET } from './engine/gameSets.ts'
import { playStats } from './engine/playSheet.ts'
import { registerSheetRules, sheetRules } from './engine/sheetScreen.ts'
import type { LiveTable } from './useLiveTable.ts'

const get = vi.fn()
vi.mock('./api/client.ts', () => ({ gamesApi: { characterSheet: async (game: string, id: string) => ({ character: await get(game, id), mine: id === 'c1', keptBack: id === 'c1' ? [] : ['Secrets'] }) } }))
vi.mock('./characters/PracticeRoll.tsx', () => ({ default: ({ name }: { name: string }) => <p>Practice with {name}</p> }))
const { default: PlaySheet } = await import('./PlaySheet.tsx')

const def = liveDefinition(DEFAULT_GAME_SET).character
const tracker = def.find(p => p.type === 'count' && p.max)!
const set = def.find(p => p.type === 'set')!
const flag = def.find(p => p.type === 'flag')!
const [attribute] = rulesOf(DEFAULT_GAME_SET).attributes
const skill = rulesOf(DEFAULT_GAME_SET).checks.skillLists.flat()[0]

const record = { id: 'c1', gameSet: DEFAULT_GAME_SET, ...parseSheet(pregens.heroes[0]) }
const attack = (record as unknown as { attacks: { name: string }[] }).attacks[0].name
const row = (characterId: string, over: Partial<LiveCharacter> = {}): LiveCharacter => ({
  characterId, canEdit: characterId === 'c1', max: { [tracker.id]: 9 }, numbers: [], state: { [tracker.id]: 5, [set.id]: [] },
  stats: playStats(record, sheetRules(DEFAULT_GAME_SET)), ...over,
})
const view = (over: Partial<LiveView> = {}): LiveView => ({
  rev: 1, gameSet: DEFAULT_GAME_SET, table: {}, canSetTable: false, stage: { map: false, rev: 0 }, lastChange: null, fight: null,
  calls: { prompts: [], helps: [] }, characters: [row('c1'), row('c2')], ...over,
}) as unknown as LiveView
const gameOf = (mine: 'c1' | null) => ({
  id: 'g1', role: mine ? 'player' : 'gm',
  members: [{ playerId: 'A', mine: !!mine, character: { id: 'c1', name: 'Ash' } }, { playerId: 'B', mine: false, character: { id: 'c2', name: 'Bryn' } }],
}) as unknown as Game

async function show(live: LiveView = view(), over: { game?: Game; who?: string | null; running?: boolean; byHand?: boolean } = {}) {
  const change = vi.fn(async () => true)
  const onRoll = vi.fn()
  const onWho = vi.fn()
  const table = { live, error: null, connected: true, busy: false, logTick: 0, change } as unknown as LiveTable
  const props = { game: over.game ?? gameOf('c1'), table, open: true, who: over.who ?? null, onWho, running: over.running ?? true, byHand: over.byHand, onRoll }
  const out = render(<PlaySheet {...props} />)
  await act(async () => {})
  return { change, onRoll, onWho, rerender: (more: object) => out.rerender(<PlaySheet {...props} {...more} />) }
}
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const sends = (id: string, set: object) => ({ character: { id, set } })

beforeEach(() => {
  get.mockReset().mockResolvedValue(record)
  // jsdom has the element and not its methods.
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')) }
})
afterEach(cleanup)

describe('your own character', () => {
  it('lowers and raises a tracker, and stops at both ends', async () => {
    const { change } = await show()
    fireEvent.click(button(`Lower Ash ${tracker.label}`))
    expect(change).toHaveBeenLastCalledWith(sends('c1', { [tracker.id]: 4 }))
    fireEvent.click(button(`Raise Ash ${tracker.label}`))
    expect(change).toHaveBeenLastCalledWith(sends('c1', { [tracker.id]: 6 }))
    cleanup()
    await show(view({ characters: [row('c1', { state: { [tracker.id]: 9 } })] }))
    expect(button(`Raise Ash ${tracker.label}`)).toBeDisabled()
    cleanup()
    await show(view({ characters: [row('c1', { state: { [tracker.id]: 0 } })] }))
    expect(button(`Lower Ash ${tracker.label}`)).toBeDisabled()
  })

  it('shows only what applies, adds another from Add and takes one off with a tap', async () => {
    const [on, other] = set.options
    const { change } = await show(view({ characters: [row('c1', { state: { [set.id]: [on.id] } })] }))
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.queryByRole('button', { name: other.label })).toBeNull()
    const add = button(`Add to Ash ${set.label}`)
    fireEvent.click(add)
    expect(add).toHaveAttribute('aria-expanded', 'true')
    // What applies already isn't offered again.
    expect(within(screen.getByRole('group', { name: `Ash ${set.label} to add` })).queryByRole('button', { name: on.label })).toBeNull()
    fireEvent.click(button(other.label))
    expect(change).toHaveBeenLastCalledWith(sends('c1', { [set.id]: [on.id, other.id] }))
    expect(add).toHaveAttribute('aria-expanded', 'false')
    expect(document.activeElement).toBe(add)
    fireEvent.click(button(`Remove ${on.label}`))
    expect(change).toHaveBeenLastCalledWith(sends('c1', { [set.id]: [] }))
  })

  it('turns a flag on and off', async () => {
    const { change } = await show()
    expect(button(`Ash ${flag.label}`)).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(button(`Ash ${flag.label}`))
    expect(change).toHaveBeenLastCalledWith(sends('c1', { [flag.id]: true }))
  })

  it('rolls a stat with one tap and a skill', async () => {
    const { onRoll } = await show()
    fireEvent.click(button(new RegExp(`^Roll ${attribute}, `)))
    expect(screen.queryByLabelText('Attribute')).toBeNull()
    fireEvent.change(screen.getByLabelText('Skill'), { target: { value: skill } })
    fireEvent.click(button('Roll'))
    expect(onRoll.mock.calls[0][0].change).toEqual({ check: { do: 'free', characterId: 'c1', attribute, skill } })
    fireEvent.click(button('Cancel'))
    expect(screen.queryByLabelText('Skill')).toBeNull()
  })

  it('makes no button of a stat with no roll behind it', async () => {
    await show(view(), { running: false })
    expect(screen.queryByRole('button', { name: new RegExp(`^Roll ${attribute}`) })).toBeNull()
    expect(screen.getByText(attribute)).toBeInTheDocument()
    cleanup()
    await show(view({ calls: undefined }))
    expect(screen.queryByRole('button', { name: new RegExp(`^Roll ${attribute}`) })).toBeNull()
  })

  it('practises an attack outside a fight', async () => {
    await show()
    fireEvent.click(button(new RegExp(`^Roll ${attack}`)))
    expect(await screen.findByText(`Practice with ${attack}`)).toBeInTheDocument()
  })

  it('attacks for real in a fight, with what is in hand, at whoever is picked', async () => {
    const line = { entity: 'c1', row: 'c1-1', name: attack, hit: '', deals: '', warnings: [], action: 'swap', strike: 'hit' }
    const fight = (over: object, actions: object[] = []) => view({
      fight: { attacks: [{ ...line, ...over }], can: { actions }, entities: [{ id: 'f1', name: 'Rat' }] } as unknown as FightView,
    })
    const aimed = { entity: 'c1', action: 'hit', label: 'Hit', targets: ['f1'], many: false, anyTime: false }
    const { change } = await show(fight({ inHand: true, can: false }, [aimed]), { byHand: true })
    fireEvent.click(button(new RegExp(`^Roll ${attack}`)))
    fireEvent.click(button('Rat'))
    expect(change).toHaveBeenLastCalledWith({ fight: { do: 'act', entity: 'c1', action: 'hit', target: 'f1', byHand: true } })
    cleanup()
    const other = await show(fight({ inHand: false, can: true }, [aimed]))
    fireEvent.click(button(new RegExp(`^Roll ${attack}`)))
    fireEvent.click(button(`Take ${attack} in hand`))
    expect(other.change).toHaveBeenLastCalledWith({ fight: { do: 'act', entity: 'c1', action: 'swap', row: 'c1-1' } })
    // Not your turn, or the table is paused: there is nothing to start.
    cleanup()
    await show(fight({ inHand: true, can: false }))
    expect(screen.queryByRole('button', { name: new RegExp(`^Roll ${attack}`) })).toBeNull()
    cleanup()
    await show(fight({ inHand: true, can: false }, [aimed]), { running: false })
    expect(screen.queryByRole('button', { name: new RegExp(`^Roll ${attack}`) })).toBeNull()
  })

  it('opens the whole sheet over the table, as it stands now, and puts it away with the panel', async () => {
    const { rerender } = await show()
    const open = async () => {
      fireEvent.click(button('Full sheet'))
      const dialog = await screen.findByRole('dialog', { name: 'Ash: full sheet' })
      await within(dialog).findByRole('heading', { name: record.name })
      return dialog
    }
    expect(await open()).toHaveTextContent('5 / ')
    fireEvent.click(button('Close'))
    expect(screen.queryByRole('dialog')).toBeNull()
    await open()
    rerender({ open: false })
    expect(screen.queryByRole('dialog')).toBeNull()
    rerender({ open: true })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('says when the sheet can’t be read, and keeps the trackers', async () => {
    get.mockRejectedValue(new Error('Offline.'))
    await show()
    expect(screen.getByRole('alert')).toHaveTextContent('Offline.')
    expect(button(`Lower Ash ${tracker.label}`)).toBeEnabled()
  })
})

describe('someone else’s character', () => {
  it('shows what applies to them without opening the fold', async () => {
    const [on] = set.options
    await show(view({ characters: [row('c1'), row('c2', { state: { [set.id]: [on.id] } })] }), { who: 'c2' })
    const summary = document.querySelector('details summary')!
    expect(summary).toHaveTextContent(on.label)
    expect(summary).toBeVisible()
  })

  it('opens in the same place, read-only, with their attacks to read and nothing to roll', async () => {
    const on = set.options[0]
    await show(view({ characters: [row('c1'), row('c2', { state: { [tracker.id]: 5, [set.id]: [on.id] } })] }), { who: 'c2' })
    expect(screen.getByRole('region', { name: "Bryn's sheet" })).toHaveTextContent(on.label)
    expect(screen.getByLabelText(`Bryn ${tracker.label} 5 of 9`)).toBeInTheDocument()
    expect(screen.getByText(attribute)).toBeInTheDocument()
    expect(get).toHaveBeenCalledWith('g1', 'c2')
    expect(screen.getByText(attack)).toBeInTheDocument()
    expect(screen.queryAllByRole('button').filter(b => !(b as HTMLButtonElement).disabled)).toEqual([button('Full sheet')])
    fireEvent.click(button('Full sheet'))
    const dialog = await screen.findByRole('dialog', { name: 'Bryn: full sheet' })
    expect(await within(dialog).findByText(/Only Bryn's player can read: Secrets/)).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: 'Roll' })).toBeNull()
  })

  it('is picked from the list at the top', async () => {
    const { onWho } = await show()
    fireEvent.change(screen.getByLabelText('Whose sheet'), { target: { value: 'c2' } })
    expect(onWho).toHaveBeenCalledWith('c2')
  })

  it('is the GM’s to change, and the first one to start with', async () => {
    const { change } = await show(view({ characters: [row('c1', { canEdit: true }), row('c2', { canEdit: true })] }), { game: gameOf(null) })
    fireEvent.click(button(`Lower Ash ${tracker.label}`))
    expect(change).toHaveBeenLastCalledWith(sends('c1', { [tracker.id]: 4 }))
    // A roll is its player's to make.
    expect(screen.queryByRole('button', { name: new RegExp(`^Roll ${attribute}`) })).toBeNull()
  })
})

describe('a made-up GameSet', () => {
  const live = readLiveDefinition(OTHER, {
    leftPlay: { causes: [] }, table: { properties: [] },
    live: { properties: [{ id: 'hullLeft', label: 'Plating', type: 'count', max: 'hull' }, { id: 'sealed', label: 'Sealed up', type: 'flag' }] },
  })
  const PLAY = [
    { type: 'live', properties: ['sealed'] },
    { type: 'numbers', field: 'stats' },
    { type: 'live', properties: ['hullLeft'] },
    { type: 'table', field: 'cargo', centre: ['tons'], empty: 'Nothing aboard.' },
  ]
  async function made(screenFile: object | null) {
    const sheetFile = otherSheet()
    const undo = [registerLiveDefinition(live), registerSheetDefinition(readSheetDefinition(OTHER, sheetFile)), ...(screenFile ? [registerSheetRules(OTHER, sheetFile, otherScreen(screenFile))] : [])]
    const kite = parseSheet({ name: 'Kite', frame: 'Hauler', stats: { aim: 2 }, cargo: [{ name: 'Ore', tons: 3 }] }, OTHER)
    get.mockResolvedValue({ id: 'c1', gameSet: OTHER, ...kite })
    const c = row('c1', {
      max: { hullLeft: sheetMaxima(kite, OTHER).hull }, state: { hullLeft: 7, sealed: false }, numbers: [{ label: 'Heft', value: 4 }],
      stats: screenFile && 'play' in screenFile ? playStats(kite, sheetRules(OTHER)) : undefined,
    })
    try {
      return await show(view({ gameSet: OTHER, characters: [c] }))
    } finally {
      undo.forEach(u => u())
    }
  }
  const order = (...texts: string[]) => {
    const all = document.body.textContent!
    const at = texts.map(t => all.indexOf(t))
    expect(at).not.toContain(-1)
    expect(at).toEqual(at.toSorted((a, b) => a - b))
  }

  it('is drawn in its own order, with its own stats and no tags', async () => {
    const { change } = await made({ play: PLAY })
    order('Heft', 'Sealed up', 'Aim', 'Drive', 'Nerve', 'Plating', 'Ore')
    expect(screen.getByLabelText('Ash Plating 7 of 12')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^(Add|Roll)/ })).toBeNull()
    fireEvent.click(button('Lower Ash Plating'))
    expect(change).toHaveBeenLastCalledWith(sends('c1', { hullLeft: 6 }))
  })

  it('folds only the group it says to, with what applies in sight', async () => {
    const group = { type: 'group', title: 'Below deck', fold: true, blocks: [{ type: 'live', properties: ['sealed'] }] }
    const fold = () => screen.getByText('Below deck').closest('details')
    await made({ play: [PLAY[2], group] })
    expect(fold()).not.toHaveAttribute('open')
    expect(button('Ash Sealed up')).not.toBeVisible()
    expect(fold()!.querySelector('summary')).toHaveTextContent('Below deck Sealed up')
    fireEvent.click(screen.getByText('Below deck'))
    expect(button('Ash Sealed up')).toBeVisible()
    cleanup()
    await made({ play: [{ ...group, sub: 'Hatches' }] })
    expect(fold()!.querySelector('summary')).toHaveTextContent('Below deck Hatches')
    cleanup()
    await made({ play: [{ ...group, fold: false }] })
    expect(fold()).toBeNull()
    expect(button('Ash Sealed up')).toBeVisible()
  })

  it('shows its live values in order when it lays out nothing, or has no sheet screen', async () => {
    await made({})
    order('Plating', 'Sealed up')
    expect(screen.queryByText('Aim')).toBeNull()
    cleanup()
    await made(null)
    order('Plating', 'Sealed up')
    expect(screen.queryByRole('button', { name: 'Full sheet' })).toBeNull()
  })
})
