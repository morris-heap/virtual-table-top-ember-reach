// The Test roller and the landing page, drawn from a GameSet's roller.json and about.json (VTTER-251).
import tokens from '../../data/gamesets/emberreach/tokens.json'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import core from '../../data/core.json'
import type { Auth } from './auth/useAuth.ts'
import Landing from './Landing.tsx'
import Roller from './Roller.tsx'
import { otherRoller } from './engine/fixtures/otherRoller.ts'
import * as rollerRules from './engine/roller.ts'

vi.mock('./dice/DiceTray.tsx', () => ({ default: () => <p>The tray</p> }))

const auth: Auth = { state: { status: 'signedOut' }, signIn: vi.fn(), signUp: vi.fn(), signInWith: vi.fn(), signOut: vi.fn() }
const chips = () => within(screen.getByRole('region', { name: 'Chips' }))
/** Makes the next d20 land on this face. */
const land = (face: number) => vi.spyOn(Math, 'random').mockReturnValue((face - 1) / 20 + 1e-9)

afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('the Test roller', () => {
  it('rolls the Test, names the degree and takes a chip for it', async () => {
    const user = userEvent.setup()
    render(<Roller auth={auth} />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Test Roller')
    expect(screen.getByText(`Emberreach · v${core.version}`)).toBeInTheDocument()
    land(20)
    await user.click(screen.getByRole('button', { name: 'Roll the Test' }))
    // Starts at Attribute 2, Skill rank 1, DC 12: 20 + 2 + 1 = 23.
    const result = screen.getByRole('region', { name: 'Result' })
    expect(result).toHaveClass('result', 'triumph')
    expect(result).toHaveTextContent('d20 20 + 2 + 1 vs DC 12 (+11)')
    expect(screen.getByRole('region', { name: 'Chips' })).toHaveTextContent('1 of 6')
  })

  it('spends chips at the costs in data/core.json, with no change given', async () => {
    const user = userEvent.setup()
    render(<Roller auth={auth} />)
    const dear = tokens.spend.items.find(f => f.cost === 3)!
    const spend = chips().getByRole('button', { name: `${dear.cost} ${dear.effect}` })
    expect(spend).toBeDisabled()
    await user.click(chips().getByRole('button', { name: 'Stoke 2' }))
    await user.click(chips().getByRole('button', { name: 'Stoke 2' }))
    await user.click(spend)
    expect(screen.getByRole('region', { name: 'Chips' })).toHaveTextContent('0 of 6')
  })

  it('settles a bet on the roll: lost to the pot, or raised and kept', async () => {
    const user = userEvent.setup()
    render(<Roller auth={auth} />)
    await user.click(chips().getByRole('button', { name: 'Stoke 2' }))
    await user.click(chips().getByRole('button', { name: 'Bet red' }))
    land(2)
    await user.click(screen.getByRole('button', { name: 'Roll the Test' }))
    expect(screen.getByRole('region', { name: 'Chips' })).toHaveTextContent('0 of 6')
    expect(screen.getByRole('region', { name: 'Chips' })).toHaveTextContent('Lost on bets: 1 red to Dread.')

    await user.click(chips().getByRole('button', { name: 'Stoke 2' }))
    await user.click(chips().getByRole('button', { name: 'Bet red' }))
    // 14 + 3 vs DC 12 is a Strong success: red makes it a Triumph, the chip rides, and it Stokes a white one.
    land(14)
    await user.click(screen.getByRole('button', { name: 'Roll the Test' }))
    expect(screen.getByRole('region', { name: 'Result' })).toHaveClass('triumph')
    expect(screen.getByRole('region', { name: 'Chips' })).toHaveTextContent('2 of 6')
  })

  it('offers a blue chip after a failure', async () => {
    const user = userEvent.setup()
    // The bag's last draws are blue: three draws from the far end of the bag.
    render(<Roller auth={auth} />)
    vi.spyOn(Math, 'random').mockReturnValue(0.999)
    await user.click(chips().getByRole('button', { name: 'Start a session' }))
    land(2)
    await user.click(screen.getByRole('button', { name: 'Roll the Test' }))
    await user.click(screen.getByRole('button', { name: 'Spend a blue one' }))
    expect(screen.getByRole('region', { name: 'Result' })).toHaveClass('cost')
    expect(screen.getByRole('region', { name: 'Chips' })).toHaveTextContent('2 of 6')
  })

  it('adds a white chip for a Wound, up to the cap (VTTER-185)', async () => {
    const user = userEvent.setup()
    render(<Roller auth={auth} />)
    for (let n = 0; n < 6; n++) await user.click(chips().getByRole('button', { name: 'Take a Wound' }))
    expect(screen.getByRole('region', { name: 'Chips' })).toHaveTextContent('6 of 6')
    expect(screen.getByRole('region', { name: 'Chips' })).toHaveTextContent('6 white')
    expect(chips().getByRole('button', { name: 'Take a Wound' })).toBeDisabled()
  })

  it('keeps your chips while the dice tray is open', async () => {
    const user = userEvent.setup()
    render(<Roller auth={auth} />)
    await user.click(chips().getByRole('button', { name: 'Stoke 1' }))
    await user.click(screen.getByRole('tab', { name: 'Dice tray' }))
    expect(await screen.findByText('The tray')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Roll the Test' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Test' }))
    expect(screen.getByRole('region', { name: 'Chips' })).toHaveTextContent('1 of 6')
  })

  it('offers no choice of game while only one has a roller', () => {
    render(<Roller auth={auth} />)
    expect(screen.queryByRole('combobox', { name: 'Game' })).not.toBeInTheDocument()
  })

  it('draws another GameSet with no code change: its own words, no modifier dice and no tokens', async () => {
    const user = userEvent.setup()
    const shipped = rollerRules.rollers()
    const other = rollerRules.readRoller('testset', otherRoller())
    const all = [...shipped, other]
    vi.spyOn(rollerRules, 'rollers').mockReturnValue(all)
    vi.spyOn(rollerRules, 'rollerOf').mockImplementation(id => all.find(r => r.gameSet === id))
    render(<Roller auth={auth} />)
    await user.selectOptions(screen.getByRole('combobox', { name: 'Game' }), 'testset')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Trial Roller')
    expect(screen.getByRole('button', { name: 'Increase Hull' })).toBeInTheDocument()
    expect(screen.queryByText(/Plunder|Peril|Heat|chips|modifier die/i)).not.toBeInTheDocument()
    vi.spyOn(Math, 'random').mockReturnValue(4 / 12 + 1e-9)
    await user.click(screen.getByRole('button', { name: 'Roll the Trial' }))
    expect(screen.getByRole('region', { name: 'Result' })).toHaveTextContent('It holdsYou stay afloat.d12 5 + 4 vs Threat 9 (+0)')
  })
})

describe('the landing page', () => {
  it("shows the default GameSet's pitch, its example roll and what the app offers", () => {
    render(<Landing auth={auth} onGuest={vi.fn()} />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Carry light into the Reach.')
    expect(screen.getByText(`A fantasy tabletop RPG · Rules v${core.version}`)).toBeInTheDocument()
    const card = screen.getByRole('figure', { name: 'Example Test: 21 against DC 16, Strong success' })
    expect(card).toHaveTextContent('d20 17 + Wits 3 + Notice 1')
    expect(card).toHaveTextContent('Beat the DC by 5.')
    expect(card).toHaveTextContent('Your chips')
    for (const title of ['One roll for everything', 'Players roll every die', 'Fail forward', 'Your characters, on every device']) {
      expect(screen.getByRole('heading', { name: title })).toBeInTheDocument()
    }
  })
})
