import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Auth } from './auth/useAuth.ts'
import QuickPicks from './QuickPicks.tsx'
import Roller from './Roller.tsx'

vi.mock('./dice/DiceTray.tsx', () => ({ default: () => <p>The tray</p> }))
afterEach(() => { cleanup(); localStorage.clear(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

const panel = (name: string) => within(screen.getByRole('region', { name }))
const next = (value: number) => vi.spyOn(Math, 'random').mockReturnValue(value)

describe('quick picks', () => {
  it('tosses a coin and keeps count', async () => {
    const user = userEvent.setup()
    render(<QuickPicks />)
    const coin = panel('Coin toss')
    next(0)
    await user.click(coin.getByRole('button', { name: 'Toss the coin' }))
    await user.click(coin.getByRole('button', { name: 'Toss the coin' }))
    next(0.9)
    await user.click(coin.getByRole('button', { name: 'Toss the coin' }))
    expect(coin.getByRole('status', { name: /result$/ })).toHaveTextContent('Tails')
    expect(coin.getByRole('status', { name: /result$/ })).toHaveTextContent('Heads 2 · Tails 1')
  })

  it('plays rock paper scissors against the app and keeps score', async () => {
    const user = userEvent.setup()
    render(<QuickPicks />)
    const rps = panel('Rock paper scissors')
    next(0) // The app throws rock.
    await user.click(rps.getByRole('button', { name: 'Paper' }))
    expect(rps.getByRole('status', { name: /result$/ })).toHaveTextContent('You winYou threw paper, the app threw rock. Paper wraps rock.')
    await user.click(rps.getByRole('button', { name: 'Scissors' }))
    expect(rps.getByRole('status', { name: /result$/ })).toHaveTextContent('You loseYou threw scissors, the app threw rock. Rock blunts scissors.')
    await user.click(rps.getByRole('button', { name: 'Rock' }))
    expect(rps.getByRole('status', { name: /result$/ })).toHaveTextContent('A draw')
    expect(rps.getByRole('status', { name: /result$/ })).toHaveTextContent('Won 1 · Lost 1 · Drawn 1')
  })

  it('draws straws for named and unnamed people, and clears them when the numbers change', async () => {
    const user = userEvent.setup()
    render(<QuickPicks />)
    const straws = panel('Straws or lots')
    await user.click(straws.getByRole('button', { name: 'Decrease People' }))
    await user.click(straws.getByRole('button', { name: 'Decrease People' }))
    expect(straws.getByRole('button', { name: 'Increase Short straws' })).toBeDisabled()
    await user.type(straws.getByRole('textbox', { name: 'Name of person 1' }), 'Ada')
    next(0.99) // Nothing moves in the shuffle, so the first person draws short.
    await user.click(straws.getByRole('button', { name: 'Draw straws' }))
    expect(straws.getByRole('status', { name: /result$/ })).toHaveTextContent('Adadrew the short straw.')
    next(0)
    await user.click(straws.getByRole('button', { name: 'Draw straws' }))
    expect(straws.getByRole('status', { name: /result$/ })).toHaveTextContent('Person 2drew the short straw.')
    await user.click(straws.getByRole('button', { name: 'Increase People' }))
    expect(straws.getByRole('status', { name: /result$/ })).not.toHaveTextContent('drew')
  })

  it('draws cards that stay out of the deck until it is shuffled', async () => {
    const user = userEvent.setup()
    render(<QuickPicks />)
    const cards = panel('Draw cards')
    await user.click(cards.getByRole('button', { name: 'Draw a card' }))
    expect(cards.getByRole('status', { name: /result$/ })).toHaveTextContent('51 cards left')
    for (let n = 0; n < 9; n++) await user.click(cards.getByRole('button', { name: 'Increase Cards to draw' }))
    for (let n = 0; n < 6; n++) await user.click(cards.getByRole('button', { name: 'Draw 10 cards' }))
    expect(cards.getByRole('status', { name: /result$/ })).toHaveTextContent('The deck is empty')
    expect(cards.getByRole('button', { name: 'Draw 10 cards' })).toBeDisabled()
    await user.click(cards.getByRole('button', { name: '54, with jokers' }))
    expect(cards.getByRole('status', { name: /result$/ })).toHaveTextContent('54 cards left')
    await user.click(cards.getByRole('button', { name: 'Shuffle' }))
    expect(cards.getByRole('status', { name: /result$/ })).toHaveTextContent('54 cards left')
  })

  it('draws from your own cards, and remembers them on this device', async () => {
    const user = userEvent.setup()
    const { unmount } = render(<QuickPicks />)
    const cards = panel('Draw cards')
    await user.click(cards.getByRole('button', { name: 'Your own' }))
    expect(cards.getByRole('button', { name: 'Draw a card' })).toBeDisabled()
    await user.type(cards.getByRole('textbox', { name: /Your cards/ }), 'Storm{Enter}Storm')
    expect(cards.getByRole('status', { name: 'Cards result' })).toHaveTextContent('2 cards left')
    await user.click(cards.getByRole('button', { name: 'Draw a card' }))
    expect(cards.getByRole('status', { name: 'Cards result' })).toHaveTextContent('Storm1 card left')
    unmount()
    render(<QuickPicks />)
    await user.click(panel('Draw cards').getByRole('button', { name: 'Your own' }))
    expect(panel('Draw cards').getByRole('textbox', { name: /Your cards/ })).toHaveValue('Storm\nStorm')
  })

  it('spins the wheel, and says where it stopped only once it has', () => {
    vi.useFakeTimers()
    render(<QuickPicks />)
    const wheel = panel('Roulette wheel')
    next(0.03) // The second pocket.
    fireEvent.click(wheel.getByRole('button', { name: 'Spin the roulette wheel' }))
    expect(wheel.getByRole('status')).toHaveTextContent('Spinning…')
    expect(wheel.getByRole('button', { name: 'Spin the roulette wheel' })).toBeDisabled()
    act(() => { vi.runAllTimers() })
    expect(wheel.getByRole('status')).toHaveTextContent('32Red')
    fireEvent.click(wheel.getByRole('button', { name: 'Two zeros' }))
    expect(wheel.getByRole('status')).not.toHaveTextContent('32')
  })

  it('spins the slots you write, at once with reduced motion', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }))
    const user = userEvent.setup()
    render(<QuickPicks />)
    const wheel = panel('Spinner wheel')
    await user.type(wheel.getByRole('textbox', { name: /Slots/ }), 'Tea')
    expect(wheel.getByRole('button', { name: 'Spin the spinner' })).toBeDisabled()
    await user.type(wheel.getByRole('textbox', { name: /Slots/ }), '{Enter}Coffee')
    next(0.9)
    await user.click(wheel.getByRole('button', { name: 'Spin the spinner' }))
    expect(wheel.getByRole('status')).toHaveTextContent('Coffee')
  })

  it('is a tab on the roller, and keeps its deck while another tab is open', async () => {
    const user = userEvent.setup()
    const auth: Auth = { state: { status: 'signedOut' }, signIn: vi.fn(), signUp: vi.fn(), signInWith: vi.fn(), signOut: vi.fn() }
    render(<Roller auth={auth} />)
    expect(screen.queryByRole('region', { name: 'Draw cards' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Quick picks' }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Quick Picks')
    await user.click(screen.getByRole('button', { name: 'Draw a card' }))
    await user.click(screen.getByRole('tab', { name: 'Test' }))
    await user.click(screen.getByRole('tab', { name: 'Quick picks' }))
    expect(panel('Draw cards').getByRole('status', { name: /result$/ })).toHaveTextContent('51 cards left')
  })
})
