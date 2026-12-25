// Your dice at the bottom of the stage (VTTER-345): its dice are the GameSet's, a made-up one with a single kind included. The
// 3D scene is a stand-in that says what it was given to hold, and by which pointer.
import { act, cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerTableDice, tableDice, type Picked } from '../../api/src/free-throws.ts'
import shipped from '../../data/gamesets/shipped.json'
import type { Grip } from './dice/stageScene.ts'
import { emptyPool, MAX_PHYSICAL_DICE } from './engine/dicePool.ts'
import { defaultSettings } from './engine/diceStyle.ts'
import type { StageDie } from './engine/sharedDice.ts'
import StageDice, { type DiceInHand } from './StageDice.tsx'

const scene = vi.hoisted(() => ({
  webgl: true, tossed: 0, held: null as null | { dice: readonly StageDie[]; release: () => void; grip?: Grip },
}))
vi.mock('./dice/stageScene.ts', () => ({
  createStageScene: () => {
    if (!scene.webgl) throw new Error('no WebGL')
    return {
      hold: (dice: readonly StageDie[], _: unknown, release: () => void, grip?: Grip) => { scene.held = { dice, release, grip } },
      toss: () => { scene.tossed++; scene.held?.release() },
      throwDice: () => {}, land: () => {}, clear: () => { scene.held = null }, dispose: () => {},
    }
  },
}))

beforeEach(() => Object.assign(scene, { webgl: true, tossed: 0, held: null }))
afterEach(() => { cleanup(); localStorage.clear() })

function Table({ gameSet, onThrow, motion = true, hand }: { gameSet: string; onThrow: (dice: Picked) => Promise<boolean>; motion?: boolean; hand?: DiceInHand }) {
  const [pool, onPool] = useState(emptyPool)
  const [folded, onFold] = useState(false)
  return <StageDice fight={null} throws={[]} motion={motion} hand={hand} tray={{ kinds: tableDice(gameSet), pool, onPool, styles: defaultSettings(), folded, onFold, onThrow }} />
}
const settle = () => act(async () => { await vi.dynamicImportSettled() })
async function show(gameSet: string, over: { motion?: boolean; onThrow?: (dice: Picked) => Promise<boolean> } = {}) {
  const onThrow = vi.fn(over.onThrow ?? (async () => true))
  render(<Table gameSet={gameSet} motion={over.motion} onThrow={onThrow} />)
  await settle()
  return onThrow
}
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const kinds = () => screen.queryAllByRole('button', { name: /^Add a / }).map(b => b.getAttribute('aria-label')!.slice(6))
const add = async (kind: string, times = 1) => { for (let i = 0; i < times; i++) fireEvent.click(button(`Add a ${kind}`)); await settle() }
const loose = () => document.querySelector<HTMLElement>('.stage-loose')
/** jsdom's pointer events carry no pointer, so it is put on. */
async function point(type: 'pointerDown' | 'pointerMove' | 'pointerUp' | 'pointerCancel', x: number) {
  const e = createEvent[type](loose()!)
  for (const [k, value] of Object.entries({ pointerId: 7, isPrimary: true, button: 0, clientX: x, clientY: 0 })) Object.defineProperty(e, k, { value })
  await act(async () => { fireEvent(loose()!, e) })
}
const anyGame = Object.keys(shipped.gameSets)[0]!

describe('the tray on the stage', () => {
  it.each(Object.keys(shipped.gameSets))('offers %s\'s dice', async id => {
    await show(id)
    expect(kinds()).toEqual(tableDice(id))
  })

  it('adds, takes out, rolls and clears, and keeps what was picked after a roll', async () => {
    const remove = registerTableDice('pebblefall', ['d6'])
    const onThrow = await show('pebblefall')
    fireEvent.click(button('Roll'))
    expect(onThrow).not.toHaveBeenCalled()
    await add('d6', MAX_PHYSICAL_DICE + 1)
    expect(button('Add a d6')).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(button(/^Take out a d6/))
    fireEvent.click(button('Roll'))
    fireEvent.click(button('Roll'))
    expect(onThrow.mock.calls).toEqual([[{ d6: MAX_PHYSICAL_DICE - 1 }], [{ d6: MAX_PHYSICAL_DICE - 1 }]])
    fireEvent.click(button('Clear'))
    expect(screen.getByRole('status')).toHaveTextContent('Tap a die to add it')
    // The way to take out the last one goes with it, so the keyboard moves on to the die.
    await add('d6')
    fireEvent.click(button(/^Take out a d6/))
    expect(button('Add a d6')).toHaveFocus()
    remove()
  })

  it('shows how many are in it while it is folded away', async () => {
    await show(anyGame)
    const [kind] = kinds()
    await add(kind!, 2)
    fireEvent.click(button('Fold your dice away'))
    expect(kinds()).toEqual([])
    expect(button(`Open your dice: 2${kind}`)).toHaveTextContent('Dice (2)')
  })

  it.each([['with no motion', { motion: false }, true], ['where 3D can\'t run', {}, false]])('has only the Roll button %s', async (_, over, webgl) => {
    scene.webgl = webgl
    const onThrow = await show(anyGame, over)
    await add(kinds()[0]!)
    expect(loose()).toBeNull()
    fireEvent.click(button('Roll'))
    expect(onThrow).toHaveBeenCalledTimes(1)
  })
})

describe('grabbing dice from the tray', () => {
  it('leaves the stage alone until the dice are picked up, then throws them once as they leave the hand', async () => {
    const onThrow = await show(anyGame)
    const [kind] = kinds()
    await add(kind!, 3)
    await point('pointerDown', 0)
    // A tap, or a shaky finger, doesn't pick them up.
    await point('pointerMove', 3)
    await point('pointerUp', 3)
    await settle()
    expect(scene.held).toBeNull()
    await point('pointerDown', 0)
    await point('pointerMove', 30)
    await settle()
    expect(scene.held).toMatchObject({ grip: { id: 7, gone: false } })
    expect(scene.held!.dice).toHaveLength(3)
    expect(screen.queryByRole('group', { name: 'Dice in your hand' })).toBeNull()
    expect(onThrow).not.toHaveBeenCalled()
    await act(async () => scene.held!.release())
    expect(onThrow.mock.calls).toEqual([[{ [kind!]: 3 }]])
    expect(screen.getByRole('status')).toHaveTextContent(`3${kind}`)
  })

  it('throws them even when they were let go before the stage was ready', async () => {
    const onThrow = await show(anyGame)
    await add(kinds()[0]!)
    await act(async () => {
      for (const [type, x] of [['pointerDown', 0], ['pointerMove', 30], ['pointerUp', 60]] as const) void point(type, x)
    })
    await settle()
    expect(scene.tossed).toBe(1)
    expect(onThrow).toHaveBeenCalledTimes(1)
  })

  it('puts them back when the browser takes the pointer away, or the API says no', async () => {
    const onThrow = await show(anyGame, { onThrow: async () => false })
    await add(kinds()[0]!)
    await point('pointerDown', 0)
    await point('pointerMove', 30)
    await settle()
    await point('pointerCancel', 30)
    expect(scene.held).toBeNull()
    expect(onThrow).not.toHaveBeenCalled()
    await point('pointerDown', 0)
    await point('pointerMove', 30)
    await settle()
    await act(async () => scene.held!.release())
    await settle()
    expect(onThrow).toHaveBeenCalledTimes(1)
    expect(scene.held).toBeNull()
    expect(loose()).not.toHaveClass('away')
  })
})
