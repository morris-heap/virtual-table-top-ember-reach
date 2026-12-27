// Calls to the Emberreach API with the signed-in user's access token (docs/adr/0004-auth-cognito.md).
// The API takes the owner from the verified token, so nothing here ever sends a user id.
import { migrateAdventure } from '../../../api/src/migrate.ts'
import { apiUrl, authConfig } from '../auth/config.ts'
import { currentUser, getAccessToken } from '../auth/session.ts'
import { ApiError, request } from './request.ts'
import type { ReportDraft } from '../engine/report.ts'
import type { MapDoc, MapList, StageDoc } from '../engine/mapModel.ts'
import type {
  Adventure, AdventureDraft, AdventureRef, AdventureSummary, TableStep, BuiltInAdventure, BuiltInSummary, ChatMessage, ChatPage, EndResult, FriendLists, Game, GameDraft, GameSummary, HomeGame, LiveChange, LiveView, LogEntry, LogPage,
  FriendMythos, FriendMythosShelf, FriendSaga, LooseEnds, Mythos, MythosDraft, MythosSummary, OwnMythosShelf, Person, Profile, PublicGamePage, Saga, SagaDraft, SagaShelf, SagaSummary, TablePortraits, TableSheet,
} from './types.ts'

export { ApiError }

export async function call<T>(method: string, path: string, body?: unknown, expectedAccount?: string): Promise<T> {
  if (!apiUrl || !authConfig) throw new ApiError('The server is not set up for this site.', 0)
  const config = authConfig
  return request<T>(`${apiUrl}${path}`, method, async force => {
    if (expectedAccount && currentUser()?.sub !== expectedAccount) return null
    const token = await getAccessToken(config, force)
    if (expectedAccount && currentUser()?.sub !== expectedAccount) return null
    return token
  }, body)
}

export const profileApi = {
  get: () => call<Profile>('GET', '/profile'),
  update: (patch: Partial<Pick<Profile, 'displayName' | 'gameMaster' | 'findable' | 'gameSet'>>) => call<Profile>('PUT', '/profile', patch),
}

export const playersApi = {
  /** Players who turned on "let people find me by name" and whose name matches yours in full (VTTER-108). A 429 means slow down. */
  find: async (name: string) =>
    (await call<{ players: Person[] }>('GET', `/players?name=${encodeURIComponent(name)}`)).players,
}

export const adventuresApi = {
  list: async () => (await call<{ adventures: AdventureSummary[] }>('GET', '/adventures')).adventures,
  // Foes renamed here too: the app can be deployed ahead of the API (migrate.ts, VTTER-200).
  get: async (id: string) => migrateAdventure(await call<Adventure>('GET', `/adventures/${id}`)),
  save: async (id: string, draft: AdventureDraft) => migrateAdventure(await call<Adventure>('PUT', `/adventures/${id}`, draft)),
  remove: (id: string) => call<void>('DELETE', `/adventures/${id}`),
}

/** Sagas (VTTER-236): your ordered series of adventures. A Saga comes back with each adventure's title and level. */
export const sagasApi = {
  /** All of them with their adventures, and your Mythoi, in one request (VTTER-319). */
  shelf: () => call<SagaShelf>('GET', '/sagas?shelf=1'),
  get: (id: string) => call<Saga>('GET', `/sagas/${id}`),
  save: (id: string, draft: SagaDraft) => call<Saga>('PUT', `/sagas/${id}`, draft),
  remove: (id: string) => call<void>('DELETE', `/sagas/${id}`),
}

/** Mythos (VTTER-239): the worlds or universes your Sagas take place in. Only your own come back with GM notes. */
export const mythosApi = {
  list: async () => (await call<{ mythos: MythosSummary[] }>('GET', '/mythos')).mythos,
  /** Each with its Sagas and how much it holds, for the Mythos page (VTTER-341). */
  shelf: async () => (await call<{ mythos: OwnMythosShelf[] }>('GET', '/mythos?shelf=1')).mythos,
  /** The same, and what no Mythos leads to, for Home (VTTER-320). */
  home: () => call<{ mythos: OwnMythosShelf[]; loose: LooseEnds }>('GET', '/mythos?shelf=1'),
  /** Every Mythos your friends shared, with only the Sagas they shared too (VTTER-341). */
  friendsShelf: async () => (await call<{ mythos: FriendMythosShelf[] }>('GET', '/mythos/friends')).mythos,
  get: (id: string) => call<Mythos>('GET', `/mythos/${id}`),
  save: (id: string, draft: MythosDraft) => call<Mythos>('PUT', `/mythos/${id}`, draft),
  remove: (id: string) => call<void>('DELETE', `/mythos/${id}`),
}

/**
 * The adventures that ship with the game (VTTER-237). They are not bundled into the app: a list or a summary carries
 * no scenes, and the full text comes only from `full`, behind the spoiler button.
 */
export const builtInsApi = {
  list: async () => (await call<{ adventures: BuiltInSummary[] }>('GET', '/built-ins')).adventures,
  get: (slug: string) => call<BuiltInSummary>('GET', `/built-ins/${encodeURIComponent(slug)}`),
  full: (slug: string) => call<BuiltInAdventure>('GET', `/built-ins/${encodeURIComponent(slug)}?spoilers=1`),
}

/** Say you have the app open on a page that is not a Game (VTTER-73). Writes only your own presence. */
export const presenceApi = {
  heartbeat: () => call<void>('PUT', '/presence'),
}

/** Say what went wrong (VTTER-336). Nobody can read one back here. A 429 means too many this hour. */
export const reportsApi = {
  send: (report: ReportDraft) => call<void>('POST', '/reports', report),
}

/** Maps (VTTER-74). PUT creates or replaces; a new map past the cap is a 409 with the message to show. */
export const mapsApi = {
  /** Your maps, and the built-in ones by name and size (VTTER-225). */
  list: () => call<MapList>('GET', '/maps'),
  /** The same, with the adventures each of your maps is used in (VTTER-340). */
  listWithUses: () => call<MapList>('GET', '/maps?uses=1'),
  get: (id: string) => call<MapDoc>('GET', `/maps/${id}`),
  save: (id: string, map: Omit<MapDoc, 'id' | 'updatedAt'>) => call<MapDoc>('PUT', `/maps/${id}`, map),
  /** Make a built-in map one of yours, under a new id. It counts toward your maps, so a full list is the same 409. */
  copyBuiltIn: (id: string, builtInId: string) => call<MapDoc>('PUT', `/maps/${id}`, { copyOf: builtInId }),
  remove: (id: string) => call<void>('DELETE', `/maps/${id}`),
}

export const friendsApi = {
  list: () => call<FriendLists>('GET', '/friends'),
  /** Ask a player to be friends, or accept their request. Both are the same call. */
  request: (playerId: string) => call<FriendLists>('PUT', `/friends/${encodeURIComponent(playerId)}`),
  /** Decline a request, cancel one you sent, or remove a friend. */
  remove: (playerId: string) => call<void>('DELETE', `/friends/${encodeURIComponent(playerId)}`),
  /** Adventures this friend shared with friends. A non-friend gets 404. */
  adventures: async (playerId: string) =>
    (await call<{ adventures: AdventureSummary[] }>('GET', `/friends/${encodeURIComponent(playerId)}/adventures`)).adventures,
  adventure: async (playerId: string, id: string) =>
    migrateAdventure(await call<Adventure>('GET', `/friends/${encodeURIComponent(playerId)}/adventures/${id}`)),
  /** Sagas this friend shared with friends (VTTER-236). A non-friend gets 404. */
  sagas: async (playerId: string) =>
    (await call<{ sagas: SagaSummary[] }>('GET', `/friends/${encodeURIComponent(playerId)}/sagas`)).sagas,
  saga: (playerId: string, id: string) => call<FriendSaga>('GET', `/friends/${encodeURIComponent(playerId)}/sagas/${id}`),
  /** Mythoi this friend shared with friends (VTTER-239), never with GM notes. A non-friend gets 404. */
  mythosList: async (playerId: string) =>
    (await call<{ mythos: MythosSummary[] }>('GET', `/friends/${encodeURIComponent(playerId)}/mythos`)).mythos,
  mythos: (playerId: string, id: string) => call<FriendMythos>('GET', `/friends/${encodeURIComponent(playerId)}/mythos/${id}`),
  /** Chat with a friend (VTTER-109). No cursor: the newest page. `before` pages back, `after` reads what is new. A non-friend gets 404. */
  messages: (playerId: string, cursor: { before?: string; after?: string } = {}) => {
    const q = cursor.before ? `?before=${encodeURIComponent(cursor.before)}` : cursor.after ? `?after=${encodeURIComponent(cursor.after)}` : ''
    return call<ChatPage>('GET', `/friends/${encodeURIComponent(playerId)}/messages${q}`)
  },
  send: (playerId: string, text: string) =>
    call<ChatMessage>('POST', `/friends/${encodeURIComponent(playerId)}/messages`, { text }),
  /** Say the thread has been seen, which clears its unread dot. */
  markRead: (playerId: string) =>
    call<void>('POST', `/friends/${encodeURIComponent(playerId)}/messages/read`),
}

/** The GM asks for what a player with no character here is sent (VTTER-233). The API builds it, so it is never a guess. */
const as = (player: boolean) => (player ? '?as=player' : '')

export const gamesApi = {
  list: async () => (await call<{ games: GameSummary[] }>('GET', '/games')).games,
  /** Each with where it stands now, for Home (VTTER-320). */
  listNow: async () => (await call<{ games: HomeGame[] }>('GET', '/games?now=1')).games,
  /**
   * One page of public Games to browse (VTTER-76). Signed in, like every call, but needs no
   * membership. Pass the previous page's `cursor` for the next one.
   */
  listPublic: (cursor?: string | null) =>
    call<PublicGamePage>('GET', `/games/public${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`),
  get: (id: string) => call<Game>('GET', `/games/${id}`),
  save: (id: string, draft: GameDraft) => call<Game>('PUT', `/games/${id}`, draft),
  remove: (id: string) => call<void>('DELETE', `/games/${id}`),
  /** The GM invites a player, or a player joins a public Game with their own player ID. */
  addMember: (id: string, playerId: string) => call<Game>('PUT', `/games/${id}/members/${encodeURIComponent(playerId)}`),
  /** The GM removes a player, or a player leaves with their own player ID. */
  removeMember: (id: string, playerId: string) => call<void>('DELETE', `/games/${id}/members/${encodeURIComponent(playerId)}`),
  /** Bring one of your own characters to a Game (VTTER-77). The API takes the player from the token. */
  setCharacter: (id: string, characterId: string) => call<Game>('PUT', `/games/${id}/character`, { characterId }),
  /** Withdraw your character from a Game. */
  clearCharacter: (id: string) => call<Game>('DELETE', `/games/${id}/character`),
  /** Say you have this Game open (VTTER-73). Returns the player IDs of everyone online at it now. */
  heartbeat: (id: string) => call<{ online: string[] }>('PUT', `/games/${id}/presence`),
  /** The Game's live state as you may see it (VTTER-87). */
  live: (id: string, asPlayer = false) => call<LiveView>('GET', `/games/${id}/live${as(asPlayer)}`),
  /** A direct change, sent from change number `rev`. A 409 means someone changed it first: read it again. */
  changeLive: (id: string, rev: number, change: LiveChange) => call<LiveView>('POST', `/games/${id}/live`, { rev, ...change }),
  /**
   * The GM ends the adventure (VTTER-229), sent from change number `rev`: each character's Wounds, Supply and leaving play are
   * written to its sheet, and the table starts fresh. 403 for anyone but the GM, 409 when stale.
   */
  endAdventure: (id: string, rev: number) => call<EndResult>('POST', `/games/${id}/live/end`, { rev }),
  /** GM only (VTTER-230): start the adventure, end or start a session, or choose the next adventure. Numbered like every change. */
  play: (id: string, step: TableStep, rev: number, adventure?: AdventureRef) =>
    call<LiveView>('POST', `/games/${id}/live/${step}`, { rev, ...(adventure && { adventure }) }),
  /** GM only: what comes next in each of your Sagas that has this Game's adventure. */
  upNext: (id: string) => call<{ sagas: { saga: string; adventure: AdventureRef; title: string }[] }>('GET', `/games/${id}/live/next`),
  /** The table log (VTTER-88): the newest page, or the page before an entry id. */
  log: (id: string, before?: string) => call<LogPage>('GET', `/games/${id}/log${before ? `?before=${encodeURIComponent(before)}` : ''}`),
  say: (id: string, text: string) => call<LogEntry>('POST', `/games/${id}/log`, { text }),
  /** The GM hides or shows a message. */
  setHidden: (id: string, entryId: string, hidden: boolean) =>
    call<LogEntry>('PUT', `/games/${id}/log`, { id: entryId, hidden }),
  /** The map on the stage (VTTER-222): the whole map for the GM, the player view for everyone else. 404 when none. */
  stageMap: (id: string, asPlayer = false) => call<StageDoc>('GET', `/games/${id}/stage/map${as(asPlayer)}`),
  /** A link to the image on the stage (VTTER-223). 404 when there is none you may see. */
  stageImage: (id: string, asPlayer = false) => call<{ url: string; expiresIn: number }>('GET', `/games/${id}/stage/image${as(asPlayer)}`),
  /** The portraits of the NPCs and foes you can see at the table now (VTTER-224). */
  portraits: (id: string, asPlayer = false) => call<TablePortraits>('GET', `/games/${id}/portraits${as(asPlayer)}`),
  /** The sheet of a character at this table, read-only (VTTER-233). What only its owner may read is left out and named. */
  characterSheet: (id: string, characterId: string) => call<TableSheet>('GET', `/games/${id}/characters/${characterId}`),
  /** The portrait of a character at this table, as a `data:` address, or null. */
  characterPortrait: async (id: string, characterId: string) =>
    (await call<{ image: string | null }>('GET', `/games/${id}/characters/${characterId}/portrait`)).image,
  /** A single-use ticket to open the Game's socket, and the socket's address. */
  liveTicket: (id: string) => call<{ ticket: string; url: string; expiresIn: number }>('POST', `/games/${id}/live/ticket`),
}
