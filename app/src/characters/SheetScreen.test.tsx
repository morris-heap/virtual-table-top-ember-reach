// The sheet screen draws whatever the character's GameSet says (VTTER-255): a made-up GameSet here is viewed, edited and saved
// with no code change.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readSheetDefinition, registerSheetDefinition } from '../../../api/src/sheet-definition.ts'
import { parseSheet } from '../../../api/src/sheet.ts'
import type { Character } from '../api/types.ts'
import type { Auth } from '../auth/useAuth.ts'
import { OTHER, otherScreen, otherSheet } from '../engine/fixtures/otherGame.ts'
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

it('says so when the app has no screen for the GameSet', () => {
  open({}, 'nope')
  expect(screen.getByRole('status')).toHaveTextContent("can't show this game's character sheets yet")
})
