// The People tab and its close-up (VTTER-350).
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Game, LiveView } from './api/types.ts'
import PeoplePanel from './PeoplePanel.tsx'
import ScenePeople from './ScenePeople.tsx'
import type { LiveTable } from './useLiveTable.ts'

vi.mock('./api/client.ts', () => ({ gamesApi: {}, ApiError: class extends Error {} }))
beforeAll(() => {
  // jsdom draws no modal dialogs.
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')) }
})
afterEach(cleanup)

const game = { members: [{ character: { id: 'c1', name: 'Ash' } }] } as unknown as Game
const table = (people: LiveView['people'], change = vi.fn(async () => true)) =>
  ({ live: { rev: 1, gameSet: 'x', characters: [{ characterId: 'c1' }], people }, error: null, busy: false, change }) as unknown as LiveTable
const portraits = { pieces: {}, fighters: {}, people: { a: 'https://bucket.test/mara' }, stale: vi.fn() }
const MARA = { key: 'a', name: 'Mara', attitude: 'Wary' }
const tab = (people: LiveView['people'], open = true) => <PeoplePanel game={game} table={table(people)} faces={{}} portraits={portraits} open={open} />
const pick = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

describe('the People tab', () => {
  it('lists foes, characters and NPCs, and opens the one picked in a named close-up', () => {
    render(tab([MARA]))
    expect(screen.getAllByRole('heading', { level: 3 }).map(h => h.textContent)).toEqual(['Foes', 'Characters', 'NPCs'])
    expect(screen.queryByRole('dialog')).toBeNull()
    pick('Mara')
    const close = screen.getByRole('dialog', { name: 'Mara' })
    expect(close.querySelector('img.close-up')).toHaveAttribute('src', 'https://bucket.test/mara')
    expect(close).toHaveTextContent('Wary')
    fireEvent.click(within(close).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('shows initials up close without a portrait, or when it will not load', () => {
    render(tab([MARA]))
    pick('Ash')
    expect(screen.getByRole('dialog').querySelector('span.close-up')).toHaveTextContent('AS')
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    pick('Mara')
    fireEvent.error(screen.getByRole('dialog').querySelector('img')!)
    expect(screen.getByRole('dialog').querySelector('span.close-up')).toHaveTextContent('MA')
    expect(portraits.stale).toHaveBeenCalled()
  })

  it('closes on a tap outside the picture, not on one in it, and keeps Escape from the panel under it', () => {
    const under = vi.fn()
    render(<div onKeyDown={under}>{tab([MARA])}</div>)
    pick('Mara')
    const dialog = screen.getByRole('dialog')
    fireEvent.click(dialog.querySelector('img')!)
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(under).not.toHaveBeenCalled()
    expect(dialog).toBeInTheDocument()
    fireEvent.click(dialog)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('closes for good when the GM hides who it shows, or the tab goes', () => {
    const { rerender } = render(tab([MARA]))
    for (const gone of [tab([]), tab([MARA], false)]) {
      pick('Mara')
      rerender(gone)
      expect(screen.queryByRole('dialog')).toBeNull()
      rerender(tab([MARA]))
      expect(screen.queryByRole('dialog')).toBeNull()
    }
  })

  it('stays open when the one it shows is only met earlier', () => {
    const { rerender } = render(tab([MARA]))
    pick('Mara')
    rerender(tab([{ ...MARA, away: true }]))
    expect(screen.getByRole('dialog', { name: 'Mara' })).toBeInTheDocument()
  })
})

describe('the GM’s scene panel', () => {
  it('takes back someone met earlier, and shows them again only where they are', () => {
    const change = vi.fn(async () => true)
    render(<ScenePeople table={table([
      { key: 'a', name: 'Mara', personId: 'mara', shown: false, met: true }, { key: 'b', name: 'Oswin', personId: 'oswin', shown: false, met: true, away: true },
    ], change)} />)
    const met = within(screen.getByRole('region', { name: 'Met earlier' }))
    expect(met.queryByRole('button', { name: 'Show Oswin' })).toBeNull()
    fireEvent.click(met.getByRole('button', { name: 'Hide Oswin' }))
    expect(change).toHaveBeenCalledWith({ person: { id: 'oswin', shown: false } })
    const here = within(screen.getByRole('region', { name: 'In this scene' }))
    expect(here.getByRole('button', { name: 'Hide Mara' })).toBeEnabled()
    fireEvent.click(here.getByRole('button', { name: 'Show Mara' }))
    expect(change).toHaveBeenCalledWith({ person: { id: 'mara', shown: true } })
  })
})
