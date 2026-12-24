// The write-back at the end of an adventure (VTTER-229; decisions 2026-12-06 point 7 and 2026-12-08). Pure: the store
// does the conditional write, the handler decides when it runs and for whom.
//
// Which live properties write back, and how, is the GameSet's (`writeBack` in data/gamesets/<id>/character.json; GameSet
// alignment, 2026-12-18), so this file names none of them. It writes changes, not copies: the items gained and lost on a
// list and the steps along a ladder, measured from the values when the character came into the Game (`CharacterLive.start`), are
// applied to the character record as it stands at the end. So a character who also played in another Game keeps that Game's changes.
// Every other live value is dropped: none of them are on the record to begin with.
import { markLeftPlay } from './left-play.ts'
import { DEFAULT_GAMESET, emptyTokens, liveDefinition, maxOf, storedValue, tokenCount, type LiveProp } from './live-props.ts'
import type { CharacterLive } from './live.ts'
import { sheetMaxima } from './sheet-maxima.ts'
import type { CharacterSheet } from './sheet.ts'

/** What one adventure changed for one property. */
export type PropDelta =
  | { kind: 'list'; gained: string[]; lost: string[] }
  | { kind: 'ladder'; steps: number }
  | { kind: 'ladder'; set: string }
  | { kind: 'left-play'; cause: string | null }
  | { kind: 'tokens'; by: Record<string, number> }

/** What one character's adventure changed, by property id, worked out from its live state. */
export type WriteBackDelta = Record<string, PropDelta>

/** One property's change, as counts. Never names a person. */
export interface WriteBackChange {
  property: string
  /** Items added to and taken off a list. */
  gained?: number
  lost?: number
  /** Steps down a ladder (positive) or up it (negative). */
  steps?: number
  /** The way the character left play, when this adventure set it. */
  leftPlay?: string
}

/** Shown to the character's owner on the sheet: what the end of an adventure changed. */
export interface LastWriteBack {
  game: string
  at: string
  changes: WriteBackChange[]
}

/** The fields the write-back sets on the character record, and those it removes. Nothing else on the record is touched. */
export interface WriteBackPatch {
  set: Record<string, unknown>
  remove: string[]
  lastWriteBack: LastWriteBack
}

/** The field a left-play write-back sets: the same for every GameSet (VTTER-159). */
export const LEFT_PLAY_FIELD = 'leftPlay'

/** Removes each of `take` from `from`, as multisets. Returns what is left of `from`. */
function minus(from: string[], take: string[]): string[] {
  const left = [...from]
  for (const t of take) {
    const i = left.indexOf(t)
    if (i >= 0) left.splice(i, 1)
  }
  return left
}

const writes = (gameSet: string) => liveDefinition(gameSet).character.filter(p => p.writeBack !== undefined)
const ladder = (p: LiveProp) => p.options.map(o => o.id)
const asList = (v: unknown) => (Array.isArray(v) ? (v as string[]) : [])

export function writeBackOf(character: CharacterLive, gameSet: string = DEFAULT_GAMESET): WriteBackDelta {
  const delta: WriteBackDelta = {}
  for (const p of writes(gameSet)) {
    const now = character.values[p.id]
    const then = character.start?.[p.id] ?? now
    if (p.writeBack === 'list') delta[p.id] = { kind: 'list', gained: minus(asList(now), asList(then)), lost: minus(asList(then), asList(now)) }
    else if (p.writeBack === 'ladder') {
      const from = ladder(p).indexOf(then as string)
      const to = ladder(p).indexOf(now as string)
      delta[p.id] = from >= 0 && to >= 0 ? { kind: 'ladder', steps: to - from }
        : to >= 0 && now !== then ? { kind: 'ladder', set: now as string }
        : { kind: 'ladder', steps: 0 }
    } else if (p.writeBack === 'tokens') {
      const to = now as Record<string, number>
      const from = then as Record<string, number>
      delta[p.id] = { kind: 'tokens', by: Object.fromEntries(Object.keys(emptyTokens(p)).map(c => [c, (to[c] ?? 0) - (from[c] ?? 0)])) }
    } else delta[p.id] = { kind: 'left-play', cause: typeof now === 'string' ? now : null }
  }
  return delta
}

/** Whether a delta changes nothing on the record: such a character isn't written at all, so its last write-back stands. */
export function isEmpty(d: WriteBackDelta) {
  return Object.values(d).every(c =>
    c.kind === 'list' ? !c.gained.length && !c.lost.length
      : c.kind === 'ladder' ? !('set' in c) && c.steps === 0
      : c.kind === 'tokens' ? Object.values(c.by).every(n => n === 0)
      : !c.cause)
}

/**
 * The record's new values after applying the delta to the record as it is now. A lost list item takes the matching
 * one, else a blank (unknown) one, else the newest. A gained one goes on the end, up to its sheet maximum. A ladder
 * steps along and stays on it. A left-play mark is set once and kept.
 */
export function applyWriteBack(record: CharacterSheet, delta: WriteBackDelta, game: string, at: string, gameSet: string = DEFAULT_GAMESET): WriteBackPatch {
  const set: Record<string, unknown> = {}
  const remove: string[] = []
  const changes: WriteBackChange[] = []
  const maxima = sheetMaxima(record, gameSet)
  const field = (id: string) => (record as unknown as Record<string, unknown>)[id]
  for (const p of writes(gameSet)) {
    const d = delta[p.id]
    if (!d) continue
    if (d.kind === 'list') {
      const items = [...asList(field(p.id))]
      for (const lost of d.lost) {
        let i = items.indexOf(lost)
        if (i < 0) i = items.indexOf('')
        if (i < 0) i = items.length - 1
        if (i >= 0) items.splice(i, 1)
      }
      const cap = maxOf(p, maxima) ?? p.length
      for (const gained of d.gained) if (items.length < cap) items.push(gained)
      set[p.id] = items
      if (d.gained.length || d.lost.length) changes.push({ property: p.id, gained: d.gained.length, lost: d.lost.length })
    } else if (d.kind === 'ladder') {
      const rungs = ladder(p)
      const was = field(p.id) as string
      let value = was
      if ('set' in d) value = d.set
      else if (d.steps !== 0) {
        const i = rungs.indexOf(was)
        if (i >= 0) value = rungs[Math.min(Math.max(i + d.steps, 0), rungs.length - 1)]
      }
      set[p.id] = value
      const steps = rungs.indexOf(value) - rungs.indexOf(was)
      if (steps !== 0) changes.push({ property: p.id, steps })
    } else if (d.kind === 'tokens') {
      if (Object.values(d.by).every(n => n === 0)) continue
      // Kept under `carried`, which only a write-back sets: a sheet save can't, and doesn't undo it.
      const carried = (set.carried ?? field('carried') ?? {}) as Record<string, unknown>
      const counts = storedValue(p, carried[p.id]) as Record<string, number>
      for (const [colour, n] of Object.entries(d.by)) counts[colour] = Math.max(0, (counts[colour] ?? 0) + n)
      // Gained in another Game meanwhile: whatever is over the cap isn't kept.
      let over = tokenCount(p, counts) - (maxOf(p, maxima) ?? Infinity)
      for (const c of p.colours) {
        const n = Math.max(0, Math.min(over, counts[c.id] ?? 0))
        counts[c.id] -= n
        over -= n
      }
      set.carried = { ...carried, [p.id]: counts }
      const gained = Object.values(d.by).reduce((sum, n) => sum + Math.max(n, 0), 0)
      const lost = Object.values(d.by).reduce((sum, n) => sum + Math.max(-n, 0), 0)
      changes.push({ property: p.id, gained, lost })
    } else {
      const stored = record.leftPlay ?? null
      const leftPlay = d.cause ? markLeftPlay(stored, d.cause, at, gameSet) : stored
      if (leftPlay) set[LEFT_PLAY_FIELD] = leftPlay
      else remove.push(LEFT_PLAY_FIELD)
      if (d.cause && !stored) changes.push({ property: p.id, leftPlay: d.cause })
    }
  }

  // Still to come, once the character record has a field for each (decision 2026-12-08; table state holds some now):
  // TODO(VTTER-181): a spent Oath and the Oathbreaks gained or cleared.
  // TODO(VTTER-193): the Grudge declared or settled, Bad Blood gained or cleared, and a Spark that Ignites in a Clash.
  // Until then its owner raises a Spark's stage on the sheet (VTTER-186).

  return { set, remove, lastWriteBack: { game, at, changes } }
}

/** The key that makes a write-back safe to repeat: one per Game, run of an adventure and stay in it (`entered`). */
export const writeBackKey = (gameId: string, runId: string, entered = 0) => `${gameId}#${runId}${entered ? `#${entered}` : ''}`
