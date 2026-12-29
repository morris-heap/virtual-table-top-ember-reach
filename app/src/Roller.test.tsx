// The Test roller and the landing page, drawn from a GameSet's roller.json and about.json (VTTER-251).
import tokens from '../../data/gamesets/emberreach/tokens.json'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import core from '../../data/core.json'
import type { Auth } from './auth/useAuth.ts'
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
  it('rolls the Test, names the degree and draws a chip for it', async () => {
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

  /** Draws one chip of this colour, from a bag as the GameSet fills it. */
  const draw = async (user: ReturnType<typeof userEvent.setup>, colour: 'white' | 'red' | 'blue') => {
    const { white, red } = tokens.bag
    const all = Object.values(tokens.bag).reduce((a, b) => a + b, 0)
    // The middle of that colour's part of the bag, whichever few have left it.
    vi.spyOn(Math, 'random').mockReturnValue(({ white: 0, red: white, blue: white + red }[colour] + tokens.bag[colour] / 2) / all)
    await user.click(chips().getByRole('button', { name: 'Draw a chip' }))
  }

  it('spends a chip of the colour asked, or a better one, with no change given', async () => {
    const user = userEvent.setup()
    render(<Roller auth={auth} />)
    const dear = tokens.spend.items.find(i => i.colour === 'blue')!
    const spend = chips().getByRole('button', { name: `Blue ${dear.effect}` })
    await draw(user, 'red')
    await draw(user, 'red')
    // Two reds never add up to a blue.
    expect(spend).toBeDisabled()
    const cheap = tokens.spend.items.find(i => i.colour === 'white')!
    await user.click(chips().getByRole('button', { name: `White ${cheap.effect}` }))
    expect(screen.getByRole('region', { name: 'Chips' })).toHaveTextContent('1 of 6')
    await draw(user, 'blue')
    await user.click(spend)
    expect(screen.getByRole('region', { name: 'Chips' })).toHaveTextContent('1 of 6')
  })

  it('settles a gamble on the roll: lost to the GM, back to the bag, or kept on a natural 20', async () => {
    const user = userEvent.setup()
    render(<Roller auth={auth} />)
    const region = () => screen.getByRole('region', { name: 'Chips' })
    const gamble = async (face: number) => {
      await draw(user, 'red')
      await user.click(chips().getByRole('button', { name: 'Gamble red' }))
      land(face)
      await user.click(screen.getByRole('button', { name: 'Roll the Test' }))
    }
    expect(chips().queryByRole('button', { name: 'Gamble blue' })).toBeNull()
    await gamble(2)
    expect(region()).toHaveTextContent('0 of 6')
    expect(region()).toHaveTextContent('Lost: 1 red to Dread.')

    // 14 + 3 vs DC 12 is a Strong success: red makes it a Triumph and goes back, and the Strong success draws one.
    await gamble(14)
    expect(screen.getByRole('region', { name: 'Result' })).toHaveClass('triumph')
    expect(region()).toHaveTextContent('1 of 6')
    // On a natural 20 it stays, beside the one the roll draws.
    await gamble(20)
    expect(region()).toHaveTextContent('3 of 6')
  })

  it('keeps your chips while the dice tray is open', async () => {
    const user = userEvent.setup()
    render(<Roller auth={auth} />)
    await user.click(chips().getByRole('button', { name: 'Draw a chip' }))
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
