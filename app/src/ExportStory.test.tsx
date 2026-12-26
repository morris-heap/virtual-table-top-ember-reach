// The Export button and its box (VTTER-324): what goes in is listed, with the warning, before anything can be downloaded.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Story } from './engine/storyPackage.ts'

const gatherStory = vi.fn()
const packStory = vi.fn()
vi.mock('./storyExport.ts', () => ({ gatherStory, packStory }))
const { default: ExportStory } = await import('./ExportStory.tsx')

const bytes = new Uint8Array([1])
const draft = { gameSet: 'tidewrack', title: 'The wreck', summary: '', levelMin: 1, levelMax: 2, visibility: 'private' as const, scenes: [], hooks: [], enemies: [], npcs: [] }
const story = (more: Partial<Story> = {}): Story => ({
  name: 'The Drowned Coast', gameSet: 'tidewrack', leftOut: [], maps: [],
  mythos: { id: 'w', draft: { gameSet: 'tidewrack', title: 'The Drowned Coast', summary: '', visibility: 'private', entries: [] } },
  sagas: [{ title: 'Low water', summary: '', inMythos: true, adventures: [{ source: 'own', id: 'a' }, { source: 'builtin', id: 'the-lamp' }] }],
  adventures: [{ id: 'a', draft, images: [{ id: 'i', name: 'The hull', bytes }], portraits: [] }],
  ...more,
})

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')) }
  URL.createObjectURL = vi.fn(() => 'blob:story')
  URL.revokeObjectURL = vi.fn()
  packStory.mockResolvedValue(bytes)
})
afterEach(() => { cleanup(); vi.resetAllMocks() })

const open = () => {
  render(<ExportStory kind="mythos" id="w" />)
  fireEvent.click(screen.getByRole('button', { name: 'Export' }))
}

it('reads nothing until it is asked, then lists what is in the file and warns before the download', async () => {
  gatherStory.mockResolvedValue(story())
  render(<ExportStory kind="mythos" id="w" />)
  expect(gatherStory).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Export' }))
  expect(screen.queryByRole('link')).not.toBeInTheDocument()
  const link = await screen.findByRole('link', { name: 'Download' })
  expect(gatherStory.mock.calls[0][0]).toEqual({ kind: 'mythos', id: 'w' })
  expect(link).toHaveAttribute('href', 'blob:story')
  expect(link).toHaveAttribute('download', 'The Drowned Coast.zip')
  for (const text of ['The Drowned Coast', 'Low water', 'The wreck', /holds your GM notes and secrets/, /only named in it/]) expect(screen.getByText(text)).toBeInTheDocument()
  expect(screen.queryByText('Maps')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
})

it('says what was deleted, and what could not be fetched, and can try again', async () => {
  gatherStory.mockResolvedValueOnce(story({ leftOut: ['Adventure 3 of “Low water”'], adventures: [{ id: 'a', draft, images: [{ id: 'i', name: 'The hull', bytes: null }], portraits: [] }] }))
  gatherStory.mockResolvedValueOnce(story())
  open()
  await screen.findByRole('link', { name: 'Download without them' })
  expect(screen.getByText('Adventure 3 of “Low water”')).toBeInTheDocument()
  expect(screen.getByRole('alert')).toHaveTextContent('The image “The hull” in “The wreck”')
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  await screen.findByRole('link', { name: 'Download' })
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1)
})

it('offers no file when the package is refused, and says every reason', async () => {
  gatherStory.mockResolvedValue(story())
  packStory.mockRejectedValue(Object.assign(new Error('x'), { problems: ['“The wreck”: is too big.', 'It is too big.'] }))
  open()
  expect(await screen.findByRole('alert')).toHaveTextContent('“The wreck”: is too big.It is too big.')
  expect(screen.queryByRole('link')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
})

it('stops reading when it is closed', async () => {
  gatherStory.mockReturnValue(new Promise(() => {}))
  open()
  await waitFor(() => expect(gatherStory).toHaveBeenCalled())
  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  expect(gatherStory.mock.calls[0][1].aborted).toBe(true)
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})
