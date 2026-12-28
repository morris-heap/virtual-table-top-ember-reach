// The Attributes step of guided creation (VTTER-168): a point-buy with one "Points left" number.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseSheet } from '../../../api/src/sheet.ts'
import { derive, POINTS, withCalling } from '../engine/fixtures/emberreach.ts'
import sparks from '../../../data/gamesets/emberreach/sparks.json'
import type { CharacterSheet } from '../engine/sheet.ts'
import SheetEdit from './SheetEdit.tsx'
import SheetView from './SheetView.tsx'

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

describe('a Spark (VTTER-186)', () => {
  const panel = () => within(screen.getByRole('region', { name: 'Spark' }))
  const [kindled, burning, ignited] = sparks.stages
  const soup = sparks.sparks.find(s => s.name === 'Soup')!

  it('is picked, and shows its Tricks, cost, counter and Spark Test', () => {
    show({ level: 4, attributes: { lore: 2 } })
    fireEvent.change(panel().getByRole('combobox', { name: 'Spark' }), { target: { value: soup.name } })
    for (const { name } of [...soup.tricks, soup.cost, soup.counter]) expect(panel().getByText(`${name}.`)).toBeInTheDocument()
    expect(panel().getByText(`+${2 + kindled!.test}`)).toBeInTheDocument()
  })

  it('is rolled, and says what the die showed', () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0)
    show()
    fireEvent.click(panel().getByRole('button', { name: 'Roll a Spark' }))
    random.mockRestore()
    const { value } = sparks.roll.bands[0]!
    const first = sparks.sparks.find(s => s.type === value)!
    expect(panel().getByRole('combobox', { name: 'Spark' })).toHaveValue(first.name)
    expect(panel().getByRole('status')).toHaveTextContent(`Rolled a 1, ${value}: ${first.name}.`)
    fireEvent.change(panel().getByRole('combobox', { name: 'Spark' }), { target: { value: soup.name } })
    expect(panel().getByRole('status')).toBeEmptyDOMElement()
  })

  it('warns when the level is too low for the stage, and keeps the choice', () => {
    show({ spark: soup.name })
    const stage = () => panel().getByRole('combobox', { name: 'Stage' })
    expect(panel().queryByText(/needs level/)).toBeNull()
    fireEvent.change(stage(), { target: { value: ignited!.id } })
    expect(stage()).toHaveValue(ignited!.id)
    expect(panel().getByText(`${ignited!.name} needs level ${ignited!.level}.`)).toHaveClass('bad')
  })

  it('shows on the sheet only what its stage has unlocked', () => {
    const view = (more: object) => { cleanup(); render(<SheetView sheet={parseSheet({ name: 'Dom', ...more })} portrait={null} />) }
    const shown = (name: string) => screen.queryByText(`${name}.`) !== null
    const [trick, technique, feat] = [soup.tricks[0]!.name, soup.techniques[0]!.name, soup.feat.options[0]!.name]
    const at = (id: string) => { view({ spark: soup.name, sparkStage: id }); return [trick, technique, feat].map(shown) }
    expect(at(kindled!.id)).toEqual([true, false, false])
    expect(at(burning!.id)).toEqual([true, true, false])
    expect(at(ignited!.id)).toEqual([true, true, true])
    view({})
    expect(screen.queryByRole('region', { name: 'Spark' })).toBeNull()
  })
})

describe('a field the sheet keeps but no longer shows (VTTER-355)', () => {
  const player = 'Typed long ago'

  it('has no label, box, help or text when reading or editing', () => {
    const sheet = withCalling(parseSheet({ name: 'Dom', player }), 'Anchor')
    for (const page of [() => <SheetView sheet={sheet} portrait={null} />, () => <Editor start={sheet} />]) {
      const { container, unmount } = render(page())
      expect(screen.queryByText('Player')).toBeNull()
      expect(screen.queryByLabelText('Player')).toBeNull()
      expect(screen.queryByRole('button', { name: /: Player$/ })).toBeNull()
      expect(screen.queryByDisplayValue(player)).toBeNull()
      expect(container).not.toHaveTextContent(player)
      unmount()
    }
  })

  it('keeps its text through an edit and a save', () => {
    const change = vi.fn<(s: CharacterSheet) => void>()
    render(<SheetEdit sheet={parseSheet({ name: 'Dom', player })} change={change} error="" portrait={null} />)
    fireEvent.change(screen.getByDisplayValue('Dom'), { target: { value: 'Dominic' } })
    expect(parseSheet(change.mock.lastCall![0])).toMatchObject({ name: 'Dominic', player })
  })
})
