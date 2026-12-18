// DynamoDB storage for Mythoi (VTTER-239, docs/adr/0019-mythos.md): one item per Mythos under its author, key
// `ownerId` + `mythos#<uuid>`, `kind: "mythos"`, the entries as a native list. No gsi1 entry: a Mythos is never listed
// across partitions. Get, BatchGet, Query, Update and Delete are used, which the Lambda role already grants.
import { DeleteCommand, GetCommand, QueryCommand, UpdateCommand, type DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb'
import type { MythosStore } from './handler.ts'
import { mythosSummary, type MythosDraft, type MythosRecord, type MythosRef, type MythosSummary } from './mythos.ts'
import { batchGetConsistent, guard, setExpression } from './store.ts'

export const MYTHOS_PREFIX = 'mythos#'
/** The list never reads the entries' text: only how many there are. */
const SUMMARY_FIELDS = ['id', 'title', 'summary', 'gameSet', 'visibility', 'entries', 'updatedAt'] as const
const REF_FIELDS = ['id', 'title', 'gameSet', 'visibility'] as const

const projection = (fields: readonly string[]) => ({
  expression: fields.map(f => `#${f}`).join(', '),
  names: Object.fromEntries(fields.map(f => [`#${f}`, f])),
})

export class DynamoMythosStore implements MythosStore {
  constructor(private db: DynamoDBDocumentClient, private table: string) {}

  async list(ownerId: string): Promise<MythosSummary[]> {
    const p = projection(SUMMARY_FIELDS)
    const items: MythosSummary[] = []
    let start: Record<string, unknown> | undefined
    do {
      const page = await guard(() => this.db.send(new QueryCommand({
        TableName: this.table,
        KeyConditionExpression: 'ownerId = :o AND begins_with(id, :p)',
        ExpressionAttributeValues: { ':o': ownerId, ':p': MYTHOS_PREFIX },
        ProjectionExpression: p.expression,
        ExpressionAttributeNames: p.names,
        ExclusiveStartKey: start,
      })))
      for (const it of (page.Items ?? []) as MythosRecord[]) {
        items.push(mythosSummary({ ...it, summary: it.summary ?? '', id: it.id.slice(MYTHOS_PREFIX.length) }))
      }
      start = page.LastEvaluatedKey
    } while (start)
    return items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }

  async get(ownerId: string, id: string): Promise<MythosRecord | null> {
    const res = await guard(() => this.db.send(new GetCommand({
      TableName: this.table, Key: { ownerId, id: MYTHOS_PREFIX + id }, ConsistentRead: true,
    })))
    return res.Item ? toMythos(res.Item as MythosRecord) : null
  }

  async save(ownerId: string, id: string, draft: MythosDraft): Promise<MythosRecord> {
    const now = new Date().toISOString()
    const { names, values, sets } = setExpression({ ...draft, kind: 'mythos', updatedAt: now })
    names['#createdAt'] = 'createdAt'
    values[':now'] = now
    sets.push('#createdAt = if_not_exists(#createdAt, :now)')
    const res = await guard(() => this.db.send(new UpdateCommand({
      TableName: this.table,
      Key: { ownerId, id: MYTHOS_PREFIX + id },
      UpdateExpression: `SET ${sets.join(', ')}`,
      ExpressionAttributeNames: names,
      ExpressionAttributeValues: values,
      ReturnValues: 'ALL_NEW',
    })))
    return toMythos(res.Attributes as MythosRecord)
  }

  async delete(ownerId: string, id: string): Promise<boolean> {
    const res = await guard(() => this.db.send(new DeleteCommand({
      TableName: this.table, Key: { ownerId, id: MYTHOS_PREFIX + id }, ReturnValues: 'ALL_OLD',
    })))
    return res.Attributes !== undefined
  }

  /** The author's Mythoi with these ids, in one BatchGetItem, without their entries. A deleted one is simply absent. */
  async refs(ownerId: string, ids: string[]): Promise<Map<string, MythosRef>> {
    const out = new Map<string, MythosRef>()
    const unique = [...new Set(ids)]
    if (unique.length === 0) return out
    const items = await batchGetConsistent(this.db, this.table, unique.map(id => ({ ownerId, id: MYTHOS_PREFIX + id })), projection(REF_FIELDS))
    for (const it of items as unknown as MythosRef[]) {
      const id = it.id.slice(MYTHOS_PREFIX.length)
      // Field by field: the projection never asks for ownerId, and this keeps it that way if it widens.
      out.set(id, { id, title: it.title, gameSet: it.gameSet, visibility: it.visibility })
    }
    return out
  }
}

/** Strip the storage prefix and `kind`. The record keeps `ownerId` for the handler; it never leaves the API. */
function toMythos(item: MythosRecord & { kind?: string }): MythosRecord {
  return {
    id: item.id.slice(MYTHOS_PREFIX.length), ownerId: item.ownerId, title: item.title, summary: item.summary ?? '',
    gameSet: item.gameSet, visibility: item.visibility,
    entries: (item.entries ?? []).map(e => ({ id: e.id, type: e.type, name: e.name, text: e.text ?? '', gmNotes: e.gmNotes ?? '' })),
    createdAt: item.createdAt, updatedAt: item.updatedAt,
  }
}
