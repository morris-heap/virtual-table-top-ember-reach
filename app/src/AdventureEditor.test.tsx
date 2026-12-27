// The adventure editor's foe and NPC Attributes (VTTER-180): an old adventure opens at 0, a value above the tier's cap
// warns, and saving is never blocked by it (decision 2026-12-18). And a scene for play (VTTER-222): an old scene's one
// `text` field opens as GM notes, and checks, rewards and a stage map are added and saved.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import adventureData from '../../data/adventure.json'

/** Saved before VTTER-180: its foe and NPC have no Attributes. Its scene, saved before VTTER-222, has one `text` field. */
const saved = {
  id: 'old', title: 'The Old Bell', summary: '', levelMin: 1, levelMax: 2, visibility: 'private', createdAt: '', updatedAt: '',
  scenes: [{ id: 'bell', title: 'Under the lake', type: 'exploration', text: 'The bell is cursed.', enemies: [], npcs: [] }], hooks: [],
  enemies: [{ id: 'eel', name: 'Lamp Eel', tier: 'standard', defense: 13, grit: 18, attackDc: 12, damage: '2d6', willDc: null, resolve: null, moves: '2', traits: [], dread: [] }],
  npcs: [{ id: 'mara', name: 'Mara', role: 'ferrywoman', attitude: 'wary', description: '', secret: '' }],
}
const save = vi.fn((_id: string, draft: unknown) => Promise.resolve({ ...saved, ...(draft as object) }))

const sagas = { get: vi.fn(), save: vi.fn() }
vi.mock('./nav.ts', () => ({ navigate: vi.fn() }))

vi.mock('./api/client.ts', () => ({
  sagasApi: sagas,
  adventuresApi: { get: () => Promise.resolve(saved), save, remove: vi.fn() },
  profileApi: { get: () => Promise.resolve({ displayName: 'Kit', gameMaster: false }) },
  mapsApi: { list: () => Promise.resolve({ maps: [{ id: '0b6f6a52-7a51-4f43-9d4c-2f7d1a0c9e11', name: 'The vent', size: 'small', width: 10, height: 10, updatedAt: 't', gameSet: 'emberreach' }], limit: 3 }) },
}))
const sceneImages = {
  list: vi.fn(async () => [{ id: 'img-1', name: 'The dock', url: 'https://bucket.test/1' }, { id: 'img-2', name: 'The lake' }]),
  upload: vi.fn(async (_id: string, _file: File) => {}), remove: vi.fn(async (_id: string, _image: string) => {}),
}
vi.mock('./sceneImages.ts', () => ({ sceneImageApi: sceneImages }))
vi.mock('./AdventureLibrary.tsx', () => ({ EnemyLibrary: () => null, NpcLibrary: () => null }))
vi.mock('./AdventureImport.tsx', () => ({ default: () => null }))
vi.mock('./Shell.tsx', () => ({
  default: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
  LoadState: () => <p>Loading</p>,
}))

const { default: AdventureEditor } = await import('./AdventureEditor.tsx')
const { navigate } = await import('./nav.ts')
const { SAGA_LIMITS } = await import('./engine/saga.ts')

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('an adventure written for a Saga (VTTER-318)', () => {
  const SAGA = '11111111-1111-4111-8111-111111111111'
  const entry = (id: string) => ({ source: 'own', id, title: id, summary: '', levelMin: 1, levelMax: 2, visibility: 'private' })
  const saga = (adventures: unknown[], gameSet = 'emberreach') => ({ id: SAGA, title: 'The Long Dark', summary: '', gameSet, visibility: 'friends', adventures, mythosId: null, mythos: null })
  const open = (id: string) => render(<AdventureEditor auth={{} as never} id={id} sagaId={SAGA} />)
  const writeIt = async () => {
    fireEvent.change((await screen.findAllByLabelText('Title'))[0], { target: { value: 'High Tide' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save adventure' }))
    await waitFor(() => expect(navigate).toHaveBeenCalledOnce())
  }

  it('names the Saga, and saves a private adventure in its game to the end of it', async () => {
    sagas.get.mockResolvedValueOnce(saga([entry('a')])).mockResolvedValueOnce(saga([entry('a'), entry('b')])) // b came while writing
    sagas.save.mockResolvedValue({})
    open('new')
    expect(await screen.findByText('The Long Dark')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to the Saga' })).toHaveAttribute('href', `/sagas/${SAGA}`)
    expect(sagas.save).not.toHaveBeenCalled()
    await writeIt()
    const [id, draft] = save.mock.calls[0]
    expect(draft).toMatchObject({ title: 'High Tide', gameSet: 'emberreach', visibility: 'private' })
    expect(sagas.save).toHaveBeenCalledExactlyOnceWith(SAGA, expect.objectContaining({
      title: 'The Long Dark', visibility: 'friends', adventures: ['a', 'b', id].map(x => ({ source: 'own', id: x })),
    }))
    expect(navigate).toHaveBeenCalledWith(`/sagas/${SAGA}/adventures/${id}`, { replace: true })
  })

  it('keeps the saved adventure when adding it to the Saga fails', async () => {
    sagas.get.mockResolvedValue(saga([]))
    sagas.save.mockRejectedValue(new Error('No'))
    open('new')
    await writeIt()
    expect(save).toHaveBeenCalledOnce()
    expect(navigate).toHaveBeenCalledWith(`/sagas/${SAGA}/adventures/${save.mock.calls[0][0]}`, { replace: true })
  })

  it('leaves the Saga alone when the adventure itself is not saved', async () => {
    sagas.get.mockResolvedValue(saga([]))
    save.mockRejectedValueOnce(new Error('The server is resting.'))
    open('new')
    fireEvent.change(await screen.findByLabelText('Title'), { target: { value: 'High Tide' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save adventure' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('The server is resting.')
    expect(sagas.save).not.toHaveBeenCalled()
    expect(navigate).not.toHaveBeenCalled()
  })

  it('says whether the saved adventure is in the Saga', async () => {
    sagas.get.mockResolvedValue(saga([entry('old')]))
    open('old')
    expect(await screen.findByText(/^In the Saga/)).toHaveTextContent('In the Saga The Long Dark. Back to the Saga')
    cleanup()
    sagas.get.mockResolvedValue(saga([]))
    open('old')
    expect(await screen.findByRole('alert')).toHaveTextContent("This adventure is saved, but it isn't in the Saga The Long Dark. You can add it from the list there.")
    cleanup()
    sagas.get.mockRejectedValue(new Error('No'))
    open('old')
    expect(await screen.findByRole('alert')).toHaveTextContent("This adventure is saved, but its Saga couldn't be opened")
    expect(screen.getAllByLabelText('Title')[0]).toHaveValue('The Old Bell')
  })

  it("opens no editor for a full Saga, or in a game that isn't played from adventures", async () => {
    sagas.get.mockResolvedValue(saga(Array.from({ length: SAGA_LIMITS.maxAdventures }, (_, i) => entry(`a${i}`))))
    open('new')
    expect(await screen.findByText(/A Saga can hold at most/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save adventure' })).toBeNull()
    cleanup()
    sagas.get.mockResolvedValue(saga([], 'fissionbreak'))
    open('new')
    expect(await screen.findByText(/isn't played from adventures/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save adventure' })).toBeNull()
  })
})

describe('foe and NPC Attributes in the editor', () => {
  it('opens an adventure saved without Attributes, with 0 in each', async () => {
    render(<AdventureEditor auth={{} as never} id="old" />)
    expect(await screen.findByLabelText('Enemy 1 Wits')).toHaveValue(0)
    expect(screen.getByRole('button', { name: 'Export' })).toBeInTheDocument()
    expect(screen.getByLabelText('NPC 1 Presence')).toHaveValue(0)
  })

  it("warns above a Standard foe's cap, and still saves the value", async () => {
    const over = adventureData.foeAttributes.max.standard + 1
    render(<AdventureEditor auth={{} as never} id="old" />)
    fireEvent.change(await screen.findByLabelText('Enemy 1 Wits'), { target: { value: String(over) } })
    expect(screen.getByText(/is above the/)).toHaveTextContent(`Lamp Eel's Wits +${over} is above the +${adventureData.foeAttributes.max.standard} cap for a Standard foe.`)

    const button = screen.getByRole('button', { name: 'Save adventure' })
    expect(button).toBeEnabled()
    fireEvent.click(button)
    await waitFor(() => expect(save).toHaveBeenCalledOnce())
    const draft = save.mock.calls[0][1] as { enemies: { attributes: Record<string, number> }[]; npcs: { attributes: Record<string, number> }[] }
    expect(draft.enemies[0].attributes).toEqual({ might: 0, grace: 0, wits: over, lore: 0, spirit: 0, presence: 0 })
    expect(draft.npcs[0].attributes).toEqual({ might: 0, grace: 0, wits: 0, lore: 0, spirit: 0, presence: 0 })
  })
})

describe("the foe stat block's GameSet fields (VTTER-248)", () => {
  it('edits a number field and a lines field from the GameSet, and saves them with the adventure\'s GameSet', async () => {
    render(<AdventureEditor auth={{} as never} id="old" />)
    const [number, , , , optional] = (await import('./engine/adventure.ts')).rulesOf().foe.fields
    fireEvent.change(await screen.findByLabelText(number.label), { target: { value: '21' } })
    fireEvent.change(screen.getByLabelText(`${optional.label} (optional)`), { target: { value: '' } })
    const lines = (await import('./engine/adventure.ts')).rulesOf().foe.fields.filter(f => f.type === 'lines')
    fireEvent.change(screen.getByLabelText(`${lines[0].label} (one per line)`), { target: { value: 'One\n \nTwo' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save adventure' }))
    await waitFor(() => expect(save).toHaveBeenCalledOnce())
    const draft = save.mock.calls[0][1] as Record<string, unknown> & { enemies: Record<string, unknown>[] }
    expect(draft.gameSet).toBe('emberreach') // saved before VTTER-248: the default GameSet
    expect(draft.enemies[0][number.id]).toBe(21)
    expect(draft.enemies[0][optional.id]).toBeNull()
    expect(draft.enemies[0][lines[0].id]).toEqual(['One', 'Two'])
  })
})

describe('a scene for play in the editor (VTTER-222)', () => {
  const MAP_ID = '0b6f6a52-7a51-4f43-9d4c-2f7d1a0c9e11'

  it("opens an old scene's text as GM notes, never as read-aloud text", async () => {
    render(<AdventureEditor auth={{} as never} id="old" />)
    expect(await screen.findByLabelText(/GM notes/)).toHaveValue('The bell is cursed.')
    expect(screen.getByLabelText(/Read-aloud text/)).toHaveValue('')
  })

  it('adds a check, a reward and a stage map, and saves them', async () => {
    render(<AdventureEditor auth={{} as never} id="old" />)
    fireEvent.change(await screen.findByLabelText(/Read-aloud text/), { target: { value: 'Cold water closes over you.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add check' }))
    fireEvent.change(screen.getByLabelText('Scene 1 check 1 label'), { target: { value: 'Find the clapper' } })
    fireEvent.change(screen.getByLabelText('Scene 1 check 1 DC'), { target: { value: '16' } })
    fireEvent.change(screen.getByLabelText('Scene 1 check 1 kind'), { target: { value: 'group' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add reward' }))
    fireEvent.change(screen.getByLabelText('Scene 1 reward 1'), { target: { value: 'A bronze clapper' } })
    await screen.findByRole('option', { name: 'Map: The vent' })
    fireEvent.change(screen.getByLabelText('Scene 1 stage'), { target: { value: MAP_ID } })

    fireEvent.click(screen.getByRole('button', { name: 'Save adventure' }))
    await waitFor(() => expect(save).toHaveBeenCalledOnce())
    const scene = (save.mock.calls[0][1] as { scenes: Record<string, unknown>[] }).scenes[0]
    expect(scene).not.toHaveProperty('text')
    expect(scene).toMatchObject({
      readAloud: 'Cold water closes over you.',
      gmNotes: 'The bell is cursed.',
      checks: [{ label: 'Find the clapper', dc: 16, kind: 'group' }],
      rewards: [{ kind: adventureData.rewardKinds[0], text: 'A bronze clapper' }],
      stage: { kind: 'map', map: { source: 'own', id: MAP_ID } },
    })
  })
})

describe("an adventure's images in the editor (VTTER-223)", () => {
  const stage = () => (save.mock.calls[0][1] as { scenes: { stage: unknown }[] }).scenes[0].stage
  const open = async () => {
    render(<AdventureEditor auth={{} as never} id="old" />)
    await screen.findByText('2 of ' + adventureData.limits.maxImages)
  }
  const pick = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
  const saveIt = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Save adventure' }))
    await waitFor(() => expect(save).toHaveBeenCalledOnce())
  }

  it('puts one image on a scene', async () => {
    await open()
    pick('Scene 1 stage', 'image')
    pick('Scene 1 image', 'img-2')
    await saveIt()
    expect(stage()).toEqual({ kind: 'image', imageId: 'img-2' })
  })

  it('puts a slide deck on a scene, in the order the author picks', async () => {
    await open()
    pick('Scene 1 stage', 'slides')
    expect(screen.getByRole('button', { name: 'Remove scene 1 slide 1' })).toBeDisabled() // a deck is never empty
    fireEvent.click(screen.getByRole('button', { name: 'Add a slide to scene 1' }))
    fireEvent.click(screen.getByRole('button', { name: 'Move scene 1 slide 2 up' }))
    await saveIt()
    expect(stage()).toEqual({ kind: 'slides', imageIds: ['img-2', 'img-1'] })
  })

  it('uploads images, says whose licensing it is, and removes only one no scene shows', async () => {
    await open()
    expect(screen.getByText(/their licensing is your responsibility/)).toBeInTheDocument()
    const files = [new File(['x'], 'a.png'), new File(['y'], 'b.png')]
    fireEvent.change(screen.getByLabelText('Images to upload'), { target: { files } })
    await waitFor(() => expect(sceneImages.list).toHaveBeenCalledTimes(2))
    expect(sceneImages.upload.mock.calls).toEqual([['old', files[0]], ['old', files[1]]])
    pick('Scene 1 stage', 'image')
    expect(screen.queryByRole('button', { name: 'Remove the image The dock' })).not.toBeInTheDocument()
    expect(screen.getByText('In scene 1')).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: 'Remove the image The lake' }))
    await waitFor(() => expect(sceneImages.remove).toHaveBeenCalledWith('old', 'img-2'))
  })

  it('says why an upload failed, and asks for a save first in a new adventure', async () => {
    sceneImages.upload.mockRejectedValueOnce(new Error('Too big'))
    await open()
    fireEvent.change(screen.getByLabelText('Images to upload'), { target: { files: [new File(['x'], 'a.png')] } })
    expect(await screen.findByRole('alert')).toHaveTextContent('Too big')
    cleanup()
    render(<AdventureEditor auth={{} as never} id="new" />)
    expect(await screen.findByText('Save the adventure to add images.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Export' })).toBeNull()
  })
})
