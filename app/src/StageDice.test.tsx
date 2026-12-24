// Dice on every member's stage (VTTER-234). What each member may see is the API's, so the views come from the engine; the
// 3D scene is a stand-in that says which faces it was asked to land on.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FightView, LiveView } from './api/types.ts'
import type { StageDie } from './engine/sharedDice.ts'
import StageDice, { STAY_MS, type DiceInHand } from './StageDice.tsx'

const thrown = vi.hoisted(() => ({
  all: [] as { dice: readonly StageDie[]; land: () => void }[], webgl: true,
  /** The dice lying in the hand, and what lets go of them. */
  held: null as null | { dice: readonly StageDie[]; release: () => void }, flown: [] as { dice: readonly StageDie[]; land: () => void }[],
}))
vi.mock('./dice/stageScene.ts', () => ({
  createStageScene: () => {
    if (!thrown.webgl) throw new Error('no WebGL')
    return {
      throwDice: (dice: readonly StageDie[], _style: unknown, land: () => void) => { thrown.all.push({ dice, land }) },
      hold: (dice: readonly StageDie[], _style: unknown, release: () => void) => { thrown.held = { dice, release: () => { thrown.held = null; release() } } },
      toss: () => thrown.held?.release(),
      land: (dice: readonly StageDie[], _style: unknown, land: () => void) => { thrown.flown.push({ dice, land }) },
      clear: () => { thrown.held = null }, dispose: () => {},
    }
  },
}))

type Roll = FightView['rolls'][number]
const roll = (n: number, over: Partial<Roll> = {}): Roll =>
  ({ n, who: 'Ana', label: 'Strike', sides: 20, dice: [{ face: 17, wave: 0 }], total: 17, ...over })
/** Only what the stage reads of a fight. */
const view = (...rolls: Roll[]) => ({
  rolls, log: rolls.map(r => ({ n: r.n, text: '' })), labels: { dice: { hot: { name: 'Hot', body: '#aa2200', number: '#ffffff' } } },
}) as unknown as FightView

const faces = () => screen.queryAllByRole('img').map(d => d.getAttribute('aria-label'))
const settle = () => act(async () => { await vi.dynamicImportSettled() })
const land = () => act(async () => thrown.all.at(-1)!.land())
/** A member's page with a fight under way, then the same page once these rolls arrive. */
async function page(rolls: Roll[], props: Partial<Parameters<typeof StageDice>[0]> = {}) {
  const r = render(<StageDice fight={view()} motion={false} {...props} />)
  r.rerender(<StageDice fight={view(...rolls)} motion={false} {...props} />)
  await settle()
  return r
}

beforeEach(() => { thrown.all = []; thrown.flown = []; thrown.held = null; thrown.webgl = true })
afterEach(() => { cleanup(); vi.useRealTimers(); localStorage.clear() })

describe('StageDice', () => {
  const swing = [roll(3), roll(4, { sides: 6, look: 'hot', dice: [{ face: 6, wave: 0 }, { face: 2, wave: 1 }], total: 8 })]

  it('lands the same faces for every member, and says nothing until they land', async () => {
    const landed: unknown[] = []
    for (let member = 0; member < 3; member++) {
      await page(swing, { motion: true })
      landed.push(thrown.all.at(-1)!.dice)
      expect(faces()).toEqual([])
      await land()
      expect(faces()).toEqual(['d20: 17', 'd6: 6', 'd6: 2'])
      cleanup()
    }
    expect(thrown.all).toHaveLength(3)
    expect(landed[1]).toEqual(landed[0])
    expect(landed[2]).toEqual(landed[0])
    expect(landed[0]).toMatchObject([{ kind: 'd20', face: 17, wave: 0 }, { kind: 'd6', face: 6, wave: 0, look: 'hot' }, { kind: 'd6', face: 2, wave: 1, look: 'hot' }])
  })

  it('with motion off shows the faces at once, with the GameSet\'s name for dice that stand out', async () => {
    await page(swing)
    expect(thrown.all).toEqual([])
    const box = within(screen.getByRole('group', { name: 'Dice rolled' }))
    expect(faces()).toEqual(['d20: 17', 'd6: 6', 'd6: 2'])
    box.getByText('Hot')
    box.getByText('= 8')
  })

  it('shows the faces alone where 3D can\'t run', async () => {
    thrown.webgl = false
    await page(swing, { motion: true })
    expect(faces()).toHaveLength(3)
  })

  it('doesn\'t play old rolls when the page opens', async () => {
    const r = render(<StageDice fight={undefined} motion={false} />)
    r.rerender(<StageDice fight={view(...swing)} motion={false} />)
    await settle()
    expect(faces()).toEqual([])
  })

  it('holds the next throw until this one has landed', async () => {
    vi.useFakeTimers()
    const r = await page([roll(3)], { motion: true })
    r.rerender(<StageDice fight={view(roll(3), roll(4, { dice: [{ face: 5, wave: 0 }], total: 5 }))} motion />)
    await settle()
    expect(thrown.all).toHaveLength(1)
    await land()
    expect(faces()).toEqual(['d20: 17'])
    await act(async () => { vi.advanceTimersByTime(2000) })
    expect(thrown.all).toHaveLength(2)
    await land()
    expect(faces()).toEqual(['d20: 5'])
    await act(async () => { vi.advanceTimersByTime(STAY_MS) })
    expect(faces()).toEqual([])
  })

  it('lets the GM show the table a roll only they saw, or clear it', async () => {
    const onShare = vi.fn()
    await page([roll(3, { secret: true }), roll(4)], { onShare })
    fireEvent.click(screen.getByRole('button', { name: 'Show the table' }))
    expect(onShare).toHaveBeenCalledWith([3])
    fireEvent.click(screen.getByRole('button', { name: 'Clear the dice' }))
    expect(faces()).toEqual([])
    cleanup()
    await page([roll(3)], { onShare })
    expect(screen.queryByRole('button', { name: 'Show the table' })).toBeNull()
  })
})

describe('dice in your hand (VTTER-266, VTTER-301)', () => {
  type Throws = NonNullable<LiveView['throws']>
  const throwOf = (n: number, over: Partial<Throws[number]> = {}): Throws[number] => ({
    n, mine: true, total: 13, rolls: [
      { n, who: 'Ash', label: '', sides: 6, dice: [{ face: 4, wave: 0 }, { face: 2, wave: 0 }], total: 6 },
      { n, who: 'Ash', label: '', sides: 20, dice: [{ face: 7, wave: 0 }], total: 7 },
    ], ...over,
  })
  const hand = (over: Partial<DiceInHand> = {}): DiceInHand => ({
    key: 'free 1', free: true, label: 'Your dice.', dice: [{ sides: 6, count: 2 }, { sides: 20, count: 1 }], onThrow: vi.fn(async () => true), ...over,
  })
  const letGo = () => act(async () => thrown.held!.release())
  const inHand = () => screen.queryByRole('group', { name: 'Dice in your hand' })

  it('waits on the stage until thrown, then lands on what the API rolled', async () => {
    const h = hand()
    const r = render(<StageDice fight={null} throws={[]} motion hand={h} />)
    await settle()
    expect(thrown.held!.dice.map(d => d.kind)).toEqual(['d6', 'd6', 'd20'])
    expect(h.onThrow).not.toHaveBeenCalled()
    await letGo()
    expect(h.onThrow).toHaveBeenCalledTimes(1)
    expect(inHand()).toBeNull()
    r.rerender(<StageDice fight={null} throws={[throwOf(5)]} motion hand={null} />)
    await settle()
    expect(thrown.all).toEqual([])
    expect(thrown.flown[0].dice.map(d => d.face)).toEqual([4, 2, 7])
    expect(faces()).toEqual([])
    await act(async () => thrown.flown[0].land())
    expect(faces()).toEqual(['d6: 4', 'd6: 2', 'd20: 7'])
    // Different kinds add up together, once.
    screen.getByText('= 13')
    expect(screen.queryByText('= 6')).toBeNull()
  })

  it('puts the dice back in the hand when the API refuses the throw', async () => {
    render(<StageDice fight={null} throws={[]} motion hand={hand({ onThrow: async () => false })} />)
    await settle()
    await letGo()
    await settle()
    expect(thrown.held).not.toBeNull()
    expect(inHand()).not.toBeNull()
  })

  it('leaves the dice in the hand while someone else\'s roll shows its faces', async () => {
    const h = hand()
    const r = render(<StageDice fight={null} throws={[]} motion hand={h} />)
    await settle()
    r.rerender(<StageDice fight={null} throws={[throwOf(5, { mine: false })]} motion hand={h} />)
    await settle()
    expect(faces()).toHaveLength(3)
    expect(thrown.all).toEqual([])
    expect(thrown.held).not.toBeNull()
  })

  it('takes only the fight\'s dice for a roll in the fight, and holds the next ones after they land', async () => {
    vi.useFakeTimers()
    const swing = hand({ key: 'a', free: false, dice: [{ sides: 20, count: 1 }] })
    const r = render(<StageDice fight={view()} throws={[]} motion hand={swing} />)
    await settle()
    await letGo()
    const damage = hand({ key: 'b', free: false, dice: [{ sides: 6, count: 1, look: 'hot' }] })
    r.rerender(<StageDice fight={view(roll(3))} throws={[throwOf(5, { mine: false })]} motion hand={damage} />)
    await settle()
    expect(thrown.flown[0].dice.map(d => d.face)).toEqual([17])
    expect(thrown.held).toBeNull()
    await act(async () => thrown.flown[0].land())
    await act(async () => { vi.advanceTimersByTime(2000) })
    // The other member's throw had waited its turn.
    await settle()
    expect(thrown.all[0].dice).toHaveLength(3)
    await land()
    await act(async () => { vi.advanceTimersByTime(2000) })
    await settle()
    expect(thrown.held!.dice).toMatchObject([{ kind: 'd6', look: 'hot' }])
  })

  it('throws with a button too, and with no 3D or motion', async () => {
    for (const motion of [true, false]) {
      const h = hand()
      render(<StageDice fight={null} throws={[]} motion={motion} hand={h} />)
      await settle()
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Roll' })))
      expect(h.onThrow).toHaveBeenCalledTimes(1)
      cleanup()
    }
    const onPutBack = vi.fn()
    render(<StageDice fight={null} throws={[]} motion hand={hand({ onPutBack })} />)
    fireEvent.click(screen.getByRole('button', { name: 'Put back' }))
    expect(onPutBack).toHaveBeenCalled()
  })

  it('lets the GM show the table a free throw only they saw', async () => {
    const onShare = vi.fn()
    const r = render(<StageDice fight={null} throws={[]} motion={false} onShare={onShare} />)
    r.rerender(<StageDice fight={null} throws={[throwOf(5, { secret: true })]} motion={false} onShare={onShare} />)
    await settle()
    fireEvent.click(screen.getByRole('button', { name: 'Show the table' }))
    // Negative, so it is never one of the fight's.
    expect(onShare).toHaveBeenCalledWith([-5])
  })
})

describe('a check\'s dice (VTTER-228)', () => {
  it('has the GameSet\'s looks with no fight, the name of the extra die, and the check\'s own total', async () => {
    const looks = { 'check-up': { name: 'Lift', body: '#112233', number: '#ffffff' } }
    const dice = [{ n: 7, who: 'Ash', label: 'Wits', sides: 20, dice: [{ face: 11, wave: 0 }], total: 11 }, { n: 7, who: 'Ash', label: 'Wits', sides: 4, look: 'check-up', dice: [{ face: 3, wave: 0 }], total: 3 }]
    const { rerender } = render(<StageDice fight={null} throws={[]} motion={false} looks={looks} />)
    rerender(<StageDice fight={null} throws={[{ n: 7, mine: false, label: 'Wits', total: 17, rolls: dice }]} motion={false} looks={looks} />)
    await settle()
    const box = screen.getByRole('group', { name: 'Dice rolled' })
    expect(box).toHaveTextContent('Ash')
    expect(box).toHaveTextContent('Lift')
    expect(box.textContent).toMatch(/= 17$|= 17×/)
    expect(box.textContent!.match(/=/g)).toHaveLength(1)
  })

  it('says how it came out before anything else, once the dice land (VTTER-333)', async () => {
    const card = { who: 'Ana', what: 'Strike', dice: [{ sides: 20, faces: [17] }], added: [], total: 17, results: [{ degree: 'It holds', tone: 'success' as const, text: '9 to the reef.' }] }
    const { rerender } = render(<StageDice fight={view()} throws={[]} motion />)
    rerender(<StageDice fight={{ ...view(roll(3)), cards: [{ ...card, rolls: [3] }] }} throws={[]} motion />)
    await settle()
    expect(screen.queryByText('It holds')).toBeNull()
    await land()
    const box = screen.getByRole('group', { name: 'Dice rolled' })
    expect(box.textContent).toMatch(/^It holds9 to the reef\..*Ana.*17/)
    // A check called at the table brings its card with the throw.
    rerender(<StageDice fight={null} throws={[]} motion={false} />)
    rerender(<StageDice fight={null} throws={[{ n: 8, mine: false, label: 'Wits', total: 12, rolls: [roll(8)], card: { ...card, results: [{ degree: 'It breaks', tone: 'failure' }] } }]} motion={false} />)
    await settle()
    expect(await screen.findByText('It breaks', undefined, { timeout: 4000 })).toBeInTheDocument()
  })
})
