// DynamoDB implementation of ChatStore (docs/adr/0010-friend-chat.md). Same table as everything else.
//   (chat#<lowId>#<highId>, msg#<ISO>#<hex>)   one message in a pair's thread: kind 'message'
//   (ratelimit#<sender>, min#<minute>)         messages a sender has sent this minute: kind 'ratelimit'
// Both items expire through the table's `ttl` attribute. The unread markers live on each player's own
// `friend#` item (ADR 0009), with the id of the thread's newest message, never its text: the text expires with the message.
// Only Query, BatchGetItem and UpdateItem are used, which the Lambda role already grants
// (infra/lib/api-stack.ts): UpdateItem also creates an item that doesn't exist, so no PutItem is needed.
import { QueryCommand, UpdateCommand, type DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb'
import { CHAT_LIMITS, newMessageId, type ChatMessageRecord } from './chat.ts'
import type { FriendEdge } from './friend.ts'
import { FRIEND_PREFIX } from './friend-store.ts'
import type { ChatStore } from './handler.ts'
import { batchGetConsistent, guard, isConditionFailure } from './store.ts'

export const MESSAGE_PREFIX = 'msg#'
const DAY_SECONDS = 24 * 60 * 60

/** One thread per pair, whichever of the two writes: the ids are sorted, so both sides share a partition. */
export function threadKey(a: string, b: string): string {
  return `chat#${[a, b].sort().join('#')}`
}

export const expiry = (now: Date, days: number) => Math.floor(now.getTime() / 1000) + days * DAY_SECONDS

/**
 * Count one message against the sender's cap for this minute, shared by friend chat and every Game's log. False once
 * the cap is reached: the condition refuses the increment.
 */
export async function countSend(db: DynamoDBDocumentClient, table: string, from: string, now: Date): Promise<boolean> {
  try {
    await guard(() => db.send(new UpdateCommand({
      TableName: table,
      Key: { ownerId: `ratelimit#${from}`, id: `min#${Math.floor(now.getTime() / 60000)}` },
      UpdateExpression: 'SET #kind = :k, #ttl = :ttl ADD #n :one',
      ConditionExpression: 'attribute_not_exists(#n) OR #n < :max',
      ExpressionAttributeNames: { '#kind': 'kind', '#ttl': 'ttl', '#n': 'count' },
      ExpressionAttributeValues: { ':k': 'ratelimit', ':ttl': expiry(now, 1), ':one': 1, ':max': CHAT_LIMITS.maxPerMinute },
    })))
    return true
  } catch (err) {
    if (isConditionFailure(err)) return false
    throw err
  }
}

export class DynamoChatStore implements ChatStore {
  constructor(private db: DynamoDBDocumentClient, private table: string, private clock: () => Date = () => new Date()) {}

  async list(a: string, b: string, query: { before?: string; after?: string }) {
    const size = CHAT_LIMITS.pageSize
    const forward = query.after !== undefined
    const res = await guard(() => this.db.send(new QueryCommand({
      TableName: this.table,
      KeyConditionExpression: forward ? 'ownerId = :o AND #id > :c'
        : query.before !== undefined ? 'ownerId = :o AND #id < :c' : 'ownerId = :o AND begins_with(#id, :c)',
      ExpressionAttributeNames: { '#id': 'id', '#from': 'from', '#text': 'text' },
      ExpressionAttributeValues: {
        ':o': threadKey(a, b),
        ':c': forward ? MESSAGE_PREFIX + query.after : query.before !== undefined ? MESSAGE_PREFIX + query.before : MESSAGE_PREFIX,
      },
      ProjectionExpression: '#id, #from, #text, createdAt',
      // Forward (polling) reads the oldest unseen first. Otherwise newest first, flipped below.
      ScanIndexForward: forward,
      Limit: size + 1,
      // A poll right after a send must see it.
      ConsistentRead: true,
    })))
    const items = res.Items ?? []
    const hasMore = items.length > size
    const page = items.slice(0, size).map(toRecord)
    return { messages: forward ? page : page.reverse(), hasMore }
  }

  async send(from: string, to: string, text: string): Promise<ChatMessageRecord | null> {
    const now = this.clock()
    const at = now.toISOString()

    if (!(await countSend(this.db, this.table, from, now))) return null

    const record: ChatMessageRecord = { id: newMessageId(now), from, text, createdAt: at }
    await guard(() => this.db.send(new UpdateCommand({
      TableName: this.table,
      Key: { ownerId: threadKey(from, to), id: MESSAGE_PREFIX + record.id },
      UpdateExpression: 'SET #kind = :k, #from = :f, #text = :t, #at = :at, #ttl = :ttl',
      ExpressionAttributeNames: { '#kind': 'kind', '#from': 'from', '#text': 'text', '#at': 'createdAt', '#ttl': 'ttl' },
      ExpressionAttributeValues: { ':k': 'message', ':f': from, ':t': text, ':at': at, ':ttl': expiry(now, CHAT_LIMITS.ttlDays) },
    })))

    // Unread markers: the receiver has something new, and the sender has by definition seen everything.
    await this.mark(to, from, { lastMessageAt: at, lastMessageId: record.id }, true)
    await this.mark(from, to, { lastReadAt: at, lastMessageId: record.id, unreadCount: 0 })
    return record
  }

  async markRead(userId: string, otherId: string) {
    await this.mark(userId, otherId, { lastReadAt: this.clock().toISOString(), unreadCount: 0 })
  }

  async latest(userId: string, friends: FriendEdge[]): Promise<Record<string, ChatMessageRecord>> {
    const ids = await Promise.all(friends.map(async f => ({ friend: f.userId, id: f.lastMessageId ?? await this.findLatest(userId, f.userId) })))
    const known = ids.filter(k => k.id !== '')
    const items = await batchGetConsistent(
      this.db, this.table, known.map(k => ({ ownerId: threadKey(userId, k.friend), id: MESSAGE_PREFIX + k.id })),
      { expression: '#o, #id, #from, #text, createdAt', names: { '#o': 'ownerId', '#id': 'id', '#from': 'from', '#text': 'text' } },
    )
    const byThread = new Map(items.map(it => [it.ownerId as string, toRecord(it)]))
    const out: Record<string, ChatMessageRecord> = {}
    for (const { friend } of known) {
      const message = byThread.get(threadKey(userId, friend))
      if (message) out[friend] = message
    }
    return out
  }

  /**
   * The newest message of a thread whose marker isn't there: one from before VTTER-342, or a friendship made again. Looked
   * up once and kept on the caller's side, unless a message arrived meanwhile and set it.
   */
  private async findLatest(userId: string, otherId: string): Promise<string> {
    const res = await guard(() => this.db.send(new QueryCommand({
      TableName: this.table,
      KeyConditionExpression: 'ownerId = :o AND begins_with(#id, :p)',
      ExpressionAttributeNames: { '#id': 'id' },
      ExpressionAttributeValues: { ':o': threadKey(userId, otherId), ':p': MESSAGE_PREFIX },
      ProjectionExpression: '#id',
      ScanIndexForward: false,
      Limit: 1,
      ConsistentRead: true,
    })))
    const id = ((res.Items?.[0]?.id as string | undefined) ?? MESSAGE_PREFIX).slice(MESSAGE_PREFIX.length)
    await this.update(userId, otherId, 'SET lastMessageId = :m', { ':m': id }, 'attribute_exists(#id) AND attribute_not_exists(lastMessageId)')
    return id
  }

  /** Set markers on `owner`'s side of the friendship, counting one more unread message with `arrived`. */
  private async mark(owner: string, other: string, set: Partial<Pick<FriendEdge, 'lastMessageAt' | 'lastReadAt' | 'lastMessageId' | 'unreadCount'>>, arrived = false) {
    const fields = Object.entries(set)
    await this.update(
      owner, other,
      `SET ${fields.map(([f]) => `${f} = :${f}`).join(', ')}${arrived ? ' ADD unreadCount :one' : ''}`,
      { ...Object.fromEntries(fields.map(([f, v]) => [`:${f}`, v])), ...(arrived ? { ':one': 1 } : {}) },
      'attribute_exists(#id)',
    )
  }

  /** Change `owner`'s side of the friendship. The condition keeps it from recreating a side that was removed. */
  private async update(owner: string, other: string, change: string, values: Record<string, unknown>, condition: string) {
    try {
      await guard(() => this.db.send(new UpdateCommand({
        TableName: this.table,
        Key: { ownerId: owner, id: FRIEND_PREFIX + other },
        UpdateExpression: change,
        ConditionExpression: condition,
        ExpressionAttributeNames: { '#id': 'id' },
        ExpressionAttributeValues: values,
      })))
    } catch (err) {
      if (!isConditionFailure(err)) throw err
    }
  }
}

function toRecord(item: Record<string, unknown>): ChatMessageRecord {
  return {
    id: (item.id as string).slice(MESSAGE_PREFIX.length),
    from: item.from as string,
    text: item.text as string,
    createdAt: item.createdAt as string,
  }
}
