// Portraits of NPCs and foes on the table and in the editor (VTTER-224): when they are read, initials without one, who may
// show an NPC, and uploading one.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { LiveView } from './api/types.ts'
import type { LiveTable } from './useLiveTable.ts'

const portraits = vi.fn(async (_id: string) => ({ pieces: {}, fighters: {}, people: { k1: 'https://bucket.test/a' }, expiresIn: 300 }))
const upload = vi.fn(async () => {})
const remove = vi.fn(async () => {})
vi.mock('./api/client.ts', () => ({ gamesApi: { portraits }, ApiError: class extends Error {} }))
vi.mock('./characters/portrait.ts', () => ({ PORTRAIT_ACCEPT: 'image/png', castPortraitApi: { upload, remove } }))

const { usePortraits } = await import('./usePortraits.ts')
const { default: ScenePeople } = await import('./ScenePeople.tsx')
const { default: CastPortrait } = await import('./CastPortrait.tsx')
const { default: CastFace } = await import('./CastFace.tsx')

afterEach(() => { cleanup(); vi.clearAllMocks() })

const live = (patch: Partial<LiveView> = {}): LiveView => ({ rev: 1, gameSet: 'emberreach', table: {}, canSetTable: false, stage: { map: false, rev: 0 }, characters: [], lastChange: null, ...patch })
const table = (view: LiveView): LiveTable => ({ live: view, error: null, connected: true, busy: false, logTick: 0, change: vi.fn(async () => true), end: vi.fn(async () => null), step: vi.fn(async () => true) })
const Table = ({ t }: { t: LiveTable }) => <ScenePeople table={t} portraits={usePortraits('g1', t.live)} />

describe('the people in the scene', () => {
  it('are read only when who is in view changes, not on every change to the table', async () => {
    const { rerender, container } = render(<Table t={table(live())} />)
    expect(portraits).not.toHaveBeenCalled() // nobody in view
    const people = [{ key: 'k1', name: 'Mara' }]
    rerender(<Table t={table(live({ rev: 2, people }))} />)
    await waitFor(() => expect(container.querySelector('img')).toHaveAttribute('src', 'https://bucket.test/a'))
    rerender(<Table t={table(live({ rev: 3, people: [...people] }))} />)
    expect(portraits).toHaveBeenCalledTimes(1)
    rerender(<Table t={table(live({ rev: 4, people: [...people, { key: 'k2', name: 'Oswin Hale' }] }))} />)
    await waitFor(() => expect(portraits).toHaveBeenCalledTimes(2))
    expect(screen.getByText('OH')).toBeInTheDocument() // no portrait: initials
  })

  it('give a player no button, and let the GM show or hide each one', () => {
    render(<ScenePeople table={table(live({ people: [{ key: 'k1', name: 'Mara' }] }))} />)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    cleanup()
    const t = table(live({ people: [{ key: 'k1', name: 'Mara', personId: 'mara', shown: false }, { key: 'k2', name: 'Oswin', personId: 'oswin', shown: true }] }))
    render(<ScenePeople table={t} />)
    fireEvent.click(screen.getByRole('button', { name: 'Show Mara' }))
    expect(t.change).toHaveBeenCalledWith({ person: { id: 'mara', shown: true } })
    fireEvent.click(screen.getByRole('button', { name: 'Hide Oswin' }))
    expect(t.change).toHaveBeenCalledWith({ person: { id: 'oswin', shown: false } })
  })
})

describe('a face', () => {
  it('falls back to initials when its image does not load, and says the link is stale', () => {
    const stale = vi.fn()
    const { container } = render(<CastFace name="Bilge Rat" url="https://bucket.test/gone" onStale={stale} />)
    fireEvent.error(container.querySelector('img')!)
    expect(screen.getByText('BR')).toBeInTheDocument()
    expect(stale).toHaveBeenCalledOnce()
  })

  it("finds a built-in's portrait beside the app", () => {
    const { container } = render(<CastFace name="Oswin" url="portraits/x/oswin.webp" />)
    expect(container.querySelector('img')).toHaveAttribute('src', '/portraits/x/oswin.webp')
  })
})

describe('the editor', () => {
  const props = { adventureId: 'a1', list: 'npcs' as const, id: 'mara', label: 'NPC 1', name: 'Mara', saved: true }

  it('uploads and removes a portrait, then reads them again', async () => {
    const onChange = vi.fn()
    render(<CastPortrait {...props} url="https://bucket.test/a" onChange={onChange} />)
    const file = new File(['x'], 'mara.png', { type: 'image/png' })
    fireEvent.change(screen.getByLabelText('NPC 1 portrait image'), { target: { files: [file] } })
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1))
    expect(upload).toHaveBeenCalledWith('a1', 'npcs', 'mara', file)
    fireEvent.click(screen.getByRole('button', { name: 'Remove the portrait of NPC 1' }))
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(2))
    expect(remove).toHaveBeenCalledWith('a1', 'npcs', 'mara')
  })

  it('says why an upload failed, and asks for a save first when the NPC is new', async () => {
    upload.mockRejectedValueOnce(new Error('Too big'))
    render(<CastPortrait {...props} onChange={() => {}} />)
    fireEvent.change(screen.getByLabelText('NPC 1 portrait image'), { target: { files: [new File(['x'], 'a.png')] } })
    expect(await screen.findByRole('alert')).toHaveTextContent('Too big')
    cleanup()
    render(<CastPortrait {...props} saved={false} onChange={() => {}} />)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(screen.getByText('Save the adventure to add a portrait.')).toBeInTheDocument()
  })
})
