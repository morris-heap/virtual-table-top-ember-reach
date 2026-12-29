// Checks at the table (VTTER-228): what a player is asked and may stake, and what the GM calls for, sees and settles. The
// words and what may be staked come from the default GameSet's own files.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { gameSettingsOf } from '../../api/src/game-settings.ts'
import type { Game, LiveView } from './api/types.ts'
import CheckCalls from './CheckCalls.tsx'
import { CheckPrompts, SheetRoll } from './CheckRoll.tsx'
import { rulesOf } from './engine/adventure.ts'
import { DEFAULT_GAME_SET } from './engine/gameSets.ts'
import { rollerOf } from './engine/roller.ts'

afterEach(() => { cleanup(); sessionStorage.clear() })

const roller = rollerOf(DEFAULT_GAME_SET)!
const { up, down } = roller.check.modifier!
const tokens = roller.tokens!
const rules = rulesOf(DEFAULT_GAME_SET)
const [attribute] = rules.attributes
const skill = rules.checks.skillLists.flat()[0]
const extra = Object.keys(roller.bets!.colours).find(c => roller.bets!.colours[c].extraUp)!
type Calls = NonNullable<LiveView['calls']>
const prompt = (over: Partial<Calls['prompts'][number]> = {}): Calls['prompts'][number] => ({ n: 4, characterId: 'c1', who: 'Ash', attribute, skill, ups: 0, downs: 0, weighs: [], ...over })
const view = (calls?: Partial<Calls>, held: Record<string, number> = {}): LiveView => ({
  rev: 4, gameSet: DEFAULT_GAME_SET, table: {}, canSetTable: false, stage: { map: false, rev: 0, sceneId: 's1' }, lastChange: null, fight: null,
  characters: ['c1', 'c2'].map(characterId => ({ characterId, canEdit: true, max: {}, numbers: [], state: { [tokens.prop.id]: held } })),
  ...(calls ? { calls: { prompts: [], helps: [], ...calls } } : {}),
}) as unknown as LiveView
const game = {
  gameSet: DEFAULT_GAME_SET, role: 'gm', members: [{ character: { id: 'c1', name: 'Ash' } }, { character: { id: 'c2', name: 'Bryn' } }],
  adventureContent: {
    scenes: [{ id: 's1', checks: [{ id: 'k', label: 'Spot the plank', attribute, skill, dc: rules.checks.difficulties[1].dc, kind: 'group' }] }],
    npcs: [{ id: 'oss', name: 'Oss' }], enemies: [],
  },
} as unknown as Game

describe('a player asked to roll', () => {
  const ask = (v: LiveView) => {
    const p = { change: vi.fn(async () => true), onRoll: vi.fn() }
    render(<CheckPrompts view={v} own="c1" busy={false} {...p} />)
    return p
  }

  it('is told what to roll and what weighs on it, and rolls', () => {
    const p = ask(view({ prompts: [prompt({ ups: 1, downs: 2, hindered: 'Slick floor', helper: { who: 'Bryn', gave: true } })] }))
    const box = screen.getByRole('group', { name: 'The Game Master asks' })
    expect(box).toHaveTextContent(`Roll ${skill} (${attribute} + ${skill})`)
    expect(box).toHaveTextContent(`1 ${up.one}, 2 ${down.many}`)
    expect(box).toHaveTextContent('Slick floor')
    expect(box).toHaveTextContent('Bryn helps')
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    expect(p.onRoll).toHaveBeenCalledWith(expect.objectContaining({
      change: { check: { do: 'roll', n: 4, characterId: 'c1' } },
      dice: [{ sides: roller.check.die, count: 1 }, { sides: roller.check.modifier!.dice[0], count: 1, look: 'check-down' }],
    }))
  })

  it('is told the number to meet only when the API sent it (VTTER-333)', () => {
    ask(view({ prompts: [prompt()] }))
    expect(screen.getByRole('group', { name: 'The Game Master asks' })).not.toHaveTextContent(roller.check.targetLabel)
    cleanup()
    ask(view({ prompts: [prompt({ target: 16 })] }))
    expect(screen.getByRole('group', { name: 'The Game Master asks' })).toHaveTextContent(`(${attribute} + ${skill}) ${roller.check.targetLabel} 16`)
  })

  it('may bet a token they hold, and pick the skill when it is left to them', () => {
    const p = ask(view({ prompts: [prompt({ skill: null })] }, { [extra]: 1 }))
    fireEvent.change(screen.getByLabelText('Which skill fits?'), { target: { value: skill } })
    fireEvent.change(screen.getByLabelText('Before you roll'), { target: { value: `bet:${extra}` } })
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    expect(p.onRoll.mock.calls[0][0]).toMatchObject({
      change: { check: { do: 'roll', skill, stake: { bet: extra } } }, dice: [{ sides: roller.check.die }, { sides: roller.check.modifier!.dice[roller.bets!.colours[extra].extraUp! - 1], look: 'check-up' }],
    })
  })

  it('is offered no stake with nothing to stake, and sees no one else\'s prompt', () => {
    ask(view({ prompts: [prompt()] }))
    expect(screen.queryByLabelText('Before you roll')).toBeNull()
    cleanup()
    ask(view({ prompts: [prompt({ characterId: 'c2' })] }))
    expect(screen.queryByRole('group')).toBeNull()
  })

  it('gives help when asked for it', () => {
    const p = ask(view({ helps: [{ n: 4, characterId: 'c2', who: 'Bryn', helper: 'Ash' }] }))
    fireEvent.click(screen.getByRole('button', { name: 'Help' }))
    expect(p.change).toHaveBeenCalledWith({ check: { do: 'help', n: 4, characterId: 'c2' } })
  })

  it('can roll from the sheet, unless the game has no such rolls', () => {
    const onRoll = vi.fn()
    const { rerender } = render(<SheetRoll view={view({})} own="c1" busy={false} onRoll={onRoll} />)
    fireEvent.change(screen.getByLabelText('Attribute'), { target: { value: attribute } })
    fireEvent.change(screen.getByLabelText('Skill'), { target: { value: skill } })
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }))
    expect(onRoll.mock.calls[0][0].change).toEqual({ check: { do: 'free', characterId: 'c1', attribute, skill } })
    rerender(<SheetRoll view={{ ...view({}), gameSet: 'no-such-game' }} own="c1" busy={false} onRoll={onRoll} />)
    expect(screen.queryByRole('button')).toBeNull()
  })
})

describe('the GM', () => {
  const seat = (over: object = {}) => ({ characterId: 'c1', who: 'Ash', ...over })
  const called = (over: object = {}) => ({ n: 4, label: 'Spot the plank', what: attribute, kind: 'single', dc: 13, seats: [seat()], ...over })
  const show = async (calls: object[] = [], prompts: Calls['prompts'] = []) => {
    const change = vi.fn(async () => true)
    const onRoll = vi.fn()
    render(<CheckCalls game={game} view={view({ called: calls as Calls['called'], prompts })} busy={false} change={change} onRoll={onRoll} />)
    await act(async () => {})
    return { change, onRoll }
  }

  it('calls for a check of the scene with one click, from whoever is ticked', async () => {
    const { change } = await show()
    fireEvent.click(screen.getByLabelText('Bryn'))
    fireEvent.click(screen.getByRole('button', { name: 'Call for Spot the plank' }))
    expect(change).toHaveBeenCalledWith({ check: { do: 'call', call: { label: 'Spot the plank', attribute, skill, kind: 'group', dc: rules.checks.difficulties[1].dc, ups: 0, downs: 0, characterIds: ['c1'] } } })
    fireEvent.click(screen.getByLabelText('Ash'))
    expect(screen.getByRole('button', { name: 'Call for Spot the plank' })).toBeDisabled()
  })

  it('makes one check secret, and the next one not (VTTER-333)', async () => {
    const { change } = await show([called({ secret: true })])
    expect(screen.getByRole('list', { name: 'Called' })).toHaveTextContent('Secret')
    const tick = screen.getByRole('checkbox', { name: /^Secret/ })
    fireEvent.click(tick)
    fireEvent.click(screen.getByRole('button', { name: 'Call for Spot the plank' }))
    expect(change).toHaveBeenLastCalledWith({ check: { do: 'call', call: expect.objectContaining({ secret: true }) } })
    expect(tick).not.toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: 'Everyone rolls' }))
    expect(change).toHaveBeenLastCalledWith({ check: { do: 'call', call: expect.not.objectContaining({ secret: true }) } })
  })

  it('calls for any other, at a number of their own or against someone', async () => {
    const { change } = await show()
    const send = () => screen.getByRole('button', { name: 'Everyone rolls' })
    fireEvent.click(screen.getByRole('radio', { name: new RegExp(rules.checks.difficulties[0].name) }))
    fireEvent.click(send())
    expect(change).toHaveBeenLastCalledWith({ check: { do: 'call', call: expect.objectContaining({ dc: rules.checks.difficulties[0].dc }) } })
    fireEvent.change(screen.getByLabelText('Other'), { target: { value: '0' } })
    expect(send()).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Other'), { target: { value: '14' } })
    fireEvent.change(screen.getByLabelText('Skill'), { target: { value: 'theirs' } })
    fireEvent.click(screen.getByRole('button', { name: 'More' }))
    fireEvent.change(screen.getByLabelText(down.many), { target: { value: '1' } })
    fireEvent.click(send())
    expect(change).toHaveBeenLastCalledWith({ check: { do: 'call', call: expect.objectContaining({ dc: 14, skill: null, downs: 1, kind: 'single', characterIds: ['c1', 'c2'] }) } })
    fireEvent.change(screen.getByLabelText('How they roll'), { target: { value: 'contest' } })
    fireEvent.change(screen.getByLabelText('Against'), { target: { value: 'npcs oss' } })
    fireEvent.click(send())
    expect(change).toHaveBeenLastCalledWith({ check: { do: 'call', call: expect.objectContaining({ kind: 'contest', against: { list: 'npcs', id: 'oss', attribute: rules.checks.default.attribute, bonus: 0 } }) } })
  })

  it('calls for the sheet\'s own rolls, which take no skill (VTTER-347)', async () => {
    const { change } = await show()
    const [own] = roller.table!.rolls
    fireEvent.change(screen.getByLabelText('Skill'), { target: { value: skill } })
    fireEvent.change(screen.getByLabelText('What to roll'), { target: { value: own.name } })
    expect(screen.getByLabelText('Skill')).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Everyone rolls' }))
    expect(change).toHaveBeenLastCalledWith({ check: { do: 'call', call: expect.objectContaining({ attribute: own.name, skill: '' }) } })
  })

  it('says whether players see the number, by the Game\'s setting (VTTER-333)', async () => {
    await show()
    const says = (what: string) => screen.queryByRole('group', { name: `${roller.check.targetLabel}. Players ${what} it.` })
    expect(says("don't see")).not.toBeNull()
    const shows = gameSettingsOf(DEFAULT_GAME_SET).find(s => s.targets.length)!
    cleanup()
    const props = { view: view({ called: [] }), busy: false, change: vi.fn(async () => true), onRoll: vi.fn() }
    render(<CheckCalls game={{ ...game, settings: { [shows.id]: shows.targets[0] } }} {...props} />)
    expect(says('see')).not.toBeNull()
    fireEvent.click(screen.getByRole('checkbox', { name: /^Secret/ }))
    expect(says("don't see")).not.toBeNull()
  })

  it('asks only who is picked, and nobody when none is', async () => {
    await show()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Bryn' }))
    expect(screen.getByRole('button', { name: 'Ask Ash' })).toBeEnabled()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ash' }))
    expect(screen.getByRole('button', { name: 'Pick who rolls' })).toBeDisabled()
  })

  it('sees the total, how it came out and the group, and settles what is left to them', async () => {
    const offers = roller.check.degrees.find(d => d.offers)!
    const { change } = await show([called({
      kind: 'group', group: { need: 1, succeeded: 1, done: true, passed: true },
      seats: [seat({ result: { total: 11, natural: 9, degree: offers.label, tone: offers.tone, hint: '', succeeded: true, offers: offers.offers!.or } })],
    })])
    const list = screen.getByRole('list', { name: 'Called' })
    expect(list).toHaveTextContent(`Ash 11: ${offers.label}`)
    expect(within(list).getByRole('status')).toHaveTextContent('1 of 1 succeeded, 1 needed: the group succeeds')
    fireEvent.click(within(list).getByRole('button', { name: offers.offers!.or }))
    expect(change).toHaveBeenLastCalledWith({ check: { do: 'settle', n: 4, characterId: 'c1', pot: false } })
    fireEvent.click(within(list).getByRole('button', { name: `Take 1 ${tokens.pot!.label}` }))
    expect(change).toHaveBeenLastCalledWith({ check: { do: 'settle', n: 4, characterId: 'c1', pot: true } })
  })

  it('keeps what still needs them and the newest on top, and the rest under Earlier', async () => {
    const done = { total: 11, natural: 9, degree: 'Fine', tone: 'success', hint: '', succeeded: true }
    await show([
      called({ n: 1, label: 'Old' }), called({ n: 2, label: 'To settle', seats: [seat({ result: { ...done, offers: 'Something' } })] }),
      called({ n: 3, label: 'Done', seats: [seat({ result: done })] }), called({ n: 4, label: 'Newest', seats: [seat({ result: done })] }),
    ])
    const labels = (name: string) => [...screen.getByRole('list', { name }).querySelectorAll('.check-row b')].map(b => b.textContent)
    expect(labels('Called')).toEqual(['Newest', 'To settle', 'Old'])
    fireEvent.click(screen.getByText('Earlier'))
    expect(labels('Earlier')).toEqual(['Done'])
  })

  it('names a helper, spends to make it harder, rolls for someone and takes a call back', async () => {
    const { change, onRoll } = await show([called()], [prompt()])
    fireEvent.change(screen.getByLabelText('Who may help'), { target: { value: 'c2' } })
    expect(change).toHaveBeenLastCalledWith({ check: { do: 'helper', n: 4, characterId: 'c1', helper: 'c2' } })
    fireEvent.change(screen.getByLabelText(/They see this/), { target: { value: ' Slick floor ' } })
    fireEvent.click(screen.getByRole('button', { name: `Spend 1 ${tokens.pot!.label}` }))
    expect(change).toHaveBeenLastCalledWith({ check: { do: 'hinder', n: 4, characterId: 'c1', reason: 'Slick floor' } })
    fireEvent.click(screen.getByRole('button', { name: 'Roll for them' }))
    expect(onRoll.mock.calls[0][0].change).toEqual({ check: { do: 'roll', n: 4, characterId: 'c1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Take back' }))
    expect(change).toHaveBeenLastCalledWith({ check: { do: 'cancel', n: 4 } })
  })
})
