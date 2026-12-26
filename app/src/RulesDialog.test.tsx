// The rulebook open over a page (VTTER-316): the page under it stays as it was, and the book opens where it was left.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useEffect, useState } from 'react'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import books from 'virtual:books'
import { parseSheet } from '../../api/src/sheet.ts'
import type { Auth } from './auth/useAuth.ts'
import Help from './characters/Help.tsx'
import { SHELVES, shelfOf } from './engine/books.ts'
import { DEFAULT_GAME_SET } from './engine/gameSets.ts'
import { helpFor } from './engine/help.ts'
import { RulesButton } from './RulesButton.tsx'
import Shell from './Shell.tsx'

const auth = { state: { status: 'signedOut' }, signIn: vi.fn(), signUp: vi.fn() } as unknown as Auth
const { key, title } = shelfOf()!.books[0]!
const book = (await books[key]!()).default
const chapter = book.chapters.find(c => c.sections.length > 1)!
const [first, second] = chapter.sections
const sheet = parseSheet({ name: 'Kite' })

const mounted = vi.fn()
const gone = vi.fn()
/** Stands in for a table: something half typed, and a change that comes in from someone else. */
let arrive: (s: string) => void
function Page() {
  const [news, setNews] = useState('nothing yet')
  useEffect(() => { arrive = setNews; mounted(); return gone }, [])
  return <><RulesButton /><input aria-label="Message" /><p>News: {news}</p><Help topic="level" sheet={sheet} label="Level" /></>
}
const open = (gameSet = DEFAULT_GAME_SET) => render(<Shell auth={auth} gameSet={gameSet}><Page /></Shell>)
const pressRules = async () => {
  await userEvent.click(screen.getByRole('button', { name: 'Rules' }))
  const dialog = await screen.findByRole('dialog')
  await within(dialog).findByRole('search')
  return within(dialog)
}
const close = () => userEvent.click(screen.getByRole('button', { name: 'Close' }))

beforeAll(() => {
  // jsdom draws no modal dialogs.
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')) }
  Element.prototype.scrollIntoView = vi.fn()
})
beforeEach(() => { history.replaceState(null, '', '/games/g1'); document.title = 'Friday' })
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.restoreAllMocks(); sessionStorage.clear() })

it('opens over the page, finds a rule and closes, with the page as it was and what came in meanwhile', async () => {
  open()
  await userEvent.type(screen.getByRole('textbox', { name: 'Message' }), 'half a mess')
  const over = await pressRules()
  expect(over.getByRole('heading', { level: 1, name: title })).toBeInTheDocument()
  await userEvent.type(over.getByRole('searchbox'), second!.title.replace(/\([^)]*\)/g, ''))
  await userEvent.click(within(over.getByRole('region', { name: 'What the search found' })).getAllByRole('link').find(a => a.getAttribute('href') === `/library/${key}/${chapter.id}/${second!.id}`)!)
  await waitFor(() => expect(document.getElementById(`rule-${second!.id}`)).toHaveFocus())
  fireEvent.click(document.body)
  arrive('a door opened')
  expect(location.pathname).toBe('/games/g1')
  expect(document.title).toBe('Friday')
  await close()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(screen.getByRole('textbox', { name: 'Message' })).toHaveValue('half a mess')
  expect(await screen.findByText('News: a door opened')).toBeInTheDocument()
  expect(mounted).toHaveBeenCalledTimes(1)
  expect(gone).not.toHaveBeenCalled()
})

it('opens again at the section that was being read, also one scrolled to', async () => {
  open()
  let over = await pressRules()
  await userEvent.click(over.getAllByRole('link').find(a => a.getAttribute('href') === `/library/${key}/${chapter.id}`)!)
  // Everything up to the second section has gone past the top.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const top = this.id === `rule-${first!.id}` ? -400 : this.id === `rule-${second!.id}` ? 0 : this.id ? 900 : 0
    return { top, bottom: top + 600 } as DOMRect
  })
  fireEvent.scroll(document.querySelector('.rules-over-page')!)
  await close()
  over = await pressRules()
  await waitFor(() => expect(document.getElementById(`rule-${second!.id}`)).toHaveFocus())
})

it('opens the sheet\'s help at its section', async () => {
  open()
  await userEvent.click(screen.getByRole('button', { name: 'Help: Level' }))
  const { label, anchor } = helpFor('level', sheet).rule!
  const link = screen.getByRole('link', { name: `Read the rule: ${label}` })
  expect(link).toHaveAttribute('href', `/library/${key}/${anchor}`)
  await userEvent.click(link)
  const [at, part] = anchor.split('/')
  const found = book.chapters.find(c => c.id === at)!
  expect(await screen.findByRole('heading', { name: part ? found.sections.find(s => s.id === part)!.title : found.title, level: part ? 2 : 1 })).toBeInTheDocument()
  // Escape puts away the book, and the help is still open under it.
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
  await close()
  expect(link).toBeInTheDocument()
})

it('empties the search with Escape before it closes', async () => {
  open()
  const box = (await pressRules()).getByRole('searchbox')
  await userEvent.type(box, 'the')
  // An event that is let through is what the browser closes a dialog on.
  expect(fireEvent.keyDown(box, { key: 'Escape' })).toBe(false)
  expect(box).toHaveValue('')
  expect(fireEvent.keyDown(box, { key: 'Escape' })).toBe(true)
})

it('has no way out of its own book: no Library, and another book opens beside it', async () => {
  open()
  const over = await pressRules()
  expect(over.queryByRole('link', { name: 'Library' })).not.toBeInTheDocument()
  for (const a of over.getAllByRole('link')) if (!a.getAttribute('href')!.startsWith(`/library/${key}`)) expect(a).toHaveAttribute('target', '_blank')
})

it.each(SHELVES.map(s => [s.gameSet, s.books[0]!.title]))('opens the rulebook of %s on its own pages', async (gameSet, name) => {
  open(gameSet)
  expect((await pressRules()).getByRole('heading', { level: 1, name })).toBeInTheDocument()
})

it('offers nothing for a GameSet with no rulebook', async () => {
  const { container } = render(<Help topic="level" sheet={sheet} label="Level" />)
  await userEvent.click(screen.getByRole('button', { name: 'Help: Level' }))
  expect(within(container).queryByRole('link')).not.toBeInTheDocument()
  render(<RulesButton />)
  expect(screen.queryByRole('button', { name: 'Rules' })).not.toBeInTheDocument()
})
