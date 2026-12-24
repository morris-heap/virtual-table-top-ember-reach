import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import books from 'virtual:books'
import type { Auth } from './auth/useAuth.ts'
import { libraryPath, SHELVES, shelfOf } from './engine/books.ts'
import { DEFAULT_GAME_SET } from './engine/gameSets.ts'
import Library from './Library.tsx'
import { useRoute } from './nav.ts'

const auth = { state: { status: 'signedOut' }, signIn: vi.fn(), signUp: vi.fn() } as unknown as Auth
const { key, title, def } = shelfOf()!.books[0]!
const guarded = SHELVES.flatMap(s => s.books).find(b => b.def.warning)!
const book = (await books[key]!()).default
const chapter = book.chapters.find(c => c.sections.length > 1)!
const section = chapter.sections[1]!

function Page() {
  const route = useRoute()
  return route.name === 'library' ? <Library auth={auth} gameSet={route.gameSet} bookId={route.book} chapter={route.chapter} section={route.section} /> : <p>elsewhere</p>
}
const open = async (path: string) => {
  history.replaceState(null, '', path)
  render(<Page />)
  await screen.findByRole('search')
}
beforeEach(() => { Element.prototype.scrollIntoView = vi.fn(); window.scrollTo = vi.fn() })
afterEach(() => { cleanup(); history.replaceState(null, '', '/'); sessionStorage.clear() })

it.each(SHELVES.map(s => [s.gameSet, s] as const))('shows the books of %s alone, opens one, and goes back to them', async (gameSet, shelf) => {
  await open(libraryPath(gameSet))
  const hrefs = () => within(screen.getByRole('list')).getAllByRole('link').map(a => a.getAttribute('href'))
  const own = shelf.books.map(b => `/library/${b.key}`)
  expect(hrefs()).toEqual(own)
  const [first] = shelf.books
  await userEvent.click(screen.getByRole('link', { name: new RegExp(first!.title) }))
  expect(await screen.findByRole('heading', { level: 1, name: first!.title })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('link', { name: 'Library' }))
  expect(hrefs()).toEqual(own)
})

it('opens on the default GameSet', async () => {
  await open('/library')
  expect(screen.getByText(new RegExp(`Every ${shelfOf(DEFAULT_GAME_SET)!.label} book`))).toBeInTheDocument()
})

it('searches the GameSet\'s books at once, but for one with a warning', async () => {
  await open(libraryPath(guarded.gameSet))
  await userEvent.type(screen.getByRole('searchbox', { name: 'Search every book' }), 'the')
  const found = await screen.findByRole('region', { name: 'What the search found' })
  expect(screen.getByRole('status')).toHaveTextContent(`Not searched: ${guarded.title}`)
  const hrefs = within(found).getAllByRole('link').map(a => a.getAttribute('href')!)
  for (const b of SHELVES.flatMap(s => s.books)) expect(hrefs.some(h => h.startsWith(`/library/${b.key}/`)), b.key).toBe(b.gameSet === guarded.gameSet && !b.def.warning)
})

it('warns before a book with spoilers opens, also at one of its chapters, and once a visit', async () => {
  const at = (await books[guarded.key]!()).default.chapters[0]!
  history.replaceState(null, '', `/library/${guarded.key}/${at.id}`)
  const { unmount } = render(<Page />)
  expect(screen.getByRole('heading', { level: 1, name: guarded.def.warning!.title })).toBeInTheDocument()
  expect(screen.queryByText(at.title)).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Open it anyway' }))
  expect(await screen.findByRole('heading', { level: 1, name: at.title })).toBeInTheDocument()
  unmount()
  render(<Page />)
  expect(await screen.findByRole('heading', { level: 1, name: at.title })).toBeInTheDocument()
})

it('keeps the rulebook\'s old addresses', async () => {
  await open(`/rules/${key.split('/')[0]}/${chapter.id}`)
  expect(screen.getByRole('heading', { level: 1, name: chapter.title })).toBeInTheDocument()
})

it('opens a book for a visitor at its cover, with its version, cards and every chapter', async () => {
  await open(`/library/${key}`)
  expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument()
  expect(screen.getByText(new RegExp(book.sources[0]!.version!.replace('.', '\\.')))).toBeInTheDocument()
  for (const s of def.start!) expect(screen.getByRole('link', { name: `${s.title}${s.body}` })).toHaveAttribute('href', `/library/${key}/${s.anchor}`)
  const chapters = within(screen.getByRole('heading', { name: 'All chapters' }).closest('section')!).getAllByRole('link')
  expect(chapters).toHaveLength(book.chapters.length)
})

it('finds a rule by its words and goes to it', async () => {
  await open(`/library/${key}`)
  await userEvent.type(screen.getByRole('searchbox', { name: 'Search this book' }), section.title.replace(/\([^)]*\)/g, ''))
  expect(screen.getByRole('status')).toHaveTextContent(/places? for/)
  const hit = within(screen.getByRole('region', { name: 'What the search found' })).getAllByRole('link').find(a => a.getAttribute('href') === `/library/${key}/${chapter.id}/${section.id}`)!
  await userEvent.click(hit)
  expect(location.pathname).toBe(`/library/${key}/${chapter.id}/${section.id}`)
  await waitFor(() => expect(document.getElementById(`rule-${section.id}`)).toHaveFocus())
  expect(screen.getByRole('searchbox')).toHaveValue('')
})

it('opens an address at its section, marked in the contents', async () => {
  await open(`/library/${key}/${chapter.id}/${section.id}`)
  await waitFor(() => expect(document.getElementById(`rule-${section.id}`)).toHaveFocus())
  expect(document.title).toContain(chapter.title)
  const contents = screen.getByRole('navigation', { name: 'Contents' })
  expect(contents.querySelector('[aria-current=location]')).toHaveAttribute('href', location.pathname)
  expect(contents.querySelector('[aria-current=page]')).toHaveTextContent(chapter.title)
})

it('goes on to the next chapter, and back', async () => {
  await open(`/library/${key}/${book.chapters[0]!.id}`)
  await userEvent.click(screen.getByRole('link', { name: `Next chapter: ${book.chapters[1]!.title}` }))
  expect(screen.getByRole('heading', { level: 1, name: book.chapters[1]!.title })).toBeInTheDocument()
  act(() => { history.replaceState(null, '', `/library/${key}`); window.dispatchEvent(new PopStateEvent('popstate')) })
  expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument()
})

it('says so when a page or a book isn\'t there', async () => {
  await open(`/library/${key}/gone`)
  expect(screen.getByRole('status')).toHaveTextContent('isn’t in this book any more')
  act(() => { history.replaceState(null, '', '/library/nothing/here'); window.dispatchEvent(new PopStateEvent('popstate')) })
  expect(screen.getByRole('heading', { name: 'No such book' })).toBeInTheDocument()
})
