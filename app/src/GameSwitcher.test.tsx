// Picking a game from the name at the top left (VTTER-343), with a second GameSet that is ready.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { aboutOf, registerAbout } from './engine/about.ts'
import { SHELVES } from './engine/books.ts'
import { DEFAULT_GAME_SET } from './engine/gameSets.ts'
import { PRODUCT_NAME } from './product.ts'

const api = { get: vi.fn(), update: vi.fn() }
const showToast = vi.fn()
vi.mock('./api/client.ts', () => ({ profileApi: { get: () => api.get(), update: (p: unknown) => api.update(p) } }))
vi.mock('./engine/toast.ts', () => ({ showToast: (t: unknown) => showToast(t) }))
vi.mock('./useUnread.ts', () => ({ useUnread: () => 0 }))

const { default: GameProvider } = await import('./GameProvider.tsx')
const { default: Shell } = await import('./Shell.tsx')
const { default: GameSetTag } = await import('./GameSetTag.tsx')
const { useGame } = await import('./gameContext.ts')

// Another GameSet with books, so the Library has something to change to.
const OTHER = SHELVES.find(s => s.gameSet !== DEFAULT_GAME_SET)!.gameSet
const HERE = aboutOf(DEFAULT_GAME_SET).label
const auth = { state: { status: 'signedIn', user: { sub: 'me', name: 'Kit' } }, signIn() {}, signOut() {} } as never
const Page = () => { const { shows, ready } = useGame(); return <p>{ready ? 'known' : 'waiting'} {shows(OTHER) ? 'other shows' : 'other hidden'}</p> }
const show = (props: object = {}) => render(<GameProvider account="me"><Shell auth={auth} {...props}><Page /><GameSetTag listed id={OTHER} /></Shell></GameProvider>)
const library = () => screen.getByRole('link', { name: 'Library' }).getAttribute('href')

let undo = () => {}
const offer = (extra: object = {}) => { undo = registerAbout(OTHER, { label: 'Second', tagline: 'Another one', icon: 'second.svg', offered: true, ...extra }) }
beforeEach(() => {
  localStorage.clear(); history.replaceState(null, '', '/'); showToast.mockReset()
  api.get.mockReset().mockResolvedValue({}); api.update.mockReset().mockResolvedValue({})
})
afterEach(() => { cleanup(); undo(); undo = () => {} })

it('is the app’s name and leads Home while there is one game, and asks the API nothing', () => {
  // Whatever ships, exactly one is ready here.
  undo = registerAbout(OTHER, { label: 'Second' })
  show()
  expect(screen.getByRole('link', { name: `${PRODUCT_NAME} home` })).toHaveAttribute('href', '/')
  expect(screen.queryByRole('button', { name: /switch game/ })).toBeNull()
  expect(screen.getByText('known other shows')).toBeInTheDocument()
  expect(screen.getByText(/./, { selector: '.chip-tag' })).toBeInTheDocument()
  expect(api.get).not.toHaveBeenCalled()
})

describe('with two games', () => {
  it('lists them with their lines, marks the one picked, and switches everything to another', async () => {
    offer()
    show()
    await screen.findByText('known other hidden')
    expect(library()).toBe('/library')
    const button = screen.getByRole('button', { name: `${HERE}, switch game` })
    fireEvent.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: new RegExp(`^${HERE}.*${aboutOf(DEFAULT_GAME_SET).tagline}`) })).toHaveAttribute('aria-current', 'true')
    fireEvent.click(screen.getByRole('button', { name: /^Second.*Another one/ }))
    expect(screen.getByText('known other shows')).toBeInTheDocument()
    expect(screen.queryByText('Switch game')).toBeNull()
    expect(screen.getByRole('button', { name: 'Second, switch game' })).toHaveFocus()
    expect(library()).toBe(`/library/${OTHER}`)
    expect(document.querySelector('.chip-tag')).toBeNull()
    expect(api.update).toHaveBeenCalledWith({ gameSet: OTHER })
    expect(showToast).not.toHaveBeenCalled()
  })

  it('waits for the account’s pick on a new device, then opens on it at once', async () => {
    offer()
    api.get.mockResolvedValue({ gameSet: OTHER })
    show()
    expect(screen.getByText(/waiting/)).toBeInTheDocument()
    await screen.findByText('known other shows')
    cleanup()
    api.get.mockReturnValue(new Promise(() => {}))
    show()
    expect(screen.getByText('known other shows')).toBeInTheDocument()
  })

  it('works when the account can’t be read, and says so when a pick isn’t saved', async () => {
    offer()
    api.get.mockRejectedValue(new Error('down')); api.update.mockRejectedValue(new Error('down'))
    show()
    await screen.findByText('known other hidden')
    fireEvent.click(screen.getByRole('button', { name: /switch game/ }))
    fireEvent.click(screen.getByRole('button', { name: /^Second/ }))
    await waitFor(() => expect(showToast).toHaveBeenCalled())
    expect(screen.getByText('known other shows')).toBeInTheDocument()
  })

  it('keeps a pick made before the account answers', async () => {
    offer()
    let answer: (profile: object) => void = () => {}
    api.get.mockReturnValue(new Promise(r => { answer = r }))
    show()
    fireEvent.click(screen.getByRole('button', { name: /switch game/ }))
    fireEvent.click(screen.getByRole('button', { name: /^Second/ }))
    answer({ gameSet: DEFAULT_GAME_SET })
    await Promise.resolve()
    await waitFor(() => expect(screen.getByText('known other shows')).toBeInTheDocument())
  })

  it('closes on Escape and gives the focus back', async () => {
    offer()
    show()
    await screen.findByText(/known/)
    const button = screen.getByRole('button', { name: /switch game/ })
    fireEvent.click(button)
    const second = screen.getByRole('button', { name: /^Second/ })
    second.focus()
    fireEvent.keyDown(second, { key: 'Escape' })
    expect(screen.queryByText('Switch game')).toBeNull()
    expect(button).toHaveFocus()
  })

  it('leaves a page of its own game with that game’s Library and look, and a table with the way Home', async () => {
    offer({ look: { dark: { accent: '#55ccff' } } })
    show({ gameSet: OTHER })
    await screen.findByText('known other hidden')
    expect(library()).toBe(`/library/${OTHER}`)
    expect(document.querySelector('main > style')).toHaveTextContent('--accent:#55ccff')
    cleanup()
    show({ bar: <p>Table</p> })
    expect(screen.getByRole('link', { name: `${PRODUCT_NAME} home` })).toBeInTheDocument()
    expect(document.querySelector('main > style')).toBeNull()
  })
})
