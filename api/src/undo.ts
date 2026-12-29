// Taking back the last action in a fight (VTTER-337, docs/decisions/2026-12-27-undo-in-a-fight.md). Each change made while a fight is
// on leaves how to put back exactly what it changed, whatever that was: pure, and it names no game's values. The list is kept on
// the live item and is never sent: the GM alone gets the last one's name, through `undoView`.
import { undoneFrom, type Fight } from '../../app/src/engine/gameset/fight.ts'
import type { LiveState } from './live.ts'

/** The most actions that can be taken back. */
export const KEPT_UNDO = 20
/** What the list may take of the live item, and what the item may come to with it, in bytes. DynamoDB refuses an item over 400 KB. */
export const UNDO_BYTES = 120_000
export const ITEM_BYTES = 360_000

/** One thing to put back at a path: its old value, or nothing where there was none. `cut` puts old items in place of that many, from a place in a list. */
export interface UndoStep { at: (string | number)[]; was?: unknown; cut?: [from: number, count: number] }

export interface UndoEntry {
  /** The change number of the last thing it takes back, so a page can only undo what it named. */
  n: number
  /** What the GM reads on the button. It may name what players can't see. */
  label: string
  /** The same for everyone, where everyone may know it. */
  told?: string
  /** Only the GM could see the change, so nobody else hears that it was undone. */
  unseen?: true
  /** The action still waits on someone. What comes of the answer is taken back with it. */
  open?: true
  /** The number of the first line it added to the fight's log. */
  from?: number
  steps: UndoStep[]
}

/** The parts of the table that an undo puts back. The log's lines, free dice and the stage itself stay. */
const PARTS = ['table', 'pot', 'places', 'doors', 'walls', 'characters', 'checks', 'story'] as const

const nextLine = (f: Fight) => f.logStart + f.state.log.length
/** A fight without its log. Its numbers go on from where they were, so a page never takes a new roll for an old one. */
const quiet = (f: Fight): Fight => ({ ...f, logStart: nextLine(f), state: { ...f.state, log: [] } })

const isMap = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** The steps that turn `now` back into `was`. */
export function stepsBack(was: unknown, now: unknown, at: UndoStep['at'] = []): UndoStep[] {
  if (Object.is(was, now)) return []
  if (isMap(was) && isMap(now)) {
    return [...new Set([...Object.keys(was), ...Object.keys(now)])].flatMap(k => stepsBack(
      Object.hasOwn(was, k) ? was[k] : undefined, Object.hasOwn(now, k) ? now[k] : undefined, [...at, k]))
  }
  if (Array.isArray(was) && Array.isArray(now)) {
    if (was.length === now.length) return was.flatMap((w, i) => stepsBack(w, now[i], [...at, i]))
    const same = (a: unknown, b: unknown) => !stepsBack(a, b).length
    const least = Math.min(was.length, now.length)
    let head = 0
    while (head < least && same(was[head], now[head])) head++
    let tail = 0
    while (tail < least - head && same(was[was.length - 1 - tail], now[now.length - 1 - tail])) tail++
    return [{ at, cut: [head, now.length - head - tail], was: structuredClone(was.slice(head, was.length - tail)) }]
  }
  return [{ at, ...(was === undefined ? {} : { was: structuredClone(was) }) }]
}

/** Takes the steps on a copy the caller owns. A place that is no longer there is passed over. */
export function takeSteps(root: Record<string, unknown>, steps: UndoStep[]): void {
  for (const { at, was, cut } of steps) {
    let on: unknown = root
    for (const key of at.slice(0, -1)) on = typeof on === 'object' && on !== null && Object.hasOwn(on, key) ? (on as Record<string | number, unknown>)[key] : undefined
    if (typeof on !== 'object' || on === null) continue
    const key = at.at(-1)!
    const holder = on as Record<string | number, unknown>
    if (cut) {
      const list = Object.hasOwn(holder, key) ? holder[key] : undefined
      if (Array.isArray(list)) list.splice(cut[0], cut[1], ...structuredClone(was as unknown[]))
    } else if (was === undefined) delete holder[key]
    else holder[key] = structuredClone(was)
  }
}

function changed(before: LiveState, after: LiveState, newFight: boolean): UndoStep[] {
  const steps = PARTS.flatMap(p => stepsBack(before[p], after[p], [p]))
  const { fight: was } = before
  const { fight: now } = after
  if (!was && !now) return steps
  // One that began or ended goes back whole.
  if (!was || !now || newFight) return [...steps, { at: ['fight'], ...(was ? { was: structuredClone(quiet(was)) } : {}) }]
  const bare = ({ logStart: _n, state: { log: _log, ...state }, ...fight }: Fight) => ({ ...fight, state })
  return [...steps, ...stepsBack(bare(was), bare(now), ['fight'])]
}

const bytes = (s: string) => new TextEncoder().encode(s).length

/** What a value takes in a DynamoDB item, by AWS's rules, rounded up. */
export function itemBytes(v: unknown): number {
  if (typeof v === 'string') return bytes(v)
  if (typeof v === 'number') return Math.ceil(String(v).length / 2) + 2
  if (Array.isArray(v)) return v.reduce((n: number, x) => n + 1 + itemBytes(x), 3)
  if (isMap(v)) return Object.entries(v).reduce((n, [k, x]) => (x === undefined ? n : n + 1 + bytes(k) + itemBytes(x)), 3)
  return 1
}

/** The newest that fit. */
function fitting(list: UndoEntry[], state: LiveState): UndoEntry[] {
  const { undo: _undo, ...rest } = state
  let room = Math.min(UNDO_BYTES, ITEM_BYTES - itemBytes(rest))
  const kept: UndoEntry[] = []
  for (const entry of list.slice(-KEPT_UNDO).reverse()) {
    room -= itemBytes(entry) + 1
    if (room < 0) break
    kept.unshift(entry)
  }
  return kept
}

const withUndo = (state: LiveState, list: UndoEntry[]): LiveState => {
  const { undo: _undo, ...rest } = state
  const kept = fitting(list, state)
  return kept.length ? { ...rest, undo: kept } : rest
}

/** Nothing can be taken back past this point, such as a new session. */
export const forgetUndo = (state: LiveState): LiveState => withUndo(state, [])

/**
 * The state after a change, with how to take it back. `fight` is what a fight change did. Outside a fight nothing is kept, and
 * a change there, or to which scene or map is up, leaves nothing to go back to.
 */
export function keepUndo(before: LiveState, after: LiveState, what: { n: number; label: string; told?: string; unseen?: boolean; fight?: string }): LiveState {
  const list = before.undo ?? []
  if (before.stage.sceneId !== after.stage.sceneId || before.stage.mapId !== after.stage.mapId) return forgetUndo(after)
  const starts = what.fight === 'start'
  const steps = changed(before, after, starts)
  if (!steps.length) return withUndo(after, list)
  if (!before.fight && !after.fight) return forgetUndo(after)
  const entry: UndoEntry = {
    n: what.n, label: what.label, ...(what.told ? { told: what.told } : {}), ...(what.unseen ? { unseen: true as const } : {}),
    ...(before.fight ? { from: nextLine(before.fight) } : {}), steps,
  }
  if (starts) return withUndo(after, [entry])
  const waits = after.fight?.pending !== undefined
  if (before.fight?.pending && ['answer', 'roll', 'agree', 'throw', 'cancel'].includes(what.fight ?? '')) {
    // Part of the action that waited, so they go back together, with whatever was done meanwhile.
    const at = list.findLastIndex(e => e.open)
    if (at < 0) return forgetUndo(after)
    const { open: _open, ...first } = list[at]!
    // A roll it was an answer to may still wait (VTTER-359): then the action that waited goes on.
    if (what.fight === 'cancel' && !waits) return withUndo(after, [...list.slice(0, at), ...list.slice(at + 1)])
    const whole: UndoEntry = {
      ...first, n: what.n, steps: [...steps, ...list.slice(at).reverse().flatMap(e => e.steps)], ...(waits ? { open: true as const } : {}),
    }
    return withUndo(after, [...list.slice(0, at), whole])
  }
  return withUndo(after, [...list, { ...entry, ...(waits && !before.fight?.pending ? { open: true as const } : {}) }])
}

/** The table as it was before the last action, as change `rev`. There is no going forward again. */
export function undoLast(state: LiveState, rev: number): { state: LiveState; entry: UndoEntry } {
  const list = state.undo ?? []
  const entry = list.at(-1)!
  const { undo: _undo, ...rest } = state
  const next = structuredClone(rest)
  takeSteps(next as unknown as Record<string, unknown>, entry.steps)
  // Its lines stay counted but say nothing, so no page takes a later roll for one it has shown.
  if (state.fight && next.fight && !entry.steps.some(s => s.at.length === 1 && s.at[0] === 'fight')) next.fight = undoneFrom(state.fight, next.fight, entry.from!)
  // Something hidden on the map may have been found, so the players' pages read the map again.
  if (entry.steps.some(s => s.at[0] === 'doors')) next.stage = { ...next.stage, found: rev }
  return { state: withUndo(next, list.slice(0, -1)), entry }
}

/** What the GM may take back now: null with nothing left, undefined with no fight to speak of. Never call it for a player. */
export function undoView(state: LiveState): { n: number; label: string } | null | undefined {
  const last = state.undo?.at(-1)
  if (last) return { n: last.n, label: last.label }
  return state.fight ? null : undefined
}
