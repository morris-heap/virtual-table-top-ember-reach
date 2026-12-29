// A Game's live state (VTTER-87, docs/adr/0017-live-shared-table.md; decision 2026-12-06 character live state).
// Pure: the store does the I/O and the handler decides who may change what. Numbers come from /data.
//
// The state belongs to the Game, never to a character record: each character brought to the table has its own entry, keyed by the
// character's id, that starts from the sheet at its maximums. Every change is numbered (`rev`), and a change sent from an
// older number is refused, so two people at the table can never overwrite each other unseen (ADR 0014, point 10).
import { isBuiltInMapId } from './adventure.ts'
import { parseDoor, type DoorRequest } from './doors.ts'
import { parseWall, type WallRequest } from './walls.ts'
import { choosesDraw, parseFightBody, type Fight, type FightBody, type FightEnd } from './fight.ts'
import { parseDice, type DiceRequest, type FreeThrow } from './free-throws.ts'
import adventureData from '../../data/adventure.json'
import gameData from '../../data/game.json'
import mapData from '../../data/map.json'
import type { DoorStates } from '../../app/src/engine/doors.ts'
import type { Wall } from '../../app/src/engine/walls.ts'
import {
  apartCount, checkValue, clampValue, DEFAULT_GAMESET, liveDefinition, maxOf, parseValue, startValue, storedValue,
  type LiveProp, type LiveValue,
} from './live-props.ts'
import type { Play } from './play.ts'
import { endFlag, IMPROVISED_ID, parseScene, type SceneRequest } from './scenes.ts'
import { parseStory, STORY_KINDS, type Story, type StoryRequest } from './story.ts'
import { parseCheck, tableRules, type CalledCheck, type CheckRequest } from './table-checks.ts'
import type { UndoEntry } from './undo.ts'
import { sheetMaxima, type Maxima } from './sheet-maxima.ts'
import { BET_RESULTS, GAMBLE_RESULTS, potFromNumber, tokensDefinition, type Counts, type Pot, type TokenAction, type TokenUse } from './tokens.ts'
import { fail, int, obj, type CharacterSheet } from './sheet.ts'

export const LIVE = gameData.live
export type { Maxima } from './sheet-maxima.ts'

/**
 * One character's live state in one Game: a value for each live property the Game's GameSet lists
 * (data/gamesets/<id>/character.json, GameSet alignment 2026-12-18). Everything else on the character is read from the live sheet.
 */
export interface CharacterLive {
  values: Record<string, LiveValue>
  /**
   * Internal, never sent and never set by a request: who brought the character (a Cognito id, storage only), so a character
   * swapped out mid-adventure can still be written back, and the values of the properties that write back when it came
   * in, so the write-back writes changes, not copies (decision 2026-12-06, point 7). Absent on entries stored before VTTER-229.
   */
  memberId?: string
  start?: Record<string, LiveValue>
  /**
   * The change number it came in after, for a character that joined a table already in play. It keeps a second stay in the
   * same adventure, after leaving, from being taken for the write-back already made (VTTER-230). Internal, like the others.
   */
  entered?: number
}

/** Who made the latest change and what it was, for the table log to pick up (VTTER-88). Player IDs only. */
export interface LiveChange { playerId: string; what: string; at: string }

/**
 * What the stage shows (VTTER-222): the scene the GM moved to, and the map on the stage: a bare UUID of one of the GM's
 * own maps, or a built-in map's id (VTTER-225). Moving to a scene puts that scene's stage map up; the GM can put another of
 * their own maps, or none, off-script. A built-in map goes up only with a scene that uses it.
 * Only the GM sees the scene id, since a scene's id can give the story away.
 */
export interface Stage {
  sceneId: string | null
  mapId: string | null
  /** The change number that last set the stage, so a page reads the map again only when the stage itself changes. */
  rev: number
  /** NPCs of this scene the GM has shown to the players, by id (VTTER-224). Moving to another scene starts with none, and they join `met`. */
  npcs?: string[]
  /** NPCs the GM showed in scenes the table has left, by id (VTTER-350). Players may still look at them until the adventure ends. */
  met?: string[]
  /** The scene's image or slide deck (VTTER-223), while it is what the stage holds. */
  slides?: Slides
  /** The change number that last showed the players something hidden on the map, or hid it again, so their pages read the map again (VTTER-209). */
  found?: number
}
/** The images the GM may show, as the scene had them when the GM moved there: which one is up, and whether players see it. */
export interface Slides { ids: string[]; at: number; shown: boolean }
/**
 * What the table knows of one token (VTTER-112): `c:<character id>`, `e:<map object id>` or `a:<random>` for one the GM added. `at` unset means it is where
 * it starts. An Entity is hidden from players until the GM shows it.
 */
export interface Place {
  at?: number
  shown?: boolean
  flags?: string[]
  /** By mark id, the token it is linked to. */
  links?: Record<string, string>
  /** The GM took this Entity of the map off this Game's stage (VTTER-305). The map itself never changes. */
  off?: true
  /** A token the GM added, `a:<random>`: its map type, who it is by foe id, its place in the order, and the number in its name (0 for none). */
  add?: { type: string; id: string; n: number; num: number }
}

export const emptyStage = (): Stage => ({ sceneId: null, mapId: null, rev: 0 })

export interface LiveState {
  rev: number
  /**
   * Names this run of the adventure (VTTER-229), so the write-back at its end is keyed `<gameId>#<runId>` and a
   * repeated one changes nothing. Ending the adventure starts a new run. '' on items stored before it, until the next change.
   */
  runId: string
  /** Where the Game is in its adventure, and those it has played (VTTER-230). Absent on items stored before: read it with `playOf`. */
  play?: Play
  /** The table's own values (the GameSet's table properties), set by the GM. */
  table: Record<string, LiveValue>
  stage: Stage
  /** What is kept beside the pot's value (VTTER-217), and what was used this adventure (VTTER-281). Absent means nothing. */
  pot?: Pot
  /** Tokens on each map that has been on the stage, by map id then token id (VTTER-112). Absent means none moved yet. */
  places?: Record<string, Record<string, Place>>
  /** What happened to the doors of each map in this adventure, by map id then map object id (VTTER-209). Never sent as it is: see `doorsView`. */
  doors?: Record<string, DoorStates>
  /** The walls that stand on each map, by map id, oldest first (VTTER-372). */
  walls?: Record<string, Wall[]>
  /** By character id. Includes characters no longer at the table: a swapped-out character keeps its state (decision 2026-12-06, point 6). */
  characters: Record<string, CharacterLive>
  /** The fight under way (VTTER-36, ADR 0020), run by the table engine. Absent when there is none. Never sent as it is: see `fightView`. */
  fight?: Fight
  /** The newest dice thrown freely (VTTER-266), oldest first. Never sent as they are: see `throwsView`. */
  throws?: FreeThrow[]
  /** Checks the GM called for (VTTER-228), oldest first. Never sent as they are: see `checksView`. */
  checks?: CalledCheck[]
  /** Who has their dice roll by themselves when the GM calls for a check (VTTER-347). Cognito ids, never sent: each member learns only their own. */
  autoRoll?: string[]
  /** Who has their hand drawn for them as a round starts (VTTER-360). Cognito ids, never sent, as above. */
  autoDraw?: string[]
  /** How the last fight ended, until the next one or another scene (VTTER-360). Never sent as it is: see `fightEndView`. */
  ended?: FightEnd
  /** Attitudes, allies, counters and the rest on offer (VTTER-232). Never sent as it is: see `storyView`. */
  story?: Story
  /** How to take back the last actions of a fight (VTTER-337), oldest first. Never sent as it is: see `undoView`. */
  undo?: UndoEntry[]
  lastChange: LiveChange | null
  updatedAt: string
}

/** The little of a Game's live state that a list of Games needs (VTTER-320). */
export type LiveGlimpse = Pick<LiveState, 'play' | 'characters' | 'stage'>

/** A character's maximums by property id: for each live property held to a sheet maximum, that maximum (or null for none). */
export function maximaOf(sheet: CharacterSheet, gameSet: string = DEFAULT_GAMESET): Record<string, number | null> {
  const named: Maxima = sheetMaxima(sheet, gameSet)
  const out: Record<string, number | null> = {}
  for (const p of liveDefinition(gameSet).character) if (p.max !== undefined) out[p.id] = maxOf(p, named)
  return out
}

const maxFor = (p: LiveProp, max: Record<string, number | null>) => max[p.id] ?? null
const startOf = (values: Record<string, LiveValue>, gameSet: string) => {
  const start: Record<string, LiveValue> = {}
  for (const p of liveDefinition(gameSet).character) if (p.writeBack && p.writeBack !== 'left-play') start[p.id] = storedValue(p, values[p.id])
  return start
}

/**
 * A character entering the Game: each property from its `start` (its maximum, the sheet's value, or empty). `start` remembers
 * the values of the properties that write back, for the write-back.
 */
export function startingState(sheet: CharacterSheet, memberId: string, gameSet: string = DEFAULT_GAMESET): CharacterLive {
  const named = sheetMaxima(sheet, gameSet)
  const values: Record<string, LiveValue> = {}
  for (const p of liveDefinition(gameSet).character) values[p.id] = startValue(p, sheet as unknown as Record<string, unknown>, named)
  return { values, memberId, start: startOf(values, gameSet) }
}

/**
 * An entry as stored, with every property the GameSet lists filled in: one written before a property existed reads
 * it as empty. An entry stored before values were grouped (VTTER-87) has them at its top level. One with no `start`
 * takes its own values, so it writes back no change it can't prove. `memberId` is filled in only when the character's member
 * is known (at the table now).
 */
export function normalizeCharacter(h: CharacterLive, memberId?: string, gameSet: string = DEFAULT_GAMESET): CharacterLive {
  const flat = h as unknown as Record<string, unknown>
  const source = (h.values ?? flat) as Record<string, unknown>
  const values: Record<string, LiveValue> = {}
  for (const p of liveDefinition(gameSet).character) values[p.id] = storedValue(p, source[p.id])
  return { values, memberId: h.memberId ?? memberId, start: h.start ?? startOf(values, gameSet), ...(h.entered ? { entered: h.entered } : {}) }
}

/** The owner raised a level or swapped gear mid-Game: a new maximum applies at once, and values above it drop to it. */
export function clampToSheet(h: CharacterLive, max: Record<string, number | null>, gameSet: string = DEFAULT_GAMESET): CharacterLive {
  const values = { ...h.values }
  for (const p of liveDefinition(gameSet).character) values[p.id] = clampValue(p, values[p.id], maxFor(p, max))
  return { ...h, values }
}

/** How many players a Game has: everyone but the GM, or the one player solo. */
export const playerCount = (memberCount: number, solo: boolean) => (solo ? 1 : Math.max(memberCount - 1, 0))

/** The table's values at the start: each from its `start` (a number per player: everyone but the GM, or the one player solo). */
export function startingTable(memberCount: number, solo: boolean, gameSet: string = DEFAULT_GAMESET): Record<string, LiveValue> {
  const players = playerCount(memberCount, solo)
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

/**
 * A table whose pot was saved as a number, before its GameSet kept tokens in it (VTTER-281): the number read as tokens,
 * counted as already drawn. Before the adventure's first character there is nothing to keep, so it starts fresh.
 */
export function potAsTokens(state: LiveState, table: Record<string, LiveValue>, gameSet: string = DEFAULT_GAMESET): Pick<LiveState, 'table' | 'pot'> {
  const tokens = tokensDefinition(gameSet)
  const pot = tokens?.pot
  const stored = pot && (((state.table ?? state) as unknown as Record<string, unknown>)[pot.id])
  if (!tokens || pot?.type !== 'tokens' || typeof stored !== 'number') return { table, pot: state.pot }
  const hands = Object.values(state.characters).map(c => (c.values?.[tokens.prop.id] ?? {}) as Counts)
  if (!hands.length) return { table, pot: state.pot }
  return {
    table: { ...table, [pot.id]: potFromNumber(tokens, stored, hands) },
    pot: { lost: {}, apart: state.pot?.apart ?? 0, used: ['draw'] },
  }
}

export function emptyState(memberCount: number, solo: boolean, gameSet: string = DEFAULT_GAMESET): LiveState {
  return { rev: 0, runId: '', table: startingTable(memberCount, solo, gameSet), stage: emptyStage(), characters: {}, lastChange: null, updatedAt: '' }
}

/** What a request may ask for. It names values to set, so only the owner or the GM may send one (decision 2026-12-06, point 3). */
export type LiveChangeRequest =
  | { rev: number; kind: 'table'; set: Record<string, LiveValue> }
  | { rev: number; kind: 'character'; characterId: string; set: Record<string, LiveValue> }
  /** `mapId` undefined means the scene's own stage map; null clears the stage; an id is the GM's choice. */
  | { rev: number; kind: 'stage'; sceneId: string | null; mapId?: string | null; /** The scene the table is in ends first (VTTER-156). */ end?: true }
  /** The scene ends, or one is made up at the table, reworded or deleted (VTTER-156). */
  | { rev: number; kind: 'scene'; scene: SceneRequest }
  /** Shows an NPC of the current scene to the players, or hides them, or one met earlier, again (VTTER-224, VTTER-350). */
  | { rev: number; kind: 'person'; personId: string; shown: boolean }
  /** Shows the image on the stage or hides it, or puts up another slide, counted from 0 (VTTER-223). */
  | { rev: number; kind: 'slide'; at?: number; shown?: boolean }
  | { rev: number; kind: 'tokens'; tokens: TokenAction | TokenUse }
  | { rev: number; kind: 'move'; piece: string; to: number }
  | { rev: number; kind: 'show'; pieces: string[]; shown: boolean }
  | { rev: number; kind: 'mark'; piece: string; mark: string; value: boolean | string | null }
  /** Enemies added to the stage map, taken off it, put back, or all put back as the map was saved (VTTER-305). */
  | { rev: number; kind: 'pieces'; pieces: PiecesRequest }
  /** A door on the stage map opened, shut, tried, or shown to the players (VTTER-209). */
  | { rev: number; kind: 'openable'; openable: DoorRequest }
  /** A wall on the stage map taken down early, by the GM (VTTER-372). */
  | { rev: number; kind: 'raised'; raised: WallRequest }
  /** A fight change (VTTER-36): start or end one, or a request the table engine runs. */
  | { rev: number; kind: 'fight'; fight: FightBody }
  /** Dice thrown freely (VTTER-266): which, never what they show. */
  | { rev: number; kind: 'dice'; dice: DiceRequest }
  /** A check called for, helped, rolled or settled (VTTER-228). It never holds what the dice show. */
  | { rev: number; kind: 'check'; check: CheckRequest }
  /** The GM takes back the last action of the fight, by the number the view gave it (VTTER-337). */
  | { rev: number; kind: 'undo'; n: number }
  /** Whether the caller's own dice roll by themselves when the GM calls for a check (VTTER-347), or as a round's hands are drawn (VTTER-360). Nobody can set another's. */
  | { rev: number; kind: 'rolling'; auto?: boolean; draw?: boolean }
  /** How someone feels, who they stand with, a counter, or a rest (VTTER-232). It never holds what a die shows. */
  | ({ rev: number } & StoryRequest)

export type PiecesRequest =
  | { do: 'add'; type: string; id: string; count: number; at: number }
  | { do: 'remove'; piece: string }
  | { do: 'restore'; pieces: string[] }
  | { do: 'reset' }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const SCENE_ID = /^[a-z0-9][a-z0-9-]{0,39}$/

/** A foe's id or a map type's, as `fight.ts` reads one. */
const NAME = /^[a-z0-9][a-z0-9-]{0,59}$/
const PIECE_ID = /^(c:[0-9a-f-]{36}|e:[A-Za-z0-9][A-Za-z0-9_-]{0,23}|a:[0-9a-f]{8})$/
const MAX_PIECES = mapData.limits.objects
const pieceId = (v: unknown, field: string) => (typeof v === 'string' && PIECE_ID.test(v) ? v : fail(`${field} must be a token id`)) as string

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
 * Reads a change request against the Game's GameSet. The shape is checked here; whether the values fit this character (its
 * maximums, what the table holds apart) is checked by `applyCharacterSet`, which knows the sheet. Anything else in the body
 * (an owner id, a `sub`, a GM flag) is ignored: the caller comes only from the token.
 */
export function parseLiveChange(body: unknown, gameSet: string = DEFAULT_GAMESET): LiveChangeRequest {
  const def = liveDefinition(gameSet)
  const b = obj(body, 'body')
  const rev = int(b.rev, 'rev', 0, Number.MAX_SAFE_INTEGER)
  const sent = (['table', 'character', 'stage', 'tokens', 'move', 'show', 'mark', 'pieces', 'openable', 'raised', 'person', 'slide', 'fight', 'dice', 'check', 'rolling', 'scene', 'undo', ...STORY_KINDS] as const).filter(k => b[k] !== undefined)
  if (sent.length !== 1) fail('Send one of table, character, stage or tokens, a move, show, mark, pieces, openable or raised, a person or slide to show, a fight change, dice to throw, a check, how you roll, a scene change, an undo, or a cast, counter or rest change')
  const story = STORY_KINDS.find(k => k === sent[0])
  if (story) return { rev, ...parseStory(story, b[story], gameSet) }
  if (sent[0] === 'fight') return { rev, kind: 'fight', fight: parseFightBody(b.fight) }
  if (sent[0] === 'dice') return { rev, kind: 'dice', dice: parseDice(b.dice, gameSet) }
  if (sent[0] === 'check') return { rev, kind: 'check', check: parseCheck(b.check, gameSet) }
  if (sent[0] === 'undo') return { rev, kind: 'undo', n: int(obj(b.undo, 'undo').n, 'undo.n', 0, Number.MAX_SAFE_INTEGER) }
  if (sent[0] === 'rolling') {
    const { auto, draw } = obj(b.rolling, 'rolling')
    if (draw === undefined || auto !== undefined) {
      if (!tableRules(gameSet)) fail('This game has no checks to call for')
      if (typeof auto !== 'boolean') fail('rolling.auto must be true or false')
    }
    if (draw !== undefined) {
      if (!choosesDraw(gameSet)) fail('This game has no hands to draw for you')
      if (typeof draw !== 'boolean') fail('rolling.draw must be true or false')
    }
    return { rev, kind: 'rolling', ...(auto === undefined ? {} : { auto: auto as boolean }), ...(draw === undefined ? {} : { draw: draw as boolean }) }
  }
  if (sent[0] === 'scene') return { rev, kind: 'scene', scene: parseScene(b.scene) }
  if (sent[0] === 'table') return { rev, kind: 'table', set: parseSet(obj(b.table, 'table'), def.table, 'table') }
  if (sent[0] === 'tokens') return { rev, kind: 'tokens', tokens: parseTokenAction(obj(b.tokens, 'tokens'), gameSet) }
  if (sent[0] === 'move') {
    const m = obj(b.move, 'move')
    return { rev, kind: 'move', piece: pieceId(m.piece, 'move.piece'), to: int(m.to, 'move.to', 0, Number.MAX_SAFE_INTEGER) }
  }
  if (sent[0] === 'show') {
    const s = obj(b.show, 'show')
    if (typeof s.shown !== 'boolean') fail('show.shown must be true or false')
    if (!Array.isArray(s.pieces) || !s.pieces.length || s.pieces.length > MAX_PIECES) fail('show.pieces must list tokens')
    return { rev, kind: 'show', pieces: (s.pieces as unknown[]).map(p => pieceId(p, 'show.pieces')), shown: s.shown as boolean }
  }
  if (sent[0] === 'mark') {
    const m = obj(b.mark, 'mark')
    if (typeof m.mark !== 'string' || !SCENE_ID.test(m.mark)) fail('mark.mark must be a name')
    const value = m.value === null || typeof m.value === 'boolean' ? m.value : pieceId(m.value, 'mark.value')
    return { rev, kind: 'mark', piece: pieceId(m.piece, 'mark.piece'), mark: m.mark as string, value }
  }
  if (sent[0] === 'pieces') return { rev, kind: 'pieces', pieces: parsePieces(obj(b.pieces, 'pieces')) }
  if (sent[0] === 'openable') return { rev, kind: 'openable', openable: parseDoor(b.openable) }
  if (sent[0] === 'raised') return { rev, kind: 'raised', raised: parseWall(b.raised) }
  if (sent[0] === 'person') {
    const n = obj(b.person, 'person')
    if (typeof n.id !== 'string' || !SCENE_ID.test(n.id)) fail('person.id must be an id from the adventure')
    if (typeof n.shown !== 'boolean') fail('person.shown must be true or false')
    return { rev, kind: 'person', personId: n.id as string, shown: n.shown as boolean }
  }
  if (sent[0] === 'slide') {
    const sl = obj(b.slide, 'slide')
    if (sl.at === undefined && sl.shown === undefined) fail('slide needs at or shown')
    if (sl.shown !== undefined && typeof sl.shown !== 'boolean') fail('slide.shown must be true or false')
    return {
      rev, kind: 'slide',
      ...(sl.at === undefined ? {} : { at: int(sl.at, 'slide.at', 0, adventureData.limits.maxSlides - 1) }),
      ...(sl.shown === undefined ? {} : { shown: sl.shown as boolean }),
    }
  }
  if (sent[0] === 'stage') {
    const st = obj(b.stage, 'stage')
    let sceneId: string | null = null
    if (st.sceneId !== null && st.sceneId !== undefined) {
      if (typeof st.sceneId !== 'string' || !(SCENE_ID.test(st.sceneId) || IMPROVISED_ID.test(st.sceneId))) fail('stage.sceneId must be a scene id')
      sceneId = st.sceneId
    }
    const end = endFlag(st.end, 'stage.end') ? { end: true as const } : {}
    if (st.mapId === undefined) {
      if (sceneId === null) fail('Name a scene or a map for the stage')
      return { rev, kind: 'stage', sceneId, ...end }
    }
    if (st.mapId !== null && (typeof st.mapId !== 'string' || !(UUID.test(st.mapId) || isBuiltInMapId(st.mapId)))) fail('stage.mapId must be a map id')
    return { rev, kind: 'stage', sceneId, mapId: st.mapId === null ? null : (st.mapId as string).toLowerCase(), ...end }
  }

  const character = obj(b.character, 'character')
  if (typeof character.id !== 'string' || !UUID.test(character.id)) fail('character.id must be a UUID')
  return { rev, kind: 'character', characterId: character.id.toLowerCase(), set: parseSet(obj(character.set, 'character.set'), def.character, 'character.set') }
}

/** Reads a change to who is on the stage map. Whether it can be done is `applyPiecesRequest`'s to say. */
function parsePieces(p: Record<string, unknown>): PiecesRequest {
  switch (p.do) {
    case 'add': {
      const word = (v: unknown, field: string) => (typeof v === 'string' && NAME.test(v) ? v : fail(`${field} must be a name`)) as string
      return {
        do: 'add', type: word(p.type, 'pieces.type'), id: word(p.id, 'pieces.id'),
        count: int(p.count, 'pieces.count', 1, mapData.limits.addedTokens), at: int(p.at, 'pieces.at', 0, Number.MAX_SAFE_INTEGER),
      }
    }
    case 'remove': return { do: 'remove', piece: pieceId(p.piece, 'pieces.piece') }
    case 'restore': {
      if (!Array.isArray(p.pieces) || !p.pieces.length || p.pieces.length > MAX_PIECES) fail('pieces.pieces must list tokens')
      return { do: 'restore', pieces: [...new Set((p.pieces as unknown[]).map(x => pieceId(x, 'pieces.pieces')))] }
    }
    case 'reset': return { do: 'reset' }
    default: return fail('pieces.do is unknown') as never
  }
}

/** Reads a token action, field by field. Whether it can be done is `applyTokens`' to say. */
function parseTokenAction(t: Record<string, unknown>, gameSet: string): TokenAction | TokenUse {
  if (!tokensDefinition(gameSet)) fail('This game has no tokens')
  const word = (v: unknown, field: string) => (typeof v === 'string' && SCENE_ID.test(v) ? v : fail(`${field} must be a name`)) as string
  const uuid = (v: unknown) => (typeof v === 'string' && UUID.test(v) ? v.toLowerCase() : fail('tokens.characterId must be a UUID')) as string
  const one = <T extends string>(v: unknown, list: readonly T[], field: string) =>
    (list.includes(v as T) ? v : fail(`${field} must be one of: ${list.join(', ')}`)) as T
  switch (t.action) {
    // A session starts with the adventure or a resume (VTTER-230), never by itself, or it could draw twice.
    case 'loot': return { action: t.action }
    case 'award': return { action: t.action, ...(t.characterId === undefined || t.characterId === null ? {} : { characterId: uuid(t.characterId) }) }
    case 'potGain': return { action: t.action, id: word(t.id, 'tokens.id') }
    case 'potSpend': return { action: t.action, id: word(t.id, 'tokens.id') }
    case 'gain': return { action: t.action, characterId: uuid(t.characterId), id: word(t.id, 'tokens.id') }
    case 'spend': case 'menu': return { action: t.action, characterId: uuid(t.characterId), id: word(t.id, 'tokens.id') }
    case 'bet': return {
      action: t.action, characterId: uuid(t.characterId), colour: word(t.colour, 'tokens.colour'),
      result: one(t.result, BET_RESULTS, 'tokens.result'),
    }
    case 'allIn': case 'crewAllIn': return { action: t.action, characterId: uuid(t.characterId), result: one(t.result, ['won', 'lost'] as const, 'tokens.result') }
    case 'gamble': return {
      action: t.action, colour: word(t.colour, 'tokens.colour'), result: one(t.result, GAMBLE_RESULTS, 'tokens.result'),
      ...(t.characterId === undefined || t.characterId === null ? {} : { characterId: uuid(t.characterId) }),
    }
    case 'use': return { action: t.action, characterId: uuid(t.characterId), from: one(t.from, ['spend', 'menu'] as const, 'tokens.from'), id: word(t.id, 'tokens.id'), ...(t.answers === undefined ? {} : { answers: Array.isArray(t.answers) && t.answers.length <= 20 ? t.answers.map(a => word(a, 'tokens.answers')) : fail('tokens.answers must be a list of at most 20') as never }) }
    case 'villain': return { action: t.action, id: word(t.id, 'tokens.id') }
    default: return fail('tokens.action is unknown') as never
  }
}

/** What the other characters at the table hold apart, by property id. */
export function apartElsewhere(characters: Record<string, CharacterLive>, characterId: string, gameSet: string = DEFAULT_GAMESET): Record<string, number> {
  const out: Record<string, number> = {}
  for (const p of liveDefinition(gameSet).character) {
    if (!p.apart) continue
    out[p.id] = Object.entries(characters).filter(([id]) => id !== characterId).reduce((n, [, h]) => n + apartCount(p, h.values[p.id]), 0)
  }
  return out
}

/**
 * The character's new state after a direct change, or a ValidationError if a value set breaks a limit: above its sheet
 * maximum, or more held apart than the table has. Only the values set are checked, so an old value never blocks a change.
 */
export function applyCharacterSet(
  current: CharacterLive, set: Record<string, LiveValue>, max: Record<string, number | null>, elsewhere: Record<string, number>,
  gameSet: string = DEFAULT_GAMESET,
): CharacterLive {
  const values = { ...current.values }
  for (const p of liveDefinition(gameSet).character) {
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
export function describeChange(change: LiveChangeRequest, characterName?: string, gameSet: string = DEFAULT_GAMESET): string {
  const def = liveDefinition(gameSet)
  const labels = (props: LiveProp[], set: Record<string, LiveValue>) =>
    Object.keys(set).map(id => props.find(p => p.id === id)?.label ?? id)
  if (change.kind === 'table') {
    return Object.entries(change.set).map(([id, v]) => `${def.table.find(p => p.id === id)?.label ?? id} ${v !== null && typeof v === 'object' ? 'changed' : `set to ${String(v)}`}`).join(', ')
  }
  // A token action's line says what happened, so the handler writes it from the outcome.
  if (change.kind === 'tokens') return characterName ?? ''
  // Never the scene's title or id: every member reads this line.
  if (change.kind === 'stage' || change.kind === 'slide') return 'The stage changed'
  // Never who: every member reads this line, and an NPC may just have been hidden.
  if (change.kind === 'person') return 'Who is in the scene changed'
  // Never a token's name: every member reads this line, and a token may be hidden from them.
  if (change.kind === 'move') return characterName ? `${characterName} moved` : 'The tokens on the map changed'
  if (change.kind === 'show' || change.kind === 'mark' || change.kind === 'pieces') return 'The tokens on the map changed'
  if (change.kind === 'fight') return 'The fight moved on'
  // The handler words it from what was undone.
  if (change.kind === 'undo') return characterName ?? ''
  // Never what they show: a throw may be the GM's alone.
  if (change.kind === 'dice') return 'Dice were thrown'
  // The handler writes a check's line from what happened: never a target, or how it came out.
  if (change.kind === 'check') return characterName ?? ''
  // Nobody is told how someone else rolls.
  if (change.kind === 'rolling') return ''
  // A door's line too: a player may not have found it.
  if (change.kind === 'openable' || change.kind === 'raised') return characterName ?? ''
  // So does the story, a scene's end included: never an attitude, a counter or anyone the players haven't met.
  if (change.kind === 'scene' || change.kind === 'cast' || change.kind === 'counter' || change.kind === 'rest') return characterName ?? ''
  return `${characterName ?? 'A character'}: ${labels(def.character, change.set).join(', ')} changed`
}

/**
 * What a socket is told: only that something changed, never what. `changed` carries the new change number, so a page
 * that already has it fetches nothing; `roster` means the Game itself changed (a member or a character), so reload it;
 * `log` means the table log has something new (VTTER-88).
 */
export type LiveNudge = { type: 'changed'; rev: number } | { type: 'roster' } | { type: 'log' }

