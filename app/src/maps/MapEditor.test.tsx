// The map editor (VTTER-74): adding objects, the layer tree, editing properties, GM-only, and saving.
// The canvas itself isn't drawn in jsdom; painting is covered by the engine tests (mapModel.paint, mapView), and
// the art drawn over the hexes by mapArt.test.ts (VTTER-119).
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { gameSetOf } from '../engine/gameSets.ts'
import { newMap, type MapDoc } from '../engine/mapModel.ts'
import { storageKey } from '../product.ts'
import { Editor } from './MapEditor.tsx'

beforeAll(() => {
  // jsdom has no canvas; the editor draws nothing and everything else still works.
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as HTMLCanvasElement['getContext']
})
afterEach(cleanup)

const blank = (): MapDoc => ({ ...newMap('Forge corridor', 'small'), id: 'm1', updatedAt: '2026-11-27T00:00:00Z' })

function open(initial = blank(), onSave = vi.fn(async (m: Omit<MapDoc, 'id' | 'updatedAt'>) => ({ ...m, id: 'm1', updatedAt: 'now' }))) {
  render(<Editor initial={initial} onSave={onSave} />)
  return { onSave }
}

const addKind = (kind: string, type: string) => {
  fireEvent.click(within(screen.getByRole('toolbar', { name: 'Add object' })).getByRole('button', { name: new RegExp(kind) }))
  fireEvent.change(screen.getByLabelText('Type', { selector: '.map-type select' }), { target: { value: type } })
  fireEvent.click(screen.getByRole('button', { name: /^Add / }))
}

describe("a map's unit and scale (VTTER-273)", () => {
  const units = gameSetOf('emberreach').units!
  const height = gameSetOf('emberreach').properties.find(p => p.value.measured)!

  it('are shown with its details, and a new unit keeps the real size of what is on it', () => {
    const { onSave } = open({ ...blank(), objects: [{ id: 'o1', kind: 'static', type: 'well', at: [0, 1], props: { [height.name]: 66 } }] })
    expect(screen.getByLabelText('One hex is')).toHaveValue(units[0].start)
    expect(screen.queryByText(/still count each hex/)).toBeNull()
    fireEvent.change(screen.getByLabelText('Unit'), { target: { value: units[1].id } })
    fireEvent.change(screen.getByLabelText('One hex is'), { target: { value: '3' } })
    expect(screen.getByText(new RegExp(`^1 hex = 3 ${units[1].label}`))).toBeInTheDocument()
    expect(screen.getByText(new RegExp(`still count each hex as ${units[0].start} ${units[0].label}`))).toBeInTheDocument()
    fireEvent.click(within(screen.getByRole('tree', { name: 'Layers' })).getByRole('button', { name: /Well/ }))
    expect(screen.getByLabelText(`Value (${units[1].label})`)).toHaveValue(66 / units[1].size)
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSave.mock.calls[0][0]).toMatchObject({ unit: units[1].id, scale: 3, objects: [{ props: { [height.name]: 66 / units[1].size } }] })
  })

  it('takes one undo to go back', () => {
    open()
    fireEvent.change(screen.getByLabelText('Unit'), { target: { value: units[1].id } })
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(screen.getByLabelText('Unit')).toHaveValue(units[0].id)
    expect(screen.getByLabelText('One hex is')).toHaveValue(units[0].start)
  })

  it("can't be saved with a scale that is no number", () => {
    open()
    fireEvent.change(screen.getByLabelText('One hex is'), { target: { value: '' } })
    expect(screen.getByRole('alert')).toHaveTextContent("Fix the map's scale")
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  })
})

describe('the map editor', () => {
  it('adds an object of the chosen kind and type, selects it, and lists it in the layers', () => {
    open()
    addKind('Surface', 'mud')
    const tree = screen.getByRole('tree', { name: 'Layers' })
    expect(within(tree).getByText('Mud')).toBeInTheDocument()
    // Mud is Difficult by default, and Difficult acts now.
    expect(within(tree).getByText('difficult')).toHaveClass('now')
    expect(screen.getByRole('heading', { name: 'Mud' })).toBeInTheDocument()
    expect(screen.getByText('acts now')).toBeInTheDocument()
    // Painting is the next step, so the tool switches to Paint.
    expect(screen.getByRole('button', { name: 'Paint' })).toHaveAttribute('aria-pressed', 'true')
  })

  it("offers only the types, properties and Entities of the map's game (VTTER-141)", () => {
    const { onSave } = open({ ...blank(), ...newMap('Dam', 'small', 30, 30, 'fissionbreak') })
    expect(screen.getByText(/A difficult hex costs 2 hexes of movement/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Enclosure/ }))
    const types = [...screen.getByLabelText('Type', { selector: '.map-type select' }).querySelectorAll('option')].map(o => o.textContent)
    expect(types).toEqual(expect.arrayContaining(['Factory', 'Refinery']))
    expect(types).not.toContain('Village')
    addKind('Entity', 'frame')
    fireEvent.change(screen.getByLabelText('Frame from the Roster'), { target: { value: 'Cadmium' } })
    expect(screen.queryByRole('option', { name: /Weather/ })).toBeNull()
    addKind('Entity', 'vehicle')
    expect(screen.getByText('Vehicles have no stats in the rules yet.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSave.mock.calls[0][0].objects[0]).toMatchObject({ type: 'frame', ref: { frame: 'Cadmium' } })
  })

  it('shows a type its game has retired on an object that still uses it, marked and not offered elsewhere', () => {
    const set = gameSetOf('emberreach')
    const well = set.types.find(t => t.id === 'well')!
    well.retired = true
    try {
      open({ ...blank(), objects: [{ id: 'o1', kind: 'static', type: 'well', at: [0, 1] }] })
      fireEvent.click(within(screen.getByRole('tree', { name: 'Layers' })).getByRole('button', { name: /Well/ }))
      expect(screen.getByRole('option', { name: 'Well (no longer offered)' })).toBeInTheDocument()
      fireEvent.click(within(screen.getByRole('toolbar', { name: 'Add object' })).getByRole('button', { name: /Static Object/ }))
      expect(within(screen.getByLabelText('Type', { selector: '.map-type select' })).queryByRole('option', { name: /Well/ })).toBeNull()
      expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled()
    } finally {
      delete well.retired
    }
  })

  it('nests a new object under the selected Enclosure', () => {
    open()
    addKind('Enclosure', 'cavern')
    addKind('Route', 'wall')
    const tree = screen.getByRole('tree', { name: 'Layers' })
    const cavern = within(tree).getByText('Cavern').closest('li')!
    expect(within(cavern).getByText('Wall')).toBeInTheDocument()
    expect(within(cavern).getByText('Route · edge')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Paint edges' })).toBeInTheDocument()
  })

  it('picks a material next to the type, and shows where each property comes from', async () => {
    const { onSave } = open()
    addKind('Route', 'road')
    expect(screen.getByText('None.')).toBeInTheDocument()
    const material = screen.getByLabelText('Material', { selector: '.map-props select' })
    expect(material).toHaveValue('stone')
    fireEvent.change(material, { target: { value: 'ice' } })
    expect(screen.getAllByText('· from Ice')).toHaveLength(2) // Difficult and Temperature
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('Saved')
    expect(onSave.mock.calls[0][0]).toMatchObject({ gameSet: 'emberreach', objects: [{ type: 'road', material: 'ice' }] })
  })

  it('offers no material for a Surface or an Entity', () => {
    open()
    for (const [kind, type] of [['Surface', 'mud'], ['Entity', 'foe']]) {
      addKind(kind, type)
      expect(screen.queryByLabelText('Material')).toBeNull()
    }
  })

  it('picks the material before adding, and goes back to the own material when the type changes', async () => {
    const { onSave } = open()
    fireEvent.click(screen.getByRole('button', { name: /Route/ }))
    const pick = () => screen.getByLabelText('Material', { selector: '.map-type select' })
    const type = () => screen.getByLabelText('Type', { selector: '.map-type select' })
    expect(pick()).toHaveValue('stone') // the first Route type's own
    fireEvent.change(pick(), { target: { value: 'ice' } })
    fireEvent.click(screen.getByRole('button', { name: /^Add / }))
    expect(screen.getByLabelText('Material', { selector: '.map-props select' })).toHaveValue('ice')
    fireEvent.change(type(), { target: { value: 'trail' } })
    expect(pick()).toHaveValue('earth')
    fireEvent.click(screen.getByRole('button', { name: /^Add / }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('Saved')
    const [first, second] = onSave.mock.calls[0][0].objects
    expect(first).toMatchObject({ type: 'road', material: 'ice' })
    expect(second).not.toHaveProperty('material')
  })

  it('says when the ground above hides what a material does', () => {
    const base = blank()
    open({ ...base, objects: [
      { id: 'o1', kind: 'space', type: 'ice', at: [0, 2] },
      { id: 'o2', kind: 'route', type: 'road', line: 'fill', on: 'o1', at: [0, 1] },
    ] })
    fireEvent.click(within(screen.getByRole('tree', { name: 'Layers' })).getByText('Ice'))
    expect(screen.getByRole('note')).toHaveTextContent('What Ice does is hidden by Road on 1 hex.')
  })

  it('turns a default property off, and marks describing properties as acting later', () => {
    open()
    addKind('Surface', 'forest')
    fireEvent.click(screen.getAllByRole('button', { name: 'Turn off' })[0])
    expect(within(screen.getByRole('tree', { name: 'Layers' })).queryByText('difficult')).toBeNull()
    // Cover (from Forest) acts later.
    expect(screen.getAllByText('acts later').length).toBeGreaterThan(0)
  })

  it('adds a property from the catalog with a value input', () => {
    open()
    addKind('Surface', 'steam-vents')
    fireEvent.change(screen.getByLabelText('Add a property'), { target: { value: 'hidden' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(screen.getByRole('spinbutton', { name: 'Value' })).toHaveValue(12)
  })

  it('plays an audio link, and says so when it does not play (VTTER-290)', () => {
    open()
    addKind('Surface', 'steam-vents')
    fireEvent.change(screen.getByLabelText('Add a property'), { target: { value: 'audio-file' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    const link = screen.getByRole('textbox', { name: /link to an audio file/ })
    expect(screen.queryByLabelText('Play Value')).toBeNull()
    fireEvent.change(link, { target: { value: 'http://example.com/rain.mp3' } })
    expect(screen.queryByLabelText('Play Value')).toBeNull()
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    fireEvent.change(link, { target: { value: 'https://example.com/rain.mp3' } })
    const player = screen.getByLabelText('Play Value')
    expect(player).toHaveAttribute('src', 'https://example.com/rain.mp3')
    expect(player).toHaveAttribute('preload', 'none')
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled()
    fireEvent.error(player)
    expect(screen.getByRole('alert')).toHaveTextContent("didn't play")
    fireEvent.change(link, { target: { value: 'https://example.com/wind.mp3' } })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('marks an object GM-only in the layers', () => {
    open()
    addKind('Surface', 'steam-vents')
    fireEvent.click(screen.getByRole('checkbox', { name: /GM-only/ }))
    expect(within(screen.getByRole('tree', { name: 'Layers' })).getByText('GM')).toBeInTheDocument()
  })

  it('saves the whole map without its id or timestamp, then says Saved', async () => {
    const { onSave } = open()
    addKind('Portal', 'start')
    expect(screen.getByRole('status', { name: '' })).toHaveTextContent('Unsaved changes')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('Saved')
    const body = onSave.mock.calls[0][0]
    expect(body).not.toHaveProperty('id')
    expect(body).not.toHaveProperty('updatedAt')
    expect(body.objects).toEqual([expect.objectContaining({ kind: 'portal', type: 'start' })])
  })

  it('shows the API refusal, and blocks saving a map with no name', async () => {
    open(blank(), vi.fn(async () => { throw new Error('This map is too big to save.') }))
    addKind('Portal', 'exit')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('This map is too big to save.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Map name'), { target: { value: '' } })
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    expect(screen.getByText('Give the map a name.')).toBeInTheDocument()
  })

  it('undoes the last change', () => {
    open()
    addKind('Surface', 'mud')
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(screen.queryByRole('tree', { name: 'Layers' })).toBeNull()
  })

  it('remembers the grid on this device, apart from the one at the table (VTTER-346)', () => {
    localStorage.clear()
    localStorage.setItem(storageKey('grid.table'), '1')
    open()
    expect(screen.getByRole('button', { name: 'Grid' })).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(screen.getByRole('button', { name: 'Grid' }))
    cleanup()
    open()
    expect(screen.getByRole('button', { name: 'Grid' })).toHaveAttribute('aria-pressed', 'true')
    localStorage.clear()
  })

  it('keeps the grid off for viewing, and the Grid toggle turns it on whatever the tool (VTTER-119)', () => {
    open()
    const grid = screen.getByRole('button', { name: 'Grid' })
    expect(grid).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(grid)
    expect(grid).toHaveAttribute('aria-pressed', 'true')
    // Painting shows the grid by itself; switching tools never changes the author's toggle.
    fireEvent.click(screen.getByRole('button', { name: 'Paint' }))
    fireEvent.click(screen.getByRole('button', { name: 'Select' }))
    expect(grid).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(grid)
    expect(grid).toHaveAttribute('aria-pressed', 'false')
    // The canvas is still the map either way.
    expect(screen.getByRole('img', { name: /Hex map/ })).toBeInTheDocument()
  })

  it('offers Starts open on a door, and says what it changes, but never on a wall (VTTER-129)', () => {
    open()
    addKind('Route', 'wall')
    const options = () => [...(screen.getByLabelText('Add a property') as HTMLSelectElement).options].map(o => o.value)
    expect(options()).not.toContain('open')
    addKind('Portal', 'door')
    expect(options()).toContain('open')
    fireEvent.change(screen.getByLabelText('Add a property'), { target: { value: 'open' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    // The door's Blocks (move+sight, from Door) is switched off while it starts open.
    expect(screen.getByRole('note')).toHaveTextContent('While it starts open: off.')
  })

  it('tells the author that joined edges make a double door, only while painting a door (VTTER-208)', () => {
    open()
    addKind('Route', 'wall')
    expect(screen.getByText(/Painting Wall/)).not.toHaveTextContent('double door')
    addKind('Portal', 'door')
    expect(screen.getByText(/Painting Door/)).toHaveTextContent('Paint joined edges for a double door.')
  })

  it('adds a trap as a Static Object that brings its Hazard and Hidden (VTTER-129)', () => {
    open()
    addKind('Static Object', 'spike-pit')
    expect(screen.getByRole('heading', { name: 'Spike pit' })).toBeInTheDocument()
    // Both come from the type, so the panel lists them "from Spike pit"; both act later (VTTER-110).
    expect(screen.getByText('Hazard')).toBeInTheDocument()
    expect(screen.getByText('Hidden')).toBeInTheDocument()
    expect(screen.getAllByText(/from Spike pit/)).toHaveLength(2)
  })

  it('removes an object, moving what sat on it down a layer', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    open()
    addKind('Enclosure', 'cavern')
    addKind('Surface', 'rock-floor')
    fireEvent.click(within(screen.getByRole('tree', { name: 'Layers' })).getByText('Cavern'))
    fireEvent.click(screen.getByRole('button', { name: 'Remove Cavern' }))
    const tree = screen.getByRole('tree', { name: 'Layers' })
    expect(within(tree).queryByText('Cavern')).toBeNull()
    expect(within(tree).getByText('Rock floor')).toBeInTheDocument()
  })
})

describe('map editor refinements (VTTER-207)', () => {
  const save = async (onSave: ReturnType<typeof open>['onSave']) => {
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('Saved')
    return onSave.mock.calls[0][0].objects
  }

  it('offers tree variants grouped by kind of tree, before and after adding', async () => {
    const { onSave } = open()
    fireEvent.click(screen.getByRole('button', { name: /Static Object/ }))
    fireEvent.change(screen.getByLabelText('Type', { selector: '.map-type select' }), { target: { value: 'tree' } })
    const pick = screen.getByLabelText('Variant', { selector: '.map-toolbar select' })
    const groups = [...pick.querySelectorAll('optgroup')].map(g => g.label)
    expect(groups).toEqual(['Broadleaf & shade', 'Evergreens & conifers', 'Fruit & nut', 'Flowering, tropical & distinct'])
    expect(within(pick).getByRole('option', { name: 'Black walnut' })).toBeInTheDocument()
    fireEvent.change(pick, { target: { value: 'oak' } })
    fireEvent.change(screen.getByLabelText('Size', { selector: '.map-toolbar select' }), { target: { value: 'giant' } })
    fireEvent.click(screen.getByRole('button', { name: /^Add / }))
    expect(screen.getByLabelText('Variant', { selector: '.map-props select' })).toHaveValue('oak')
    expect((await save(onSave))[0]).toMatchObject({ type: 'tree', variant: 'oak', size: 'giant' })
  })

  it('adds a Deer as Wildlife, with an Animal list and no foe or NPC to point at', async () => {
    const { onSave } = open()
    fireEvent.click(screen.getByRole('button', { name: /Entity/ }))
    fireEvent.change(screen.getByLabelText('Type', { selector: '.map-type select' }), { target: { value: 'wildlife' } })
    fireEvent.change(screen.getByLabelText('Animal', { selector: '.map-toolbar select' }), { target: { value: 'deer' } })
    fireEvent.click(screen.getByRole('button', { name: /^Add / }))
    expect(screen.getByLabelText('Animal', { selector: '.map-props select' })).toHaveValue('deer')
    expect(screen.queryByText(/from the adventure/)).toBeNull()
    expect(screen.getByText(/never joins a fight/)).toBeInTheDocument()
    expect((await save(onSave))[0]).toMatchObject({ kind: 'entity', type: 'wildlife', variant: 'deer' })
  })

  it('locks a door with the Is locked switch, at a common lock by default', async () => {
    const { onSave } = open()
    addKind('Portal', 'door')
    const locked = screen.getByRole('checkbox', { name: /Is locked/ })
    expect(locked).not.toBeChecked()
    fireEvent.click(locked)
    expect(screen.getByRole('checkbox', { name: /Is locked/ })).toBeChecked()
    expect(screen.getByRole('combobox', { name: 'skill' })).toHaveValue('Sleight')
    expect((await save(onSave))[0].props).toEqual({ locked: { attribute: 'Grace', skill: 'Sleight', dc: 12 } })
  })

  it('shows the Interact trigger, and starts a trap on a chest at Interact', () => {
    open()
    addKind('Static Object', 'chest')
    fireEvent.change(screen.getByLabelText('Add a property'), { target: { value: 'hazard' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    const on = screen.getByRole('combobox', { name: 'on' })
    expect(on).toHaveValue('touch')
    expect(within(on).getByRole('option', { name: 'Interact' })).toBeInTheDocument()
  })

  it('shows in the layers which rooms a passage connects', () => {
    const base = blank()
    open({ ...base, objects: [
      { id: 'r1', kind: 'enclosure', type: 'room', name: 'Room 1', at: [0, 4] },
      { id: 'r2', kind: 'enclosure', type: 'room', name: 'Room 2', at: [60, 4] },
      { id: 'p', kind: 'route', type: 'hallway', line: 'fill', name: 'Passage 1', at: [30, 3], links: ['r1', 'r2'] },
    ] })
    const row = within(screen.getByRole('tree', { name: 'Layers' })).getByText('Passage 1').closest('button')!
    expect(row).toHaveTextContent('Connects Room 1 ↔ Room 2')
  })

  it('links two Magic portals both ways with Leads to', async () => {
    const base = blank()
    const { onSave } = open({ ...base, objects: [
      { id: 'a', kind: 'portal', type: 'magic-portal', name: 'Here', at: [0, 1] },
      { id: 'b', kind: 'portal', type: 'magic-portal', name: 'There', at: [99, 1] },
    ] })
    fireEvent.click(within(screen.getByRole('tree', { name: 'Layers' })).getByText('Here'))
    fireEvent.change(screen.getByLabelText('Leads to'), { target: { value: 'b' } })
    expect((await save(onSave)).map((o: { links?: string[] }) => o.links)).toEqual([['b'], ['a']])
  })
})
