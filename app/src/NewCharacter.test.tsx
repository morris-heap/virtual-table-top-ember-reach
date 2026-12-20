// The new character form asks for what the GameSet's sheet says (VTTER-250).
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readSheetDefinition, registerSheetDefinition } from '../../api/src/sheet-definition.ts'
import callings from '../../data/gamesets/emberreach/callings.json'
import { DEFAULT_GAME_SET } from './engine/gameSets.ts'
import NewCharacter from './NewCharacter.tsx'

const save = vi.hoisted(() => vi.fn())
vi.mock('./characters/current.ts', () => ({ characters: { save } }))

let created: ReturnType<typeof vi.fn<(character: { id: string }) => void>>
beforeEach(() => {
  created = vi.fn()
  save.mockReset()
  save.mockImplementation(async (id: string, sheet: object) => ({ ...sheet, id, updatedAt: 'now' }))
})
afterEach(cleanup)

const choose = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Create character' }))

describe('NewCharacter', () => {
  it('saves a character with what its picks give', async () => {
    render(<NewCharacter onCreated={created} onCancel={() => {}} />)
    choose('Name', 'Ash')
    choose('Ancestry', 'Stoneborn')
    choose('Calling', 'Anchor')
    submit()
    await waitFor(() => expect(created).toHaveBeenCalled())
    expect(save.mock.calls[0][1]).toMatchObject({
      name: 'Ash', ancestry: 'Stoneborn', calling: 'Anchor', ancestryBonus: 'Might', attributes: { might: 1 }, skills: callings.callings.Anchor.skills,
    })
  })

  it('says what is missing and saves nothing', () => {
    render(<NewCharacter onCreated={created} onCancel={() => {}} />)
    submit()
    expect(screen.getByRole('alert')).toHaveTextContent('Give your character a name.Pick an Ancestry.Pick a Calling.')
    expect(save).not.toHaveBeenCalled()
  })

  it('draws another GameSet’s choices with no code change', async () => {
    const undo = registerSheetDefinition(readSheetDefinition(DEFAULT_GAME_SET, {
      rulesVersion: '1', levels: { min: 2, max: 3 },
      fields: [{ id: 'frame', label: 'Frame', type: 'text' }, { id: 'kit', label: 'Kit', type: 'list' }],
      picks: [{ field: 'frame', names: ['Scout'], rows: { Scout: { parts: ['Flare'] } } }],
      create: [{ field: 'frame', missing: 'Pick a Frame.', gives: [{ kind: 'copy', column: 'parts', to: 'kit' }] }],
    }))
    try {
      render(<NewCharacter onCreated={created} onCancel={() => {}} />)
      expect(screen.queryByLabelText('Calling')).toBeNull()
      choose('Name', 'Kestrel')
      submit()
      expect(screen.getByRole('alert')).toHaveTextContent('Pick a Frame.')
      choose('Frame', 'Scout')
      submit()
      await waitFor(() => expect(created).toHaveBeenCalled())
      expect(save.mock.calls[0][1]).toMatchObject({ name: 'Kestrel', level: 2, frame: 'Scout', kit: ['Flare'] })
    } finally { undo() }
  })
})
