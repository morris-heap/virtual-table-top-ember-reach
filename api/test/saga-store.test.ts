import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { BatchGetCommand, DeleteCommand, DynamoDBDocumentClient, GetCommand, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { mockClient } from 'aws-sdk-client-mock'
import { beforeEach, describe, expect, it } from 'vitest'
import { parseSaga } from '../src/saga.ts'
import { DynamoSagaStore } from '../src/saga-store.ts'

const doc = DynamoDBDocumentClient.from(new DynamoDBClient({ region: 'us-east-2' }))
const ddb = mockClient(DynamoDBDocumentClient)
const sagas = new DynamoSagaStore(doc, 'vtter-game')
const A = 'sub-author'
const SAGA = '11111111-1111-4111-8111-111111111111'
const ADV = '44444444-4444-4444-8444-444444444444'
const draft = parseSaga({ title: 'The Long Dark', adventures: [{ source: 'own', id: ADV }] })
const stored = { ...draft, kind: 'saga', ownerId: A, id: `saga#${SAGA}`, createdAt: 'c', updatedAt: 'u' }

beforeEach(() => ddb.reset())

describe('DynamoSagaStore', () => {
  it('saves under saga#<id> with a kind, the adventures as a native list and no gsi1 entry', async () => {
    ddb.on(UpdateCommand).resolves({ Attributes: stored })
    const saved = await sagas.save(A, SAGA, draft)
    expect(saved).toMatchObject({ id: SAGA, title: 'The Long Dark', adventures: [{ source: 'own', id: ADV }] })
    expect(saved).not.toHaveProperty('kind')
    const input = ddb.commandCalls(UpdateCommand)[0].args[0].input
    expect(input.Key).toEqual({ ownerId: A, id: `saga#${SAGA}` })
    expect(input.ExpressionAttributeValues?.[':kind']).toBe('saga')
    expect(input.ExpressionAttributeValues?.[':adventures']).toEqual([{ source: 'own', id: ADV }])
    expect(JSON.stringify(input)).not.toContain('gsi1')
  })

  it('reads one Saga strongly consistent and strips the prefix', async () => {
    ddb.on(GetCommand).resolves({ Item: stored })
    expect(await sagas.get(A, SAGA)).toMatchObject({ id: SAGA, ownerId: A })
    expect(ddb.commandCalls(GetCommand)[0].args[0].input).toMatchObject({ Key: { ownerId: A, id: `saga#${SAGA}` }, ConsistentRead: true })
  })

  it('lists by prefix, newest first, as summaries with no owner', async () => {
    ddb.on(QueryCommand).resolves({ Items: [{ ...stored, updatedAt: '1' }, { ...stored, id: 'saga#b', updatedAt: '2' }] })
    const list = await sagas.list(A)
    expect(list.map(s => s.id)).toEqual(['b', SAGA])
    expect(list[0]).toEqual({ id: 'b', title: 'The Long Dark', summary: '', gameSet: 'emberreach', visibility: 'private', adventureCount: 1, updatedAt: '2' })
    expect(ddb.commandCalls(QueryCommand)[0].args[0].input.ExpressionAttributeValues).toEqual({ ':o': A, ':p': 'saga#' })
  })

  it('gives each Saga its adventures and its Mythos, null on one saved before there were any', async () => {
    ddb.on(QueryCommand).resolves({ Items: [{ ...stored, mythosId: undefined }, { ...stored, id: 'saga#b', mythosId: ADV }] })
    const orders = await sagas.orders(A)
    expect(orders.map(o => [o.id, o.mythosId, o.visibility])).toEqual([[SAGA, null, 'private'], ['b', ADV, 'private']])
    expect(orders[0]).not.toHaveProperty('ownerId')
    expect(Object.values(ddb.commandCalls(QueryCommand)[0].args[0].input.ExpressionAttributeNames!)).toContain('mythosId')
  })

  it('reads the author\'s adventures in one BatchGetItem, never a GetItem each', async () => {
    ddb.on(BatchGetCommand).resolves({
      Responses: { 'vtter-game': [{ ownerId: A, id: `adv#${ADV}`, title: 'First', summary: '', levelMin: 1, levelMax: 3, visibility: 'friends', updatedAt: 'u' }] },
    })
    const found = await sagas.adventureSummaries(A, [ADV, ADV, '55555555-5555-4555-8555-555555555555'])
    expect([...found.keys()]).toEqual([ADV])
    expect(found.get(ADV)).not.toHaveProperty('ownerId')
    expect(ddb.commandCalls(GetCommand)).toHaveLength(0)
    const calls = ddb.commandCalls(BatchGetCommand)
    expect(calls).toHaveLength(1)
    expect(calls[0].args[0].input.RequestItems?.['vtter-game'].Keys).toHaveLength(2)
    // DynamoDB refuses a read that names a field twice ("Two document paths overlap").
    const fields = calls[0].args[0].input.RequestItems!['vtter-game'].ProjectionExpression!.split(', ')
    expect(fields).toContain('#gameSet')
    expect(new Set(fields).size).toBe(fields.length)
  })

  it('reads nothing for no adventures', async () => {
    expect((await sagas.adventureSummaries(A, [])).size).toBe(0)
    expect(ddb.commandCalls(BatchGetCommand)).toHaveLength(0)
  })

  it('deletes and says whether there was one', async () => {
    ddb.on(DeleteCommand).resolvesOnce({ Attributes: stored }).resolvesOnce({})
    expect(await sagas.delete(A, SAGA)).toBe(true)
    expect(await sagas.delete(A, SAGA)).toBe(false)
  })
})
