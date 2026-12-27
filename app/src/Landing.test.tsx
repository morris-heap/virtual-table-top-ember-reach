import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Auth } from './auth/useAuth.ts'
import * as aboutRules from './engine/about.ts'
import { DEFAULT_GAME_SET } from './engine/gameSets.ts'
import { rollerOf } from './engine/roller.ts'
import { startDive } from './front/dive.ts'
import Landing from './Landing.tsx'

// The scene needs a graphics chip, which the test's browser doesn't have. front/scroll.test.ts covers where it stands.
vi.mock('./front/dive.ts', () => ({ startDive: vi.fn() }))

const dive = { pause: vi.fn(), sound: vi.fn(), stop: vi.fn() }
const about = aboutRules.aboutOf(DEFAULT_GAME_SET)
const landing = about.landing!
const { check } = rollerOf(DEFAULT_GAME_SET)!
const sample: aboutRules.SampleDef = {
  title: 'An example', natural: check.die, target: check.targets[0].name,
  inputs: Object.fromEntries(check.inputs.map(i => [i.id, { label: i.label, value: 1 }])),
}
let calm = false

function show(error?: string) {
  const auth = { state: { status: 'signedOut', error }, signIn: vi.fn(), signUp: vi.fn(), signInWith: vi.fn() } as unknown as Auth
  const onGuest = vi.fn()
  return { auth, onGuest, ...render(<Landing auth={auth} onGuest={onGuest} />) }
}

beforeEach(() => {
  calm = false
  vi.mocked(startDive).mockReturnValue(dive)
  vi.stubGlobal('matchMedia', () => ({ matches: calm, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

describe('a landing page with a scene', () => {
  it("says everything the default GameSet's page says, in order", () => {
    const { container } = show()
    const text = container.textContent!
    const words = landing.dive!.parts.flatMap(p =>
      p.kind === 'panels' ? p.items.map(i => i.body) : p.kind === 'columns' ? p.items.flatMap(c => [c.title, ...c.points.map(i => i.body)]) : [p.title, ...(p.body ? [p.body] : [])])
    const at = [landing.lead, ...words, landing.callToAction].map(w => text.indexOf(w))
    expect(at).not.toContain(-1)
    expect(at).toEqual([...at].sort((a, b) => a - b))
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(landing.title)
    expect(container).toHaveTextContent(`Rules v${about.rulesVersion}`)
  })

  it('puts each part at its own point of the scene', () => {
    const { container } = show()
    const points = [...container.querySelectorAll<HTMLElement>('[data-at]')].map(s => Number(s.dataset.at))
    expect(points).toEqual([0, ...landing.dive!.parts.map(p => p.at), 10])
  })

  it('signs in, signs up and tries the dice without an account', async () => {
    const user = userEvent.setup()
    const { auth, onGuest } = show()
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(auth.signIn).toHaveBeenCalledOnce()
    for (const button of screen.getAllByRole('button', { name: 'Create free account' })) await user.click(button)
    expect(auth.signUp).toHaveBeenCalledTimes(2)
    await user.click(screen.getByRole('button', { name: /no account needed/ }))
    expect(onGuest).toHaveBeenCalledOnce()
    expect(screen.getByRole('link', { name: 'Characters without an account' })).toHaveAttribute('href', '/characters')
  })

  it('says at the top why a sign-in failed', () => {
    show('That sign-in was cancelled.')
    expect(screen.getByRole('alert')).toHaveTextContent('That sign-in was cancelled.')
  })

  it('pauses, and plays sound only when asked', async () => {
    const user = userEvent.setup()
    dive.sound.mockResolvedValueOnce(true).mockResolvedValueOnce(false)
    show()
    expect(dive.sound).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Pause the motion' }))
    expect(dive.pause).toHaveBeenLastCalledWith(true)
    await user.click(screen.getByRole('button', { name: 'Start the motion' }))
    expect(dive.pause).toHaveBeenLastCalledWith(false)
    await user.click(screen.getByRole('button', { name: 'Play with sound' }))
    expect(screen.queryByRole('button', { name: 'Play with sound' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Turn off the sound' }))
    expect(screen.getByRole('button', { name: 'Turn on the sound' })).toBeInTheDocument()
  })

  it('has nothing to pause for someone who asked for less motion', () => {
    calm = true
    show()
    expect(screen.queryByRole('button', { name: 'Pause the motion' })).not.toBeInTheDocument()
  })

  it('credits the recordings, and stops the scene when the page goes', () => {
    const { unmount } = show()
    const footer = within(screen.getByRole('contentinfo'))
    expect(footer.getByRole('link', { name: 'Luftrum' })).toBeInTheDocument()
    expect(footer.getByRole('link', { name: /CC BY 4.0/ })).toBeInTheDocument()
    unmount()
    expect(dive.stop).toHaveBeenCalledOnce()
  })
})

describe('a landing page with no scene', () => {
  it('is the plain page, from what the GameSet says', () => {
    vi.spyOn(aboutRules, 'aboutOf').mockReturnValue({
      label: 'Trial', rulesVersion: '3', landing: {
        eyebrow: 'A trial game', title: 'Try it.', lead: 'A short pitch.', callToAction: 'Go on.',
        pillars: [{ icon: 'die', title: 'One idea', body: 'Said once.' }], features: [{ title: 'A thing.', body: 'It does it.' }], sample,
      },
    })
    show()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Try it.')
    expect(screen.getByText('A trial game · Rules v3')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'One idea' })).toBeInTheDocument()
    const target = check.targets[0]
    expect(screen.getByRole('figure', { name: new RegExp(`^Example ${check.name}: .* against ${check.targetLabel} ${target.dc}, `) })).toBeInTheDocument()
    expect(startDive).not.toHaveBeenCalled()
  })

  it('tells someone sent to a Game to sign in to join it', () => {
    vi.spyOn(aboutRules, 'aboutOf').mockReturnValue({ label: 'Bare' })
    render(<Landing auth={{ state: { status: 'signedOut' } } as Auth} onGuest={vi.fn()} sent="game" />)
    expect(screen.getByRole('status')).toHaveTextContent('You were sent to a Game.')
  })

  it('still lets people in when the GameSet says nothing about itself', () => {
    vi.spyOn(aboutRules, 'aboutOf').mockReturnValue({ label: 'Bare' })
    show()
    expect(screen.getAllByRole('button', { name: 'Create free account' })).not.toHaveLength(0)
  })
})
