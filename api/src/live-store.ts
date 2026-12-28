// DynamoDB storage for the live shared table (VTTER-87, docs/adr/0017-live-shared-table.md). Same table as everything else:
//   (gmId,           live#<gameId>)   the Game's live state: kind 'live', `rev`, `runId` (VTTER-229), `play` (VTTER-230), `throws` (VTTER-266), `story` (VTTER-232), `undo` (VTTER-337), `autoRoll` (VTTER-347), `autoDraw` and `ended` (VTTER-360), `dread`, `stage` (sceneId, mapId: VTTER-222; slides: VTTER-223), `places` (tokens by map id: VTTER-112), `doors` (by map id: VTTER-209), `walls` (by map id: VTTER-372),
//                                     `heroes` (a map by character id; the stored name stays, VTTER-253),
//                                     `lastChange`, `updatedAt`. In the GM's partition, beside the Game (decision 2026-12-06).
//   ('_ticket',      <32 hex>)        a single-use ticket to open the socket: kind 'ticket', `memberId`, `gameId`,
//                                     `expiresAt` (epoch ms) and `ttl`. Taken by a conditional delete, so it works once.
//   ('conn#<gameId>', <connectionId>) an open socket on that Game's page: kind 'connection', `memberId`, `ttl`.
//   ('_conn',        <connectionId>)  which Game a socket is on, for $disconnect, which only knows the connection id:
//                                     kind 'connection-lookup', `gameId`, `ttl`.
// Get, Query, Update and Delete are used; the Lambda roles grant exactly those (infra/lib/api-stack.ts).
// Member ids here are Cognito ids: storage only, they never leave the API or go over a socket.
import { builtInMapId } from './built-in-map.ts'
import { randomBytes } from 'node:crypto'
import { DeleteCommand, GetCommand, QueryCommand, UpdateCommand, type DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb'
import type { LiveStore } from './handler.ts'
import { LIVE, type LiveGlimpse, type LiveState } from './live.ts'
import { playOf } from './play.ts'
import { batchGetConsistent, guard, isConditionFailure } from './store.ts'
import { emptyPot } from './tokens.ts'

export const LIVE_PREFIX = 'live#'
export const TICKET_OWNER = '_ticket'
export const CONNECTION_PREFIX = 'conn#'
export const CONNECTION_LOOKUP_OWNER = '_conn'

const ttlFrom = (nowMs: number, seconds: number) => Math.floor(nowMs / 1000) + seconds

/** The live item's own attributes, apart from the table's values. */
const ITEM_FIELDS = ['ownerId', 'id', 'kind', 'rev', 'runId', 'stage', 'pot', 'places', 'doors', 'walls', 'heroes', 'lastChange', 'updatedAt', 'table', 'fight', 'throws', 'checks', 'autoRoll', 'autoDraw', 'ended', 'play', 'story', 'undo']

/** A stored item's stage. One written before VTTER-222 has none: nothing is on it. */
const stageOf = (it: Record<string, any>): LiveState['stage'] => ({ // eslint-disable-line @typescript-eslint/no-explicit-any
  sceneId: (it.stage?.sceneId ?? null) as string | null,
  // A built-in map renamed since is under its id of today (VTTER-225), and so are its tokens.
  mapId: it.stage?.mapId ? builtInMapId(String(it.stage.mapId)) : null,
  rev: Number(it.stage?.rev ?? 0),
  ...(it.stage?.npcs?.length ? { npcs: it.stage.npcs as string[] } : {}),
  ...(it.stage?.met?.length ? { met: it.stage.met as string[] } : {}),
  ...(it.stage?.found ? { found: Number(it.stage.found) } : {}),
  ...(it.stage?.slides ? { slides: it.stage.slides as LiveState['stage']['slides'] } : {}),
})

export class DynamoLiveStore implements LiveStore {
  constructor(private db: DynamoDBDocumentClient, private table: string) {}

  async get(gmId: string, gameId: string): Promise<LiveState | null> {
    const res = await guard(() => this.db.send(new GetCommand({
      TableName: this.table, Key: { ownerId: gmId, id: LIVE_PREFIX + gameId }, ConsistentRead: true,
    })))
    const it = res.Item
    if (!it) return null
    return {
      rev: Number(it.rev),
      runId: String(it.runId ?? ''),
      // An item written before the table's values were grouped keeps them at its top level; `normalizeTable` picks the
      // GameSet's own out of whatever else is there.
      table: (it.table ?? Object.fromEntries(Object.entries(it).filter(([k]) => !ITEM_FIELDS.includes(k)))) as LiveState['table'],
      stage: stageOf(it),
      ...(it.pot ? { pot: { lost: (it.pot.lost ?? {}) as NonNullable<LiveState['pot']>['lost'], apart: Number(it.pot.apart ?? 0), ...(Array.isArray(it.pot.used) ? { used: it.pot.used as NonNullable<LiveState['pot']>['used'] } : {}) } } : {}),
      ...(it.places ? { places: Object.fromEntries(Object.entries(it.places as NonNullable<LiveState['places']>).map(([id, p]) => [builtInMapId(id), p])) } : {}),
      ...(it.doors ? { doors: Object.fromEntries(Object.entries(it.doors as NonNullable<LiveState['doors']>).map(([id, d]) => [builtInMapId(id), d])) } : {}),
      ...(it.walls ? { walls: Object.fromEntries(Object.entries(it.walls as NonNullable<LiveState['walls']>).map(([id, w]) => [builtInMapId(id), w])) } : {}),
      characters: (it.heroes ?? {}) as LiveState['characters'],
      // The fight under way (VTTER-36), stored as the engine keeps it.
      ...(it.fight ? { fight: it.fight as NonNullable<LiveState['fight']> } : {}),
      // The newest throws of dice (VTTER-266) and the checks called for (VTTER-228).
      ...(it.throws?.length ? { throws: it.throws as NonNullable<LiveState['throws']> } : {}),
      ...(it.checks?.length ? { checks: it.checks as NonNullable<LiveState['checks']> } : {}),
      // Whose dice roll by themselves (VTTER-347).
      ...(it.autoRoll?.length ? { autoRoll: it.autoRoll as string[] } : {}),
      // Whose hands are drawn for them, and how the last fight ended (VTTER-360).
      ...(it.autoDraw?.length ? { autoDraw: it.autoDraw as string[] } : {}),
      ...(it.ended ? { ended: it.ended as NonNullable<LiveState['ended']> } : {}),
      ...(it.play ? { play: it.play as NonNullable<LiveState['play']> } : {}),
      // Attitudes, allies, counters and the rest on offer (VTTER-232).
      ...(it.story && Object.keys(it.story).length ? { story: it.story as NonNullable<LiveState['story']> } : {}),
      // How to take back the last actions of a fight (VTTER-337).
      ...(it.undo?.length ? { undo: it.undo as NonNullable<LiveState['undo']> } : {}),
      lastChange: (it.lastChange ?? null) as LiveState['lastChange'],
      updatedAt: String(it.updatedAt ?? ''),
    }
  }

  /** How far each of these Games is and what is on its stage (VTTER-320), in one BatchGetItem. One never opened is absent. */
  async glimpses(games: { gmId: string; gameId: string }[]): Promise<Record<string, LiveGlimpse>> {
    const items = await batchGetConsistent(
      this.db, this.table, games.map(g => ({ ownerId: g.gmId, id: LIVE_PREFIX + g.gameId })),
      { expression: '#id, #play, #stage, #heroes', names: { '#id': 'id', '#play': 'play', '#stage': 'stage', '#heroes': 'heroes' } },
    )
    return Object.fromEntries(items.map(it => [String(it.id).slice(LIVE_PREFIX.length), {
      ...(it.play ? { play: it.play as NonNullable<LiveState['play']> } : {}),
      characters: (it.heroes ?? {}) as LiveState['characters'],
      stage: stageOf(it),
    }]))
  }

  /**
   * Write the whole state as change `state.rev`, only if the stored one is still `state.rev - 1` (or absent, for the
   * first change). False when someone else changed it first: nothing is written, and the caller answers 409.
   */
  async save(gmId: string, gameId: string, state: LiveState): Promise<boolean> {
    const first = state.rev === 1
    try {
      await guard(() => this.db.send(new UpdateCommand({
        TableName: this.table,
        Key: { ownerId: gmId, id: LIVE_PREFIX + gameId },
        // A fight is written whole with the rest, or removed once it ends (VTTER-36).
        UpdateExpression: 'SET #kind = :k, #rev = :rev, #run = :run, #table = :table, #stage = :stage, #pot = :pot, #places = :places, #doors = :doors, #walls = :walls, #heroes = :heroes, #last = :last, #upd = :upd, #throws = :throws, #checks = :checks, #auto = :auto, #draw = :draw, #ended = :ended, #play = :play, #story = :story, #undo = :undo'
          + (state.fight ? ', #fight = :fight' : ' REMOVE #fight'),
        ConditionExpression: first ? 'attribute_not_exists(#id)' : '#rev = :prev',
        ExpressionAttributeNames: {
          '#kind': 'kind', '#rev': 'rev', '#run': 'runId', '#table': 'table', '#stage': 'stage', '#pot': 'pot', '#places': 'places', '#doors': 'doors', '#walls': 'walls', '#heroes': 'heroes', '#last': 'lastChange', '#upd': 'updatedAt', '#fight': 'fight', '#throws': 'throws', '#checks': 'checks', '#auto': 'autoRoll', '#draw': 'autoDraw', '#ended': 'ended', '#play': 'play', '#story': 'story', '#undo': 'undo',
          ...(first ? { '#id': 'id' } : {}),
        },
        ExpressionAttributeValues: {
          ':k': 'live', ':rev': state.rev, ':run': state.runId, ':table': state.table, ':stage': { sceneId: state.stage.sceneId, mapId: state.stage.mapId, rev: state.stage.rev, ...(state.stage.npcs?.length ? { npcs: state.stage.npcs } : {}), ...(state.stage.met?.length ? { met: state.stage.met } : {}), ...(state.stage.slides ? { slides: state.stage.slides } : {}), ...(state.stage.found ? { found: state.stage.found } : {}) }, ':pot': state.pot ?? emptyPot(), ':places': state.places ?? {}, ':doors': state.doors ?? {}, ':walls': state.walls ?? {}, ':heroes': state.characters,
          ':last': state.lastChange, ':upd': state.updatedAt, ':throws': state.throws ?? [], ':checks': state.checks ?? [], ':auto': state.autoRoll ?? [], ':draw': state.autoDraw ?? [], ':ended': state.ended ?? null, ':play': playOf(state), ':story': state.story ?? {}, ':undo': state.undo ?? [], ...(state.fight ? { ':fight': state.fight } : {}), ...(first ? {} : { ':prev': state.rev - 1 }),
        },
      })))
      return true
    } catch (err) {
      if (isConditionFailure(err)) return false
      throw err
    }
  }

  async issueTicket(memberId: string, gameId: string, nowMs: number): Promise<string> {
    const ticket = randomBytes(16).toString('hex')
    await guard(() => this.db.send(new UpdateCommand({
      TableName: this.table,
      Key: { ownerId: TICKET_OWNER, id: ticket },
      UpdateExpression: 'SET #kind = :k, #m = :m, #g = :g, #exp = :exp, #ttl = :ttl',
      ExpressionAttributeNames: { '#kind': 'kind', '#m': 'memberId', '#g': 'gameId', '#exp': 'expiresAt', '#ttl': 'ttl' },
      ExpressionAttributeValues: {
        ':k': 'ticket', ':m': memberId, ':g': gameId,
        ':exp': nowMs + LIVE.ticketSeconds * 1000, ':ttl': ttlFrom(nowMs, LIVE.ticketSeconds + 60),
      },
    })))
    return ticket
  }
}

/** An open socket on a Game page. `memberId` is a Cognito id and never leaves the API. */
export interface Connection { connectionId: string; memberId: string }

/** The sockets: written by the WebSocket function, read by the REST function to nudge a table. */
export class DynamoConnectionStore {
  constructor(private db: DynamoDBDocumentClient, private table: string) {}

  /** Use a ticket up: its member and Game, or null if it is unknown, used or expired. Works once. */
  async takeTicket(ticket: string, nowMs: number): Promise<{ memberId: string; gameId: string } | null> {
    if (!/^[0-9a-f]{32}$/.test(ticket)) return null
    try {
      const res = await guard(() => this.db.send(new DeleteCommand({
        TableName: this.table,
        Key: { ownerId: TICKET_OWNER, id: ticket },
        ConditionExpression: 'attribute_exists(#id) AND #exp > :now',
        ExpressionAttributeNames: { '#id': 'id', '#exp': 'expiresAt' },
        ExpressionAttributeValues: { ':now': nowMs },
        ReturnValues: 'ALL_OLD',
      })))
      const it = res.Attributes
      return it ? { memberId: String(it.memberId), gameId: String(it.gameId) } : null
    } catch (err) {
      if (isConditionFailure(err)) return null
      throw err
    }
  }

  async connect(connectionId: string, gameId: string, memberId: string, nowMs: number) {
    const ttl = ttlFrom(nowMs, LIVE.connectionTtlSeconds)
    await guard(() => this.db.send(new UpdateCommand({
      TableName: this.table,
      Key: { ownerId: CONNECTION_LOOKUP_OWNER, id: connectionId },
      UpdateExpression: 'SET #kind = :k, #g = :g, #ttl = :ttl',
      ExpressionAttributeNames: { '#kind': 'kind', '#g': 'gameId', '#ttl': 'ttl' },
      ExpressionAttributeValues: { ':k': 'connection-lookup', ':g': gameId, ':ttl': ttl },
    })))
    await guard(() => this.db.send(new UpdateCommand({
      TableName: this.table,
      Key: { ownerId: CONNECTION_PREFIX + gameId, id: connectionId },
      UpdateExpression: 'SET #kind = :k, #m = :m, #ttl = :ttl',
      ExpressionAttributeNames: { '#kind': 'kind', '#m': 'memberId', '#ttl': 'ttl' },
      ExpressionAttributeValues: { ':k': 'connection', ':m': memberId, ':ttl': ttl },
    })))
  }

  /** The socket closed. Its Game comes from the lookup, because $disconnect only carries the connection id. */
  async disconnect(connectionId: string) {
    const res = await guard(() => this.db.send(new GetCommand({
      TableName: this.table, Key: { ownerId: CONNECTION_LOOKUP_OWNER, id: connectionId }, ConsistentRead: true,
    })))
    const gameId = res.Item?.gameId as string | undefined
    if (gameId) await this.drop(gameId, connectionId)
    else await guard(() => this.db.send(new DeleteCommand({ TableName: this.table, Key: { ownerId: CONNECTION_LOOKUP_OWNER, id: connectionId } })))
  }

  async drop(gameId: string, connectionId: string) {
    await guard(() => this.db.send(new DeleteCommand({ TableName: this.table, Key: { ownerId: CONNECTION_PREFIX + gameId, id: connectionId } })))
    await guard(() => this.db.send(new DeleteCommand({ TableName: this.table, Key: { ownerId: CONNECTION_LOOKUP_OWNER, id: connectionId } })))
  }

  /** Every open socket on a Game's page: one Query on the Game's own partition, no filter. */
  async list(gameId: string): Promise<Connection[]> {
    const out: Connection[] = []
    let start: Record<string, unknown> | undefined
    do {
      const page = await guard(() => this.db.send(new QueryCommand({
        TableName: this.table,
        KeyConditionExpression: 'ownerId = :o',
        ExpressionAttributeValues: { ':o': CONNECTION_PREFIX + gameId },
        ExpressionAttributeNames: { '#id': 'id', '#m': 'memberId' },
        ProjectionExpression: '#id, #m',
        ExclusiveStartKey: start,
      })))
      for (const it of page.Items ?? []) out.push({ connectionId: String(it.id), memberId: String(it.memberId) })
      start = page.LastEvaluatedKey
    } while (start)
    return out
  }
}
