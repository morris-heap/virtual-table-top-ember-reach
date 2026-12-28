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

describe('equipment and the attacks made from it (VTTER-357)', () => {
  const gear = () => within(screen.getByRole('region', { name: 'Gear' }))
  const attacks = () => within(screen.getByRole('region', { name: 'Attacks' }))
  const carry = (option: RegExp) => {
    const list = gear().getByLabelText('Add equipment')
    fireEvent.change(list, { target: { value: within(list).getByRole<HTMLOptionElement>('option', { name: option }).value } })
    fireEvent.click(gear().getByRole('button', { name: 'Add' }))
  }
  const press = (name: string | RegExp) => fireEvent.click(attacks().getByRole('button', { name }))

  it('adds a sword and its attack with no typing, and keeps its numbers up', () => {
    show()
    expect(gear().getByRole('button', { name: 'Add' })).toBeDisabled()
    carry(/sword, axe/)
    press('Add Versatile weapon')
    const card = within(attacks().getByRole('group', { name: 'Versatile weapon' }))
    expect(card.getByLabelText('To hit')).toHaveTextContent('1d20 + 2')
    expect(card.getByLabelText('Damage')).toHaveTextContent('1d8')
    raise('Might')
    expect(card.getByLabelText('To hit')).toHaveTextContent('1d20 + 3')
    expect(card.getByLabelText('Damage')).toHaveTextContent('1d8 + 1')
    fireEvent.click(screen.getByRole('button', { name: 'Raise Melee' }))
    expect(attacks().queryByRole('button', { name: 'Add Versatile weapon' })).toBeNull()
    expect(attacks().getByRole('button', { name: 'Add Versatile weapon, two-handed' })).toBeInTheDocument()
  })

  it('lets a number be typed over, warns with both, and gives it back to the rules', () => {
    show()
    carry(/^Bow/)
    press('Add Bow')
    press('Type over To hit of Bow')
    const box = attacks().getByRole('textbox', { name: 'To hit' })
    expect(box).toHaveFocus()
    fireEvent.change(box, { target: { value: '' } })
    expect(attacks().getByRole('textbox', { name: 'To hit' })).toHaveValue('')
    fireEvent.change(box, { target: { value: '1d20 + 9' } })
    expect(attacks().getByText(/you typed 1d20 \+ 9 and the rules give 1d20 \+ 0/)).toBeInTheDocument()
    press("Use the rules' number for To hit of Bow")
    expect(attacks().queryByText(/you typed/)).toBeNull()
    expect(attacks().getByLabelText('To hit')).toHaveTextContent('1d20 + 0')
  })

  it('shows a property\'s rule when its label is pressed, and puts it away again', () => {
    show()
    carry(/^Pistol/)
    const label = gear().getByRole('button', { name: 'Gunpowder' })
    expect(label).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(label)
    expect(label).toHaveAttribute('aria-expanded', 'true')
    expect(gear().getByText(/Misfire/)).toBeInTheDocument()
    fireEvent.click(label)
    expect(gear().queryByText(/Misfire/)).toBeNull()
  })

  it('leaves an attack written by hand alone until the player links it', () => {
    show({ attacks: [{ name: 'Harpoon', toHit: '+9' }] })
    const from = attacks().getByLabelText('From')
    expect(from).toHaveDisplayValue('Written by hand')
    expect(attacks().getByLabelText('To hit')).toHaveValue('+9')
    fireEvent.change(from, { target: { value: within(from).getByRole<HTMLOptionElement>('option', { name: 'Unarmed' }).value } })
    expect(attacks().getByLabelText('Weapon / Spell')).toHaveValue('Harpoon')
    expect(attacks().getByText(/you typed \+9/)).toBeInTheDocument()
    press('Write your own attack')
    expect(attacks().getAllByLabelText('Weapon / Spell').map(i => (i as HTMLInputElement).value)).toEqual(['Harpoon', ''])
  })

  it('writes the attack out when its weapon is dropped', () => {
    show()
    carry(/^Bow/)
    press('Add Bow')
    fireEvent.change(gear().getByLabelText('Your name for the Bow'), { target: { value: 'Wind' } })
    expect(attacks().getByLabelText('Weapon / Spell')).toHaveValue('Wind')
    fireEvent.click(gear().getByRole('button', { name: 'Remove Wind' }))
    expect(attacks().getByLabelText('From')).toHaveDisplayValue('Written by hand')
    expect(attacks().getByLabelText('Damage')).toHaveValue('1d8')
  })

  it('wears armor in one place, and takes it off', () => {
    show()
    carry(/^Heavy \(plate\)/)
    expect(gear().getByText('Heavy (plate)')).toBeInTheDocument()
    expect(gear().getByRole('button', { name: 'Dodge +3' })).toBeInTheDocument()
    fireEvent.click(gear().getByRole('button', { name: /^Remove Heavy/ }))
    expect(gear().queryByRole('button', { name: 'Dodge +3' })).toBeNull()
  })

  it('takes something written in, with properties of its own', () => {
    show()
    fireEvent.click(gear().getByRole('button', { name: 'Write in an item' }))
    fireEvent.change(gear().getByLabelText('Name of the item'), { target: { value: 'Brass key' } })
    fireEvent.click(gear().getByRole('button', { name: 'Add properties to Brass key' }))
    const box = gear().getByLabelText('Properties of Brass key')
    fireEvent.change(box, { target: { value: 'Warm, ' } })
    expect(box).toHaveValue('Warm, ')
  })

  it('asks for the choice a kit has, then gives it', () => {
    render(<Editor start={withCalling(parseSheet({ name: 'Kes' }), 'Reachblade')} />)
    const choice = gear().getByLabelText('Weapons')
    fireEvent.change(choice, { target: { value: within(choice).getByRole<HTMLOptionElement>('option', { name: 'One versatile weapon' }).value } })
    fireEvent.click(gear().getByRole('button', { name: 'Use the Reachblade kit' }))
    expect(gear().getByLabelText('Your name for the Versatile weapon')).toBeInTheDocument()
    expect(attacks().getByRole('button', { name: 'Add Versatile weapon' })).toBeInTheDocument()
  })

  it('reads the same in the finished sheet: numbers, labels and warnings', () => {
    const from = { source: 'equipment', id: 'i1' }
    render(<SheetView portrait={null} sheet={parseSheet({
      name: 'Dom', armor: 'light', attributes: { grace: 2 }, equipment: [{ id: 'i1', table: 'weapons', row: 'bow', name: 'Wind', count: 1 }],
      attacks: [{ name: 'Wind', damage: 'd8 + 4', from }],
    })} />)
    const table = attacks()
    expect(table.getByRole('cell', { name: /1d20\s\+\s2/ })).toBeInTheDocument()
    expect(table.getByText(/you typed d8 \+ 4 and the rules give 1d8 \+ 2/)).toBeInTheDocument()
    fireEvent.click(table.getByRole('button', { name: 'Range far' }))
    expect(table.getByText(/up to far range away/)).toBeInTheDocument()
    expect(gear().getByText('Light (leather)')).toBeInTheDocument()
    expect(gear().getByText('Wind')).toBeInTheDocument()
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
