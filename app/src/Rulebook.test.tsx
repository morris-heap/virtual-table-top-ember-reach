import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import books from 'virtual:rulebooks'
import type { Auth } from './auth/useAuth.ts'
import { RULEBOOKS } from './engine/rulebook.ts'
import { useRoute } from './nav.ts'
import Rulebook from './Rulebook.tsx'

const auth = { state: { status: 'signedOut' }, signIn: vi.fn(), signUp: vi.fn() } as unknown as Auth
const { gameSet, label, def } = RULEBOOKS[0]!
const book = (await books[gameSet]!()).default
const chapter = book.chapters.find(c => c.sections.length > 1)!
const section = chapter.sections[1]!

function Page() {
  const route = useRoute()
  return route.name === 'rules' ? <Rulebook auth={auth} gameSet={route.gameSet} chapter={route.chapter} section={route.section} /> : <p>elsewhere</p>
}
const open = async (path: string) => {
  history.replaceState(null, '', path)
  render(<Page />)
  await screen.findByRole('search')
}
beforeEach(() => { Element.prototype.scrollIntoView = vi.fn(); window.scrollTo = vi.fn() })
afterEach(() => { cleanup(); history.replaceState(null, '', '/') })

it('opens for a visitor at the cover, with its version, cards and every chapter', async () => {
  await open('/rules')
  expect(screen.getByRole('heading', { level: 1, name: `The ${label} rulebook` })).toBeInTheDocument()
  expect(screen.getByText(new RegExp(book.sources[0]!.version!.replace('.', '\\.')))).toBeInTheDocument()
  for (const s of def.start!) expect(screen.getByRole('link', { name: `${s.title}${s.body}` })).toHaveAttribute('href', `/rules/${gameSet}/${s.anchor}`)
  const chapters = within(screen.getByRole('heading', { name: 'All chapters' }).closest('section')!).getAllByRole('link')
  expect(chapters).toHaveLength(book.chapters.length)
})

it('opens the other GameSets\' rulebooks with the same page', async () => {
  await open('/rules')
  const other = RULEBOOKS[1]!
  await userEvent.click(screen.getByRole('link', { name: other.label }))
  expect(await screen.findByRole('heading', { level: 1, name: `The ${other.label} rulebook` })).toBeInTheDocument()
})

it('finds a rule by its words and goes to it', async () => {
  await open('/rules')
  await userEvent.type(screen.getByRole('searchbox', { name: 'Search the rules' }), section.title.replace(/\([^)]*\)/g, ''))
  expect(screen.getByRole('status')).toHaveTextContent(/places? for/)
  const hit = within(screen.getByRole('region', { name: 'What the search found' })).getAllByRole('link').find(a => a.getAttribute('href') === `/rules/${gameSet}/${chapter.id}/${section.id}`)!
  await userEvent.click(hit)
  expect(location.pathname).toBe(`/rules/${gameSet}/${chapter.id}/${section.id}`)
  await waitFor(() => expect(document.getElementById(`rule-${section.id}`)).toHaveFocus())
  expect(screen.getByRole('searchbox')).toHaveValue('')
})

it('opens an address at its section, marked in the contents', async () => {
  await open(`/rules/${gameSet}/${chapter.id}/${section.id}`)
  await waitFor(() => expect(document.getElementById(`rule-${section.id}`)).toHaveFocus())
  expect(document.title).toContain(chapter.title)
  const contents = screen.getByRole('navigation', { name: 'Rulebook contents' })
  expect(contents.querySelector('[aria-current=location]')).toHaveAttribute('href', location.pathname)
  expect(contents.querySelector('[aria-current=page]')).toHaveTextContent(chapter.title)
})

it('goes on to the next chapter, and back', async () => {
  await open(`/rules/${gameSet}/${book.chapters[0]!.id}`)
  await userEvent.click(screen.getByRole('link', { name: `Next chapter: ${book.chapters[1]!.title}` }))
  expect(screen.getByRole('heading', { level: 1, name: book.chapters[1]!.title })).toBeInTheDocument()
  act(() => { history.replaceState(null, '', `/rules/${gameSet}`); window.dispatchEvent(new PopStateEvent('popstate')) })
  expect(screen.getByRole('heading', { level: 1, name: `The ${label} rulebook` })).toBeInTheDocument()
})

it('says so when a page or a rulebook isn\'t there', async () => {
  await open(`/rules/${gameSet}/gone`)
  expect(screen.getByRole('status')).toHaveTextContent('isn’t in the rulebook any more')
  act(() => { history.replaceState(null, '', '/rules/nothing'); window.dispatchEvent(new PopStateEvent('popstate')) })
  expect(screen.getByRole('heading', { name: 'No such rulebook' })).toBeInTheDocument()
})
