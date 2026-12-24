// DynamoDB storage for Sagas (VTTER-236, docs/adr/0018-sagas.md): one item per Saga under its author, key `ownerId` +
// `saga#<uuid>`, `kind: "saga"`, the adventure references as a native list. No gsi1 entry: a Saga is never listed
// across partitions. Get, BatchGet, Query, Update and Delete are used, which the Lambda role already grants.
import { DeleteCommand, GetCommand, QueryCommand, UpdateCommand, type DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb'
import type { SagaStore } from './handler.ts'
import { sagaSummary, type OwnAdventure, type SagaDraft, type SagaOrder, type SagaRecord, type SagaSummary } from './saga.ts'
import { ADVENTURE_PREFIX, ADVENTURE_SUMMARY_FIELDS, batchGetConsistent, guard, setExpression } from './store.ts'

const SAGA_PREFIX = 'saga#'
const SUMMARY_FIELDS = ['id', 'title', 'summary', 'gameSet', 'visibility', 'adventures', 'mythosId', 'updatedAt'] as const
/** What a Saga reads of each of its author's adventures: the summary, which has its GameSet. DynamoDB refuses a field named twice. */
const OWN_FIELDS = ADVENTURE_SUMMARY_FIELDS

const projection = (fields: readonly string[]) => ({
  expression: fields.map(f => `#${f}`).join(', '),
  names: Object.fromEntries(fields.map(f => [`#${f}`, f])),
})

export class DynamoSagaStore implements SagaStore {
  constructor(private db: DynamoDBDocumentClient, private table: string) {}

  async list(ownerId: string): Promise<SagaSummary[]> {
    return (await this.read(ownerId)).map(r => sagaSummary({ ...r, id: r.id.slice(SAGA_PREFIX.length) }))
  }

  /** The author's Sagas, newest first, with the summary's fields only and their stored ids. */
  private async read(ownerId: string) {
    const p = projection(SUMMARY_FIELDS)
    const items: Pick<SagaRecord, (typeof SUMMARY_FIELDS)[number]>[] = []
    let start: Record<string, unknown> | undefined
    do {
      const page = await guard(() => this.db.send(new QueryCommand({
        TableName: this.table,
        KeyConditionExpression: 'ownerId = :o AND begins_with(id, :p)',
        ExpressionAttributeValues: { ':o': ownerId, ':p': SAGA_PREFIX },
        ProjectionExpression: p.expression,
        ExpressionAttributeNames: p.names,
        ExclusiveStartKey: start,
      })))
      items.push(...(page.Items ?? []) as SagaRecord[])
      start = page.LastEvaluatedKey
    } while (start)
    return items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }

  /** Every Saga of this author with its adventure references, for what comes next in a Game (VTTER-230) and the Mythos (VTTER-341) and Sagas (VTTER-319) pages. */
  async orders(ownerId: string): Promise<SagaOrder[]> {
    return (await this.read(ownerId)).map(r => ({
      id: r.id.slice(SAGA_PREFIX.length), title: r.title, summary: r.summary ?? '', gameSet: r.gameSet, visibility: r.visibility,
      adventures: r.adventures ?? [], mythosId: r.mythosId ?? null, updatedAt: r.updatedAt,
    }))
  }

  async get(ownerId: string, id: string): Promise<SagaRecord | null> {
    const res = await guard(() => this.db.send(new GetCommand({
      TableName: this.table, Key: { ownerId, id: SAGA_PREFIX + id }, ConsistentRead: true,
    })))
    return res.Item ? toSaga(res.Item as SagaRecord) : null
  }

  async save(ownerId: string, id: string, draft: SagaDraft): Promise<SagaRecord> {
    const now = new Date().toISOString()
    const { names, values, sets } = setExpression({ ...draft, kind: 'saga', updatedAt: now })
    names['#createdAt'] = 'createdAt'
    values[':now'] = now
    sets.push('#createdAt = if_not_exists(#createdAt, :now)')
    const res = await guard(() => this.db.send(new UpdateCommand({
      TableName: this.table,
      Key: { ownerId, id: SAGA_PREFIX + id },
      UpdateExpression: `SET ${sets.join(', ')}`,
      ExpressionAttributeNames: names,
      ExpressionAttributeValues: values,
      ReturnValues: 'ALL_NEW',
    })))
    return toSaga(res.Attributes as SagaRecord)
  }

  async delete(ownerId: string, id: string): Promise<boolean> {
    const res = await guard(() => this.db.send(new DeleteCommand({
      TableName: this.table, Key: { ownerId, id: SAGA_PREFIX + id }, ReturnValues: 'ALL_OLD',
    })))
    return res.Attributes !== undefined
  }

  /** The author's adventures with these ids, in one BatchGetItem. A deleted one is simply absent. */
  async adventureSummaries(ownerId: string, ids: string[]): Promise<Map<string, OwnAdventure>> {
    const out = new Map<string, OwnAdventure>()
    const unique = [...new Set(ids)]
    if (unique.length === 0) return out
    const items = await batchGetConsistent(this.db, this.table, unique.map(id => ({ ownerId, id: ADVENTURE_PREFIX + id })), projection(OWN_FIELDS))
    for (const it of items as OwnAdventure[]) {
      const id = it.id.slice(ADVENTURE_PREFIX.length)
      // Field by field: the projection never asks for ownerId, and this keeps it that way if it widens.
      out.set(id, {
        id, title: it.title, summary: it.summary, levelMin: it.levelMin, levelMax: it.levelMax,
        visibility: it.visibility, updatedAt: it.updatedAt, ...(it.gameSet ? { gameSet: it.gameSet } : {}),
      })
    }
    return out
  }
}

/** Strip the storage prefix and `kind`. The record keeps `ownerId` for the handler; it never leaves the API. */
function toSaga(item: SagaRecord & { kind?: string }): SagaRecord {
  return {
    id: item.id.slice(SAGA_PREFIX.length), ownerId: item.ownerId, title: item.title, summary: item.summary ?? '',
    gameSet: item.gameSet, visibility: item.visibility, adventures: item.adventures ?? [],
    // Sagas saved before VTTER-239 have no mythosId.
    mythosId: item.mythosId ?? null,
    createdAt: item.createdAt, updatedAt: item.updatedAt,
  }
}
