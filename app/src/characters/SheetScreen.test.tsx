// The sheet screen draws whatever the character's GameSet says (VTTER-255): a made-up GameSet here is viewed, edited and saved
// with no code change.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readSheetDefinition, registerSheetDefinition } from '../../../api/src/sheet-definition.ts'
import { parseSheet } from '../../../api/src/sheet.ts'
import type { Character } from '../api/types.ts'
import type { Auth } from '../auth/useAuth.ts'
import { keptScreen, keptSheet, OTHER, otherScreen, otherSheet } from '../engine/fixtures/otherGame.ts'
import { registerSheetRules } from '../engine/sheetScreen.ts'
import SheetEditor from './SheetEditor.tsx'

const { repo } = vi.hoisted(() => {
  const state = { message: 'Saved', error: undefined }
  return { repo: { subscribe: () => () => {}, snapshot: () => state, save: vi.fn<(id: string, sheet: object) => Promise<void>>(() => Promise.resolve()), flush: vi.fn() } }
})
vi.mock('./current.ts', () => ({ characterRepository: () => repo, characters: {} }))
vi.mock('./Portrait.tsx', () => ({ default: () => null }))

const auth = { state: { status: 'signedOut' }, signIn: () => {} } as unknown as Auth
let undo: (() => void)[] = []
beforeEach(() => {
  undo = [registerSheetDefinition(readSheetDefinition(OTHER, otherSheet())), registerSheetRules(OTHER, otherSheet(), otherScreen())]
})
afterEach(() => { cleanup(); undo.forEach(u => u()); repo.save.mockClear() })

const open = (body: object = {}, gameSet = OTHER) =>
  render(<SheetEditor auth={auth} character={{ ...parseSheet({ name: 'Kite', ...body }, OTHER), id: 'h1', gameSet } as unknown as Character} />)
const panel = (name: string) => within(screen.getByRole('region', { name }))
const saved = () => repo.save.mock.lastCall![1] as Record<string, unknown>
const choose = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

describe('viewing a made-up GameSet’s character', () => {
  it('shows its own fields, numbers, marks and panels', () => {
    open({
      level: 1, frame: 'Hauler', motto: 'Onward', stats: { aim: 2 }, hullLeft: 6, strikes: 1, sealed: true, scars: ['Aim'], training: { Salvage: 3 },
      mods: ['Winch', 'My own'], cargo: [{ name: 'Crate', tons: 5 }], diary: 'Day 1.',
    })
    const top = panel('Character')
    expect(top.getByText('Hauler')).toBeInTheDocument()
    expect(top.getByText('“Onward”')).toBeInTheDocument()
    expect(top.getByText('Aim · minor scar')).toBeInTheDocument()
    expect(top.getByText('/ 12', { normalizer: s => s.trim() })).toBeInTheDocument() // 3 plating + 9 hull + 0 Nerve
    expect(top.getByText('+6')).toBeInTheDocument() // Bright red 1 + sealed 5
    expect(panel('Scars').getByText('1 so far')).toBeInTheDocument()
    expect(panel('Scars').getByRole('img', { name: 'struck' })).toBeInTheDocument()
    expect(panel('Training').getByRole('heading')).toHaveTextContent('Training to 3')
    expect(panel('Mods').getByText('1 slots')).toBeInTheDocument()
    expect(panel('Mods').getByText('My own.')).toBeInTheDocument()
    expect(panel('Cargo').getByRole('columnheader', { name: 'Tons' })).toBeInTheDocument()
    expect(panel('Log').getByText('Bright red', { exact: false })).toBeInTheDocument()
    expect(panel('Log').getByText('Day 1.')).toBeInTheDocument()
  })

  it('leaves out a panel whose test fails, and shows a 0', () => {
    open({ level: 1 })
    expect(screen.queryByRole('region', { name: 'Cargo' })).toBeNull()
    expect(panel('Mods').getByText('Stock.')).toBeInTheDocument()
    expect(panel('Character').getByText('Strikes').nextSibling).toHaveTextContent('0')
  })
})

describe('editing a made-up GameSet’s character', () => {
  it('opens on its guide at the lowest level, and saves each change under its GameSet', async () => {
    open()
    const steps = within(screen.getByRole('navigation', { name: 'Character creation steps' }))
    expect(steps.getAllByRole('button')).toHaveLength(2)
    choose('Frame', 'Hauler')
    await waitFor(() => expect(saved()).toMatchObject({ frame: 'Hauler', motto: 'Haul it home!', training: { Salvage: 2 }, cargo: [{ name: 'Crate', tons: 5 }] }))
    expect(steps.getByRole('button', { name: /1 Frame\s*\(done\)/ })).toBeInTheDocument()
    choose('Best stat', 'Nerve')
    expect(saved()).toMatchObject({ favoured: 'Nerve', stats: { nerve: 2 } })
    expect(screen.getByText('+2 best')).toBeInTheDocument()
    expect(screen.getByText(/^To spend:/)).toHaveTextContent('To spend: 4')
    fireEvent.click(screen.getByRole('button', { name: 'Raise Aim' }))
    expect(screen.getByText(/^To spend:/)).toHaveTextContent('To spend: 3')
    fireEvent.click(screen.getByRole('button', { name: 'Patch the hull' }))
    expect(saved()).toMatchObject({ hullLeft: 3 + 9 + 2, diary: 'Patched the Hauler.' })
  })

  it('edits every type of field', () => {
    open({ frame: 'Scout' })
    choose('Paint', 'grey')
    choose('Sealed', 'yes')
    choose('Hull left', '5')
    choose('Scar 1', 'Drive')
    choose('Diary', 'Dear diary')
    fireEvent.click(panel('Training').getByRole('button', { name: 'Raise Salvage' }))
    fireEvent.click(panel('Mods').getByRole('checkbox', { name: /Lens/ }))
    expect(saved()).toMatchObject({ paint: 'grey', sealed: true, hullLeft: 5, scars: ['Drive'], diary: 'Dear diary', training: { Salvage: 1 }, mods: ['Lens'] })
    fireEvent.click(screen.getByRole('button', { name: 'Add crate' }))
    expect(screen.getByRole('alert')).toHaveTextContent('cargo[0].name') // not saved until it has a name
    choose('What', 'Tea')
    choose('Tons', '2')
    expect(saved()).toMatchObject({ cargo: [{ name: 'Tea', tons: 2 }] })
    fireEvent.click(screen.getByRole('button', { name: 'Remove crate 1' }))
    expect(saved()).toMatchObject({ cargo: [] })
  })

  it('explains a field in its own words', () => {
    open({ frame: 'Scout' })
    fireEvent.click(screen.getByRole('button', { name: 'Help: Frame' }))
    const help = within(screen.getByRole('region', { name: 'Frame help' }))
    expect(help.getByText('Scout is best at Aim.')).toBeInTheDocument()
    // This game has no rulebook, so there is nothing to read more in (VTTER-316).
    expect(help.queryByRole('link')).not.toBeInTheDocument()
  })
})

describe('a number its Games keep (VTTER-358)', () => {
  beforeEach(() => { undo.push(registerSheetDefinition(readSheetDefinition(OTHER, keptSheet())), registerSheetRules(OTHER, keptSheet(), keptScreen())) })

  it('has no box, and follows the pick and the numbers by itself', () => {
    open()
    expect(screen.queryByLabelText('Hull left')).toBeNull()
    expect(repo.save).not.toHaveBeenCalled()
    choose('Frame', 'Hauler')
    expect(saved()).toMatchObject({ hullLeft: 12 }) // 3 plating + 9 hull
    fireEvent.click(screen.getByRole('button', { name: 'Raise Nerve' }))
    expect(saved()).toMatchObject({ hullLeft: 13 })
    fireEvent.click(screen.getByRole('button', { name: 'View' }))
    expect(panel('Character').getByText('/ 13', { normalizer: s => s.trim() }).parentElement).toHaveTextContent('13 / 13')
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    choose('Frame', '')
    expect(saved()).toMatchObject({ hullLeft: 0 })
  })

  it('reads as the maximum whatever was saved before', () => {
    open({ level: 1, frame: 'Hauler', hullLeft: 2 })
    expect(panel('Character').getByText('/ 12', { normalizer: s => s.trim() }).parentElement).toHaveTextContent('12 / 12')
  })
})

it('says so when the app has no screen for the GameSet', () => {
  open({}, 'nope')
  expect(screen.getByRole('status')).toHaveTextContent("can't show this game's character sheets yet")
})

describe('the progress of creation (VTTER-356)', () => {
  const list = () => within(screen.getByRole('navigation', { name: 'Character creation steps' }))
  const bar = () => screen.getByRole('button', { name: /^\d+ of \d+ done/ })

  it('says how many of this GameSet’s steps are done and which is next, and follows each choice', () => {
    open()
    const rows = list().getAllByRole('listitem')
    expect(rows).toHaveLength((otherSheet() as { guide: { steps: unknown[] } }).guide.steps.length)
    expect(bar()).toHaveTextContent(`0 of ${rows.length} done. Next: Frame`)
    expect(within(rows[0]).getByRole('button')).toHaveAttribute('aria-current', 'step')
    choose('Frame', 'Hauler')
    expect(bar()).toHaveTextContent(`1 of ${rows.length} done. Next: `)
    expect(within(rows[0]).getByRole('button')).not.toHaveAttribute('aria-current')
    expect(within(rows[1]).getByRole('button')).toHaveAttribute('aria-current', 'step')
  })

  it('opens the steps, and closes them on Escape, on a press elsewhere and once one is picked', () => {
    open()
    const isOpen = () => bar().getAttribute('aria-expanded')
    expect(isOpen()).toBe('false')
    fireEvent.click(bar())
    expect(isOpen()).toBe('true')
    fireEvent.keyDown(list().getAllByRole('button')[0], { key: 'Escape' })
    expect(isOpen()).toBe('false')
    expect(bar()).toHaveFocus()
    fireEvent.click(bar())
    fireEvent.pointerDown(document.body)
    expect(isOpen()).toBe('false')
    fireEvent.click(bar())
    fireEvent.click(list().getAllByRole('button')[0])
    expect(isOpen()).toBe('false')
    expect(screen.getByLabelText('Frame')).toHaveFocus()
  })

  it('keeps the page’s scrolling clear of it, only while it is there', () => {
    open()
    expect(document.documentElement.style.scrollPaddingTop).not.toBe('')
    fireEvent.click(screen.getByRole('button', { name: 'View' }))
    expect(document.documentElement.style.scrollPaddingTop).toBe('')
    expect(screen.queryByRole('navigation', { name: 'Character creation steps' })).toBeNull()
  })

  it('is not there once the guide is over', () => {
    open({ level: 2 })
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    expect(screen.queryByRole('navigation', { name: 'Character creation steps' })).toBeNull()
    expect(screen.queryByRole('button', { name: /of \d+ done/ })).toBeNull()
  })
})
