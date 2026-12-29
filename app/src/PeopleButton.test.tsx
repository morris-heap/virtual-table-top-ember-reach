// The People button on the stage, its list and a close-up (VTTER-350, VTTER-373).
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { ReactElement } from 'react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Game, LiveView } from './api/types.ts'
import PeopleButton from './PeopleButton.tsx'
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
const stage = (people: LiveView['people'], asked?: string) => <PeopleButton game={game} table={table(people)} faces={{}} portraits={portraits} asked={asked} />
const pick = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const list = () => screen.queryByRole('dialog', { name: 'People' })
/** Renders the button and presses it. */
const opened = (ui: ReactElement) => {
  const page = render(ui)
  pick('People')
  return page
}

describe('the People button', () => {
  it('opens foes, characters and NPCs, and the one picked in a named close-up', () => {
    render(stage([MARA]))
    expect(list()).toBeNull()
    pick('People')
    expect(within(list()!).getAllByRole('heading', { level: 3 }).map(h => h.textContent)).toEqual(['Foes', 'Characters', 'NPCs'])
    pick('Mara')
    const close = screen.getByRole('dialog', { name: 'Mara' })
    expect(close.querySelector('img.close-up')).toHaveAttribute('src', 'https://bucket.test/mara')
    expect(close).toHaveTextContent('Wary')
    fireEvent.click(within(close).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog', { name: 'Mara' })).toBeNull()
    expect(list()).toBeInTheDocument()
  })

  it('gives the focus back to the button when the list closes', () => {
    opened(stage([MARA]))
    fireEvent.click(within(list()!).getByRole('button', { name: 'Close' }))
    expect(list()).toBeNull()
    expect(screen.getByRole('button', { name: 'People' })).toHaveFocus()
  })

  it('takes no focus before it is opened', () => {
    render(stage([MARA]))
    expect(document.body).toHaveFocus()
  })

  it('shows initials up close without a portrait, or when it will not load', () => {
    opened(stage([MARA]))
    pick('Ash')
    const close = screen.getByRole('dialog', { name: 'Ash' })
    expect(close.querySelector('span.close-up')).toHaveTextContent('AS')
    fireEvent.click(within(close).getByRole('button', { name: 'Close' }))
    pick('Mara')
    const mara = screen.getByRole('dialog', { name: 'Mara' })
    fireEvent.error(mara.querySelector('img')!)
    expect(mara.querySelector('span.close-up')).toHaveTextContent('MA')
    expect(portraits.stale).toHaveBeenCalled()
  })

  it('closes each on a tap outside it, not on one in it, and keeps Escape from what is under it', () => {
    const under = vi.fn()
    opened(<div onKeyDown={under}>{stage([MARA])}</div>)
    pick('Mara')
    const dialog = screen.getByRole('dialog', { name: 'Mara' })
    fireEvent.click(dialog.querySelector('img')!)
    fireEvent.keyDown(dialog, { key: 'Escape' })
    fireEvent.keyDown(list()!, { key: 'Escape' })
    expect(under).not.toHaveBeenCalled()
    expect(dialog).toBeInTheDocument()
    fireEvent.click(dialog)
    expect(dialog).not.toBeInTheDocument()
    fireEvent.click(list()!.querySelector('h3')!)
    expect(list()).toBeInTheDocument()
    fireEvent.click(list()!)
    expect(list()).toBeNull()
  })

  it('takes someone the GM hides off the list and closes their close-up for good', () => {
    const { rerender } = opened(stage([MARA]))
    pick('Mara')
    rerender(stage([]))
    expect(screen.queryByRole('dialog', { name: 'Mara' })).toBeNull()
    expect(within(list()!).queryByRole('button', { name: 'Mara' })).toBeNull()
    rerender(stage([MARA]))
    expect(screen.queryByRole('dialog', { name: 'Mara' })).toBeNull()
    expect(within(list()!).getByRole('button', { name: 'Mara' })).toBeInTheDocument()
  })

  it('stays open when the one it shows is only met earlier', () => {
    const { rerender } = opened(stage([MARA]))
    pick('Mara')
    rerender(stage([{ ...MARA, away: true }]))
    expect(screen.getByRole('dialog', { name: 'Mara' })).toBeInTheDocument()
  })

  it('makes way when you are asked to roll, and opens again while you are', () => {
    const { rerender } = opened(stage([MARA]))
    rerender(stage([MARA], '1 c1'))
    expect(screen.queryByRole('dialog')).toBeNull()
    pick('People')
    rerender(stage([MARA]))
    expect(list()).toBeInTheDocument()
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
