// Mythos (VTTER-239): entry ids, grouping and filtering by type, and the checks before saving. Limits come from /data.
import { describe, expect, it } from 'vitest'
import mythosData from '../../../data/mythos.json'
import type { Mythos, MythosEntry } from '../api/types.ts'
import {
  addEntry, countByType, draftOfMythos, editingOf, emptyMythos, ENTRY_TYPES, entryTypeLabel, groupByType, MYTHOS_VISIBILITIES,
  mythosProblems, removeEntry, slugify, uniqueEntryId, updateEntry,
} from './mythos.ts'

const L = mythosData.limits
const entry = (id: string, type: string, extra: Partial<MythosEntry> = {}): MythosEntry => ({ id, type, name: id, text: '', gmNotes: '', ...extra })

describe('entry ids', () => {
  it('are slugs the API accepts', () => {
    expect(slugify('The Tide Court!')).toBe('the-tide-court')
    expect(slugify('  Ashfall   Reach ')).toBe('ashfall-reach')
    expect(slugify('Élan')).toBe('elan')
    expect(slugify('***')).toBe('entry')
    expect(slugify('x'.repeat(L.entryIdMax + 10))).toHaveLength(L.entryIdMax)
  })
  it('are unique in the Mythos', () => {
    expect(uniqueEntryId('region', [])).toBe('region')
    expect(uniqueEntryId('region', ['region'])).toBe('region-2')
    expect(uniqueEntryId('region', ['region', 'region-2'])).toBe('region-3')
    const long = 'y'.repeat(L.entryIdMax)
    const next = uniqueEntryId(long, [long])
    expect(next).toHaveLength(L.entryIdMax)
    expect(next.endsWith('-2')).toBe(true)
  })
  it('are made once when an entry is added and never follow a rename', () => {
    let m = addEntry(addEntry(emptyMythos(), 'region'), 'region')
    expect(m.entries.map(e => e.id)).toEqual(['region', 'region-2'])
    m = updateEntry(m, 'region', { name: 'Ashfall' })
    expect(m.entries[0]).toEqual({ id: 'region', type: 'region', name: 'Ashfall', text: '', gmNotes: '' })
    m = removeEntry(m, 'region')
    expect(addEntry(m, 'region').entries.map(e => e.id)).toEqual(['region-2', 'region'])
  })
})

describe('grouping by type', () => {
  const entries = [entry('a', 'faction'), entry('b', 'region'), entry('c', 'faction'), entry('d', 'mystery')]

  it('follows the order of data/mythos.json, keeps the author order inside, and skips empty types', () => {
    const groups = groupByType(entries)
    expect(groups.map(g => g.type)).toEqual(['region', 'faction', 'mystery'])
    expect(groups[1].entries.map(e => e.id)).toEqual(['a', 'c'])
    expect(groups[0].label).toBe(mythosData.entryTypes.find(t => t.id === 'region')!.label)
    // A type the app doesn't know yet still shows, last, under its own id.
    expect(groups[2].label).toBe('mystery')
  })
  it('filters to one type', () => {
    expect(groupByType(entries, 'faction').map(g => g.entries.length)).toEqual([2])
    expect(groupByType(entries, 'history')).toEqual([])
  })
  it('counts each type', () => {
    expect(countByType(entries)).toEqual({ faction: 2, region: 1, mystery: 1 })
  })
  it('labels every type in /data', () => {
    expect(ENTRY_TYPES.map(t => t.id)).toEqual(['region', 'people', 'faction', 'figure', 'history', 'law', 'other'])
    for (const t of ENTRY_TYPES) expect(entryTypeLabel(t.id)).toBe(t.label)
  })
})

describe('the draft and its checks', () => {
  it('needs a title and a name for every entry', () => {
    expect(mythosProblems(emptyMythos())).toEqual(['Give the Mythos a title.'])
    const m = { ...emptyMythos(), title: 'T', entries: [entry('a', 'region', { name: ' ' })] }
    expect(mythosProblems(m)).toEqual(['Entry 1 needs a name.'])
    expect(mythosProblems({ ...m, entries: [entry('a', 'region')] })).toEqual([])
  })
  it('keeps to the limits in /data', () => {
    const base = { ...emptyMythos(), title: 'T' }
    expect(mythosProblems({ ...base, title: 'x'.repeat(L.titleMax + 1) })).toHaveLength(1)
    expect(mythosProblems({ ...base, summary: 'x'.repeat(L.summaryMax + 1) })).toHaveLength(1)
    expect(mythosProblems({ ...base, entries: Array.from({ length: L.maxEntries + 1 }, (_, i) => entry(`e${i}`, 'other')) })).toHaveLength(1)
    expect(mythosProblems({ ...base, entries: [entry('a', 'region', { text: 'x'.repeat(L.textMax + 1) })] })).toHaveLength(1)
    expect(mythosProblems({ ...base, entries: [entry('a', 'region', { gmNotes: 'x'.repeat(L.gmNotesMax + 1) })] })).toHaveLength(1)
    expect(mythosProblems({ ...base, entries: [entry('a', 'region', { name: 'x'.repeat(L.entryNameMax + 1) })] })).toHaveLength(1)
    expect(mythosProblems({ ...base, entries: [entry('a', 'region', { text: 'x'.repeat(L.textMax), gmNotes: 'x'.repeat(L.gmNotesMax) })] })).toEqual([])
  })
  it('trims what it sends and keeps GM notes for the author', () => {
    const m = { ...emptyMythos(), title: ' T ', entries: [entry('a', 'region', { name: ' A ', gmNotes: ' secret ' })] }
    expect(draftOfMythos(m)).toMatchObject({ title: 'T', entries: [{ id: 'a', name: 'A', gmNotes: 'secret' }] })
  })
  it('edits what the API returned, without its summary fields', () => {
    const saved: Mythos = { ...emptyMythos(), title: 'T', id: 'x', entryCount: 1, createdAt: 'c', updatedAt: 'u', entries: [entry('a', 'law')] }
    expect(editingOf(saved)).toEqual({ ...emptyMythos(), title: 'T', entries: [entry('a', 'law')] })
  })
  it('offers only the live visibilities: never public', () => {
    expect(MYTHOS_VISIBILITIES).toEqual(mythosData.liveVisibilities)
    expect(MYTHOS_VISIBILITIES).not.toContain('public')
  })
})
