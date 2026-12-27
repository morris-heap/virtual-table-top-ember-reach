// Report a problem (VTTER-336): from the user menu, over the page, with what is sent shown first.
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useEffect } from 'react'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import type { Auth } from './auth/useAuth.ts'
import { aboutOf, versionOf } from './engine/about.ts'
import { DEFAULT_GAME_SET } from './engine/gameSets.ts'
import { REPORT_LIMITS } from './engine/report.ts'
import Shell from './Shell.tsx'

const send = vi.fn()
const showToast = vi.fn()
vi.mock('./api/client.ts', async original => ({ ...(await original<object>()), reportsApi: { send: (r: unknown) => send(r) } }))
vi.mock('./engine/toast.ts', () => ({ showToast: (t: unknown) => showToast(t) }))
vi.mock('./useUnread.ts', () => ({ useUnread: () => 0 }))

const GAME = '/games/11111111-1111-4111-8111-111111111111'
const user = { sub: 'sub-ana', name: 'Ana', email: 'ana@example.com' }
const auth = { state: { status: 'signedIn', user }, signOut: vi.fn() } as unknown as Auth
const gone = vi.fn()
function Page() {
  useEffect(() => gone, [])
  return <input aria-label="Message" />
}
const show = (props: object = {}) => render(<Shell auth={auth} {...props}><Page /></Shell>)
const openForm = async () => {
  await userEvent.click(screen.getByRole('button', { name: /Ana/ }))
  await userEvent.click(screen.getByRole('menuitem', { name: 'Report a problem' }))
  return within(screen.getByRole('dialog', { name: 'Report a problem' }))
}

beforeAll(() => {
  // jsdom draws no modal dialogs.
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')) }
})
beforeEach(() => { history.replaceState(null, '', `${GAME}?code=secret`); send.mockResolvedValue(undefined) })
afterEach(() => { cleanup(); sessionStorage.clear(); vi.clearAllMocks() })

it('sends what was written with what it showed, and is back at the same view', async () => {
  show({ gameSet: DEFAULT_GAME_SET })
  await userEvent.type(screen.getByRole('textbox', { name: 'Message' }), 'half a mess')
  const form = await openForm()
  expect(form.getByText(GAME)).toBeInTheDocument()
  expect(form.getByText(`${aboutOf(DEFAULT_GAME_SET).label} ${versionOf(DEFAULT_GAME_SET)}`)).toBeInTheDocument()
  expect(form.getByRole('button', { name: 'Send' })).toBeDisabled()
  await userEvent.type(form.getByRole('textbox'), 'The turn never ended')
  await userEvent.click(form.getByRole('radio', { name: 'Something was confusing' }))
  await userEvent.click(form.getByRole('button', { name: 'Send' }))

  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  // Exactly these: nothing of the account, and nothing of the page but its address.
  expect(send.mock.calls).toEqual([[{
    kind: 'confusing', text: 'The turn never ended', page: GAME, appVersion: __APP_VERSION__, browser: navigator.userAgent,
    screen: `${window.innerWidth} × ${window.innerHeight}`,
  }]])
  expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ kind: 'success' }))
  expect(screen.getByRole('textbox', { name: 'Message' })).toHaveValue('half a mess')
  expect(gone).not.toHaveBeenCalled()
  expect(location.pathname).toBe(GAME)
  expect((await openForm()).getByRole('textbox')).toHaveValue('')
})

it('keeps the text when sending fails, and sends it on the next try', async () => {
  send.mockRejectedValueOnce(new Error("Can't reach the server."))
  show()
  const form = await openForm()
  await userEvent.type(form.getByRole('textbox'), 'It froze')
  await userEvent.click(form.getByRole('button', { name: 'Send' }))
  expect(await form.findByRole('alert')).toHaveTextContent("Can't reach the server.")
  expect(form.getByRole('textbox')).toHaveValue('It froze')
  await userEvent.click(form.getByRole('button', { name: 'Send' }))
  await waitFor(() => expect(send).toHaveBeenCalledTimes(2))
  expect(send.mock.calls[1][0]).toMatchObject({ text: 'It froze' })
})

it('keeps the text when the form is closed or the page reloads, for this account alone', async () => {
  const page = show()
  const form = await openForm()
  await userEvent.type(form.getByRole('textbox'), 'It froze')
  await userEvent.click(form.getByRole('button', { name: 'Close' }))
  page.unmount()
  show()
  expect((await openForm()).getByRole('textbox')).toHaveValue('It froze')
  cleanup()
  show({ auth: { state: { status: 'signedIn', user: { ...user, sub: 'sub-ben' } } } })
  expect((await openForm()).getByRole('textbox')).toHaveValue('')
})

it('says so when it fails after the form was closed', async () => {
  let fail!: (e: Error) => void
  send.mockReturnValueOnce(new Promise((_, no) => { fail = no }))
  show()
  const form = await openForm()
  await userEvent.type(form.getByRole('textbox'), 'It froze')
  await userEvent.click(form.getByRole('button', { name: 'Send' }))
  await userEvent.click(form.getByRole('button', { name: 'Close' }))
  fail(new Error('The server is busy.'))
  await waitFor(() => expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ kind: 'error' })))
  expect((await openForm()).getByRole('textbox')).toHaveValue('It froze')
})

it('names no game on a page that is not a Game, and stops the text at the limit', async () => {
  history.replaceState(null, '', '/maps')
  show({ gameSet: DEFAULT_GAME_SET })
  const form = await openForm()
  expect(form.getByText('/maps')).toBeInTheDocument()
  expect(form.queryByText('Game rules')).not.toBeInTheDocument()
  expect(form.getByRole('textbox')).toHaveAttribute('maxlength', String(REPORT_LIMITS.textMax))
})

it('lets no key typed in it reach the page', async () => {
  const onKey = vi.fn()
  window.addEventListener('keydown', onKey)
  show()
  const form = await openForm()
  onKey.mockClear()
  await userEvent.type(form.getByRole('textbox'), 'a{Enter}b')
  window.removeEventListener('keydown', onKey)
  expect(onKey).not.toHaveBeenCalled()
})
