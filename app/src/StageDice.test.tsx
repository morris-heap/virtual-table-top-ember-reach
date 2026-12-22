// Dice on every member's stage (VTTER-234). What each member may see is the API's, so the views come from the engine; the
// 3D scene is a stand-in that says which faces it was asked to land on.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FightView } from './api/types.ts'
import type { StageDie } from './engine/sharedDice.ts'
import StageDice, { STAY_MS } from './StageDice.tsx'

const thrown = vi.hoisted(() => ({ all: [] as { dice: readonly StageDie[]; land: () => void }[], webgl: true }))
vi.mock('./dice/stageScene.ts', () => ({
  createStageScene: () => {
    if (!thrown.webgl) throw new Error('no WebGL')
    return { throwDice: (dice: readonly StageDie[], _style: unknown, land: () => void) => { thrown.all.push({ dice, land }) }, clear: () => {}, dispose: () => {} }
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

beforeEach(() => { thrown.all = []; thrown.webgl = true })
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
