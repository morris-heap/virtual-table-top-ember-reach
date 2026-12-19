// The Attributes step of guided creation (VTTER-168): a point-buy with one "Points left" number.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { parseSheet } from '../../../api/src/sheet.ts'
import { derive, POINTS, withCalling } from '../engine/fixtures/emberreach.ts'
import type { CharacterSheet } from '../engine/sheet.ts'
import SheetEdit from './SheetEdit.tsx'

afterEach(cleanup)

/** The editor holding its own sheet, as SheetEditor does. */
function Editor({ start }: { start: CharacterSheet }) {
  const [sheet, setSheet] = useState(start)
  return <SheetEdit sheet={sheet} change={setSheet} error="" portrait={null} />
}

/** A level 1 Anchor, made the way the editor makes one: picking the Calling puts its skill ranks on. */
const show = (more: object = {}) =>
  render(<Editor start={withCalling(parseSheet({ name: 'Dom', ...more }), 'Anchor')} />)
const pointsLeft = () => screen.getByText(/^Points left:/).textContent
const raise = (attribute: string) => fireEvent.click(screen.getByRole('button', { name: `Raise ${attribute}` }))
const lower = (attribute: string) => fireEvent.click(screen.getByRole('button', { name: `Lower ${attribute}` }))
const raiseButton = (attribute: string) => screen.getByRole('button', { name: `Raise ${attribute}` })
const lowerButton = (attribute: string) => screen.getByRole('button', { name: `Lower ${attribute}` })
const value = (attribute: string) => screen.getByLabelText(new RegExp(`^${attribute} -?\\d+$`)).textContent

describe('the Attributes step', () => {
  it('shows only the number of points left, starting from /data', () => {
    show()
    expect(pointsLeft()).toBe(`Points left: ${POINTS.points}`)
  })

  it('updates the number on every press', () => {
    show()
    raise('Might')
    expect(pointsLeft()).toBe(`Points left: ${POINTS.points - 1}`)
    raise('Might')
    lower('Might')
    expect(pointsLeft()).toBe(`Points left: ${POINTS.points - 1}`)
  })

  it('gives a point back for one −1, and no second −1', () => {
    show()
    lower('Presence')
    expect(value('Presence')).toBe('−1')
    expect(pointsLeft()).toBe(`Points left: ${POINTS.points + 1}`)
    expect(lowerButton('Presence')).toBeDisabled()
    expect(lowerButton('Lore')).toBeDisabled()
  })

  it('stops at +3, and lets only one Attribute reach it', () => {
    show()
    for (let i = 0; i < POINTS.max; i++) raise('Might')
    expect(value('Might')).toBe('+3')
    expect(raiseButton('Might')).toBeDisabled()
    raise('Grace')
    raise('Grace')
    expect(raiseButton('Grace')).toBeDisabled()
  })

  it("can't overspend", () => {
    show()
    for (const a of ['Might', 'Grace', 'Wits']) { raise(a); raise(a) }
    expect(pointsLeft()).toBe('Points left: 0')
    for (const a of ['Lore', 'Spirit', 'Presence']) expect(raiseButton(a)).toBeDisabled()
  })

  it('applies a fixed Ancestry bonus and shows it inside the total', () => {
    show()
    fireEvent.change(screen.getByLabelText('Ancestry'), { target: { value: 'Stoneborn' } })
    expect(value('Might')).toBe('+1')
    expect(screen.getByText('+1 Stoneborn')).toBeInTheDocument()
    expect(pointsLeft()).toBe(`Points left: ${POINTS.points}`)
  })

  it('asks a Human where the bonus goes, and moves it', () => {
    show({ ancestry: 'Human' })
    const pick = screen.getByLabelText('Human bonus goes to')
    fireEvent.change(pick, { target: { value: 'Wits' } })
    expect(value('Wits')).toBe('+1')
    fireEvent.change(pick, { target: { value: 'Lore' } })
    expect(value('Wits')).toBe('0')
    expect(value('Lore')).toBe('+1')
    expect(pointsLeft()).toBe(`Points left: ${POINTS.points}`)
  })

  it('updates the derived numbers live', () => {
    show()
    raise('Might')
    const grit = derive(parseSheet({ name: 'Dom', calling: 'Anchor', attributes: { might: 1 } })).maxGrit
    const vital = screen.getByText('Max Grit', { exact: false }).closest('.cs-vital') as HTMLElement
    expect(within(vital).getByText(String(grit))).toBeInTheDocument()
  })

  it('shows the Calling and Background ranks on the skill rows, labelled in orange', () => {
    show()
    fireEvent.change(screen.getByLabelText('Background'), { target: { value: 'Drift-farmer' } })
    // Anchor: Melee 2, Athletics 1. Drift-farmer: Nature, Athletics.
    expect(screen.getByLabelText('Melee 2')).toBeInTheDocument()
    expect(screen.getByLabelText('Athletics 2')).toBeInTheDocument()
    expect(screen.getByText('+2 Anchor')).toHaveClass('cs-bonus')
    expect(screen.getAllByText('+1 Drift-farmer')).toHaveLength(2)
    expect(screen.getByText(/^Ranks left:/).textContent).toMatch(/^Ranks left: \d+/)
  })

  it('locks the skills until you choose a Background', () => {
    show()
    expect(screen.getByText('Choose a Background to spend your skill ranks.')).toBeInTheDocument()
    expect(raiseButton('Stealth')).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Background'), { target: { value: 'Drift-farmer' } })
    expect(raiseButton('Stealth')).toBeEnabled()
  })

  it("won't lower a skill below the ranks you were given", () => {
    show({ background: 'My own story' })
    expect(lowerButton('Melee')).toBeDisabled()
    raise('Melee')
    expect(lowerButton('Melee')).toBeEnabled()
  })

  it("won't spend more ranks than you have", () => {
    show({ background: 'My own story' })
    // A made-up Background gives no skills, so its ranks join the free ones.
    let left = Number(screen.getByText(/^Ranks left:/).textContent!.match(/\d+/)![0])
    for (const skill of ['Stealth', 'Notice', 'Insight', 'Craft', 'Nature', 'History']) {
      if (left === 0) break
      raise(skill)
      left--
    }
    expect(screen.getByText(/^Ranks left:/).textContent).toMatch(/^Ranks left: 0/)
    expect(raiseButton('Persuade')).toBeDisabled()
  })

  it('keeps free steppers above level 1', () => {
    show({ level: 3, attributes: { might: 4 } })
    expect(screen.queryByText(/^Points left:/)).toBeNull()
    expect(raiseButton('Might')).toBeEnabled()
    expect(raiseButton('Grace')).toBeEnabled()
  })
})

describe('adding an attack from the weapon table (VTTER-178)', () => {
  it('adds the picked weapon as an attack that can be edited, and keeps free-text attacks', () => {
    show({ attacks: [{ name: 'Harpoon' }] })
    const panel = within(screen.getByRole('region', { name: 'Attacks' }))
    const button = panel.getByRole('button', { name: 'Add weapon' })
    expect(button).toBeDisabled()
    const table = panel.getByLabelText('Weapon table')
    fireEvent.change(table, { target: { value: within(table).getByRole<HTMLOptionElement>('option', { name: /^Pistol/ }).value } })
    fireEvent.click(button)
    const names = () => panel.getAllByLabelText('Weapon / Spell').map(i => (i as HTMLInputElement).value)
    expect(names()).toEqual(['Harpoon', 'Pistol'])
    expect(button).toBeDisabled()
    fireEvent.change(panel.getAllByLabelText('Weapon / Spell')[1], { target: { value: 'Old Thunder' } })
    expect(names()).toEqual(['Harpoon', 'Old Thunder'])
    fireEvent.click(panel.getByRole('button', { name: 'Add attack' }))
    expect(names()).toEqual(['Harpoon', 'Old Thunder', ''])
  })
})
