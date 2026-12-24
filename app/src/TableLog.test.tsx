// The table log (VTTER-88), rendered against a fake API client.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import TableLog from './TableLog.tsx'
import { gamesApi } from './api/client.ts'
import type { LogEntry } from './api/types.ts'

vi.mock('./api/client.ts', () => ({ gamesApi: { log: vi.fn(), say: vi.fn(), setHidden: vi.fn() } }))

const api = vi.mocked(gamesApi)
const entry = (second: number, patch: Partial<LogEntry> = {}): LogEntry => {
  const at = `2026-12-19T12:00:0${second}.000Z`
  return { id: `${at}#aaaaaaaa`, type: 'message', mine: false, author: 'Ana', text: 'hello', createdAt: at, ...patch }
}
const settle = () => act(async () => {})

beforeEach(() => vi.resetAllMocks())
afterEach(cleanup)

describe('TableLog', () => {
  it('shows messages as text with their author, and events without one', async () => {
    api.log.mockResolvedValue({ entries: [entry(1, { text: '<b>hi</b>' }), entry(2, { type: 'event', text: 'The stage changed' })], hasMore: false })
    render(<TableLog gameId="g1" isGm={false} tick={0} />)
    await settle()
    expect(screen.getByText('<b>hi</b>')).toBeInTheDocument()
    expect(screen.getAllByText('Ana')).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Hide' })).toBeNull()
  })

  it('marks an entry only the GM is sent', async () => {
    api.log.mockResolvedValue({ entries: [entry(1, { type: 'event', text: 'A roll', gmOnly: true }), entry(2, { type: 'event', text: 'Another' })], hasMore: false })
    render(<TableLog gameId="g1" isGm tick={0} />)
    await settle()
    expect(screen.getAllByText(/Only you see this/)).toHaveLength(1)
    expect(screen.getByText('A roll').parentElement).toHaveTextContent('Only you see this')
  })

  it('shows a roll as a card, and how it came out only when the API sent that (VTTER-228)', async () => {
    const roll = { who: 'Ash', what: 'Insight (Wits + Insight)', dice: [{ sides: 20, faces: [20] }, { sides: 4, faces: [3], name: 'Snag', minus: true as const }], added: [{ label: 'Wits', value: 2 }], total: 19, natural: 20 }
    api.log.mockResolvedValue({ entries: [entry(1, { type: 'roll', text: 'x', roll }), entry(2, { type: 'roll', text: 'x', roll: { ...roll, who: 'Bryn', results: [{ label: 'Read them', target: { name: 'DC', value: 16 }, degree: 'Well done', tone: 'strong', only: 'all' }] } })], hasMore: false })
    render(<TableLog gameId="g1" isGm tick={0} />)
    await settle()
    const [plain, full] = screen.getAllByRole('listitem')
    expect(plain).toHaveTextContent('Ash Insight (Wits + Insight)')
    expect(plain).toHaveTextContent('Total 19')
    expect(plain).toHaveTextContent('Natural 20')
    expect(plain).not.toHaveTextContent(/against|Only you/)
    expect(screen.getAllByRole('img', { name: 'd4: 3' })).toHaveLength(2)
    // The word comes first, before a number.
    expect(full).toHaveTextContent(/Well done.*Only you see this result.*Bryn.*Total 19 against DC 16: Read them/)
    expect(full).not.toHaveTextContent('Natural')
  })

  it('reads again when the tick moves, and tells a player a message was hidden', async () => {
    api.log.mockResolvedValueOnce({ entries: [entry(1)], hasMore: false })
      .mockResolvedValue({ entries: [entry(1, { text: '', hidden: true })], hasMore: false })
    const { rerender } = render(<TableLog gameId="g1" isGm={false} tick={0} />)
    await settle()
    rerender(<TableLog gameId="g1" isGm={false} tick={1} />)
    await settle()
    expect(screen.queryByText('hello')).toBeNull()
    expect(screen.getByText('Hidden by the Game Master')).toBeInTheDocument()
  })

  it('sends a message and keeps the draft when sending fails', async () => {
    api.log.mockResolvedValue({ entries: [], hasMore: false })
    api.say.mockRejectedValueOnce(new Error('You are sending messages too fast.')).mockResolvedValue(entry(3, { mine: true, text: 'ready' }))
    render(<TableLog gameId="g1" isGm={false} tick={0} />)
    await settle()
    const box = screen.getByLabelText('Message to the table')
    fireEvent.change(box, { target: { value: 'ready' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await settle()
    expect(box).toHaveValue('ready')
    expect(screen.getByRole('alert')).toHaveTextContent('too fast')
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await settle()
    expect(box).toHaveValue('')
    expect(screen.getByText('You')).toBeInTheDocument()
  })

  it('lets the GM hide a message', async () => {
    api.log.mockResolvedValue({ entries: [entry(1)], hasMore: false })
    api.setHidden.mockResolvedValue(entry(1, { hidden: true }))
    render(<TableLog gameId="g1" isGm tick={0} />)
    await settle()
    fireEvent.click(screen.getByRole('button', { name: 'Hide' }))
    await settle()
    expect(api.setHidden).toHaveBeenCalledWith('g1', entry(1).id, true)
    expect(screen.getByRole('button', { name: 'Show' })).toBeInTheDocument()
    expect(screen.getByText('Hidden from players')).toBeInTheDocument()
  })
})
