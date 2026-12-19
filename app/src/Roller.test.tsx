// The Test roller and the landing page, drawn from a GameSet's roller.json and about.json (VTTER-251).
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
/** Makes the next d20 land on this face. */
const land = (face: number) => vi.spyOn(Math, 'random').mockReturnValue((face - 1) / 20 + 1e-9)

afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('the Test roller', () => {
  it('rolls the Test, names the degree and fills the pool', async () => {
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
    expect(screen.getByLabelText(`1 of ${core.heat.max}`)).toBeInTheDocument()
  })

  it('spends the pool at the costs in data/core.json, and empties it at the end of a scene', async () => {
    const user = userEvent.setup()
    render(<Roller auth={auth} />)
    const heat = within(screen.getByRole('region', { name: 'Heat' }))
    const dear = core.heat.costs.find(c => c.cost === 3)!
    const spend = heat.getByRole('button', { name: `${dear.cost} ${dear.effect}` })
    expect(spend).toBeDisabled()
    for (let i = 0; i < 4; i++) await user.click(heat.getByRole('button', { name: '+1' }))
    await user.click(spend)
    expect(heat.getByLabelText(`1 of ${core.heat.max}`)).toBeInTheDocument()
    await user.click(heat.getByRole('button', { name: 'End scene' }))
    expect(heat.getByLabelText(`0 of ${core.heat.max}`)).toBeInTheDocument()
  })

  it('keeps the pool while the dice tray is open', async () => {
    const user = userEvent.setup()
    render(<Roller auth={auth} />)
    await user.click(screen.getByRole('button', { name: '+1' }))
    await user.click(screen.getByRole('tab', { name: 'Dice tray' }))
    expect(await screen.findByText('The tray')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Roll the Test' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Test' }))
    expect(screen.getByLabelText(`1 of ${core.heat.max}`)).toBeInTheDocument()
  })

  it('offers no choice of game while only one has a roller', () => {
    render(<Roller auth={auth} />)
    expect(screen.queryByRole('combobox', { name: 'Game' })).not.toBeInTheDocument()
  })

  it('draws another GameSet with no code change: its own words, no modifier dice and no pool', async () => {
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
    expect(screen.queryByText(/Plunder|Peril|Heat|modifier die/)).not.toBeInTheDocument()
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
    expect(card).toHaveTextContent('Party Heat')
    for (const title of ['One roll for everything', 'Players roll every die', 'Fail forward', 'Your characters, on every device']) {
      expect(screen.getByRole('heading', { name: title })).toBeInTheDocument()
    }
  })
})
