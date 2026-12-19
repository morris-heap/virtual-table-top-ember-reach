// A Game's live state (VTTER-87, docs/adr/0017-live-shared-table.md; decision 2026-12-06 hero live state).
// Pure: the store does the I/O and the handler decides who may change what. Numbers come from /data.
//
// The state belongs to the Game, never to a hero record: each hero brought to the table has its own entry, keyed by the
// hero's id, that starts from the sheet at its maximums. Every change is numbered (`rev`), and a change sent from an
// older number is refused, so two people at the table can never overwrite each other unseen (ADR 0014, point 10).
import gameData from '../../data/game.json'
import {
  apartCount, checkValue, clampValue, DEFAULT_GAMESET, liveDefinition, maxOf, parseValue, startValue, storedValue,
  type LiveProp, type LiveValue,
} from './live-props.ts'
import { sheetMaxima, type Maxima } from './sheet-maxima.ts'
import { fail, int, obj, type CharacterSheet } from './sheet.ts'

export const LIVE = gameData.live
export type { Maxima } from './sheet-maxima.ts'

/**
 * One hero's live state in one Game: a value for each live property the Game's GameSet lists
 * (data/gamesets/<id>/hero.json, GameSet alignment 2026-12-18). Everything else on the hero is read from the live sheet.
 */
export interface HeroLive {
  values: Record<string, LiveValue>
  /**
   * Internal, never sent and never set by a request: who brought the hero (a Cognito id, storage only), so a hero
   * swapped out mid-adventure can still be written back, and the values of the properties that write back when it came
   * in, so the write-back writes changes, not copies (decision 2026-12-06, point 7). Absent on entries stored before VTTER-229.
   */
  memberId?: string
  start?: Record<string, LiveValue>
}

/** Who made the latest change and what it was, for the table log to pick up (VTTER-88). Player IDs only. */
export interface LiveChange { playerId: string; what: string; at: string }

/**
 * What the stage shows (VTTER-222): the scene the GM moved to, and the map on the stage, a bare UUID of one of the GM's
 * own maps. Moving to a scene puts that scene's stage map up; the GM can put another of their maps, or none, off-script.
 * Only the GM sees the scene id, since a scene's id can give the story away.
 */
export interface Stage {
  sceneId: string | null
  mapId: string | null
  /** The change number that last set the stage, so a page reads the map again only when the stage itself changes. */
  rev: number
}
export const emptyStage = (): Stage => ({ sceneId: null, mapId: null, rev: 0 })

export interface LiveState {
  rev: number
  /**
   * Names this run of the adventure (VTTER-229), so the write-back at its end is keyed `<gameId>#<runId>` and a
   * repeated one changes nothing. Ending the adventure starts a new run. '' on items stored before it, until the next change.
   */
  runId: string
  /** The table's own values (the GameSet's table properties), set by the GM. */
  table: Record<string, LiveValue>
  stage: Stage
  /** By hero id. Includes heroes no longer at the table: a swapped-out hero keeps its state (decision 2026-12-06, point 6). */
  heroes: Record<string, HeroLive>
  lastChange: LiveChange | null
  updatedAt: string
}

type SheetPart = Pick<CharacterSheet, 'calling' | 'ancestry' | 'level' | 'attributes'>

/** A hero's maximums by property id: for each live property held to a sheet maximum, that maximum (or null for none). */
export function maximaOf(sheet: SheetPart, gameSet: string = DEFAULT_GAMESET): Record<string, number | null> {
  const named: Maxima = sheetMaxima(sheet, gameSet)
  const out: Record<string, number | null> = {}
  for (const p of liveDefinition(gameSet).hero) if (p.max !== undefined) out[p.id] = maxOf(p, named)
  return out
}

const maxFor = (p: LiveProp, max: Record<string, number | null>) => max[p.id] ?? null
const startOf = (values: Record<string, LiveValue>, gameSet: string) => {
  const start: Record<string, LiveValue> = {}
  for (const p of liveDefinition(gameSet).hero) if (p.writeBack === 'list' || p.writeBack === 'ladder') start[p.id] = storedValue(p, values[p.id])
  return start
}

/**
 * A hero entering the Game: each property from its `start` (its maximum, the sheet's value, or empty). `start` remembers
 * the values of the properties that write back, for the write-back.
 */
export function startingState(sheet: CharacterSheet, memberId: string, gameSet: string = DEFAULT_GAMESET): HeroLive {
  const named = sheetMaxima(sheet, gameSet)
  const values: Record<string, LiveValue> = {}
  for (const p of liveDefinition(gameSet).hero) values[p.id] = startValue(p, sheet as unknown as Record<string, unknown>, named)
  return { values, memberId, start: startOf(values, gameSet) }
}

/**
 * An entry as stored, with every property the GameSet lists filled in: one written before a property existed reads
 * it as empty. An entry stored before values were grouped (VTTER-87) has them at its top level. One with no `start`
 * takes its own values, so it writes back no change it can't prove. `memberId` is filled in only when the hero's member
 * is known (at the table now).
 */
export function normalizeHero(h: HeroLive, memberId?: string, gameSet: string = DEFAULT_GAMESET): HeroLive {
  const flat = h as unknown as Record<string, unknown>
  const source = (h.values ?? flat) as Record<string, unknown>
  const values: Record<string, LiveValue> = {}
  for (const p of liveDefinition(gameSet).hero) values[p.id] = storedValue(p, source[p.id])
  return { values, memberId: h.memberId ?? memberId, start: h.start ?? startOf(values, gameSet) }
}

/** The owner raised a level or swapped gear mid-Game: a new maximum applies at once, and values above it drop to it. */
export function clampToSheet(h: HeroLive, max: Record<string, number | null>, gameSet: string = DEFAULT_GAMESET): HeroLive {
  const values = { ...h.values }
  for (const p of liveDefinition(gameSet).hero) values[p.id] = clampValue(p, values[p.id], maxFor(p, max))
  return { ...h, values }
}

/** The table's values at the start: each from its `start` (a number per player: everyone but the GM, or the one player solo). */
export function startingTable(memberCount: number, solo: boolean, gameSet: string = DEFAULT_GAMESET): Record<string, LiveValue> {
  const players = solo ? 1 : Math.max(memberCount - 1, 0)
  const table: Record<string, LiveValue> = {}
  for (const p of liveDefinition(gameSet).table) table[p.id] = p.start === 'perPlayer' ? p.perPlayer * players : storedValue(p, undefined)
  return table
}

/** The table's values as stored. An item stored before they were grouped (VTTER-87) has them at its top level. */
export function normalizeTable(state: LiveState, gameSet: string = DEFAULT_GAMESET): Record<string, LiveValue> {
  const flat = state as unknown as Record<string, unknown>
  const source = (state.table ?? flat) as Record<string, unknown>
  const table: Record<string, LiveValue> = {}
  for (const p of liveDefinition(gameSet).table) table[p.id] = storedValue(p, source[p.id])
  return table
}

export function emptyState(memberCount: number, solo: boolean, gameSet: string = DEFAULT_GAMESET): LiveState {
  return { rev: 0, runId: '', table: startingTable(memberCount, solo, gameSet), stage: emptyStage(), heroes: {}, lastChange: null, updatedAt: '' }
}

/** What a request may ask for. It names values to set, so only the owner or the GM may send one (decision 2026-12-06, point 3). */
export type LiveChangeRequest =
  | { rev: number; kind: 'table'; set: Record<string, LiveValue> }
  | { rev: number; kind: 'hero'; heroId: string; set: Record<string, LiveValue> }
  /** `mapId` undefined means the scene's own stage map; null clears the stage; a UUID is the GM's choice off-script. */
  | { rev: number; kind: 'stage'; sceneId: string | null; mapId?: string | null }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const SCENE_ID = /^[a-z0-9][a-z0-9-]{0,39}$/

/** Reads `set`: only properties the GameSet lists, each checked by its type. */
function parseSet(raw: Record<string, unknown>, props: LiveProp[], field: string): Record<string, LiveValue> {
  const unknown = Object.keys(raw).filter(k => !props.some(p => p.id === k))
  if (unknown.length) fail(`${field} can't change ${unknown.join(', ')}`)
  if (!Object.keys(raw).length) fail(`${field} is empty`)
  const set: Record<string, LiveValue> = {}
  for (const p of props) if (raw[p.id] !== undefined) set[p.id] = parseValue(p, raw[p.id], fail)
  return set
}

/**
 * Reads a change request against the Game's GameSet. The shape is checked here; whether the values fit this hero (its
 * maximums, what the table holds apart) is checked by `applyHeroSet`, which knows the sheet. Anything else in the body
 * (an owner id, a `sub`, a GM flag) is ignored: the caller comes only from the token.
 */
export function parseLiveChange(body: unknown, gameSet: string = DEFAULT_GAMESET): LiveChangeRequest {
  const def = liveDefinition(gameSet)
  const b = obj(body, 'body')
  const rev = int(b.rev, 'rev', 0, Number.MAX_SAFE_INTEGER)
  const sent = (['table', 'hero', 'stage'] as const).filter(k => b[k] !== undefined)
  if (sent.length !== 1) fail('Send one of table, hero or stage')
  if (sent[0] === 'table') return { rev, kind: 'table', set: parseSet(obj(b.table, 'table'), def.table, 'table') }
  if (sent[0] === 'stage') {
    const st = obj(b.stage, 'stage')
    let sceneId: string | null = null
    if (st.sceneId !== null && st.sceneId !== undefined) {
      if (typeof st.sceneId !== 'string' || !SCENE_ID.test(st.sceneId)) fail('stage.sceneId must be a scene id')
      sceneId = st.sceneId
    }
    if (st.mapId === undefined) {
      if (sceneId === null) fail('Name a scene or a map for the stage')
      return { rev, kind: 'stage', sceneId }
    }
    if (st.mapId !== null && (typeof st.mapId !== 'string' || !UUID.test(st.mapId))) fail('stage.mapId must be a UUID')
    return { rev, kind: 'stage', sceneId, mapId: st.mapId === null ? null : (st.mapId as string).toLowerCase() }
  }

  const hero = obj(b.hero, 'hero')
  if (typeof hero.id !== 'string' || !UUID.test(hero.id)) fail('hero.id must be a UUID')
  return { rev, kind: 'hero', heroId: hero.id.toLowerCase(), set: parseSet(obj(hero.set, 'hero.set'), def.hero, 'hero.set') }
}

/** What the other heroes at the table hold apart, by property id. */
export function apartElsewhere(heroes: Record<string, HeroLive>, heroId: string, gameSet: string = DEFAULT_GAMESET): Record<string, number> {
  const out: Record<string, number> = {}
  for (const p of liveDefinition(gameSet).hero) {
    if (!p.apart) continue
    out[p.id] = Object.entries(heroes).filter(([id]) => id !== heroId).reduce((n, [, h]) => n + apartCount(p, h.values[p.id]), 0)
  }
  return out
}

/**
 * The hero's new state after a direct change, or a ValidationError if a value set breaks a limit: above its sheet
 * maximum, or more held apart than the table has. Only the values set are checked, so an old value never blocks a change.
 */
export function applyHeroSet(
  current: HeroLive, set: Record<string, LiveValue>, max: Record<string, number | null>, elsewhere: Record<string, number>,
  gameSet: string = DEFAULT_GAMESET,
): HeroLive {
  const values = { ...current.values }
  for (const p of liveDefinition(gameSet).hero) {
    if (set[p.id] === undefined) continue
    const problem = checkValue(p, set[p.id], maxFor(p, max), elsewhere[p.id] ?? 0)
    if (problem) fail(problem)
    values[p.id] = set[p.id]
  }
  return { ...current, values }
}

/** The table after the GM's change. Its values were checked against their limits when the request was read. */
export function applyTableSet(current: Record<string, LiveValue>, set: Record<string, LiveValue>): Record<string, LiveValue> {
  return { ...current, ...set }
}

/** A short line for the table log: what changed, by the GameSet's labels, never a Cognito id. */
export function describeChange(change: LiveChangeRequest, heroName?: string, gameSet: string = DEFAULT_GAMESET): string {
  const def = liveDefinition(gameSet)
  const labels = (props: LiveProp[], set: Record<string, LiveValue>) =>
    Object.keys(set).map(id => props.find(p => p.id === id)?.label ?? id)
  if (change.kind === 'table') {
    return Object.entries(change.set).map(([id, v]) => `${def.table.find(p => p.id === id)?.label ?? id} set to ${String(v)}`).join(', ')
  }
  // Never the scene's title or id: every member reads this line.
  if (change.kind === 'stage') return 'The stage changed'
  return `${heroName ?? 'A hero'}: ${labels(def.hero, change.set).join(', ')} changed`
}

/**
 * What a socket is told: only that something changed, never what. `changed` carries the new change number, so a page
 * that already has it fetches nothing; `roster` means the Game itself changed (a member or a hero), so reload it.
 */
export type LiveNudge = { type: 'changed'; rev: number } | { type: 'roster' }

