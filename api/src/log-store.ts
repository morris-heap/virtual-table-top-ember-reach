// DynamoDB implementation of LogStore (VTTER-88, docs/adr/0010-friend-chat.md). Same table as everything else:
//   (table#<gmId>#<gameId>, log#<ISO>#<hex>)   one entry in a Game's log: kind 'log'
// The partition names the GM as well as the Game, so someone who later makes a Game with a deleted Game's id can't read
// its log. Entries expire through the table's `ttl`, like friend chat. Only Query and UpdateItem, which the role has.
import { QueryCommand, UpdateCommand, type DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb'
import { countSend, expiry } from './chat-store.ts'
import { CHAT_LIMITS, newMessageId } from './chat.ts'
import type { LogStore } from './handler.ts'
import { guard, isConditionFailure } from './store.ts'
import type { LogEntryType, LogRecord, RollCard } from './table-log.ts'

export const LOG_PREFIX = 'log#'

export const logKey = (gmId: string, gameId: string) => `table#${gmId}#${gameId}`

export class DynamoLogStore implements LogStore {
  constructor(private db: DynamoDBDocumentClient, private table: string, private clock: () => Date = () => new Date()) {}

  /** The newest page, or the page before `before`, oldest first. */
  async list(gmId: string, gameId: string, before?: string) {
    const size = CHAT_LIMITS.pageSize
    const res = await guard(() => this.db.send(new QueryCommand({
      TableName: this.table,
      KeyConditionExpression: before === undefined ? 'ownerId = :o AND begins_with(#id, :c)' : 'ownerId = :o AND #id < :c',
      ExpressionAttributeNames: { '#id': 'id' },
      ExpressionAttributeValues: { ':o': logKey(gmId, gameId), ':c': before === undefined ? LOG_PREFIX : LOG_PREFIX + before },
      ScanIndexForward: false,
      Limit: size + 1,
      ConsistentRead: true,
    })))
    const items = res.Items ?? []
    return { entries: items.slice(0, size).map(toRecord).reverse(), hasMore: items.length > size }
  }

  /** A member's message, or null when the sender is over the per-minute cap, which friend chat shares. */
  async send(gmId: string, gameId: string, from: string, author: string, text: string): Promise<LogRecord | null> {
    if (!(await countSend(this.db, this.table, from, this.clock()))) return null
    return this.add(gmId, gameId, 'message', from, author, text)
  }

  /** Write an entry. Events are added here by the handler, after the change they report has been saved. */
  async add(gmId: string, gameId: string, type: LogEntryType, from: string, author: string, text: string, gmOnly = false, roll?: RollCard): Promise<LogRecord> {
    const now = this.clock()
    const record: LogRecord = { id: newMessageId(now), type, from, author, text, createdAt: now.toISOString(), hidden: false, ...(gmOnly ? { gmOnly: true as const } : {}), ...(roll ? { roll } : {}) }
    await guard(() => this.db.send(new UpdateCommand({
      TableName: this.table,
      Key: { ownerId: logKey(gmId, gameId), id: LOG_PREFIX + record.id },
      UpdateExpression: 'SET #kind = :k, #entry = :e, #from = :f, #author = :a, #text = :t, #at = :at, #ttl = :ttl' + (gmOnly ? ', #gmOnly = :g' : '') + (roll ? ', #roll = :r' : ''),
      ExpressionAttributeNames: {
        '#kind': 'kind', '#entry': 'entry', '#from': 'from', '#author': 'author', '#text': 'text', '#at': 'createdAt', '#ttl': 'ttl',
        ...(gmOnly ? { '#gmOnly': 'gmOnly' } : {}),
        ...(roll ? { '#roll': 'roll' } : {}),
      },
      ExpressionAttributeValues: {
        ':k': 'log', ':e': type, ':f': from, ':a': author, ':t': text, ':at': record.createdAt, ':ttl': expiry(now, CHAT_LIMITS.ttlDays),
        ...(gmOnly ? { ':g': true } : {}),
        ...(roll ? { ':r': roll } : {}),
      },
    })))
    return record
  }

  /** Hide or show a message. Null when there is no such message: events can't be hidden, and nothing is created. */
  async setHidden(gmId: string, gameId: string, id: string, hidden: boolean): Promise<LogRecord | null> {
    try {
      const res = await guard(() => this.db.send(new UpdateCommand({
        TableName: this.table,
        Key: { ownerId: logKey(gmId, gameId), id: LOG_PREFIX + id },
        UpdateExpression: 'SET #hidden = :h',
        ConditionExpression: '#entry = :m',
        ExpressionAttributeNames: { '#hidden': 'hidden', '#entry': 'entry' },
        ExpressionAttributeValues: { ':h': hidden, ':m': 'message' },
        ReturnValues: 'ALL_NEW',
      })))
      return res.Attributes ? toRecord(res.Attributes) : null
    } catch (err) {
      if (isConditionFailure(err)) return null
      throw err
    }
  }
}

function toRecord(item: Record<string, unknown>): LogRecord {
  return {
    id: (item.id as string).slice(LOG_PREFIX.length),
    type: item.entry === 'event' || item.entry === 'roll' ? item.entry : 'message',
    from: item.from as string,
    author: String(item.author ?? ''),
    text: item.text as string,
    createdAt: item.createdAt as string,
    hidden: item.hidden === true,
    ...(item.gmOnly === true ? { gmOnly: true as const } : {}),
    ...(item.roll ? { roll: item.roll as RollCard } : {}),
  }
}
