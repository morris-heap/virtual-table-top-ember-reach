// HTTP routing and validation for the Emberreach API. Pure: storage is injected, so it's unit-testable.

import { parseAdventure, parseImageName, playerViewOfAdventure, stageImageIds, stageMapId, type AdventureDraft, type AdventureImage, type AdventureRecord, type AdventureSummary, type Scene } from './adventure.ts'
import { builtInMapDraft, builtInMapId, findBuiltInMap, fullBuiltInMap, listBuiltInMaps, withMapIds, type StagedMap } from './built-in-map.ts'
import { builtInImage, builtInSummary, findBuiltIn, fullBuiltIn, listBuiltIns } from './built-in.ts'
import { castOf, droppedCast, isCastList, refKey, type CastRef } from './cast.ts'
import { builtInPortrait, personKey, type GameAdventure } from './cast-portrait.ts'
import adventureData from '../../data/adventure.json'
import gameData from '../../data/game.json'
import { isMessageId, parseMessage, toMessageView, type ChatMessageRecord } from './chat.ts'
import { KEPT_THROWS, throwCard, throwDice, throwsView } from './free-throws.ts'
import { FRIEND_LIMITS, toFriendLists, type FriendEdge, type FriendIdentity, type FriendPresence } from './friend.ts'
import { gameSettingsOf, parseSettings, settingNumbers, settingValues, showsTargets } from './game-settings.ts'
import { gameSetOfGame, parseAdventureRef, parseGame, type GameDraft, type GameRecord } from './game.ts'
import {
  apartElsewhere, applyCharacterSet, applyTableSet, clampToSheet, describeChange, emptyStage, emptyState, LIVE, maximaOf, normalizeCharacter,
  normalizeTable, parseLiveChange, playerCount, potAsTokens, startingState, startingTable, type CharacterLive, type LiveChangeRequest, type LiveNudge, type LiveGlimpse, type LiveState, type Stage,
} from './live.ts'
import { emptyValue, liveDefinition } from './live-props.ts'
import { endScene, IMPROVISED_ID, runScene, scenesView, setStage, type ImprovisedScene, type SceneContext } from './scenes.ts'
import {
  canMoveInFight, choosesDraw, closeFight, dropTokens, fightRulesOf, liveShapes, fightChangeName, fightEndView, fightFollowsTable, FightError, fightFoes, fightGoesOn, fightMarks, fightSetupView, fightViewFor, foesToBring, joinFightTokens, joiningView, markFightTokens, moveInFight, RuleError, runFightChange, stridesInFight, throwerOf, type FightCast,
} from './fight.ts'
import { doorsView, lockTried, runDoor } from './doors.ts'
import { takeDown, wallsPass, wallsView } from './walls.ts'
import { comesOutAt, playedMap, withDoors } from '../../app/src/engine/doors.ts'
import { obstacles } from '../../app/src/engine/pieces.ts'
import { applyPieceChange, applyPiecesRequest, mapPieces, NotYours, pieceRulesOf, piecesView, roomToAdd } from './live-pieces.ts'
import { addableTypes, type PieceMap } from '../../app/src/engine/pieces.ts'
import { versionOf } from '../../app/src/engine/about.ts'
import { gameOfPage, REPORT_LIMITS } from '../../app/src/engine/report.ts'
import type { DieKind } from '../../app/src/engine/polyhedra.ts'
import { playStats } from '../../app/src/engine/playSheet.ts'
import { findSheetRules } from '../../app/src/engine/sheetScreen.ts'
import { adventureIds, friendShelf, looseEnds, ownShelf } from './mythos-shelf.ts'
import { friendMythosView, mythosView, parseMythos, type MythosDraft, type MythosRecord, type MythosRef, type MythosSummary } from './mythos.ts'
import { finished, isPlayStep, lockedReason, playOf, playView, stepProblem, type PlayStep } from './play.ts'
import { MAPS_PER_USER, parseMap, playerViewOfMap, type MapDraft, type MapRecord, type MapSummary, type MapUse } from './map.ts'
import { parsePortraitUpload, PORTRAIT, type PortraitStore } from './portrait.ts'
import { activePrompts, promptTags, promptsView } from './prompts.ts'
import { onlineIds, type PresenceRecord } from './presence.ts'
import { DISPLAY_NAME_MAX, isPlayerId, NAME_SEARCH, parseProfilePatch, type FoundPlayer, type ProfilePatch, type ProfileRecord } from './profile.ts'
import { parseReport, type ReportRecord } from './report.ts'
import { checksView, GM_CHECKS, NotYourRoll, runCheck, tableRules } from './table-checks.ts'
import { aloneOf, changesText, fightAllies, isGmStory, NotYourCharacter, peopleAttitude, runStory, storyView } from './story.ts'
import { drawLine, gainLines, rollLine, toLogView, type LogEntryType, type LogRecord, type RollCard } from './table-log.ts'
import { afterInSagas, friendSagaView, gameSetOfAdventure, parseSaga, sagaOnShelf, sagaView, type OwnAdventure, type SagaDraft, type SagaOrder, type SagaRecord, type SagaSummary } from './saga.ts'
import { leftPlayOnSave } from './left-play.ts'
import { forgetUndo, keepUndo, undoLast, undoView } from './undo.ts'
import { applyTokens, bagLeft, checkPot, earnedTokens, emptyPot, ONCE, potHolds, tokensDefinition, type Counts, type TokenAction, type TokensDef } from './tokens.ts'
import { tokenMenu, tokenWays, useToken, type TokenHolder } from './token-menu.ts'
import { parseSheet, sharedSheet, tableCharacter, ValidationError, type CharacterRecord, type CharacterSheet, type CharacterSummary } from './sheet.ts'
import { applyWriteBack, isEmpty, writeBackKey, writeBackOf, type WriteBackChange, type WriteBackPatch } from './write-back.ts'

export interface CharacterStore {
  ping(): Promise<void>
  list(ownerId: string): Promise<CharacterSummary[]>
  get(ownerId: string, id: string): Promise<CharacterRecord | null>
  /** Insert or replace the whole sheet. Keys are (owner, id), so one owner can never touch another's character. */
  save(ownerId: string, id: string, sheet: CharacterSheet): Promise<CharacterRecord>
  delete(ownerId: string, id: string): Promise<boolean>
  /**
   * The end-of-adventure write-back (VTTER-229): applies `apply`'s patch to the character as it is now, once per `key`.
   * 'already' when that key was written before, 'missing' when the character is gone.
   */
  writeBack(ownerId: string, id: string, key: string, apply: (character: CharacterRecord) => WriteBackPatch): Promise<'written' | 'already' | 'missing'>
}

export interface ProfileStore {
  /** The user's profile. The first call creates it, with a unique player ID that never changes. */
  getOrCreate(ownerId: string): Promise<ProfileRecord>
  update(ownerId: string, patch: ProfilePatch): Promise<ProfileRecord>
  /** Read a profile without creating it (null if the user has never opened the app). */
  peek(ownerId: string): Promise<ProfileRecord | null>
  /** Who a public player ID belongs to, or null if no one has it. */
  ownerOfPlayer(playerId: string): Promise<string | null>
  /**
   * Players who opted in to being found and whose display name is exactly `name` (case and spacing folded),
   * at most `limit`, never the caller (VTTER-108). Public fields only.
   */
  findByName(name: string, exceptOwnerId: string, limit: number): Promise<FoundPlayer[]>
  /**
   * Counts one name search against the caller's per-minute allowance and says whether it may go ahead.
   * Names are not secret to someone who knows them, so the cap is what stops a script walking the player list.
   */
  allowSearch(ownerId: string): Promise<boolean>
}

/**
 * Games are stored under the GM and reached by members through a membership item, so every read
 * is checked against membership. Owner and member ids here are Cognito ids and never leave the API.
 */
export interface GameStore {
  /** The Game, only if `userId` is its GM or a member. */
  getForMember(userId: string, id: string): Promise<GameRecord | null>
  listFor(userId: string): Promise<GameRecord[]>
  countOwned(gmId: string): Promise<number>
  countJoined(userId: string): Promise<number>
  /** Create or replace the Game's settings. The GM is always a member. */
  save(gmId: string, id: string, draft: GameDraft): Promise<GameRecord>
  delete(gmId: string, id: string): Promise<boolean>
  /** The GM's id for a Game id, so a public Game can be joined from its link. */
  gmOf(gameId: string): Promise<string | null>
  /** Read a Game by its GM without a membership check. The caller must check access (public, or already a member). */
  getByGm(gmId: string, id: string): Promise<GameRecord | null>
  /** Add a member, or null if the Game is gone or full. Adding twice is fine. */
  addMember(gmId: string, id: string, userId: string): Promise<GameRecord | null>
  removeMember(gmId: string, id: string, userId: string): Promise<void>
  /**
   * The character each member brought, by Cognito id (VTTER-77). The choice lives on the member's own
   * pointer item, so only that member can write it and leaving the Game takes it with them.
   */
  charactersOf(gameId: string, memberIds: string[]): Promise<Record<string, string>>
  /** The character this player brought to each of their own Games, by Game id (VTTER-320). */
  charactersFor(userId: string): Promise<Record<string, string>>
  /** Set the caller's character for a Game, or clear it with null. The caller must already be a member. */
  setCharacter(userId: string, gameId: string, characterId: string | null): Promise<void>
  /**
   * One page of public Games their GM opted to list, newest activity first (VTTER-76). Reads a sparse
   * index, so a private or unlisted Game is absent from it rather than filtered out here.
   */
  listPublic(cursor?: string, limit?: number): Promise<{ games: GameRecord[]; cursor: string | null }>
}

/** Adventures are keyed (owner, id), so one owner can never read or change another's. */
export interface AdventureStore {
  list(ownerId: string): Promise<AdventureSummary[]>
  get(ownerId: string, id: string): Promise<AdventureRecord | null>
  save(ownerId: string, id: string, draft: AdventureDraft): Promise<AdventureRecord>
  delete(ownerId: string, id: string): Promise<boolean>
  /**
   * The owner's adventures with a scene whose stage shows a map, by map id: such a map can't be deleted (VTTER-222), and
   * the Maps page says where each is used (VTTER-340).
   */
  mapUses(ownerId: string): Promise<Map<string, MapUse[]>>
  /** Adds an image to an adventure (VTTER-223). False when it is gone or already has `max` of them: nothing is written. */
  addImage(ownerId: string, id: string, image: AdventureImage, max: number): Promise<boolean>
  removeImage(ownerId: string, id: string, imageId: string): Promise<void>
}

/**
 * Sagas (VTTER-236, ADR 0018), keyed (owner, id) like adventures. `adventureSummaries` reads the author's own
 * adventures by id in one BatchGetItem, so a Saga resolves its titles and levels without a read per row.
 */
export interface SagaStore {
  list(ownerId: string): Promise<SagaSummary[]>
  /** Every Saga of this author with its adventure references (VTTER-230) and its Mythos (VTTER-341). */
  orders(ownerId: string): Promise<SagaOrder[]>
  get(ownerId: string, id: string): Promise<SagaRecord | null>
  save(ownerId: string, id: string, draft: SagaDraft): Promise<SagaRecord>
  delete(ownerId: string, id: string): Promise<boolean>
  adventureSummaries(ownerId: string, ids: string[]): Promise<Map<string, OwnAdventure>>
}

/**
 * Mythoi (VTTER-239, ADR 0019), keyed (owner, id) like Sagas. `refs` reads the author's Mythoi by id in one
 * BatchGetItem, without their entries, so a Saga can name its world and check its GameSet.
 */
export interface MythosStore {
  list(ownerId: string): Promise<MythosSummary[]>
  get(ownerId: string, id: string): Promise<MythosRecord | null>
  save(ownerId: string, id: string, draft: MythosDraft): Promise<MythosRecord>
  delete(ownerId: string, id: string): Promise<boolean>
  refs(ownerId: string, ids: string[]): Promise<Map<string, MythosRef>>
}

/**
 * Maps (VTTER-74, ADR 0011), keyed (owner, id) like adventures. `save` creates the map if it's new,
 * and throws MapLimitReached when the author already has the most maps allowed.
 */
export interface MapStore {
  list(ownerId: string): Promise<MapSummary[]>
  get(ownerId: string, id: string): Promise<MapRecord | null>
  save(ownerId: string, id: string, draft: MapDraft): Promise<MapRecord>
  delete(ownerId: string, id: string): Promise<boolean>
}

/**
 * Friends (ADR 0009). Each player holds their own side of a friendship. Ids here are Cognito ids and
 * never leave the API: the handler turns them into player IDs and display names.
 */
export interface FriendStore {
  /** My side of every friendship and request. */
  list(userId: string): Promise<FriendEdge[]>
  get(userId: string, otherId: string): Promise<FriendEdge | null>
  /** `from` asks `to`: writes `outgoing` for the sender and `incoming` for the receiver. */
  request(fromId: string, toId: string): Promise<void>
  /** Mark both sides accepted. */
  accept(userId: string, otherId: string): Promise<void>
  /** Delete both sides: declines a request, cancels one, or ends a friendship. */
  remove(userId: string, otherId: string): Promise<void>
  /** True only when BOTH sides are accepted, so removing either side revokes access. */
  areFriends(a: string, b: string): Promise<boolean>
  /** Of `friendIds`, those who have the caller as accepted on their own side too. Presence is shown for these only. */
  mutualWith(userId: string, friendIds: string[]): Promise<string[]>
  /** Player ID and display name for many users in one read. A user with no profile is absent. */
  identities(userIds: string[]): Promise<Record<string, FriendIdentity>>
}

/**
 * Presence (ADR 0012): the Game page a player has open right now. A heartbeat only ever writes the caller's
 * own item, and a read is by id, so the handler decides who may see whom. Ids are Cognito ids.
 */
export interface PresenceStore {
  /** Record that `userId` has the app open at `nowMs`, on `gameId`'s page, or on any other page when `gameId` is null. */
  beat(userId: string, gameId: string | null, nowMs: number): Promise<void>
  /** The last heartbeat of each player who has sent one. A player who never has is absent. */
  presenceOf(userIds: string[]): Promise<Record<string, PresenceRecord>>
}

/**
 * Chat between friends (ADR 0010). Ids here are Cognito ids and never leave the API. The handler checks
 * friendship before every call, so the store never decides who may talk to whom.
 */
export interface ChatStore {
  /** One page of the pair's thread, oldest first. `after` reads forward (polling), `before` reads back, neither reads the newest. */
  list(a: string, b: string, query: { before?: string; after?: string }): Promise<{ messages: ChatMessageRecord[]; hasMore: boolean }>
  /** Store a message, or null when the sender is over the per-minute cap. Also sets the unread markers. */
  send(from: string, to: string, text: string): Promise<ChatMessageRecord | null>
  /**
   * The newest message of the caller's thread with each of these friends, by the friend's id (VTTER-342). A friend whose
   * thread is empty, or whose last message has expired, is absent.
   */
  latest(userId: string, friends: FriendEdge[]): Promise<Record<string, ChatMessageRecord>>
  /** The caller has seen the thread up to now. */
  markRead(userId: string, otherId: string): Promise<void>
}

/**
 * A Game's table log (VTTER-88, ADR 0010), keyed by the GM and the Game. The handler checks membership through the
 * member pointer before every call, so the store never decides access.
 */
export interface LogStore {
  /** The newest page, or the page before `before`, oldest first. */
  list(gmId: string, gameId: string, before?: string): Promise<{ entries: LogRecord[]; hasMore: boolean }>
  /** A member's message, or null when the sender is over the per-minute cap. */
  send(gmId: string, gameId: string, from: string, author: string, text: string): Promise<LogRecord | null>
  add(gmId: string, gameId: string, type: LogEntryType, from: string, author: string, text: string, gmOnly?: boolean, roll?: RollCard): Promise<LogRecord>
  /** Null when there is no such message. */
  setHidden(gmId: string, gameId: string, id: string, hidden: boolean): Promise<LogRecord | null>
}

/** Problem reports (VTTER-336). It only writes: no route reads one, so there is nothing here that could. */
export interface ReportStore {
  /** Counts one report against the sender's hour and says whether it may be sent. */
  allow(sender: string): Promise<boolean>
  add(report: ReportRecord): Promise<void>
}

/**
 * A Game's live state (VTTER-87, ADR 0017), stored in the GM's partition beside the Game. The handler checks
 * membership and who may change what before every call, so the store never decides access.
 */
export interface LiveStore {
  get(gmId: string, gameId: string): Promise<LiveState | null>
  /** How far each of these Games is and what is on its stage (VTTER-320), in one read. One never opened is absent. */
  glimpses(games: { gmId: string; gameId: string }[]): Promise<Record<string, LiveGlimpse>>
  /** Save change `state.rev`, only if the stored state is still at `state.rev - 1`. False when it isn't: nothing is written. */
  save(gmId: string, gameId: string, state: LiveState): Promise<boolean>
  /** A single-use ticket that lets this member open the Game's socket for the next few seconds. */
  issueTicket(memberId: string, gameId: string, nowMs: number): Promise<string>
}

export interface LiveDeps {
  store: LiveStore
  /** Tell every member with the Game open that it changed. Carries no state: each page fetches its own view. */
  nudge(gameId: string, memberIds: string[], message: LiveNudge): Promise<void>
  /** The WebSocket URL handed out with a ticket, or null where there is no socket (the local dev server). */
  socketUrl: string | null
  /** For what the table draws at random. Tests inject their own. */
  rng?: () => number
}

/**
 * Checks a bearer token and returns the verified user id (the Cognito `sub`), or null if the token is invalid.
 * Production uses the Cognito access-token verifier in src/auth.ts. Tests inject a fake.
 */
export type VerifyToken = (token: string) => Promise<string | null>

export interface Deps {
  store: CharacterStore
  profiles: ProfileStore
  adventures: AdventureStore
  maps: MapStore
  games: GameStore
  friends: FriendStore
  chat: ChatStore
  presence: PresenceStore
  /** Sagas (VTTER-236). Absent in tests that don't need them; their routes then answer 503. */
  sagas?: SagaStore
  /** Mythoi (VTTER-239). Absent in tests that don't need them; their routes then answer 503. */
  mythos?: MythosStore
  /** The live table (VTTER-87). Absent in tests that don't need it; its routes then answer 503. */
  live?: LiveDeps
  /** The table log (VTTER-88). Absent in tests that don't need it: its routes answer 503 and nothing is logged. */
  log?: LogStore
  /** Problem reports (VTTER-336). Absent in tests that don't need them; the route then answers 503. */
  reports?: ReportStore
  portraits: PortraitStore
  allowedOrigins: string[]
  verifyToken: VerifyToken
}

export const MAX_BODY_BYTES = 256 * 1024
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const BEARER = /^Bearer\s+(\S+)$/i

/** Thrown by the store when the database is briefly unavailable (throttled or a transient AWS error). */
export class DatabaseUnavailable extends Error {}

/**
 * A GM already has a Game with this name (ADR 0008). Declared here, not in the store, so the store
 * depends on the handler and not the other way round — the same way DatabaseUnavailable does.
 * Caught centrally below, so every route that saves a Game answers 409 without repeating itself.
 */
export class NameTaken extends Error {}

/** The author already has `data/map.json` `limits.mapsPerUser` maps. Thrown by the map store, answered with a 409. */
export class MapLimitReached extends Error {}

/** A map can be up to `limits.itemBytesMax` (350 KB) stored, so its request body may be bigger than other routes'. */
const MAX_MAP_BODY_BYTES = 400 * 1024

class HttpError extends Error {
  status: number
  headers: Record<string, string>
  constructor(status: number, message: string, headers: Record<string, string> = {}) {
    super(message)
    this.status = status
    this.headers = headers
  }
}

/** On AWS the gateway answers preflights and sets these itself (VTTER-279), so keep infra/lib/api-stack.ts the same. */
function corsHeaders(origin: string | null, allowed: string[]): Record<string, string> {
  if (!origin || !allowed.includes(origin)) return {}
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Expose-Headers': 'Retry-After',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
}

function json(body: unknown, status: number, extra: Record<string, string>): Response {
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra },
  })
}

/** The signed-in user's id from a verified `Authorization: Bearer <access token>` header (VTTER-53). */
async function ownerOf(req: Request, verify: VerifyToken): Promise<string> {
  const token = BEARER.exec(req.headers.get('Authorization') ?? '')?.[1]
  if (!token) throw new HttpError(401, 'Sign in required', { 'WWW-Authenticate': 'Bearer' })
  const owner = await verify(token)
  if (!owner) throw new HttpError(401, 'Invalid or expired token', { 'WWW-Authenticate': 'Bearer error="invalid_token"' })
  return owner.toLowerCase()
}

async function readJson(req: Request, max = MAX_BODY_BYTES): Promise<unknown> {
  const len = Number(req.headers.get('Content-Length') ?? '0')
  if (len > max) throw new HttpError(413, 'Body too large')
  const text = await req.text()
  if (new TextEncoder().encode(text).length > max) throw new HttpError(413, 'Body too large')
  try {
    return JSON.parse(text)
  } catch {
    throw new HttpError(400, 'Body is not valid JSON')
  }
}

/** GET, PUT (full replace) and DELETE of one item. The owner is already baked into the closures. */
async function itemRoute(
  req: Request, label: string, cors: Record<string, string>,
  ops: { get(): Promise<unknown>; save(body: unknown): Promise<unknown>; remove(): Promise<boolean> },
  maxBody = MAX_BODY_BYTES,
): Promise<Response> {
  switch (req.method) {
    case 'GET': {
      const item = await ops.get()
      if (!item) throw new HttpError(404, `${label} not found`)
      return json(item, 200, cors)
    }
    case 'PUT':
      return json(await ops.save(await readJson(req, maxBody)), 200, cors)
    case 'DELETE': {
      if (!(await ops.remove())) throw new HttpError(404, `${label} not found`)
      return json(null, 204, cors)
    }
    default:
      throw new HttpError(405, 'Method not allowed')
  }
}

/** `/characters/:id/portrait` (VTTER-55). Only the character's owner, and only a character that exists. */
async function portraitRoute(req: Request, characterId: string, owner: string, deps: Deps, cors: Record<string, string>): Promise<Response> {
  const { portraits } = deps
  if (req.method === 'DELETE') {
    // Idempotent, and works even if the character is already gone.
    await portraits.delete(owner, characterId)
    return json(null, 204, cors)
  }
  if (req.method !== 'GET' && req.method !== 'POST') throw new HttpError(405, 'Method not allowed')
  if (!(await deps.store.get(owner, characterId))) throw new HttpError(404, 'Character not found')
  if (req.method === 'POST') {
    const upload = parsePortraitUpload(await readJson(req))
    const url = await portraits.uploadUrl(owner, characterId, upload)
    return json({
      url, method: 'PUT', expiresIn: PORTRAIT.urlSeconds,
      headers: { 'Content-Type': upload.contentType, 'Content-Length': String(upload.size) },
    }, 200, cors)
  }
  const url = await portraits.downloadUrl(owner, characterId)
  if (!url) throw new HttpError(404, 'No portrait')
  return json({ url, expiresIn: PORTRAIT.urlSeconds }, 200, cors)
}

/**
 * `/adventures/:id/portraits` and `/adventures/:id/portraits/:list/:entryId` (VTTER-224): the author's portraits of their
 * adventure's NPCs and foes. The adventure is read under the caller's own id, so anyone else's is a 404. The list and the
 * entry must be in the saved adventure; the key is built from the token's `sub`.
 */
async function castRoute(req: Request, parts: string[], owner: string, deps: Deps, cors: Record<string, string>): Promise<Response> {
  const { portraits } = deps
  const id = parts[1].toLowerCase()
  if (!UUID.test(id)) throw new HttpError(400, 'Adventure id must be a UUID')
  const adventure = await deps.adventures.get(owner, id)
  if (!adventure) throw new HttpError(404, 'Adventure not found')
  if (parts.length === 3) {
    if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed')
    return json({ portraits: await portraits.castUrls(owner, id, castOf(adventure)), expiresIn: PORTRAIT.urlSeconds }, 200, cors)
  }
  if (req.method !== 'POST' && req.method !== 'DELETE') throw new HttpError(405, 'Method not allowed')
  const ref = castOf(adventure).find(r => r.list === parts[3] && r.id === parts[4])
  if (!ref) throw new HttpError(404, 'Save the adventure first: that entry is not in it yet')
  if (req.method === 'DELETE') {
    await portraits.castDelete(owner, id, [ref])
    return json(null, 204, cors)
  }
  const upload = parsePortraitUpload(await readJson(req))
  return json({
    url: await portraits.castUploadUrl(owner, id, ref, upload), method: 'PUT', expiresIn: PORTRAIT.urlSeconds,
    headers: { 'Content-Type': upload.contentType, 'Content-Length': String(upload.size) },
  }, 200, cors)
}

/**
 * `/adventures/:id/images` and `/adventures/:id/images/:imageId` (VTTER-223, ADR 0024): the images the author may put on
 * their scenes' stages. The adventure is read under the caller's own id, so anyone else's is a 404. The API makes the id, and
 * the key is built from the token's `sub`. An image is on the record before its upload is signed, which is what holds an
 * adventure to its limit.
 */
async function adventureImagesRoute(req: Request, parts: string[], owner: string, deps: Deps, cors: Record<string, string>): Promise<Response> {
  const id = parts[1].toLowerCase()
  if (!UUID.test(id)) throw new HttpError(400, 'Adventure id must be a UUID')
  const adventure = await deps.adventures.get(owner, id)
  if (!adventure) throw new HttpError(404, 'Adventure not found')
  const images = adventure.images ?? []
  if (parts.length === 4) {
    if (req.method !== 'DELETE') throw new HttpError(405, 'Method not allowed')
    const image = images.find(x => x.id === parts[3])
    if (!image) throw new HttpError(404, 'Image not found')
    const usedBy = adventure.scenes.filter(s => stageImageIds(s).includes(image.id))
    if (usedBy.length) throw new HttpError(409, `The stage shows this image in ${usedBy.map(s => `"${s.title}"`).join(', ')}. Take it off there and save first.`)
    await deps.adventures.removeImage(owner, id, image.id)
    await dropImages(() => deps.portraits.imageDelete(owner, id, image.id))
    return json(null, 204, cors)
  }
  if (req.method === 'GET') {
    const urls = await deps.portraits.imageUrls(owner, id, images.map(x => x.id))
    return json({ images: images.map(x => ({ id: x.id, name: x.name, ...(urls[x.id] ? { url: urls[x.id] } : {}) })), expiresIn: PORTRAIT.urlSeconds }, 200, cors)
  }
  if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed')
  const body = await readJson(req)
  const upload = parsePortraitUpload(body)
  const image = { id: `img-${crypto.randomUUID().slice(0, 13)}`, name: parseImageName(body) }
  const { maxImages } = adventureData.limits
  if (!(await deps.adventures.addImage(owner, id, image, maxImages))) throw new HttpError(409, `An adventure holds up to ${maxImages} images. Remove one first.`)
  return json({
    image, url: await deps.portraits.imageUploadUrl(owner, id, image.id, upload), method: 'PUT', expiresIn: PORTRAIT.urlSeconds,
    headers: { 'Content-Type': upload.contentType, 'Content-Length': String(upload.size) },
  }, 200, cors)
}

/** The images of what is gone go too. The save or delete already happened, so a failure never undoes it. */
async function dropImages(work: () => Promise<void>) {
  try {
    await work()
  } catch (err) {
    console.error('Removing images failed', err)
  }
}

/** `GET /portraits`: signed read URLs for all of the caller's character portraits, in one call for the character lists. */
async function portraitsRoute(req: Request, owner: string, deps: Deps, cors: Record<string, string>): Promise<Response> {
  if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed')
  return json({ portraits: await deps.portraits.list(owner), expiresIn: PORTRAIT.urlSeconds }, 200, cors)
}

async function profileRoute(req: Request, owner: string, deps: Deps, cors: Record<string, string>): Promise<Response> {
  switch (req.method) {
    case 'GET':
      return json(await deps.profiles.getOrCreate(owner), 200, cors)
    case 'PUT': {
      const patch = parseProfilePatch(await readJson(req))
      await deps.profiles.getOrCreate(owner) // make sure the profile (and player ID) exists first
      return json(await deps.profiles.update(owner, patch), 200, cors)
    }
    default:
      throw new HttpError(405, 'Method not allowed')
  }
}

/**
 * `GET /players?name=` (VTTER-108): find a player by display name, to add as a friend. Any signed-in player
 * may ask. A result is a player ID and a display name and nothing else, and only for a player who turned on
 * "let people find me by name". The name must match whole: there is no way to list players by prefix.
 */
async function playersRoute(req: Request, owner: string, deps: Deps, cors: Record<string, string>): Promise<Response> {
  if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed')
  const name = (new URL(req.url).searchParams.get('name') ?? '').trim()
  if (!name) throw new HttpError(400, 'Type the name to look for')
  if (name.length > DISPLAY_NAME_MAX) throw new HttpError(400, `Names are at most ${DISPLAY_NAME_MAX} characters`)
  if (!(await deps.profiles.allowSearch(owner))) throw new HttpError(429, 'You are searching too fast. Wait a moment.', { 'Retry-After': '30' })
  const found = await deps.profiles.findByName(name, owner, NAME_SEARCH.maxResults)
  // Field by field, so nothing else on a profile or an index row can ride along.
  return json({ players: found.map(p => ({ playerId: p.playerId, displayName: p.displayName })) }, 200, cors)
}

/**
 * `GET /built-ins`, `GET /built-ins/:slug` and `GET /built-ins/:slug?spoilers=1` (VTTER-237). Built-in adventures are
 * open to every signed-in player, but the full text only comes when asked for, so a list or a summary never carries it.
 */
function builtInsRoute(req: Request, parts: string[], cors: Record<string, string>): Response {
  if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed')
  if (parts.length === 1) return json({ adventures: listBuiltIns() }, 200, cors)
  const found = findBuiltIn(parts[1])
  if (!found) throw new HttpError(404, 'Adventure not found')
  const spoilers = new URL(req.url).searchParams.get('spoilers') === '1'
  return json(spoilers ? fullBuiltIn(found) : builtInSummary(found), 200, cors)
}

/** What a member sees of a Game: names and player IDs, never Cognito ids. */
async function gameView(game: GameRecord, userId: string, deps: Deps) {
  // Each member's chosen character, shown to the whole table read-only (VTTER-77).
  const characterIds = await deps.games.charactersOf(game.id, game.memberIds)
  // Who is at this table right now (VTTER-73): members already see each other's names and characters, so this adds nothing new.
  const online = new Set(onlineIds(await deps.presence.presenceOf(game.memberIds), Date.now(), game.id))
  const members = await Promise.all(game.memberIds.map(async id => {
    const p = await deps.profiles.peek(id)
    const characterId = characterIds[id]
    const character = characterId ? await deps.store.get(id, characterId) : null
    return {
      playerId: p?.playerId ?? '',
      displayName: p?.displayName ?? '',
      role: id === game.ownerId ? 'gm' : 'player',
      // A character the player deleted leaves the slot empty rather than a dangling id.
      character: character ? tableCharacter(character) : null,
      mine: id === userId,
      online: online.has(id),
    }
  }))
  const role = game.ownerId === userId ? 'gm' : 'player'
  // The adventure (VTTER-237): every member gets its title, level range and summary. Only the GM gets the scenes,
  // NPC secrets and foes; in a solo Game the one player owns the Game, so they are the GM here.
  const own = game.adventure.source === 'own' ? await deps.adventures.get(game.ownerId, game.adventure.id) : null
  const builtIn = game.adventure.source === 'builtin' ? findBuiltIn(game.adventure.id) : undefined
  const found = own ?? builtIn ?? null
  return {
    id: game.id,
    name: game.name,
    adventure: game.adventure,
    visibility: game.visibility,
    solo: game.solo,
    gameSet: gameSetOfGame(game),
    settings: settingValues(game, gameSetOfGame(game)),
    role,
    members,
    adventureInfo: found ? playerViewOfAdventure(found) : null,
    adventureContent: role === 'gm' ? gmAdventure(own, builtIn) : null,
    createdAt: game.createdAt,
    updatedAt: game.updatedAt,
  }
}

/** The whole adventure, for the GM only. The author's Cognito id stays behind. */
function gmAdventure(own: AdventureRecord | null, builtIn: ReturnType<typeof findBuiltIn>) {
  if (own) {
    const { ownerId: _o, ...rest } = own
    return rest
  }
  return builtIn ? fullBuiltIn(builtIn) : null
}

function gameSummary(game: GameRecord, userId: string) {
  return {
    id: game.id, name: game.name, adventure: game.adventure, visibility: game.visibility, solo: game.solo,
    gameSet: gameSetOfGame(game), role: game.ownerId === userId ? 'gm' : 'player', memberCount: game.memberIds.length, updatedAt: game.updatedAt,
  }
}

/**
 * The caller's Games with where each one stands now, for Home (VTTER-320). `games` are read through the caller's own member
 * pointers, and members already see each other at the table (ADR 0012), so nobody learns more here than on the Game's page:
 * an image waiting on the stage shows only to the GM, as in the live view.
 */
async function gamesNow(games: GameRecord[], userId: string, deps: Deps) {
  const none: Record<string, LiveGlimpse> = {}
  const [glimpses, brought] = await Promise.all([
    deps.live?.store.glimpses(games.map(g => ({ gmId: g.ownerId, gameId: g.id }))) ?? none, deps.games.charactersFor(userId),
  ])
  const plays = new Map(games.map(g => [g.id, playOf(glimpses[g.id] ?? null)]))
  const running = games.filter(g => plays.get(g.id)!.status === 'running')
  const others = [...new Set(running.flatMap(g => g.memberIds))].filter(id => id !== userId)
  const [seen, people] = await Promise.all([deps.presence.presenceOf(others), deps.friends.identities(others)])
  return games.map(g => {
    const play = plays.get(g.id)!
    const slides = glimpses[g.id]?.stage.slides
    const here = play.status === 'running' ? new Set(onlineIds(seen, Date.now(), g.id)) : new Set<string>()
    return {
      ...gameSummary(g, userId),
      now: {
        status: play.status,
        pausedAt: play.status === 'paused' ? play.pausedAt ?? null : null,
        characterId: brought[g.id] ?? null,
        online: g.memberIds.filter(id => here.has(id) && people[id]).map(id => ({ playerId: people[id].playerId, displayName: people[id].displayName })),
        image: play.status === 'running' && !!slides && (slides.shown || g.ownerId === userId),
      },
    }
  })
}

/**
 * One row of the public browse list (VTTER-76). Built field by field on purpose: an index row carries
 * the base table keys, and `ownerId` there is the GM's Cognito `sub`, which must never leave the API.
 * So never spread a row into the response — name every field that goes out.
 * `joined` lets the UI show "Open" instead of "Join" without a second request per row.
 */
async function browseRow(game: GameRecord, userId: string, deps: Deps) {
  const gm = await deps.profiles.peek(game.ownerId)
  return {
    id: game.id,
    name: game.name,
    adventure: game.adventure,
    // A built-in's title is public. A GM's own adventure stays private, so its title is not sent.
    adventureTitle: game.adventure.source === 'builtin' ? findBuiltIn(game.adventure.id)?.title ?? null : null,
    // The GM as other players may see them: a public player ID and a display name, never a Cognito id.
    gm: { playerId: gm?.playerId ?? '', displayName: gm?.displayName ?? '' },
    memberCount: game.memberIds.length,
    characterCount: Object.keys(await deps.games.charactersOf(game.id, game.memberIds)).length,
    full: game.memberIds.length >= gameData.limits.maxMembers,
    joined: game.memberIds.includes(userId),
    updatedAt: game.updatedAt,
  }
}

/** Tell the table something changed. A failed nudge never fails the change: pages catch up on their next fetch. */
async function nudge(deps: Deps, gameId: string, memberIds: string[], message: LiveNudge) {
  if (!deps.live) return
  try {
    await deps.live.nudge(gameId, memberIds, message)
  } catch (err) {
    console.error('Nudge failed', err)
  }
}

/** A fight's dice (VTTER-36): rolled here from the platform's crypto source, never sent by a page. */
const cryptoRng = () => crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32

/** The name the table log shows: the display name, or the public player ID for someone without one. */
const logName = (p: ProfileRecord) => p.displayName || p.playerId

/**
 * Record what happened at the table. Like a nudge, a failure never fails the change that was already saved. `gmOnly` lines
 * are for the GM alone, and nobody else is told that the log changed.
 */
async function logEvents(deps: Deps, game: GameRecord, userId: string, author: ProfileRecord, lines: (string | RollCard)[], gmOnly = false) {
  if (!deps.log || !lines.length) return
  try {
    for (const line of lines) {
      if (typeof line === 'string') await deps.log.add(game.ownerId, game.id, 'event', userId, logName(author), line, gmOnly)
      else await deps.log.add(game.ownerId, game.id, 'roll', userId, logName(author), rollLine(line), gmOnly, line)
    }
    await nudge(deps, game.id, gmOnly ? [game.ownerId] : game.memberIds, { type: 'log' })
  } catch (err) {
    console.error('Table log failed', err)
  }
}

/**
 * `/games/:id/log` (VTTER-88). The caller is already a member, checked through their member pointer. GET reads, POST says
 * something, and PUT (GM only) hides or shows a message, named in the body: an entry id holds a '#', unsafe in a path.
 */
async function logRoute(req: Request, game: GameRecord, owner: string, deps: Deps, cors: Record<string, string>): Promise<Response> {
  const log = deps.log
  if (!log) throw new HttpError(503, 'The table log is not available here')
  const gm = game.ownerId === owner

  if (req.method === 'PUT') {
    if (!gm) throw new HttpError(403, 'Only the Game Master can hide a message')
    const body = await readJson(req)
    const { id, hidden } = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
    if (!isMessageId(id)) throw new HttpError(400, 'That is not a message id')
    if (typeof hidden !== 'boolean') throw new HttpError(400, 'hidden must be true or false')
    const entry = await log.setHidden(game.ownerId, game.id, id, hidden)
    if (!entry) throw new HttpError(404, 'That message was not found')
    await nudge(deps, game.id, game.memberIds, { type: 'log' })
    return json(toLogView(entry, owner, gm), 200, cors)
  }

  if (req.method === 'GET') {
    const before = new URL(req.url).searchParams.get('before')
    if (before !== null && !isMessageId(before)) throw new HttpError(400, 'That is not a message id')
    let page = await log.list(game.ownerId, game.id, before ?? undefined)
    let entries = gm ? page.entries : page.entries.filter(e => !e.gmOnly)
    // A page that held nothing but the GM's own lines gives a player no entry to page back from, so read on past it.
    while (!entries.length && page.hasMore) {
      page = await log.list(game.ownerId, game.id, page.entries[0]!.id)
      entries = page.entries.filter(e => !e.gmOnly)
    }
    return json({ entries: entries.map(e => toLogView(e, owner, gm)), hasMore: page.hasMore }, 200, cors)
  }
  if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed')
  const text = parseMessage(await readJson(req))
  const sent = await log.send(game.ownerId, game.id, owner, logName(await deps.profiles.getOrCreate(owner)), text)
  if (!sent) throw new HttpError(429, 'You are sending messages too fast. Wait a moment.', { 'Retry-After': '30' })
  await nudge(deps, game.id, game.memberIds, { type: 'log' })
  return json(toLogView(sent, owner, gm), 201, cors)
}

/**
 * The characters at the table now: who brought each, and the live sheet it is read from. A character id brought by two members
 * (one of them copied the other's id) is left out for both, so neither can reach the other's live state through it.
 * Picking such a character is refused; this is the second line, for pointers written before that check.
 */
async function tableCharacters(game: GameRecord, deps: Deps) {
  const chosen = Object.entries(await deps.games.charactersOf(game.id, game.memberIds))
  const count = new Map<string, number>()
  for (const [, characterId] of chosen) count.set(characterId, (count.get(characterId) ?? 0) + 1)
  const rows = await Promise.all(chosen.filter(([, characterId]) => count.get(characterId) === 1).map(async ([memberId, characterId]) => {
    const sheet = await deps.store.get(memberId, characterId)
    return sheet ? { memberId, characterId, sheet } : null
  }))
  // In the Game's member order, so the table doesn't reshuffle on every read: charactersOf reads with BatchGetItem, which
  // returns items in no particular order.
  const order = new Map(game.memberIds.map((m, i) => [m, i]))
  return rows.filter(r => r !== null).sort((a, b) => (order.get(a.memberId) ?? 0) - (order.get(b.memberId) ?? 0))
}

type TableCharacter = Awaited<ReturnType<typeof tableCharacters>>[number]

/**
 * The state as it stands: the stored one (or a fresh one before the first change), with each character at the table added
 * from its sheet if it is new here and held to its sheet's current maximums (decision 2026-12-06, point 2).
 */
function currentState(stored: LiveState | null, game: GameRecord, characters: TableCharacter[]): LiveState {
  const gs = gameSetOfGame(game)
  const base = stored ?? emptyState(game.memberIds.length, game.solo, gs)
  const states: Record<string, CharacterLive> = {}
  for (const [characterId, h] of Object.entries(base.characters)) states[characterId] = normalizeCharacter(h, undefined, gs)
  for (const h of characters) {
    const known = base.characters[h.characterId]
    const entry = known ? normalizeCharacter(known, h.memberId, gs) : { ...startingState(h.sheet, h.memberId, gs), ...(base.rev ? { entered: base.rev } : {}) }
    states[h.characterId] = clampToSheet(entry, maximaOf(h.sheet, gs), gs)
  }
  const { table, pot } = potAsTokens(base, normalizeTable(base, gs), gs)
  // A run id names this run of the adventure for the write-back (VTTER-229); an item stored before it gets one now.
  const state: LiveState = {
    rev: base.rev, runId: base.runId || crypto.randomUUID(), play: playOf(stored), table, stage: base.stage ?? emptyStage(),
    ...(pot ? { pot } : {}),
    ...(base.places ? { places: base.places } : {}),
    ...(base.doors ? { doors: base.doors } : {}),
    ...(base.walls ? { walls: base.walls } : {}),
    ...(base.fight ? { fight: base.fight } : {}),
    ...(base.throws ? { throws: base.throws } : {}),
    ...(base.checks ? { checks: base.checks } : {}),
    ...(base.autoRoll ? { autoRoll: base.autoRoll } : {}),
    ...(base.autoDraw ? { autoDraw: base.autoDraw } : {}),
    ...(base.ended ? { ended: base.ended } : {}),
    ...(base.story ? { story: base.story } : {}),
    ...(base.undo ? { undo: base.undo } : {}),
    characters: states, lastChange: base.lastChange, updatedAt: base.updatedAt,
  }
  // A fight under way takes a pot just read as tokens too, or it would put its own back.
  return pot !== base.pot && state.fight ? fightFollowsTable(state, gs, characters.map(h => h.characterId)) : state
}

/** The pot's value: its tokens, or its number. A game with no pot has nothing in it. */
const potValue = (def: { pot?: { id: string } }, state: LiveState) => (def.pot ? state.table[def.pot.id] as number | Counts : 0)

/** Where a Game's foes come from (VTTER-36): its adventure's stat blocks and scenes, the GM's own or a built-in. */
async function gameCast(game: GameRecord, deps: Deps): Promise<FightCast | null> {
  const adventure = game.adventure.source === 'own' ? await deps.adventures.get(game.ownerId, game.adventure.id) : findBuiltIn(game.adventure.id)
  return adventure ? { enemies: adventure.enemies ?? [], scenes: adventure.scenes ?? [] } : null
}

/** A Game's adventure, the GM's own or a built-in, or null when it is gone. */
async function gameAdventure(game: GameRecord, deps: Deps): Promise<GameAdventure | null> {
  if (game.adventure.source === 'own') {
    const adventure = await deps.adventures.get(game.ownerId, game.adventure.id)
    return adventure ? { source: 'own', adventure } : null
  }
  const adventure = findBuiltIn(game.adventure.id)
  return adventure ? { source: 'builtin', adventure } : null
}

/**
 * The NPCs this member may see: those of the current scene (VTTER-224), then those met in earlier ones (VTTER-350). A player
 * gets only those the GM has shown, by name and `key`; the GM everyone in the scene, with the id to show one by. `away` is
 * someone met earlier. A player is told that of one who is in this scene too until the GM shows them here, so nothing says
 * that they, or anyone else, are.
 */
async function scenePeople(state: LiveState, game: GameRecord, gm: boolean, deps: Deps) {
  const { sceneId, npcs: shown = [], met = [] } = state.stage
  if (!met.length && (sceneId === null || (!gm && !shown.length))) return []
  const adventure = (await gameAdventure(game, deps))?.adventure
  const inScene = (adventure?.scenes.find(s => s.id === sceneId)?.npcs ?? []).filter(id => gm || shown.includes(id))
  return [...inScene, ...met.filter(id => !inScene.includes(id))].flatMap(id => {
    const who = adventure?.npcs.find(n => n.id === id)
    if (!who) return []
    const attitude = peopleAttitude(gameSetOfGame(game), state, id, adventure!, gm)
    return [{
      personId: id, key: personKey(state.runId, id), name: who.name, shown: inScene.includes(id) && shown.includes(id),
      met: met.includes(id), away: !inScene.includes(id), ...(attitude === undefined ? {} : { attitude }),
    }]
  })
}

/**
 * Whose eyes a read of the table is built for: the caller's, or, when the GM asks with `?as=player` (VTTER-233), those of a
 * player with no character here, whom no id matches. It goes through the same filters as any player's, so what the GM checks is
 * what players are sent. From anyone else it changes nothing, and no change to the table reads it.
 */
function viewerOf(req: Request, game: GameRecord, owner: string): string {
  return game.ownerId === owner && new URL(req.url).searchParams.get('as') === 'player' ? '' : owner
}

/**
 * `GET /games/:id/characters/:characterId` and `…/portrait` (VTTER-233, ADR 0025): the sheet or the portrait of a character
 * at this table, read-only, for every member. The caller is already a member, checked through their member pointer, and the
 * character is found among those at the table, never by an owner the request names. One that isn't here is a 404.
 */
async function tableCharacterRoute(req: Request, game: GameRecord, characterId: string, portrait: boolean, owner: string, deps: Deps, cors: Record<string, string>): Promise<Response> {
  if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed')
  const found = (await tableCharacters(game, deps)).find(c => c.characterId === characterId)
  if (!found) throw new HttpError(404, 'That character is not at this table')
  if (portrait) return json({ image: await deps.portraits.read(found.memberId, characterId) }, 200, cors)
  return json(sharedSheet(found.sheet, found.memberId === owner), 200, cors)
}

/**
 * `GET /games/:id/portraits` (VTTER-224, ADR 0022): the portraits of the NPCs and foes this member can see right now. The
 * caller is already a member, checked through their member pointer. A player gets one only for a token shown on the stage map,
 * a foe in the fight, or an NPC the GM has shown in this scene or an earlier one, worked out from the same live state as their view of the
 * table, so hiding one takes it away. Each is keyed by what that view already calls it, never by the adventure's id.
 */
async function gamePortraitsRoute(req: Request, game: GameRecord, owner: string, deps: Deps, cors: Record<string, string>): Promise<Response> {
  if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed')
  if (!deps.live) throw new HttpError(503, 'The live table is not available here')
  const viewer = viewerOf(req, game, owner)
  const gm = game.ownerId === viewer
  const [found, stored, characters] = await Promise.all([gameAdventure(game, deps), deps.live.store.get(game.ownerId, game.id), tableCharacters(game, deps)])
  const state = currentState(stored, game, characters)
  const seen: { group: 'pieces' | 'fighters' | 'people'; key: string; ref: CastRef }[] = []
  if (found) {
    const on = await stagePieces(state, game, characters, deps)
    for (const p of on?.pieces ?? []) if (p.cast && (gm || p.shown)) seen.push({ group: 'pieces', key: p.id, ref: p.cast })
    for (const f of fightFoes(gameSetOfGame(game), state)) seen.push({ group: 'fighters', key: f.id, ref: { list: 'enemies', id: f.entry } })
    for (const p of await scenePeople(state, game, gm, deps)) seen.push({ group: 'people', key: p.key, ref: { list: 'npcs', id: p.personId } })
  }
  const out: Record<'pieces' | 'fighters' | 'people', Record<string, string>> = { pieces: {}, fighters: {}, people: {} }
  const refs = [...new Map(seen.map(s => [refKey(s.ref), s.ref])).values()]
  const signed = found?.source === 'own' ? await deps.portraits.castUrls(game.ownerId, found.adventure.id, refs) : {}
  for (const s of seen) {
    const url = found?.source === 'builtin' ? builtInPortrait(found.adventure, s.ref) : signed[refKey(s.ref)]
    if (url) out[s.group][s.key] = url
  }
  return json({ ...out, expiresIn: PORTRAIT.urlSeconds }, 200, cors)
}

/** What the end of an adventure did to one character, for the GM's page: character id and name only, never a member id. */
interface WriteBackRow { characterId: string; name: string; changes: WriteBackChange[] }

/**
 * The write-back for one character (decision 2026-12-06 point 7, VTTER-229): its changes applied to its record as it stands,
 * once per Game and run. A character with no known member (stored before VTTER-229 and no longer at the table) or since
 * deleted is skipped: deleting a character mid-Game takes its state with it. So is a character whose adventure changed nothing on
 * its record.
 */
async function writeBackCharacter(game: GameRecord, runId: string, characterId: string, h: CharacterLive, deps: Deps): Promise<WriteBackRow | null> {
  if (!h.memberId) {
    console.warn('Write-back skipped: no member recorded for a character', { gameId: game.id, characterId })
    return null
  }
  const gs = gameSetOfGame(game)
  const delta = writeBackOf(h, gs)
  if (isEmpty(delta)) return null
  const out: { row?: WriteBackRow } = {}
  const result = await deps.store.writeBack(h.memberId, characterId, writeBackKey(game.id, runId, h.entered), record => {
    const patch = applyWriteBack(record, delta, game.name, new Date().toISOString(), gs)
    out.row = { characterId, name: record.name, changes: patch.lastWriteBack.changes.map(c => ({ ...c })) }
    return patch
  })
  return result === 'written' ? out.row ?? null : null
}

/**
 * A member leaves or is removed: the adventure ends for their characters, written back now (decision 2026-12-06, point 7),
 * and their entries leave the live state. A stale state is read again once; a second miss leaves the entries, which the
 * marker on the character makes harmless (a later write-back for this run changes nothing).
 */
async function writeBackMember(game: GameRecord, memberId: string, deps: Deps) {
  const live = deps.live
  if (!live) return
  for (let attempt = 0; attempt < 2; attempt++) {
    const characters = await tableCharacters(game, deps)
    const stored = await live.store.get(game.ownerId, game.id)
    if (!stored) return // nothing has happened at the table yet: nothing to write back
    const state = currentState(stored, game, characters)
    const theirs = Object.entries(state.characters).filter(([, h]) => h.memberId === memberId)
    // How they roll goes with them, or it would wait here for them to join again.
    const autoRoll = state.autoRoll?.filter(id => id !== memberId)
    const autoDraw = state.autoDraw?.filter(id => id !== memberId)
    if (!theirs.length && autoRoll?.length === state.autoRoll?.length && autoDraw?.length === state.autoDraw?.length) return
    for (const [characterId, h] of theirs) await writeBackCharacter(game, state.runId, characterId, h, deps)
    const next: LiveState = { ...state, characters: { ...state.characters }, ...(autoRoll ? { autoRoll } : {}), ...(autoDraw ? { autoDraw } : {}), rev: state.rev + 1, updatedAt: new Date().toISOString() }
    for (const [characterId] of theirs) delete next.characters[characterId]
    const allies = state.story?.allies
    if (allies) next.story = { ...state.story, allies: allies.filter(a => !theirs.some(([id]) => id === a.characterId)) }
    // Their character was written back, so nothing goes back to before that (VTTER-337).
    delete next.undo
    if (await live.store.save(game.ownerId, game.id, next)) return
  }
}

/**
 * What a member sees of the live state. Built field by field: character ids and values, never a Cognito id. Only characters at
 * the table now are shown; a swapped-out character's state is kept but not sent. `canEdit` says which rows the caller may set:
 * their own character's, or every row for the GM. Today every member sees the same values; when hidden state arrives
 * (foe sleeves, VTTER-36), it is filtered here, by role, before it leaves (ADR 0014, point 9).
 */
async function liveView(state: LiveState, game: GameRecord, characters: TableCharacter[], userId: string, deps: Deps) {
  const gm = game.ownerId === userId
  const gs = gameSetOfGame(game)
  const def = liveDefinition(gs)
  const settings = settingValues(game, gs)
  const play = playOf(state)
  const rules = findSheetRules(gs)
  // A record from before a field was added still has every field to work the numbers out from.
  const blank = rules?.play && parseSheet({ name: '-' }, gs)
  /** Whether the table takes such a change now: between sessions a player's controls are put away (VTTER-230). */
  const open = (kind: LiveChangeRequest['kind']) => lockedReason(play, kind, gm) === null
  // Only the properties the GameSet lists, each copied: never a spread of what is stored.
  const pick = (from: Record<string, unknown>, props: { id: string }[]) =>
    Object.fromEntries(props.map(p => [p.id, structuredClone(from[p.id])]))
  const tokens = tokensDefinition(gs)
  const extra = state.pot ?? emptyPot()
  // What is left to draw, and what the pot holds by colour: counts only.
  const tokenView = tokens && {
    bag: bagLeft(tokens, [
      ...Object.values(state.characters).map(c => c.values[tokens.prop.id] as Record<string, number>),
      ...potHolds(potValue(tokens, state), extra),
    ]),
    // What was used this adventure, by the token rules' own names.
    used: ONCE.filter(x => extra.used?.includes(x)),
    lost: Object.fromEntries(tokens.prop.colours.map(c => [c.id, Object.values(extra.lost).reduce((n, l) => n + (l[c.id] ?? 0), 0)])),
    apart: extra.apart,
  }
  // What the caller's own character can do with each token, and why not (VTTER-374): told to nobody else.
  const mine = characters.find(c => c.memberId === userId)
  const menu = tokens && mine && state.characters[mine.characterId]
    ? menuFor(tokens, holderOf(mine, state, tokens, gs), state.fight, gs) : undefined
  const on = await stagePieces(state, game, characters, deps)
  // The fight under way, as this member may see it (VTTER-36); with none, what the GM may start one with.
  const fight = fightViewFor(gs, state, userId, gm, on)
  // The adventure's own rules that matter now (VTTER-231), each for those its author meant it for.
  const adventure = (await gameAdventure(game, deps))?.adventure ?? null
  const prompts = activePrompts(adventure?.prompts, gs, state)
  const calls = open('check') && checksView(state.checks ?? [], userId, gm, gs, characters, id => state.characters[id]?.values ?? {}, showsTargets(settings, gs))
  const { slides } = state.stage
  const found = state.stage.found === undefined ? {} : { found: state.stage.found }
  const fightSetup = !fight && gm ? fightSetupView(gs, await gameCast(game, deps), state, on) : null
  // The NPCs that this member may see (VTTER-224, VTTER-350). Only the GM's have the adventure's id and who is still hidden.
  const people = (await scenePeople(state, game, gm, deps)).map(p => ({ key: p.key, name: p.name, ...(p.attitude === undefined ? {} : { attitude: p.attitude }), ...(p.away ? { away: true } : {}), ...(gm ? { personId: p.personId, shown: p.shown, ...(p.met ? { met: true } : {}) } : {}) }))
  // Rests, allies and, for the GM alone, attitudes and counters (VTTER-232).
  const story = storyView({ gameSet: gs, state, characters, me: userId, gm, open: open('rest'), adventure: gm ? adventure : null })
  // What the GM may take back in a fight (VTTER-337): its name only, and never a player's.
  const undo = gm && open('undo') ? undoView(state) : undefined
  const ended = fightEndView(gs, state, gm)
  // Who the GM may add to the fight under way (VTTER-353): never a player's.
  const joining = gm && open('fight')
    ? joiningView(gs, { state, seats: characters, cast: adventure, on, allies: s => fightAllies(gs, s, characters, { enemies: adventure?.enemies ?? [] }) }) : undefined
  const told = promptsView(prompts, characters, gm, userId)
  return {
    ...story,
    // The scenes the GM made up, and whether this one has ended (VTTER-156): never a player's.
    ...(gm ? scenesView(state) : {}),
    ...(on ? { pieces: piecesView(on.pieces, gm, userId, open('move'), promptTags(prompts), id => canMoveInFight(gs, state, on.mapId, id)) } : {}),
    // What opens on the map, how it stands and what this member can do to it (VTTER-209).
    ...(on ? { doors: doorsView({ ...on, map: on.map as PieceMap, saved: on.saved as PieceMap }, gs, state, userId, gm, open('openable')) } : {}),
    // The walls raised on it, the same for everyone (VTTER-372).
    ...(on && state.walls?.[on.mapId]?.length ? { walls: wallsView(state, on.mapId) } : {}),
    // Who the GM may add to the map, put back on it or bring into the fight (VTTER-305): never a player's.
    ...(gm && on ? { enemies: enemiesView(gs, on, state) } : {}),
    people,
    fight,
    ...(undo === undefined ? {} : { undo }),
    ...(joining ? { joining } : {}),
    ...(told.length ? { prompts: told } : {}),
    // Dice thrown freely, each built for this member: the GM's own reach nobody else until shown.
    throws: throwsView(state.throws ?? [], userId, gm),
    // Checks (VTTER-228): a player's prompts never say how hard one is, what it is for or how it came out.
    ...(calls ? { calls } : {}),
    // Whether the caller's own dice roll by themselves (VTTER-347): nobody else's, not even to the GM.
    ...(tableRules(gs) ? { autoRoll: state.autoRoll?.includes(userId) ?? false } : {}),
    // And whether their hand is drawn for them (VTTER-360), told to nobody else either.
    ...(choosesDraw(gs) ? { autoDraw: state.autoDraw?.includes(userId) ?? false } : {}),
    ...(ended ? { ended } : {}),
    ...(fightSetup ? { fightSetup } : {}),
    ...(tokenView ? { tokens: { ...tokenView, ...(menu ? { menu } : {}) } } : {}),
    rev: state.rev,
    // Where the adventure is, and those this Game has played (VTTER-230): the same for every member.
    play: playView(play),
    gameSet: gs,
    table: pick(state.table, def.table),
    canSetTable: gm && open('table'),
    // The GM sees which scene and map are up; a player only learns whether there is a map to open (VTTER-222), or an image
    // the GM has shown, never that one waits or how many slides there are (VTTER-223).
    stage: gm
      ? { map: state.stage.mapId !== null, rev: state.stage.rev, ...found, sceneId: state.stage.sceneId, mapId: state.stage.mapId, ...(slides ? { image: true, slides: { count: slides.ids.length, at: slides.at, shown: slides.shown } } : {}) }
      : { map: state.stage.mapId !== null, rev: state.stage.rev, ...found, ...(slides?.shown ? { image: true } : {}) },
    characters: characters.map(h => ({
      characterId: h.characterId,
      canEdit: (gm || h.memberId === userId) && open('character'),
      // What the GameSet leaves to the rules and the GM (VTTER-374), for a player's own character.
      ...(!gm && h.memberId === userId ? { gmSets: lockedProps(gs).map(p => p.id) } : {}),
      max: maximaOf(h.sheet, gs),
      // What the Game's settings add, such as a number only one GM style uses (VTTER-220).
      numbers: settingNumbers(settings, h.sheet, gs),
      // The few numbers the GameSet's play layout names (VTTER-261), never the sheet they come from.
      ...(rules?.play ? { stats: playStats({ ...blank, ...h.sheet }, rules) } : {}),
      // Values only: `memberId` (a Cognito id) and `start` stay behind.
      state: pick(state.characters[h.characterId].values, def.character),
    })),
    lastChange: state.lastChange
      ? { playerId: state.lastChange.playerId, what: state.lastChange.what, at: state.lastChange.at }
      : null,
  }
}

/**
 * Every map a scene puts on the stage must be one of the author's own (VTTER-222) or a built-in (VTTER-225), made for the
 * adventure's game: its types and properties mean nothing in another (VTTER-141). An author has a few maps, so one list read.
 */
async function checkStageMaps(draft: AdventureDraft, owner: string, deps: Deps) {
  const scenes = draft.scenes.filter(sc => stageMapId(sc) !== null)
  if (!scenes.length) return
  const own = scenes.some(sc => !findBuiltInMap(stageMapId(sc) as string)) ? await deps.maps.list(owner) : []
  const mine = new Map([...own, ...listBuiltInMaps()].map(m => [m.id, m.gameSet]))
  const missing = scenes.find(sc => !mine.has(stageMapId(sc) as string))
  if (missing) throw new ValidationError(`The map for scene "${missing.title}" was not found. Pick one of your maps, or a built-in one.`)
  const other = scenes.find(sc => mine.get(stageMapId(sc) as string) !== draft.gameSet)
  if (other) throw new ValidationError(`The map for scene "${other.title}" is for a different game than this adventure`)
}

/** Every image a scene puts on the stage must be one uploaded to this adventure (VTTER-223). */
function checkStageImages(draft: AdventureDraft, had: AdventureRecord | null) {
  const mine = new Set((had?.images ?? []).map(x => x.id))
  const missing = draft.scenes.find(sc => stageImageIds(sc).some(id => !mine.has(id)))
  if (missing) throw new ValidationError(`An image for scene "${missing.title}" was not found. Pick one of this adventure's images.`)
}

/** `PUT /maps/:id` with `{ copyOf }` makes that built-in map one of the author's own (VTTER-225): its id, or null for any other body. */
function copiedMapId(body: unknown): string | null {
  const copyOf = body && typeof body === 'object' && !Array.isArray(body) ? (body as { copyOf?: unknown }).copyOf : undefined
  if (copyOf === undefined) return null
  if (typeof copyOf !== 'string') throw new ValidationError('copyOf must be the id of a built-in map')
  return copyOf.toLowerCase()
}

/** The scenes of a Game's adventure: the GM's own (read from the GM's partition) or a built-in. */
async function gameScenes(game: GameRecord, deps: Deps): Promise<Scene[]> {
  if (game.adventure.source === 'own') return (await deps.adventures.get(game.ownerId, game.adventure.id))?.scenes ?? []
  return findBuiltIn(game.adventure.id)?.scenes ?? []
}

/**
 * The stage after a GM's change (VTTER-222). Moving to a scene puts up that scene's stage map, or its image or slides ready
 * for the GM to show (VTTER-223; a solo player has nobody to keep them from), or clears the stage if it has none; a map named outright must be one of
 * the GM's own, and is the GM's choice off-script, or the scene's own built-in map: players get a built-in map only with a
 * scene that uses it (VTTER-225).
 */
async function nextStage(change: Extract<LiveChangeRequest, { kind: 'stage' }>, game: GameRecord, deps: Deps, improvised: ImprovisedScene[] = []): Promise<Omit<Stage, 'rev'>> {
  let sceneMap: string | null = null
  let ids: string[] = []
  // One the GM made up has nothing of its own to put up (VTTER-156).
  if (change.sceneId !== null && IMPROVISED_ID.test(change.sceneId)) {
    if (!improvised.some(sc => sc.id === change.sceneId)) throw new ValidationError('That improvised scene is gone')
  } else if (change.sceneId !== null) {
    const scene = (await gameScenes(game, deps)).find(sc => sc.id === change.sceneId)
    if (!scene) throw new ValidationError("That scene isn't in this Game's adventure")
    sceneMap = stageMapId(scene)
    ids = stageImageIds(scene)
  }
  if (change.mapId === undefined) return { sceneId: change.sceneId, mapId: sceneMap, ...(ids.length ? { slides: { ids, at: 0, shown: game.solo } } : {}) }
  if (change.mapId !== null) {
    const builtIn = findBuiltInMap(change.mapId)
    if (builtIn && builtIn.id !== sceneMap) throw new ValidationError('A built-in map goes on the stage only with a scene that uses it. Copy it to your maps to show it any time.')
    const map = builtIn ?? (await deps.maps.list(game.ownerId)).find(m => m.id === change.mapId)
    if (!map) throw new ValidationError('That map was not found')
    if (map.gameSet !== gameSetOfGame(game)) throw new ValidationError('That map is for a different game than this Game')
  }
  return { sceneId: change.sceneId, mapId: change.mapId === null ? null : builtInMapId(change.mapId) }
}

/** The map on a Game's stage: one of the GM's own, from their partition, or a built-in (VTTER-225). */
async function stagedMap(game: GameRecord, mapId: string, deps: Deps): Promise<StagedMap | null> {
  const builtIn = findBuiltInMap(mapId)
  if (builtIn) return fullBuiltInMap(builtIn)
  // Only an own map's id is a UUID: a built-in map since taken out is simply gone.
  return UUID.test(mapId) ? await deps.maps.get(game.ownerId, mapId) : null
}

/** What the GM may add to the stage map, what was taken off it, and who on it isn't in the fight (VTTER-305). For the GM alone. */
const enemiesView = (gs: string, on: NonNullable<Awaited<ReturnType<typeof stagePieces>>>, state: LiveState) => ({
  types: addableTypes(on.rules, gs).map(t => ({ id: t.id, label: t.label })),
  // The adventure's own foes. The page has the GameSet's ready-made ones already.
  foes: (on.cast?.enemies ?? []).map(e => ({ id: e.id, name: e.name })),
  room: roomToAdd(state.places),
  removed: on.removed.map(r => ({ id: r.id, name: r.name })),
  toBring: foesToBring(gs, state, on),
})

/** The tokens on the stage map (VTTER-112), or null with no map up or a GameSet that has no tokens. */
async function stagePieces(state: LiveState, game: GameRecord, characters: TableCharacter[], deps: Deps) {
  const gs = gameSetOfGame(game)
  const rules = pieceRulesOf(gs)
  const mapId = state.stage.mapId
  if (!rules || mapId === null) return null
  const saved = await stagedMap(game, mapId, deps)
  if (!saved) return null
  // As it is in play (VTTER-209): its doors as they stand now, and whatever was found.
  const map = playedMap(saved as PieceMap, state.doors?.[mapId]) as StagedMap
  const cast = (game.adventure.source === 'own' ? await deps.adventures.get(game.ownerId, game.adventure.id) : findBuiltIn(game.adventure.id)) ?? null
  const places = state.places?.[mapId] ?? {}
  const { pieces, removed } = mapPieces(rules, map as PieceMap, places, characters, cast, gs, saved as PieceMap)
  return { rules, map, saved, mapId, places, cast, removed, pieces: stridesInFight(gs, state, mapId, pieces) }
}

/** The stage with these foes added round a hex, hidden (VTTER-353), and their tokens. */
function placeFoes(
  on: NonNullable<Awaited<ReturnType<typeof stagePieces>>>, foes: { id: string; count: number }[], place: { type: string; at: number }, state: LiveState, characters: TableCharacter[], gs: string,
) {
  let now = on
  for (const { id, count } of foes) {
    const { places } = applyPiecesRequest({ do: 'add', type: place.type, id, count, at: place.at }, {
      ...now, map: now.map as PieceMap, gameSet: gs, spare: roomToAdd({ ...state.places, [on.mapId]: now.places }), newId: () => crypto.randomUUID().slice(0, 8),
    })
    now = { ...now, places, ...mapPieces(on.rules, on.map as PieceMap, places, characters, on.cast, gs, on.saved as PieceMap) }
  }
  return { on: now, tokens: Object.keys(now.places).filter(id => now.places[id]!.add && !on.places[id]) }
}

/**
 * `GET /games/:id/stage/map` (VTTER-222): the map on the stage. The caller is already a member (checked through the
 * member pointer). It is one of the GM's own maps, read from their partition, or a built-in (VTTER-225). The GM gets the
 * whole map; every other member gets `playerViewOfMap` (ADR 0011): no GM-only or Hidden objects, no NPCs or foes, no
 * `note`. Both get its doors as they stand in this Game, and players what was found (VTTER-209). No map on the stage, or a map since deleted, is the same 404. A map's background image (VTTER-121) will be
 * signed here, through the same membership check.
 */
async function stageMapRoute(req: Request, game: GameRecord, owner: string, deps: Deps, cors: Record<string, string>): Promise<Response> {
  if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed')
  const stored = deps.live ? await deps.live.store.get(game.ownerId, game.id) : null
  const mapId = stored?.stage?.mapId ?? null
  const map = mapId ? await stagedMap(game, mapId, deps) : null
  if (!map) throw new HttpError(404, 'There is no map on the stage')
  const doors = stored?.doors?.[mapId!]
  return json(game.ownerId === viewerOf(req, game, owner) ? withDoors(map as PieceMap, doors) : playerViewOfMap(playedMap(map as PieceMap, doors) as StagedMap), 200, cors)
}

/**
 * `GET /games/:id/stage/image` (VTTER-223, ADR 0024): a link to the image on the stage. The caller is already a member
 * (checked through the member pointer). The GM gets the one that is up; every other member only once the GM has shown it,
 * and until then the same 404 as with none, so nobody learns there is one, or how many slides there are.
 */
async function stageImageRoute(req: Request, game: GameRecord, owner: string, deps: Deps, cors: Record<string, string>): Promise<Response> {
  if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed')
  const slides = (deps.live ? await deps.live.store.get(game.ownerId, game.id) : null)?.stage?.slides
  const id = slides && (slides.shown || game.ownerId === viewerOf(req, game, owner)) ? slides.ids[slides.at] : undefined
  const found = id === undefined ? null : await gameAdventure(game, deps)
  const url = id === undefined || !found ? null
    : found.source === 'builtin' ? builtInImage(found.adventure, id) : (await deps.portraits.imageUrls(game.ownerId, found.adventure.id, [id]))[id]
  if (!url) throw new HttpError(404, 'There is no image on the stage')
  return json({ url, expiresIn: PORTRAIT.urlSeconds }, 200, cors)
}

/**
 * `/games/:id/live` and `/games/:id/live/ticket` (VTTER-87, ADR 0017). The caller must be a member, through their member
 * pointer; anyone else gets the same 404 as for a Game that doesn't exist. A change names a value to set, and only the
 * character's owner or the GM may set one (decision 2026-12-06, point 3). Every change is numbered: one sent from an older
 * number is refused with 409 and the fresh state, and nothing is written.
 */
async function liveRoute(req: Request, game: GameRecord, sub: 'ticket' | PlayStep | null, owner: string, deps: Deps, cors: Record<string, string>): Promise<Response> {
  const live = deps.live
  if (!live) throw new HttpError(503, 'The live table is not available here')
  const ticket = sub === 'ticket'
  if (sub === 'end') return await endRoute(req, game, owner, live, deps, cors)
  if (sub === 'next' && req.method === 'GET') return await upNextRoute(game, owner, deps, cors)
  if (sub !== null && sub !== 'ticket') return await playRoute(req, game, sub, owner, live, deps, cors)

  if (ticket) {
    if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed')
    if (!live.socketUrl) throw new HttpError(503, 'Live updates are not set up here')
    const issued = await live.store.issueTicket(owner, game.id, Date.now())
    return json({ ticket: issued, url: live.socketUrl, expiresIn: LIVE.ticketSeconds }, 200, cors)
  }

  if (req.method === 'GET') {
    const characters = await tableCharacters(game, deps)
    return json(await liveView(currentState(await live.store.get(game.ownerId, game.id), game, characters), game, characters, viewerOf(req, game, owner), deps), 200, cors)
  }
  if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed')

  const change = parseLiveChange(await readJson(req), gameSetOfGame(game))
  const characters = await tableCharacters(game, deps)
  const current = currentState(await live.store.get(game.ownerId, game.id), game, characters)
  const conflict = async (latest: LiveState) =>
    json({ error: 'Someone changed the table first. Here is the latest.', live: await liveView(latest, game, characters, owner, deps) }, 409, cors)
  if (change.rev !== current.rev) return conflict(current)

  const gm = game.ownerId === owner
  const locked = lockedReason(playOf(current), change.kind, gm)
  if (locked) throw new HttpError(gm ? 400 : 403, locked)
  const next: LiveState = { ...current, characters: { ...current.characters } }
  let characterName: string | undefined
  let tokenLine: string | undefined
  // What the table log records of this change (VTTER-88).
  let events: (string | RollCard)[] = []
  // The same, for the GM's log alone.
  let gmEvents: (string | RollCard)[] = []
  let fightWhat: string | undefined
  /** Only the GM can see that anything changed, so the table's last change stays what it was. */
  let unseen = false
  /** What only the GM may read this change as, where that says more (VTTER-337). */
  let gmName: string | undefined
  const sceneContext = async (): Promise<SceneContext> => ({
    gameSet: gameSetOfGame(game), owner, characters, adventure: (await gameAdventure(game, deps))?.adventure ?? null, rng: live.rng ?? cryptoRng,
  })
  /** Takes a whole new state, whose fight may be over. */
  const put = (state: LiveState) => {
    Object.assign(next, state)
    if (!state.fight) delete next.fight
  }
  /** Takes a whole new state as it is: what it doesn't have is gone. */
  const replace = (state: LiveState) => {
    for (const k of Object.keys(next)) if (!Object.hasOwn(state, k)) delete (next as unknown as Record<string, unknown>)[k]
    Object.assign(next, state)
  }
  if (change.kind === 'undo') {
    if (!gm) throw new HttpError(403, 'Only the Game Master can undo')
    // Not the action the GM read on the button.
    if (current.undo?.at(-1)?.n !== change.n) return conflict(current)
    const { state, entry } = undoLast(current, current.rev + 1)
    replace(state)
    const who = game.solo ? 'Undone' : 'The GM undid'
    // What still waited may not have been told yet.
    const said = entry.told && !entry.open ? `${who}: ${entry.told}` : game.solo ? 'The last action was undone' : 'The GM undid the last action'
    if (entry.unseen) unseen = true
    else events = [said]
    if (entry.unseen || !said.includes(entry.label)) gmEvents = [`Undone: ${entry.label}`]
    characterName = said
  } else if (change.kind === 'fight') {
    const fightCast = change.fight.do === 'start' || change.fight.do === 'enter' ? await gameCast(game, deps) : null
    let { fight } = change
    let from = current
    let on = ['act', 'roll', 'answer', 'agree', 'throw', 'enter'].includes(fight.do) || (fight.do === 'start' && fight.tokens) ? await stagePieces(current, game, characters, deps) : null
    // Foes put on the map as they join (VTTER-353) are then named by their tokens, like any other there.
    if (fight.do === 'enter' && fight.place && gm && current.fight) {
      if (!on) throw new ValidationError('There is no map with tokens on the stage')
      const placed = placeFoes(on, fight.foes, fight.place, current, characters, gameSetOfGame(game))
      on = placed.on
      from = { ...current, places: { ...current.places, [on.mapId]: on.places } }
      fight = { ...fight, foes: [], tokens: [...fight.tokens, ...placed.tokens] }
    }
    try {
      const out = runFightChange(fight, {
        gameSet: gameSetOfGame(game), settings: settingValues(game, gameSetOfGame(game)), gm, owner, state: from, rng: live.rng ?? cryptoRng,
        seats: characters.map(h => ({ characterId: h.characterId, memberId: h.memberId, sheet: h.sheet })),
        cast: fightCast,
        on,
        allies: state => fightAllies(gameSetOfGame(game), state, characters, fightCast ?? { enemies: [] }),
      })
      put(out.state)
      events = out.events
      gmEvents = out.gmEvents
      fightWhat = out.what
    } catch (e) {
      if (e instanceof FightError) throw new HttpError(e.status, e.message)
      if (e instanceof RuleError) throw new ValidationError(e.message)
      throw e
    }
  } else if (change.kind === 'dice') {
    const { dice } = change
    const kept = current.throws ?? []
    if (dice.do === 'share') {
      if (!gm) throw new HttpError(403, 'Only the Game Master shows the table a roll')
      const found = kept.find(t => t.n === dice.n && t.secret)
      if (!found) throw new ValidationError("That roll can't be shown")
      const { secret: _shown, ...shown } = found
      next.throws = kept.map(t => (t === found ? shown : t))
      events = [throwCard(shown)]
    } else {
      // A solo Game's one player has nobody to keep a roll from.
      const secret = gm && !game.solo
      const who = characters.find(h => h.memberId === owner)?.sheet.name ?? (secret ? 'The GM' : logName(await deps.profiles.getOrCreate(owner)))
      const thrown = throwDice(current.rev + 1, owner, who, dice.dice, secret, live.rng ?? cryptoRng)
      next.throws = [...kept, thrown].slice(-KEPT_THROWS)
      // The GM's is in their own log at once, and in everyone's when they show it.
      if (secret) gmEvents = [throwCard(thrown)]
      else events = [throwCard(thrown)]
    }
  } else if (change.kind === 'check') {
    const { check } = change
    const gs = gameSetOfGame(game)
    if (GM_CHECKS.includes(check.do) && !gm) throw new HttpError(403, 'Only the Game Master does that')
    // Whose dice roll by themselves (VTTER-347): only those at the table now. Anyone else finds the check waiting.
    const auto = check.do === 'call' ? current.autoRoll ?? [] : []
    const here = auto.length ? onlineIds(await deps.presence.presenceOf(auto), Date.now(), game.id) : []
    try {
      const out = runCheck(check, {
        gameSet: gs, n: current.rev + 1, by: owner, gm, checks: current.checks ?? [], characters,
        valuesOf: id => next.characters[id]?.values ?? {},
        cast: check.do === 'call' && check.call.against ? (await gameAdventure(game, deps))?.adventure ?? null : null,
        act: (action, quiet) => { const line = moveTokens(next, action, game, characters, live.rng); if (!quiet) events.push(line) },
        showTargets: showsTargets(settingValues(game, gs), gs), rng: live.rng ?? cryptoRng,
        // Whoever calls is here, whatever their last heartbeat said.
        auto: auto.filter(id => id === owner || here.includes(id)),
      })
      next.checks = out.checks
      if (out.thrown.length) {
        // One call may roll for a whole party, and every page must see them all.
        next.throws = [...(current.throws ?? []), ...out.thrown.map(t => t.throw)].slice(-Math.max(KEPT_THROWS, out.thrown.length))
        events = [...out.thrown.map(t => t.card), ...events]
      }
      gmEvents = out.gmEvents
      characterName = out.what
      unseen = out.what === undefined
      // A lock somebody was trying (VTTER-209).
      const door = out.rolled?.check.openable
      if (out.rolled && door) {
        const after = lockTried(out.rolled.check, out.rolled.passed, next, await stagedMap(game, door.mapId, deps) as PieceMap | null, current.rev + 1)
        put(after.state)
        events.push(...after.events)
      }
    } catch (e) {
      if (e instanceof NotYourRoll) throw new HttpError(403, e.message)
      throw e
    }
  } else if (change.kind === 'rolling') {
    // The caller's own, by their token. Nobody else is told.
    const withMe = (list: string[] | undefined, on: boolean) => [...(list ?? []).filter(id => id !== owner), ...(on ? [owner] : [])]
    if (change.auto !== undefined) next.autoRoll = withMe(current.autoRoll, change.auto)
    if (change.draw !== undefined) next.autoDraw = withMe(current.autoDraw, change.draw)
    unseen = true
  } else if (change.kind === 'cast' || change.kind === 'counter' || change.kind === 'rest') {
    if (isGmStory(change) && !gm) throw new HttpError(403, 'Only the Game Master does that')
    try {
      const out = runStory(change, {
        gameSet: gameSetOfGame(game), n: current.rev + 1, by: owner, gm, state: current, characters,
        adventure: (await gameAdventure(game, deps))?.adventure ?? null, rng: live.rng ?? cryptoRng,
      })
      Object.assign(next, out.state, { throws: out.state.throws?.slice(-KEPT_THROWS) })
      events = out.events
      gmEvents = out.gmEvents
      characterName = out.what
      unseen = out.what === undefined
    } catch (e) {
      if (e instanceof NotYourCharacter) throw new HttpError(403, e.message)
      if (e instanceof FightError) throw new HttpError(e.status, e.message)
      if (e instanceof RuleError) throw new ValidationError(e.message)
      throw e
    }
  } else if (change.kind === 'table') {
    if (!gm) throw new HttpError(403, 'Only the Game Master sets the table\'s values')
    next.table = applyTableSet(current.table, change.set)
    const tokens = tokensDefinition(gameSetOfGame(game))
    if (tokens?.pot?.type === 'tokens' && change.set[tokens.pot.id] !== undefined) {
      const hands = Object.values(current.characters).map(c => c.values[tokens.prop.id] as Counts)
      const problem = checkPot(tokens, change.set[tokens.pot.id] as Counts, hands)
      if (problem) throw new ValidationError(problem)
    }
  } else if (change.kind === 'stage') {
    if (!gm) throw new HttpError(403, 'Only the Game Master changes the stage')
    const stage = await nextStage(change, game, deps, current.story?.scenes)
    // Moving on may end the scene the table is in (VTTER-156). Only an adventure under way has one to end.
    const under = ['running', 'paused'].includes(playOf(current).status)
    const left = change.end && under && stage.sceneId !== current.stage.sceneId
      ? endScene(current, await sceneContext()) : { state: current, events: [], gmEvents: [] }
    put(setStage(left.state, stage, current.rev + 1))
    // Never the scene's title or id: every member reads the log.
    events = [...left.events, describeChange(change)]
    gmEvents = left.gmEvents
  } else if (change.kind === 'scene') {
    if (!gm) throw new HttpError(403, 'Only the Game Master runs the scenes')
    const out = runScene(change.scene, current, current.rev + 1, await sceneContext())
    put(out.state)
    events = out.events
    gmEvents = out.gmEvents
    characterName = out.what
    unseen = out.what === undefined
  } else if (change.kind === 'person') {
    if (!gm) throw new HttpError(403, 'Only the Game Master shows who is in the scene')
    // One met earlier can be hidden from anywhere, and shown again only where they are.
    if (!(await scenePeople(current, game, true, deps)).some(p => p.personId === change.personId && !(change.shown && p.away))) throw new ValidationError("They aren't in the current scene")
    const others = (current.stage.npcs ?? []).filter(n => n !== change.personId)
    next.stage = { ...current.stage, npcs: change.shown ? [...others, change.personId] : others }
    if (!change.shown && current.stage.met) next.stage.met = current.stage.met.filter(n => n !== change.personId)
  } else if (change.kind === 'slide') {
    if (!gm) throw new HttpError(403, 'Only the Game Master changes the stage')
    const { slides } = current.stage
    if (!slides) throw new ValidationError('There is no image on the stage')
    const at = change.at ?? slides.at
    if (at >= slides.ids.length) throw new ValidationError('There is no such slide')
    const shown = change.shown ?? slides.shown
    // What the players see is new, so every page reads it again. The GM looking ahead changes nothing for them, and says nothing.
    next.stage = { ...current.stage, slides: { ...slides, at, shown }, ...(shown ? { rev: current.rev + 1 } : {}) }
    unseen = !shown && !slides.shown
  } else if (change.kind === 'move' || change.kind === 'show' || change.kind === 'mark') {
    const on = await stagePieces(current, game, characters, deps)
    if (!on) throw new ValidationError('There is no map with tokens on the stage')
    if (gm && change.kind === 'mark' && fightMarks(gameSetOfGame(game), current, on.mapId, change.piece, change.mark)) {
      throw new ValidationError("While a fight is on, it says which of its fighters are out. Correct the fighter's value instead.")
    }
    try {
      let places = applyPieceChange(on.rules, on.map as PieceMap, on.places, on.pieces, change, gm, owner, current.walls?.[on.mapId])
      // A player's move that ends on a linked portal comes out at its partner (VTTER-209). The GM puts a token just where they drop it.
      const mover = change.kind === 'move' && !gm ? on.pieces.find(p => p.id === change.piece) : undefined
      if (change.kind === 'move' && mover && mover.at !== null) {
        const outAt = comesOutAt(on.rules, on.map as PieceMap, mover.at, change.to, mover.speed ?? 0, obstacles(on.rules, on.pieces, mover, current.walls?.[on.mapId]))
        if (outAt !== null) places = { ...places, [mover.id]: { ...places[mover.id], at: outAt } }
      }
      next.places = { ...current.places, [on.mapId]: places }
      // A move in a fight is the fighter's Move, saved with it (VTTER-307). The GM's is never refused for it, and putting a token on
      // the map or moving one between sessions spends nothing (VTTER-354).
      const spends = !gm || playOf(current).status === 'running'
      const moved = change.kind === 'move' && spends && on.pieces.some(p => p.id === change.piece && p.at !== change.to && (!gm || p.at !== null))
        ? moveInFight(current, on.mapId, change.piece, { gameSet: gameSetOfGame(game), settings: settingValues(game, gameSetOfGame(game)), owner, gm, rng: live.rng ?? cryptoRng }) : null
      if (moved) {
        put({ ...moved.state, places: next.places })
        events = moved.events
        gmEvents = moved.gmEvents
      }
    } catch (e) {
      if (e instanceof NotYours) throw new HttpError(403, e.message)
      if (e instanceof FightError) throw new HttpError(e.status, e.message)
      if (e instanceof RuleError) throw new ValidationError(e.message)
      throw e
    }
    // Only a character's own name may be read by the whole table.
    if (change.kind === 'move') {
      characterName = characters.find(h => change.piece === `c:${h.characterId}`)?.sheet.name
      const piece = on.pieces.find(p => p.id === change.piece)
      if (piece) gmName = `${piece.name} moved`
    }
  } else if (change.kind === 'openable') {
    // Trying a lock is a check, so it waits whenever checks do.
    const waits = change.openable.do === 'try' ? lockedReason(playOf(current), 'check', gm) : null
    if (waits) throw new HttpError(gm ? 400 : 403, waits)
    const on = await stagePieces(current, game, characters, deps)
    if (!on) throw new ValidationError('There is no map with doors on the stage')
    const gs = gameSetOfGame(game)
    try {
      const out = runDoor(change.openable, { ...on, map: on.map as PieceMap, saved: on.saved as PieceMap }, {
        gameSet: gs, n: current.rev + 1, owner, gm, state: current, characters, settings: settingValues(game, gs), rng: live.rng ?? cryptoRng,
      })
      put(out.state)
      events = out.events
      gmEvents = out.gmEvents
      characterName = out.what
      unseen = out.what === undefined
    } catch (e) {
      if (e instanceof NotYours) throw new HttpError(403, e.message)
      if (e instanceof FightError) throw new HttpError(e.status, e.message)
      if (e instanceof RuleError) throw new ValidationError(e.message)
      throw e
    }
  } else if (change.kind === 'raised') {
    if (!gm) throw new HttpError(403, 'Only the Game Master takes one down')
    const out = takeDown(current, current.stage.mapId, change.raised.id)
    if (!out) throw new ValidationError('That is already gone')
    put(out.state)
    events = [out.line]
    characterName = out.line
  } else if (change.kind === 'pieces') {
    if (!gm) throw new HttpError(403, 'Only the Game Master does that')
    const gs = gameSetOfGame(game)
    const on = await stagePieces(current, game, characters, deps)
    if (!on) throw new ValidationError('There is no map with tokens on the stage')
    const { places, gone } = applyPiecesRequest(change.pieces, {
      ...on, map: on.map as PieceMap, gameSet: gs, spare: roomToAdd(current.places), newId: () => crypto.randomUUID().slice(0, 8),
    })
    try {
      const out = dropTokens(gs, { ...current, places: { ...current.places, [on.mapId]: places } }, on.mapId, gone)
      if (out.left.length && playOf(current).status !== 'running') throw new HttpError(400, 'That one is in the fight. Resume the session first.')
      next.places = out.state.places
      next.fight = out.state.fight
      if (!next.fight) delete next.fight
      // Everyone sees who is in the fight, so everyone may read who left it.
      events = out.left.length ? [`${out.left.join(', ')} ${out.left.length > 1 ? 'leave' : 'leaves'} the fight`] : []
      // Whatever nobody but the GM could see says nothing to the table.
      const touched = change.pieces.do === 'reset' ? on.pieces.filter(p => p.kind === 'entity') : on.pieces.filter(p => gone.includes(p.id))
      unseen = !out.left.length && !touched.some(p => p.shown)
    } catch (e) {
      if (e instanceof FightError) throw new HttpError(e.status, e.message)
      throw e
    }
  } else if (change.kind === 'tokens') {
    const req = change.tokens
    if (req.action !== 'use') {
      // Tokens given, taken or won by hand are the GM's to say (VTTER-374): a player's come and go by the rules.
      if (!gm) throw new HttpError(403, 'Only the Game Master does that')
      if (req.action === 'crewAllIn' && current.fight && tokensDefinition(gameSetOfGame(game))?.crewAllIn?.action) throw new ValidationError('In a fight, each player is asked first')
      tokenLine = moveTokens(next, req, game, characters, live.rng)
      events = [tokenLine]
    } else {
      const about = characters.find(h => h.characterId === req.characterId)
      if (!about) throw new HttpError(404, 'That character is not at this table')
      if (about.memberId !== owner && !gm) throw new HttpError(403, "Only the character's player or the Game Master can change it")
      const gs = gameSetOfGame(game)
      const def = tokensDefinition(gs)!
      const { name } = about.sheet
      try {
        const out = useToken(def, req, { ...holderOf(about, current, def, gs), name }, live.rng ?? cryptoRng, fightRulesOf(gs), current.fight, liveShapes(gs))
        if (out.live) {
          const mine = current.characters[about.characterId]!
          next.characters[about.characterId] = { ...mine, values: { ...mine.values, ...out.live } }
          const said = changesText(liveDefinition(gs).character.filter(p => p.type !== 'tokens'), mine.values, next.characters[about.characterId]!.values)
          tokenLine = `${name}: ${out.what}${said ? `. ${said}` : ''}`
        } else tokenLine = moveTokens(next, { action: req.from, characterId: req.characterId, id: req.id }, game, characters, live.rng)
        if (out.cards.length) {
          const dice = out.cards.flatMap(card => card.dice.map(d => ({ kind: `d${d.sides}` as DieKind, faces: d.faces })))
          next.throws = [...(current.throws ?? []), { n: current.rev + 1, by: owner, who: name, dice, label: out.cards[0]!.what, total: out.cards[0]!.total }].slice(-KEPT_THROWS)
        }
        events = [...out.cards, tokenLine]
      } catch (e) {
        if (e instanceof RuleError) throw new ValidationError(e.message)
        throw e
      }
    }
  } else {
    const character = characters.find(h => h.characterId === change.characterId)
    if (!character) throw new HttpError(404, 'That character is not at this table')
    if (character.memberId !== owner && !gm) throw new HttpError(403, "Only the character's player or the Game Master can change it")
    const gs = gameSetOfGame(game)
    const theirs = gm ? undefined : lockedProps(gs).find(p => change.set[p.id] !== undefined)
    if (theirs) throw new HttpError(403, `Only the Game Master sets ${theirs.label}. It changes by itself as you play.`)
    const elsewhere = apartElsewhere(current.characters, change.characterId, gs)
    // What the pot holds apart is out of the hands too.
    const tokens = tokensDefinition(gs)
    if (tokens?.prop.apart) elsewhere[tokens.prop.id] = (elsewhere[tokens.prop.id] ?? 0) + (current.pot?.apart ?? 0)
    next.characters[change.characterId] = applyCharacterSet(current.characters[change.characterId], change.set, maximaOf(character.sheet, gs), elsewhere, gs)
    characterName = character.sheet.name
    events = gainLines(characterName, current.characters[change.characterId].values, next.characters[change.characterId].values, gs)
    if (tokens) {
      // What the change itself earns, such as a token for a new item in a list.
      const after = next.characters[change.characterId]
      const earned = earnedTokens(tokens, current.characters[change.characterId].values, after.values, change.characterId, {
        held: Object.fromEntries(Object.entries(next.characters).map(([id, c]) => [id, c.values[tokens.prop.id] as Record<string, number>])),
        caps: { [change.characterId]: maximaOf(character.sheet, gs)[tokens.prop.id] ?? null },
        extra: current.pot ?? emptyPot(),
        pot: potValue(tokens, current),
      })
      if (earned.taken.length) {
        next.characters[change.characterId] = { ...after, values: { ...after.values, [tokens.prop.id]: earned.held } }
        events.push(...earned.taken.map(what => `${characterName}: ${what}`))
      }
    }
  }
  // A value set beside a fight is taken into it, so the fight and the table agree (VTTER-36).
  if (next.fight && (change.kind === 'table' || change.kind === 'character' || change.kind === 'tokens' || change.kind === 'check')) {
    Object.assign(next, fightFollowsTable(next, gameSetOfGame(game), characters.map(h => h.characterId)))
  }
  // The fight goes on by itself as far as its GameSet has it (VTTER-360), in the same change, so an undo takes it all back. What
  // only takes back, throws freely or shows a roll sets nothing going.
  const byItself = next.fight && playOf(next).status === 'running'
    && !(change.kind === 'undo' || change.kind === 'dice' || change.kind === 'rolling' || (change.kind === 'fight' && change.fight.do === 'share'))
  if (byItself) {
    const gs = gameSetOfGame(game)
    const thrower = change.kind === 'fight' ? throwerOf(current.fight, change.fight, { id: owner, gm }) : undefined
    const on = fightGoesOn(next, { gameSet: gs, settings: settingValues(game, gs), rng: live.rng ?? cryptoRng, thrower })
    if (on) {
      put(on.state)
      events = [...events, ...on.events]
      gmEvents = [...gmEvents, ...on.gmEvents]
    }
  }
  // Who is in the fight, the map or what it shows changed, so its fighters are joined to their tokens again (VTTER-262).
  if (next.fight && ((change.kind === 'fight' && (change.fight.do === 'start' || change.fight.do === 'enter')) || change.kind === 'stage' || change.kind === 'cast' || change.kind === 'pieces' || (change.kind === 'show' && change.shown))) {
    Object.assign(next, joinFightTokens(gameSetOfGame(game), next, await stagePieces(next, game, characters, deps)))
  }
  // Whoever the change took out of the fight, or brought back, shows it on their token (VTTER-306).
  if (next.fight) Object.assign(next, await markFightTokens(gameSetOfGame(game), next, () => stagePieces(next, game, characters, deps)))
  // Over, it closes once its tokens are marked, and the GM can start another.
  const closed = byItself ? closeFight(next, gameSetOfGame(game), change.kind === 'fight' && change.fight.do === 'start' ? undefined : current.fight) : null
  if (closed) {
    put(closed)
    events = [...events, 'The fight ended']
  }
  // What stood for some rounds goes once they are up, or with the fight (VTTER-372). An undo puts it all back as it was.
  const passed = change.kind === 'undo' ? null : wallsPass(next)
  if (passed) {
    put(passed.state)
    events = [...events, ...passed.lines]
  }
  // How a fight ended is told until the next one, or until the table moves on.
  if (next.fight || next.stage.sceneId !== current.stage.sceneId || next.stage.mapId !== current.stage.mapId) delete next.ended
  const me = await deps.profiles.getOrCreate(owner)
  const at = new Date().toISOString()
  next.rev = current.rev + 1
  if (!unseen) next.lastChange = { playerId: me.playerId, what: fightWhat ?? tokenLine ?? describeChange(change, characterName, gameSetOfGame(game)), at }
  next.updatedAt = at
  // How the GM can take this back (VTTER-337). An undo itself is final.
  if (change.kind !== 'undo') {
    const said = fightWhat ?? tokenLine ?? describeChange(change, characterName, gameSetOfGame(game))
    const { label, told } = change.kind === 'fight' ? fightChangeName(gameSetOfGame(game), current, change.fight) : {
      label: gmName ?? ((unseen ? gmEvents.find(e => typeof e === 'string') : undefined) || said || 'A change only you saw'),
      told: unseen ? undefined : said,
    }
    replace(keepUndo(current, next, { n: next.rev, label, told, unseen, ...(change.kind === 'fight' ? { fight: change.fight.do === 'agree' && !change.fight.yes ? 'cancel' : change.fight.do } : {}) }))
  }
  if (!(await live.store.save(game.ownerId, game.id, next))) {
    // Someone else's change landed between our read and our write. Show them the state as it is now.
    return conflict(currentState(await live.store.get(game.ownerId, game.id), game, characters))
  }
  await nudge(deps, game.id, game.memberIds, { type: 'changed', rev: next.rev })
  await logEvents(deps, game, owner, me, events)
  await logEvents(deps, game, owner, me, gmEvents, true)
  return json(await liveView(next, game, characters, owner, deps), 200, cors)
}

/** The live properties only the GM sets by hand, by the GameSet's `setBy` (VTTER-374). */
const lockedProps = (gameSet: string) => liveDefinition(gameSet).character.filter(p => p.setBy === 'gm')

/** What a character's tokens can do now, for their own player alone (VTTER-374). */
function menuFor(def: TokensDef, who: TokenHolder, fight: LiveState['fight'], gameSet: string) {
  const rules = fightRulesOf(gameSet)
  const why = tokenMenu(def, who, rules, fight)
  // A fight asks for itself.
  const ways = rules && !fight ? tokenWays(def, who, why, rules, liveShapes(gameSet)) : {}
  return { characterId: who.characterId, why, ...(Object.keys(ways).length ? { ways } : {}) }
}

/** A character as the token menu reads it (VTTER-374). */
const holderOf = (c: TableCharacter, state: LiveState, def: TokensDef, gameSet: string): TokenHolder => ({
  characterId: c.characterId, held: state.characters[c.characterId]!.values[def.prop.id] as Counts, alone: aloneOf(c, state.characters[c.characterId]!, gameSet),
})

/** A token action on the table (VTTER-217): what every hand, the pot and what is kept beside it hold after it. */
function runTokens(action: TokenAction, state: LiveState, game: GameRecord, characters: TableCharacter[], rng?: () => number) {
  const gs = gameSetOfGame(game)
  const def = tokensDefinition(gs)!
  const held = Object.fromEntries(Object.entries(state.characters).map(([id, c]) => [id, c.values[def.prop.id] as Counts]))
  const out = applyTokens(def, action, {
    held,
    atTable: characters.map(h => h.characterId),
    caps: Object.fromEntries(characters.map(h => [h.characterId, maximaOf(h.sheet, gs)[def.prop.id] ?? null])),
    pot: potValue(def, state),
    extra: state.pot ?? emptyPot(),
    potStart: def.pot?.type === 'count' ? startingTable(game.memberIds.length, game.solo, gs)[def.pot.id] as number : 0,
    players: playerCount(game.memberIds.length, game.solo),
  }, rng)
  return {
    what: out.what, characterId: out.characterId, drew: out.drew,
    /** Who drew what, for the log. */
    dealt: drawLine(def, held, out.held, Object.fromEntries(characters.map(h => [h.characterId, h.sheet.name]))),
    state: {
      characters: Object.fromEntries(Object.entries(state.characters).map(([id, c]) => [id, { ...c, values: { ...c.values, [def.prop.id]: out.held[id] } }])),
      ...(def.pot ? { table: { ...state.table, [def.pot.id]: out.pot } } : {}),
      pot: out.extra,
    },
  }
}

/** Does one token action to `state`, a copy the caller will save, and says what happened. */
function moveTokens(state: LiveState, action: TokenAction, game: GameRecord, characters: TableCharacter[], rng?: () => number): string {
  const out = runTokens(action, state, game, characters, rng)
  Object.assign(state, out.state)
  const name = characters.find(h => h.characterId === out.characterId)?.sheet.name
  return name ? `${name}: ${out.what}` : out.what
}

/** A session starts: what the GameSet deals then is dealt, and a saved fight takes it in. Says so for the log. */
function startSession(state: LiveState, game: GameRecord, characters: TableCharacter[], rng?: () => number): { state: LiveState; line: string } {
  const gs = gameSetOfGame(game)
  const play = playOf(state)
  const session = play.session + 1
  const said = `Session ${session} started`
  const running: LiveState = { ...state, play: { ...play, status: 'running', session } }
  if (!tokensDefinition(gs)) return { state: running, line: said }
  const out = runTokens({ action: 'session' }, running, game, characters, rng)
  const dealt: LiveState = { ...running, ...out.state }
  return {
    state: dealt.fight ? fightFollowsTable(dealt, gs, characters.map(h => h.characterId)) : dealt,
    line: [said, out.drew, out.dealt].filter(Boolean).join('. '),
  }
}

/** The change number a step was sent from, and the body it came in. */
async function stepBody(req: Request): Promise<{ rev: number; body: Record<string, unknown> }> {
  if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed')
  const b = await readJson(req)
  const body = b && typeof b === 'object' && !Array.isArray(b) ? b as Record<string, unknown> : {}
  if (typeof body.rev !== 'number' || !Number.isInteger(body.rev) || body.rev < 0) throw new HttpError(400, 'rev must be a whole number')
  return { rev: body.rev, body }
}

/** An adventure the GM may play next in this Game: one of their own or a built-in, for the same GameSet; solo, a built-in. */
async function nextAdventure(game: GameRecord, ref: GameRecord['adventure'], deps: Deps): Promise<{ title: string } | null> {
  if (game.solo && ref.source !== 'builtin') return null
  const found = (await gameAdventure({ ...game, adventure: ref }, deps))?.adventure
  return found && gameSetOfAdventure(found) === gameSetOfGame(game) ? { title: found.title } : null
}

/** `GET /games/:id/live/next` (VTTER-230): what comes next in each of the GM's Sagas that has this Game's adventure. The GM's alone. */
async function upNextRoute(game: GameRecord, owner: string, deps: Deps, cors: Record<string, string>): Promise<Response> {
  if (game.ownerId !== owner) throw new HttpError(403, 'Only the Game Master chooses the next adventure')
  const sagas = []
  for (const { saga, after } of afterInSagas(await deps.sagas?.orders(owner) ?? [], game.adventure, gameSetOfGame(game))) {
    // One deleted since it was added to the Saga is passed over.
    for (const ref of after) {
      const found = await nextAdventure(game, ref, deps)
      if (!found) continue
      sagas.push({ saga, adventure: { source: ref.source, id: ref.id }, title: found.title })
      break
    }
  }
  return json({ sagas }, 200, cors)
}

/**
 * `POST /games/:id/live/start`, `/pause`, `/resume` and `/next` (VTTER-230): the GM starts the adventure, ends and starts
 * sessions, and picks the next adventure once one is over (in a solo Game its one player, who owns it). Numbered like every
 * change, so one sent from an older number is a 409 and writes nothing.
 */
async function playRoute(req: Request, game: GameRecord, step: Exclude<PlayStep, 'end'>, owner: string, live: LiveDeps, deps: Deps, cors: Record<string, string>): Promise<Response> {
  const { rev, body } = await stepBody(req)
  if (game.ownerId !== owner) throw new HttpError(403, 'Only the Game Master does that')
  const characters = await tableCharacters(game, deps)
  const current = currentState(await live.store.get(game.ownerId, game.id), game, characters)
  const conflict = async (latest: LiveState) =>
    json({ error: 'Someone changed the table first. Here is the latest.', live: await liveView(latest, game, characters, owner, deps) }, 409, cors)
  if (rev !== current.rev) return conflict(current)
  const play = playOf(current)
  const problem = stepProblem(play, step)
  if (problem) throw new ValidationError(problem)

  const gs = gameSetOfGame(game)
  const at = new Date().toISOString()
  let playing = game
  let next: LiveState
  let events: string[]
  if (step === 'start') {
    const found = (await gameAdventure(game, deps))?.adventure
    if (!found) throw new ValidationError("This Game's adventure is no longer available. Choose another one.")
    const first = found.scenes[0]
    // Every character starts from its sheet and the table from its own start. Tokens the GM placed ahead of time stay.
    const fresh: LiveState = {
      ...current, table: startingTable(game.memberIds.length, game.solo, gs), pot: emptyPot(),
      characters: Object.fromEntries(characters.map(h => [h.characterId, startingState(h.sheet, h.memberId, gs)])),
      play: { ...play, startedAt: at, session: 0 },
      ...(first ? { stage: { ...(await nextStage({ rev, kind: 'stage', sceneId: first.id }, game, deps)), rev: current.rev + 1 } } : {}),
    }
    delete fresh.fight
    delete fresh.ended
    delete fresh.story
    delete fresh.undo
    delete fresh.walls
    const begun = startSession(fresh, game, characters, live.rng)
    next = begun.state
    events = ['The adventure started', begun.line]
  } else if (step === 'resume') {
    // What a session deals stays dealt, so nothing goes back to before it (VTTER-337).
    const begun = startSession(forgetUndo(current), game, characters, live.rng)
    next = begun.state
    events = [begun.line]
  } else if (step === 'pause') {
    next = { ...current, play: { ...play, status: 'paused', pausedAt: at } }
    events = [`Session ${play.session} ended`]
  } else {
    const ref = parseAdventureRef(body.adventure, 'adventure')
    const found = await nextAdventure(game, ref, deps)
    if (!found) throw new ValidationError(game.solo ? 'A solo Game moves on to a built-in adventure for the same game' : "That adventure was not found, or it is for a different game than this Game's")
    // The Game first: if the table is then lost to a race, it is still between adventures and the GM picks again.
    const { name, visibility, solo, listed, gameSet, settings } = game
    playing = await deps.games.save(game.ownerId, game.id, { name, adventure: ref, visibility, solo, listed, gameSet: gameSet ?? gs, ...(settings ? { settings } : {}) })
    next = {
      ...current, play: { status: 'new', session: 0, startedAt: null, played: play.played }, characters: {}, places: {}, doors: {}, walls: {},
      stage: { ...emptyStage(), rev: current.rev + 1 },
    }
    delete next.story
    delete next.undo
    events = [`Next adventure: ${found.title}`]
  }
  const me = await deps.profiles.getOrCreate(owner)
  next = { ...next, rev: current.rev + 1, lastChange: { playerId: me.playerId, what: events[0], at }, updatedAt: at }
  const saved = await live.store.save(game.ownerId, game.id, next)
  // The Game itself changed with its adventure, so open pages read it again.
  if (step === 'next') await nudge(deps, game.id, game.memberIds, { type: 'roster' })
  if (!saved) return conflict(currentState(await live.store.get(game.ownerId, game.id), playing, characters))
  await nudge(deps, game.id, game.memberIds, { type: 'changed', rev: next.rev })
  await logEvents(deps, game, owner, me, events)
  return json(await liveView(currentState(next, playing, characters), playing, characters, owner, deps), 200, cors)
}

/**
 * `POST /games/:id/live/end` (VTTER-229): the GM ends the adventure (in a solo Game its one player, who owns it). Every
 * character in the live state is written back, swapped-out ones too (decision 2026-12-06, point 7), then the table starts a
 * new run: no characters (each starts again from its sheet), the stage cleared, the pot's tokens back in the bag. Numbered like every change, so
 * a stale one is a 409 and writes nothing. The Game is then finished (VTTER-230), so ending again is refused and writes nothing.
 */
async function endRoute(req: Request, game: GameRecord, owner: string, live: LiveDeps, deps: Deps, cors: Record<string, string>): Promise<Response> {
  const { rev: rawRev } = await stepBody(req)
  if (game.ownerId !== owner) throw new HttpError(403, 'Only the Game Master can end the adventure')
  const characters = await tableCharacters(game, deps)
  const current = currentState(await live.store.get(game.ownerId, game.id), game, characters)
  const conflict = async (latest: LiveState) =>
    json({ error: 'Someone changed the table first. Here is the latest.', live: await liveView(latest, game, characters, owner, deps) }, 409, cors)
  if (rawRev !== current.rev) return conflict(current)
  const play = playOf(current)
  const problem = stepProblem(play, 'end')
  if (problem) throw new ValidationError(problem)

  const rows: WriteBackRow[] = []
  for (const [characterId, h] of Object.entries(current.characters)) {
    const row = await writeBackCharacter(game, current.runId, characterId, h, deps)
    if (row) rows.push(row)
  }
  const me = await deps.profiles.getOrCreate(owner)
  const at = new Date().toISOString()
  // Tokens in the pot go back to the bag with the adventure. A pot that is a number is kept.
  const pot = tokensDefinition(gameSetOfGame(game))?.pot
  const next: LiveState = {
    ...current, ...(pot?.type === 'tokens' ? { table: { ...current.table, [pot.id]: emptyValue(pot) } } : {}),
    play: finished(play, (await gameAdventure(game, deps))?.adventure.title ?? 'An adventure no longer available', at),
    rev: current.rev + 1, runId: crypto.randomUUID(), stage: { ...emptyStage(), rev: current.rev + 1 }, characters: {}, pot: emptyPot(), places: {}, doors: {}, walls: {},
    lastChange: { playerId: me.playerId, what: 'The adventure ended', at }, updatedAt: at,
  }
  // A fight left running ends with the adventure (VTTER-36): its values were already on the table and are written back.
  delete next.fight
  delete next.ended
  // So do checks still waiting for a roll.
  delete next.checks
  // Attitudes, allies and counters are the adventure's own.
  delete next.story
  delete next.undo
  if (!(await live.store.save(game.ownerId, game.id, next))) {
    // Someone changed the table during the write-back. What was written stays written, once: ending again is safe.
    return conflict(currentState(await live.store.get(game.ownerId, game.id), game, characters))
  }
  await nudge(deps, game.id, game.memberIds, { type: 'changed', rev: next.rev })
  await logEvents(deps, game, owner, me, ['The adventure ended'])
  // The sheets as the write-back left them, so the fresh table starts from them.
  const fresh = await tableCharacters(game, deps)
  return json({ characters: rows, live: await liveView(currentState(next, game, fresh), game, fresh, owner, deps) }, 200, cors)
}

/**
 * `/games`, `/games/public`, `/games/:id`, `/games/:id/live[/ticket|/start|/pause|/resume|/end|/next]`, `/games/:id/log` and `/games/:id/members/:playerId`. Every read goes
 * through membership. A change to the Game itself nudges the table (`roster`), so open pages reload it.
 */
async function gamesRoute(req: Request, parts: string[], owner: string, deps: Deps, cors: Record<string, string>): Promise<Response> {
  const { games } = deps
  if (parts.length === 1) {
    if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed')
    const mine = await games.listFor(owner)
    // Where each one stands reads more, so only Home asks (VTTER-320).
    const now = new URL(req.url).searchParams.get('now') === '1'
    return json({ games: now ? await gamesNow(mine, owner, deps) : mine.map(g => gameSummary(g, owner)) }, 200, cors)
  }
  // /games/public — the browse list (VTTER-76). Must come before the UUID check: "public" is not an id.
  // Signed in, like every other route, but it needs no membership: that is the point of a public Game.
  if (parts[1] === 'public' && parts.length === 2) {
    if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed')
    const url = new URL(req.url)
    const raw = url.searchParams.get('limit')
    // A bad limit falls back to the default rather than failing the browse.
    const limit = raw && /^\d{1,3}$/.test(raw) ? Number(raw) : undefined
    const page = await games.listPublic(url.searchParams.get('cursor') ?? undefined, limit)
    return json({
      games: await Promise.all(page.games.map(g => browseRow(g, owner, deps))),
      cursor: page.cursor,
    }, 200, cors)
  }

  const id = parts[1].toLowerCase()
  if (!UUID.test(id)) throw new HttpError(400, 'Game id must be a UUID')

  if (parts.length === 2) {
    switch (req.method) {
      case 'GET': {
        const game = await games.getForMember(owner, id)
        if (!game) throw new HttpError(404, 'Game not found')
        return json(await gameView(game, owner, deps), 200, cors)
      }
      case 'PUT': {
        const body = await readJson(req)
        const draft = parseGame(body)
        const existing = await games.getForMember(owner, id)
        if (existing && existing.ownerId !== owner) throw new HttpError(403, 'Only the Game Master can change a Game')
        if (!draft.solo && !(await deps.profiles.getOrCreate(owner)).gameMaster) {
          throw new HttpError(403, 'Turn on Game Master in Settings to run a Game with other players')
        }
        const adventure = draft.adventure.source === 'own' ? await deps.adventures.get(owner, draft.adventure.id) : findBuiltIn(draft.adventure.id)
        if (!adventure) throw new HttpError(400, 'That adventure was not found')
        // A Game plays its adventure's GameSet (VTTER-248).
        draft.gameSet = gameSetOfAdventure(adventure)
        if (existing) {
          // A Game keeps the GameSet it was made for: its live state means nothing in another.
          if (gameSetOfGame(existing) !== draft.gameSet) throw new HttpError(400, 'That adventure is for a different game than this Game')
          if (draft.solo && existing.memberIds.length > 1) throw new HttpError(400, 'Remove the other players before making this a solo Game')
        } else {
          const taken = await games.gmOf(id)
          if (taken && taken !== owner) throw new HttpError(409, 'That Game id is already in use')
          if ((await games.countOwned(owner)) >= gameData.limits.maxGamesPerGm) {
            throw new HttpError(400, `You can run at most ${gameData.limits.maxGamesPerGm} Games. Delete one first.`)
          }
        }
        // The settings are the GameSet's, and the GM's to pick (VTTER-220). A fight runs on the ones it started with.
        draft.settings = parseSettings((body as { settings?: unknown }).settings, { settings: existing?.settings, solo: draft.solo }, draft.gameSet)
        if (existing && deps.live) {
          const before = settingValues(existing, draft.gameSet)
          const after = draft.settings
          // One that a fight doesn't run on may change at any time (VTTER-333).
          const fixed = gameSettingsOf(draft.gameSet).filter(s => !s.anyTime)
          const changed = fixed.some(s => after[s.id] !== before[s.id])
          const moved = existing.adventure.source !== draft.adventure.source || existing.adventure.id !== draft.adventure.id
          const table = changed || moved ? await deps.live.store.get(owner, id) : null
          if (changed && table?.fight && !table.fight.state.over) throw new HttpError(409, 'A fight is under way. Change this once it ends.')
          // Once it has started, a Game moves on only by ending its adventure and choosing the next (VTTER-230).
          if (moved && playOf(table).status !== 'new') throw new HttpError(409, 'End this adventure, then choose the next one at the table.')
        }
        const saved = await games.save(owner, id, draft)
        await nudge(deps, id, saved.memberIds, { type: 'roster' })
        return json(await gameView(saved, owner, deps), 200, cors)
      }
      case 'DELETE': {
        const game = await games.getForMember(owner, id)
        if (!game) throw new HttpError(404, 'Game not found')
        if (game.ownerId !== owner) throw new HttpError(403, 'Only the Game Master can delete a Game. Leave it instead.')
        await games.delete(owner, id)
        // Open pages reload the Game, get a 404 and say it's gone.
        await nudge(deps, id, game.memberIds, { type: 'roster' })
        return json(null, 204, cors)
      }
      default:
        throw new HttpError(405, 'Method not allowed')
    }
  }

  // /games/:id/live, /games/:id/live/ticket and /games/:id/live/<step> — the live table (VTTER-87, ADR 0017; the end,
  // VTTER-229; the other steps, VTTER-230). Members only, checked first.
  if (parts[2] === 'live' && (parts.length === 3 || (parts.length === 4 && (parts[3] === 'ticket' || isPlayStep(parts[3]))))) {
    const game = await games.getForMember(owner, id)
    if (!game) throw new HttpError(404, 'Game not found')
    return await liveRoute(req, game, parts.length === 4 ? parts[3] as 'ticket' | PlayStep : null, owner, deps, cors)
  }

  // /games/:id/log — the table log (VTTER-88). Members only, checked first.
  if (parts[2] === 'log' && parts.length === 3) {
    const game = await games.getForMember(owner, id)
    if (!game) throw new HttpError(404, 'Game not found')
    return await logRoute(req, game, owner, deps, cors)
  }

  // /games/:id/stage/map — the map on the stage (VTTER-222). Members only, checked first; a player gets the player view.
  if (parts[2] === 'stage' && parts[3] === 'map' && parts.length === 4) {
    const game = await games.getForMember(owner, id)
    if (!game) throw new HttpError(404, 'Game not found')
    return await stageMapRoute(req, game, owner, deps, cors)
  }

  // /games/:id/stage/image — the image on the stage (VTTER-223). Members only, checked first; a player's only once it is shown.
  if (parts[2] === 'stage' && parts[3] === 'image' && parts.length === 4) {
    const game = await games.getForMember(owner, id)
    if (!game) throw new HttpError(404, 'Game not found')
    return await stageImageRoute(req, game, owner, deps, cors)
  }

  // /games/:id/portraits — the NPCs and foes the caller can see (VTTER-224). Members only, checked first.
  if (parts[2] === 'portraits' && parts.length === 3) {
    const game = await games.getForMember(owner, id)
    if (!game) throw new HttpError(404, 'Game not found')
    return await gamePortraitsRoute(req, game, owner, deps, cors)
  }

  // /games/:id/characters/:characterId[/portrait] — a character at this table, read-only (VTTER-233). Members only, checked first.
  if (parts[2] === 'characters' && (parts.length === 4 || (parts.length === 5 && parts[4] === 'portrait'))) {
    const game = await games.getForMember(owner, id)
    if (!game) throw new HttpError(404, 'Game not found')
    return await tableCharacterRoute(req, game, parts[3].toLowerCase(), parts.length === 5, owner, deps, cors)
  }

  // /games/:id/presence — a heartbeat while the caller has this Game open (VTTER-73, ADR 0012). Members only, and it
  // only ever writes the caller's own presence. The answer is the player IDs online at this table, so the page needs one call.
  if (parts[2] === 'presence' && parts.length === 3) {
    if (req.method !== 'PUT') throw new HttpError(405, 'Method not allowed')
    const game = await games.getForMember(owner, id)
    if (!game) throw new HttpError(404, 'Game not found')
    const now = Date.now()
    await deps.presence.beat(owner, id, now)
    const here = onlineIds(await deps.presence.presenceOf(game.memberIds), now, id)
    const who = await deps.friends.identities(here)
    return json({ online: here.map(userId => who[userId]?.playerId).filter(Boolean) }, 200, cors)
  }

  // /games/:id/character — the caller picks or clears their own character (VTTER-77). Never anyone else's.
  if (parts[2] === 'character' && parts.length === 3) {
    if (req.method !== 'PUT' && req.method !== 'DELETE') throw new HttpError(405, 'Method not allowed')
    const game = await games.getForMember(owner, id)
    if (!game) throw new HttpError(404, 'Game not found')
    let characterId: string | null = null
    if (req.method === 'PUT') {
      const body = await readJson(req)
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'body must be an object')
      const raw = (body as Record<string, unknown>).characterId
      if (typeof raw !== 'string' || !UUID.test(raw)) throw new HttpError(400, 'characterId must be a UUID')
      characterId = raw.toLowerCase()
      // The character must be the caller's own: the owner comes from the verified token, never the request.
      const character = await deps.store.get(owner, characterId)
      if (!character) throw new HttpError(404, 'That character was not found')
      // A character who died or was otherwise lost can be read but not brought to a Game (VTTER-159).
      if (character.leftPlay) throw new HttpError(409, 'That character is no longer in play')
      // Character ids are chosen by the app and seen by the whole table, so someone could make a character with another member's
      // character id. The live state is keyed by character id (VTTER-87), so two characters with one id at a table is refused.
      const taken = Object.entries(await games.charactersOf(id, game.memberIds)).some(([m, h]) => m !== owner && h === characterId)
      if (taken) throw new HttpError(409, 'A character with that id is already at this table')
    }
    await games.setCharacter(owner, id, characterId)
    await nudge(deps, id, game.memberIds, { type: 'roster' })
    return json(await gameView(game, owner, deps), 200, cors)
  }

  // /games/:id/members/:playerId
  if (parts[2] !== 'members' || parts.length !== 4) throw new HttpError(404, 'Not found')
  if (req.method !== 'PUT' && req.method !== 'DELETE') throw new HttpError(405, 'Method not allowed')
  const playerId = parts[3].toUpperCase()
  if (!isPlayerId(playerId)) throw new HttpError(400, 'That is not a player ID')
  const me = await deps.profiles.getOrCreate(owner)
  const target = await deps.profiles.ownerOfPlayer(playerId)
  if (!target) throw new HttpError(404, 'No player has that ID')
  const mine = target === owner && playerId === me.playerId

  if (req.method === 'PUT') {
    let gmId: string
    let game = await games.getForMember(owner, id)
    if (mine) {
      // Joining as yourself: fine if you are already in, or if the Game is public and you have its link.
      if (game) return json(await gameView(game, owner, deps), 200, cors)
      const found = await games.gmOf(id)
      game = found ? await games.getByGm(found, id) : null
      if (!game || game.visibility !== 'public') throw new HttpError(404, 'Game not found')
      gmId = game.ownerId
    } else {
      // Inviting someone else: only the GM.
      if (!game) throw new HttpError(404, 'Game not found')
      if (game.ownerId !== owner) throw new HttpError(403, 'Only the Game Master can invite players')
      gmId = owner
    }
    if (game.solo) throw new HttpError(400, 'A solo Game has one player')
    if (!game.memberIds.includes(target) && (await games.countJoined(target)) >= gameData.limits.maxGamesPerPlayer) {
      throw new HttpError(400, 'That player is in as many Games as they can be')
    }
    const joined = await games.addMember(gmId, id, target)
    if (!joined) throw new HttpError(409, `This Game is full (${gameData.limits.maxMembers} people)`)
    await nudge(deps, id, joined.memberIds, { type: 'roster' })
    return json(await gameView(joined, owner, deps), 200, cors)
  }

  // DELETE: the GM removes a player, or a player leaves.
  const game = await games.getForMember(owner, id)
  if (!game) throw new HttpError(404, 'Game not found')
  if (target === game.ownerId) throw new HttpError(400, 'The Game Master cannot leave. Delete the Game instead.')
  if (game.ownerId !== owner && !mine) throw new HttpError(403, 'Only the Game Master can remove other players')
  if (!game.memberIds.includes(target)) throw new HttpError(404, 'That player is not in this Game')
  // Leaving ends the adventure for that player's characters: written back first, while the member pointer still stands.
  await writeBackMember(game, target, deps)
  await games.removeMember(game.ownerId, id, target)
  // The roster before the removal, so the removed player's open page learns it too (its next read is a 404).
  await nudge(deps, id, game.memberIds, { type: 'roster' })
  return json(null, 204, cors)
}

/** The caller's friends, incoming requests and outgoing requests, as player IDs and display names. */
async function friendLists(owner: string, deps: Deps) {
  const edges = await deps.friends.list(owner)
  const who = await deps.friends.identities(edges.map(e => e.userId))
  const accepted = edges.filter(e => e.status === 'accepted' && who[e.userId]).map(e => e.userId)
  // Presence and chat are for mutual friends only: someone who removed the caller shows neither.
  const mutual = accepted.length ? await deps.friends.mutualWith(owner, accepted) : []
  const [presence, latest] = await Promise.all([
    friendPresence(owner, mutual, deps),
    mutual.length ? deps.chat.latest(owner, edges.filter(e => mutual.includes(e.userId))) : {},
  ])
  return toFriendLists(owner, edges, who, presence, latest)
}

/**
 * Which of the caller's friends are online (VTTER-73). A player ID is public, so presence is only for `mutual`
 * friends: both sides accepted, checked on THEIR side too (`mutualWith`), so someone who removed the caller never shows.
 * A friend's Game is named only if the caller is a member of it, so a private Game's name never reaches an outsider.
 * Built field by field from the player's Cognito id, which never leaves the API.
 */
async function friendPresence(owner: string, mutual: string[], deps: Deps): Promise<Record<string, FriendPresence>> {
  if (mutual.length === 0) return {}
  const seen = await deps.presence.presenceOf(mutual)
  const here = onlineIds(seen, Date.now())
  if (here.length === 0) return {}
  // One list of the caller's own Games, only when someone is online, to name the ones they share.
  const mine = await deps.games.listFor(owner)
  const out: Record<string, FriendPresence> = {}
  for (const id of here) {
    const shared = mine.find(g => g.id === seen[id].gameId)
    out[id] = { game: shared ? { id: shared.id, name: shared.name } : null }
  }
  return out
}

/**
 * `/friends`, `/friends/:playerId`, and a friend's shared adventures (VTTER-73, ADR 0009).
 * Reading a friend's adventure needs both sides of the friendship accepted, and every refusal there is
 * the same 404, so nobody can tell "no such player" from "not your friend" from "not shared".
 */
async function friendsRoute(req: Request, parts: string[], owner: string, deps: Deps, cors: Record<string, string>): Promise<Response> {
  const { friends } = deps
  if (parts.length === 1) {
    if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed')
    return json(await friendLists(owner, deps), 200, cors)
  }

  const playerId = parts[1].toUpperCase()
  if (!isPlayerId(playerId)) throw new HttpError(400, 'That is not a player ID')
  const target = await deps.profiles.ownerOfPlayer(playerId)

  if (parts.length === 2) {
    if (req.method !== 'PUT' && req.method !== 'DELETE') throw new HttpError(405, 'Method not allowed')
    await deps.profiles.getOrCreate(owner) // make sure the caller has a player ID before they friend anyone
    if (!target) throw new HttpError(404, 'No player has that ID')
    if (target === owner) throw new HttpError(400, 'You cannot friend yourself')
    const [mine, theirs] = await Promise.all([friends.get(owner, target), friends.get(target, owner)])

    if (req.method === 'DELETE') {
      if (!mine && !theirs) throw new HttpError(404, 'You have no friendship or request with that player')
      await friends.remove(owner, target)
      return json(null, 204, cors)
    }

    if (mine?.status === 'accepted' && theirs?.status === 'accepted') return json(await friendLists(owner, deps), 200, cors)
    // They already asked me (or my request is already pending on both sides): asking back accepts.
    if (mine?.status === 'incoming' || theirs?.status === 'outgoing') {
      const [mineAll, theirsAll] = await Promise.all([friends.list(owner), friends.list(target)])
      const full = (all: FriendEdge[]) => all.filter(e => e.status === 'accepted').length >= FRIEND_LIMITS.maxFriends
      if (full(mineAll)) throw new HttpError(400, `You can have at most ${FRIEND_LIMITS.maxFriends} friends`)
      if (full(theirsAll)) throw new HttpError(400, 'That player has as many friends as they can have')
      await friends.accept(owner, target)
      return json(await friendLists(owner, deps), 200, cors)
    }
    // My side says friends but theirs doesn't (they removed me): drop the stale side and ask afresh.
    if (mine?.status === 'accepted') await friends.remove(owner, target)
    if (mine?.status === 'outgoing') {
      await friends.request(owner, target) // sending again repairs a request whose second write was lost
      return json(await friendLists(owner, deps), 200, cors)
    }
    const [mineAll, theirsAll] = await Promise.all([friends.list(owner), friends.list(target)])
    if (mineAll.filter(e => e.status === 'outgoing').length >= FRIEND_LIMITS.maxOutgoing) {
      throw new HttpError(400, `You can have at most ${FRIEND_LIMITS.maxOutgoing} requests waiting. Cancel one first.`)
    }
    if (theirsAll.filter(e => e.status === 'incoming').length >= FRIEND_LIMITS.maxIncoming) {
      throw new HttpError(400, 'That player has too many requests waiting. Try again later.')
    }
    await friends.request(owner, target)
    return json(await friendLists(owner, deps), 200, cors)
  }

  // /friends/:playerId/messages and /friends/:playerId/messages/read (VTTER-109, ADR 0010). Same 404 as adventures.
  if (parts[2] === 'messages') {
    if (!target || target === owner || !(await friends.areFriends(owner, target))) throw new HttpError(404, 'Not found')
    return chatRoute(req, parts, owner, target, deps, cors)
  }

  // /friends/:playerId/adventures[/:id], /sagas[/:id] and /mythos[/:id] — read-only, `friends` visibility only.
  if (!['adventures', 'sagas', 'mythos'].includes(parts[2]) || parts.length > 4) throw new HttpError(404, 'Not found')
  if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed')
  if (!target || !(await friends.areFriends(owner, target))) throw new HttpError(404, 'Not found')
  if (parts[2] === 'sagas') return await friendSagasRoute(parts, target, deps, cors)
  if (parts[2] === 'mythos') return await friendMythosRoute(parts, target, deps, cors)

  if (parts.length === 3) {
    const shared = (await deps.adventures.list(target)).filter(a => a.visibility === 'friends')
    return json({ adventures: shared }, 200, cors)
  }
  const id = parts[3].toLowerCase()
  if (!UUID.test(id)) throw new HttpError(400, 'Adventure id must be a UUID')
  const adventure = await deps.adventures.get(target, id)
  if (!adventure || adventure.visibility !== 'friends') throw new HttpError(404, 'Not found')
  // The record carries its owner's Cognito id; it must never leave the API.
  // The names of its images are for the author (VTTER-223).
  const { ownerId: _o, images: _i, ...shared } = adventure
  return json(shared, 200, cors)
}

function sagaStore(deps: Deps): SagaStore {
  if (!deps.sagas) throw new HttpError(503, 'Sagas are not available here')
  return deps.sagas
}

const ownIds = (refs: { source: string; id: string }[]) => refs.filter(r => r.source === 'own').map(r => r.id)

function mythosStore(deps: Deps): MythosStore {
  if (!deps.mythos) throw new HttpError(503, 'Mythos is not available here')
  return deps.mythos
}

/** A Mythos a Saga or a map newly names must be its author's own and made for the same game. */
async function checkMythos(mythosId: string, gameSet: string, what: string, owner: string, deps: Deps) {
  const m = (await mythosStore(deps).refs(owner, [mythosId])).get(mythosId)
  if (!m) throw new ValidationError('That Mythos is not one of yours')
  if (m.gameSet !== gameSet) throw new ValidationError(`That Mythos is for a different game than this ${what}`)
}

/**
 * The Mythos a Saga names, in one read and only when it names one. Without a Mythos store the world reads as
 * gone, so a Saga still opens.
 */
async function sagaWorld(owner: string, r: SagaRecord, deps: Deps): Promise<Map<string, MythosRef>> {
  if (!r.mythosId || !deps.mythos) return new Map()
  return deps.mythos.refs(owner, [r.mythosId])
}

/**
 * `/sagas` and `/sagas/:id` (VTTER-236, ADR 0018). Keyed (owner, id), so nobody reaches another author's Saga here.
 * A save checks only the own adventures it newly adds, in one batch: one deleted since it was added stays in the
 * Saga (the app shows it as no longer available), so deleting an adventure never stops a Saga saving.
 */
async function sagasRoute(req: Request, parts: string[], owner: string, deps: Deps, cors: Record<string, string>): Promise<Response> {
  const sagas = sagaStore(deps)
  if (parts.length === 1) {
    if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed')
    // Each with its adventures, and the Mythoi to group them by, only for the page that shows them (VTTER-319).
    if (new URL(req.url).searchParams.get('shelf') !== '1') return json({ sagas: await sagas.list(owner) }, 200, cors)
    const [mine, mythos] = await Promise.all([sagas.orders(owner), mythosStore(deps).list(owner)])
    const own = await sagas.adventureSummaries(owner, adventureIds(mine))
    return json({ sagas: mine.map(s => sagaOnShelf(s, own)), mythos }, 200, cors)
  }
  const id = parts[1].toLowerCase()
  if (!UUID.test(id)) throw new HttpError(400, 'Saga id must be a UUID')
  const resolved = async (r: SagaRecord) => {
    const [own, world] = await Promise.all([sagas.adventureSummaries(owner, ownIds(r.adventures)), sagaWorld(owner, r, deps)])
    return sagaView(r, own, world)
  }

  return itemRoute(req, 'Saga', cors, {
    get: async () => {
      const r = await sagas.get(owner, id)
      return r ? resolved(r) : null
    },
    save: async body => {
      const draft = parseSaga(body)
      const had = await sagas.get(owner, id)
      // A Saga keeps the GameSet it was made for, like a map: its adventures mean nothing in another.
      if (had && had.gameSet !== draft.gameSet) throw new ValidationError("A Saga's game can't be changed")
      const before = new Set(had ? had.adventures.map(r => `${r.source}:${r.id}`) : [])
      const added = draft.adventures.filter(r => !before.has(`${r.source}:${r.id}`))
      const found = await sagas.adventureSummaries(owner, ownIds(added))
      for (const ref of added) {
        // Built-ins store no GameSet: they are the default one's.
        const a = ref.source === 'own' ? found.get(ref.id) : {}
        if (!a) throw new ValidationError(`Adventure ${ref.id} is not one of yours`)
        if (gameSetOfAdventure(a) !== draft.gameSet) throw new ValidationError('That adventure is for a different game than this Saga')
      }
      // The world is checked only when it changes, so a Mythos deleted since it was picked never stops a save.
      if (draft.mythosId && draft.mythosId !== (had?.mythosId ?? null)) await checkMythos(draft.mythosId, draft.gameSet, 'Saga', owner, deps)
      return resolved(await sagas.save(owner, id, draft))
    },
    remove: () => sagas.delete(owner, id),
  })
}

/**
 * A friend's shared Sagas (VTTER-236). The caller is already checked as a friend of `target`. Only `friends` Sagas,
 * the same 404 for every refusal, and each adventure only if it is itself shared: see friendSagaView.
 */
async function friendSagasRoute(parts: string[], target: string, deps: Deps, cors: Record<string, string>): Promise<Response> {
  const sagas = sagaStore(deps)
  if (parts.length === 3) {
    const shared = (await sagas.list(target)).filter(s => s.visibility === 'friends')
    return json({ sagas: shared }, 200, cors)
  }
  const id = parts[3].toLowerCase()
  if (!UUID.test(id)) throw new HttpError(400, 'Saga id must be a UUID')
  const saga = await sagas.get(target, id)
  if (!saga || saga.visibility !== 'friends') throw new HttpError(404, 'Not found')
  const [own, world] = await Promise.all([sagas.adventureSummaries(target, ownIds(saga.adventures)), sagaWorld(target, saga, deps)])
  return json(friendSagaView(saga, own, world), 200, cors)
}

/**
 * `/mythos` and `/mythos/:id` (VTTER-239, ADR 0019). Keyed (owner, id), so nobody reaches another author's Mythos here.
 * Only the author's own view carries GM notes.
 */
async function mythosRoute(req: Request, parts: string[], owner: string, deps: Deps, cors: Record<string, string>): Promise<Response> {
  const mythos = mythosStore(deps)
  if (parts.length === 1) {
    if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed')
    // What is set in each Mythos reads the Sagas and maps too, so only the page that shows it asks (VTTER-341).
    if (new URL(req.url).searchParams.get('shelf') !== '1') return json({ mythos: await mythos.list(owner) }, 200, cors)
    const [mine, sagas, maps, adventures] = await Promise.all([mythos.list(owner), deps.sagas?.orders(owner) ?? [], deps.maps.list(owner), deps.adventures.list(owner)])
    return json({ mythos: ownShelf(mine, sagas, adventures, maps), loose: looseEnds(mine, sagas, adventures) }, 200, cors)
  }
  if (parts[1] === 'friends') {
    if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed')
    return json({ mythos: await friendsShelves(owner, deps) }, 200, cors)
  }
  const id = parts[1].toLowerCase()
  if (!UUID.test(id)) throw new HttpError(400, 'Mythos id must be a UUID')

  return itemRoute(req, 'Mythos', cors, {
    get: async () => {
      const r = await mythos.get(owner, id)
      return r ? mythosView(r) : null
    },
    save: async body => {
      const draft = parseMythos(body)
      const had = await mythos.get(owner, id)
      // A Mythos keeps the GameSet it was made for: the Sagas set in it are that game's.
      if (had && had.gameSet !== draft.gameSet) throw new ValidationError("A Mythos's game can't be changed")
      return mythosView(await mythos.save(owner, id, draft))
    },
    remove: () => mythos.delete(owner, id),
  })
}

/**
 * `GET /mythos/friends` (VTTER-341): every Mythos the caller's friends have shared, by title, in one request. A friend is one
 * both sides accepted, as for reading a friend's adventures. A friend who shared no Mythos costs one query.
 */
async function friendsShelves(owner: string, deps: Deps) {
  const accepted = (await deps.friends.list(owner)).filter(e => e.status === 'accepted').map(e => e.userId)
  const mutual = accepted.length ? await deps.friends.mutualWith(owner, accepted) : []
  if (mutual.length === 0) return []
  const who = await deps.friends.identities(mutual)
  const shelves = await Promise.all(mutual.filter(id => who[id]).map(async id => {
    const shared = (await mythosStore(deps).list(id)).filter(m => m.visibility === 'friends')
    if (shared.length === 0) return []
    const sagas = (await deps.sagas?.orders(id) ?? []).filter(s => s.visibility === 'friends' && shared.some(m => m.id === s.mythosId))
    const own = await deps.sagas?.adventureSummaries(id, adventureIds(sagas)) ?? new Map()
    return friendShelf(shared, sagas, own, who[id])
  }))
  return shelves.flat().sort((a, b) => a.title.localeCompare(b.title))
}

/**
 * A friend's shared Mythoi (VTTER-239). The caller is already checked as a friend of `target`. Only `friends` Mythoi,
 * the same 404 for every refusal, and never the GM notes: see friendMythosView.
 */
async function friendMythosRoute(parts: string[], target: string, deps: Deps, cors: Record<string, string>): Promise<Response> {
  const mythos = mythosStore(deps)
  if (parts.length === 3) {
    const shared = (await mythos.list(target)).filter(m => m.visibility === 'friends')
    return json({ mythos: shared }, 200, cors)
  }
  const id = parts[3].toLowerCase()
  if (!UUID.test(id)) throw new HttpError(400, 'Mythos id must be a UUID')
  const m = await mythos.get(target, id)
  if (!m || m.visibility !== 'friends') throw new HttpError(404, 'Not found')
  return json(friendMythosView(m), 200, cors)
}

/** Messages with one friend. The caller has already been checked as a friend of `target`. */
async function chatRoute(req: Request, parts: string[], owner: string, target: string, deps: Deps, cors: Record<string, string>): Promise<Response> {
  const { chat } = deps
  if (parts.length === 4) {
    if (parts[3] !== 'read') throw new HttpError(404, 'Not found')
    if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed')
    await chat.markRead(owner, target)
    return json(null, 204, cors)
  }
  if (parts.length !== 3) throw new HttpError(404, 'Not found')

  if (req.method === 'GET') {
    const url = new URL(req.url)
    const before = url.searchParams.get('before')
    const after = url.searchParams.get('after')
    if (before !== null && after !== null) throw new HttpError(400, 'Use before or after, not both')
    for (const cursor of [before, after]) if (cursor !== null && !isMessageId(cursor)) throw new HttpError(400, 'That is not a message id')
    const page = await chat.list(owner, target, { before: before ?? undefined, after: after ?? undefined })
    return json({ messages: page.messages.map(m => toMessageView(m, owner)), hasMore: page.hasMore }, 200, cors)
  }
  if (req.method === 'POST') {
    const text = parseMessage(await readJson(req))
    const sent = await chat.send(owner, target, text)
    if (!sent) throw new HttpError(429, 'You are sending messages too fast. Wait a moment.', { 'Retry-After': '30' })
    return json(toMessageView(sent, owner), 201, cors)
  }
  throw new HttpError(405, 'Method not allowed')
}

/**
 * `POST /reports` (VTTER-336): a tester says what went wrong. Who sent it is the token's, stored as their public player ID, and
 * the GameSet is that of the Game the page belongs to, only if they are in it. Nothing is sent back, and nothing reads one.
 */
async function reportsRoute(req: Request, owner: string, deps: Deps, cors: Record<string, string>): Promise<Response> {
  if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed')
  if (!deps.reports) throw new HttpError(503, 'Reports are not available')
  const draft = parseReport(await readJson(req), owner)
  if (!(await deps.reports.allow(owner))) {
    throw new HttpError(429, `You can send ${REPORT_LIMITS.perHour} reports an hour. Try again later.`, { 'Retry-After': '600' })
  }
  const gameId = gameOfPage(draft.page)
  const [profile, game] = await Promise.all([deps.profiles.getOrCreate(owner), gameId ? deps.games.getForMember(owner, gameId) : null])
  const gameSet = game ? gameSetOfGame(game) : undefined
  await deps.reports.add({ ...draft, playerId: profile.playerId, gameSet, gameSetVersion: gameSet && versionOf(gameSet) })
  return json(null, 204, cors)
}

export async function handle(req: Request, deps: Deps): Promise<Response> {
  const cors = corsHeaders(req.headers.get('Origin'), deps.allowedOrigins)
  try {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })

    const { pathname } = new URL(req.url)
    const parts = pathname.split('/').filter(Boolean)

    if (parts.length === 1 && parts[0] === 'health' && req.method === 'GET') {
      try {
        await deps.store.ping()
        return json({ ok: true, db: 'ok' }, 200, cors)
      } catch {
        return json({ ok: false, db: 'unreachable' }, 503, cors)
      }
    }

    const resource = parts[0]
    const maxParts = resource === 'built-ins' ? 2 : resource === 'profile' || resource === 'portraits' || resource === 'presence' || resource === 'players' || resource === 'reports' ? 1 : resource === 'games' || resource === 'friends' ? 4 : resource === 'characters' ? 3 : resource === 'adventures' ? 5 : 2
    // The longer adventure routes are /adventures/:id/portraits, /adventures/:id/portraits/:list/:entryId (VTTER-224),
    // /adventures/:id/images and /adventures/:id/images/:imageId (VTTER-223).
    const tableFace = resource === 'games' && parts[2] === 'characters' && parts[4] === 'portrait' && parts.length === 5
    const cast = resource === 'adventures' && parts[2] === 'portraits' && (parts.length === 3 || (parts.length === 5 && isCastList(parts[3])))
    const images = resource === 'adventures' && parts[2] === 'images' && (parts.length === 3 || parts.length === 4)
    // Three parts is only ever /games/:id/character (VTTER-77), /games/:id/presence, /games/:id/live (VTTER-87),
    // /characters/:id/portrait (VTTER-55) or /friends/:playerId/adventures (VTTER-73) or /friends/:playerId/sagas (VTTER-236) or /friends/:playerId/mythos (VTTER-239); gamesRoute and friendsRoute
    // reject any other segment.
    if (!['characters', 'profile', 'adventures', 'sagas', 'mythos', 'built-ins', 'maps', 'games', 'friends', 'portraits', 'presence', 'players', 'reports'].includes(resource) || (parts.length > maxParts && !tableFace)
      || (parts.length > 2 && resource === 'adventures' && !cast && !images)
      || (parts.length === 3 && !cast && !images && resource !== 'games' && resource !== 'friends' && !(resource === 'characters' && parts[2] === 'portrait'))) {
      throw new HttpError(404, 'Not found')
    }
    const owner = await ownerOf(req, deps.verifyToken)

    // `return await` so errors thrown inside a route are caught below and become 4xx/5xx responses.
    if (resource === 'portraits') return await portraitsRoute(req, owner, deps, cors)
    // /presence: a heartbeat from any page that is not a Game page (ADR 0012). Writes only the caller's own item.
    if (resource === 'presence') {
      if (req.method !== 'PUT') throw new HttpError(405, 'Method not allowed')
      await deps.presence.beat(owner, null, Date.now())
      return json(null, 204, cors)
    }
    if (resource === 'built-ins') return builtInsRoute(req, parts, cors)
    if (resource === 'profile') return await profileRoute(req, owner, deps, cors)
    if (resource === 'reports') return await reportsRoute(req, owner, deps, cors)
    if (resource === 'players') return await playersRoute(req, owner, deps, cors)
    if (resource === 'games') return await gamesRoute(req, parts, owner, deps, cors)
    if (resource === 'friends') return await friendsRoute(req, parts, owner, deps, cors)
    if (resource === 'sagas') return await sagasRoute(req, parts, owner, deps, cors)
    if (resource === 'mythos') return await mythosRoute(req, parts, owner, deps, cors)
    if (cast) return await castRoute(req, parts, owner, deps, cors)
    if (images) return await adventureImagesRoute(req, parts, owner, deps, cors)

    if (parts.length === 1) {
      if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed')
      if (resource === 'maps') {
        // Where each map is used reads every adventure's scenes, so only the page that shows it asks (VTTER-340).
        const [maps, uses] = await Promise.all([
          deps.maps.list(owner),
          new URL(req.url).searchParams.get('uses') === '1' ? deps.adventures.mapUses(owner) : null,
        ])
        return json({ maps: uses ? maps.map(m => ({ ...m, usedIn: uses.get(m.id) ?? [] })) : maps, limit: MAPS_PER_USER, builtIns: listBuiltInMaps() }, 200, cors)
      }
      return resource === 'characters'
        ? json({ characters: await deps.store.list(owner) }, 200, cors)
        : json({ adventures: await deps.adventures.list(owner) }, 200, cors)
    }

    const id = parts[1].toLowerCase()
    const label = resource === 'characters' ? 'Character' : resource === 'maps' ? 'Map' : 'Adventure'
    if (!UUID.test(id)) throw new HttpError(400, `${label} id must be a UUID`)

    if (resource === 'characters') {
      if (parts.length === 3) return await portraitRoute(req, id, owner, deps, cors)
      return await itemRoute(req, label, cors, {
        get: () => deps.store.get(owner, id),
        save: async body => {
          const sheet = parseSheet(body)
          // Who may set or clear the mark is decided in one place (VTTER-159): the owner can only clear it.
          const stored = sheet.leftPlay === undefined ? null : (await deps.store.get(owner, id))?.leftPlay ?? null
          return deps.store.save(owner, id, { ...sheet, leftPlay: leftPlayOnSave(stored, sheet.leftPlay) })
        },
        remove: async () => {
          const removed = await deps.store.delete(owner, id)
          if (removed) await deps.portraits.delete(owner, id) // the portrait goes with the character
          return removed
        },
      })
    }
    if (resource === 'maps') {
      // A scene names a map as its stage item, and a Game serves it through playerViewOfMap (GET /games/:id/stage/map).
      return await itemRoute(req, label, cors, {
        get: () => deps.maps.get(owner, id),
        save: async body => {
          const copyOf = copiedMapId(body)
          const had = await deps.maps.get(owner, id)
          if (copyOf !== null) {
            const builtIn = findBuiltInMap(copyOf)
            if (!builtIn) throw new ValidationError('That built-in map was not found')
            if (had) throw new HttpError(409, 'There is already a map with that id')
            // Through parseMap like any map, and the store holds it to the author's cap.
            return deps.maps.save(owner, id, parseMap(builtInMapDraft(builtIn)))
          }
          const draft = parseMap(body)
          // A map keeps the GameSet it was made for: its materials and properties mean nothing in another.
          if (had && had.gameSet !== draft.gameSet) throw new ValidationError("A map's game can't be changed")
          // Checked only when it changes, so a Mythos deleted since it was picked never stops a save, as for a Saga.
          if (draft.mythosId && draft.mythosId !== (had?.mythosId ?? null)) await checkMythos(draft.mythosId, draft.gameSet, 'map', owner, deps)
          return deps.maps.save(owner, id, draft)
        },
        remove: async () => {
          const usedBy = (await deps.adventures.mapUses(owner)).get(id) ?? []
          if (usedBy.length) throw new HttpError(409, `A scene's stage shows this map in ${usedBy.map(a => `"${a.title}"`).join(', ')}. Pick another stage item there first.`)
          return deps.maps.delete(owner, id)
        },
      }, MAX_MAP_BODY_BYTES)
    }
    return await itemRoute(req, label, cors, {
      get: () => deps.adventures.get(owner, id),
      save: async body => {
        // A tab or a file from before a built-in map was renamed may still name its old id (VTTER-225).
        const draft = withMapIds(parseAdventure(body))
        // An adventure keeps the GameSet it was written for: its checks and foes mean nothing in another (VTTER-248).
        const had = await deps.adventures.get(owner, id)
        if (had && gameSetOfAdventure(had) !== draft.gameSet) throw new ValidationError("An adventure's game can't be changed")
        await checkStageMaps(draft, owner, deps)
        checkStageImages(draft, had)
        const saved = await deps.adventures.save(owner, id, draft)
        const gone = had ? droppedCast(had, draft) : []
        if (gone.length) await dropImages(() => deps.portraits.castDelete(owner, id, gone))
        return saved
      },
      remove: async () => {
        const removed = await deps.adventures.delete(owner, id)
        if (removed) {
          await dropImages(() => deps.portraits.castClear(owner, id))
          await dropImages(() => deps.portraits.imageClear(owner, id))
        }
        return removed
      },
    })
  } catch (err) {
    if (err instanceof HttpError) return json({ error: err.message }, err.status, { ...cors, ...err.headers })
    if (err instanceof ValidationError) return json({ error: err.message }, 400, cors)
    if (err instanceof NameTaken) {
      return json({ error: `You already have a Game called "${err.message}". Pick another name.` }, 409, cors)
    }
    if (err instanceof MapLimitReached) {
      return json({ error: `You can have ${MAPS_PER_USER} maps. Delete one to make another.` }, 409, cors)
    }
    if (err instanceof DatabaseUnavailable) {
      return json({ error: 'Database temporarily unavailable. Try again shortly.' }, 503, { ...cors, 'Retry-After': '5' })
    }
    console.error('Unhandled error', err)
    return json({ error: 'Internal error' }, 500, cors)
  }
}
