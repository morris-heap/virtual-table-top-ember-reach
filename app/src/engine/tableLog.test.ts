import { describe, expect, it } from 'vitest'
import type { LogEntry } from '../api/types.ts'
import { EMPTY_LOG, withEntry, withNewest, withOlder } from './tableLog.ts'

const e = (id: string, text = id): LogEntry => ({ id, type: 'message', mine: false, author: 'Ana', text, createdAt: id })
const ids = (s: { entries: LogEntry[] }) => s.entries.map(x => x.id)

describe('the table log on screen', () => {
  it('adds what is new and replaces what changed, keeping older entries', () => {
    let s = withNewest(EMPTY_LOG, { entries: [e('2'), e('3')], hasMore: true })
    s = withOlder(s, { entries: [e('1')], hasMore: false })
    s = withNewest(s, { entries: [e('3', ''), e('4')], hasMore: true })
    expect(ids(s)).toEqual(['1', '2', '3', '4'])
    expect(s.entries[2].text).toBe('')
    expect(s.hasOlder).toBe(false)
  })

  it('starts over when the newest page no longer meets what is shown, so there is no hole', () => {
    const s = withNewest({ entries: [e('1')], hasOlder: false }, { entries: [e('8'), e('9')], hasMore: true })
    expect(ids(s)).toEqual(['8', '9'])
    expect(s.hasOlder).toBe(true)
  })

  it('takes one entry in its place', () => {
    expect(ids(withEntry({ entries: [e('2')], hasOlder: true }, e('1')))).toEqual(['1', '2'])
  })
})
