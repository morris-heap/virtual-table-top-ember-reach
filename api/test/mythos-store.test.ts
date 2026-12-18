import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { BatchGetCommand, DeleteCommand, DynamoDBDocumentClient, GetCommand, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { mockClient } from 'aws-sdk-client-mock'
import { beforeEach, describe, expect, it } from 'vitest'
import { parseMythos } from '../src/mythos.ts'
import { DynamoMythosStore } from '../src/mythos-store.ts'
import { parseSaga } from '../src/saga.ts'
import { DynamoSagaStore } from '../src/saga-store.ts'

const doc = DynamoDBDocumentClient.from(new DynamoDBClient({ region: 'us-east-2' }))
const ddb = mockClient(DynamoDBDocumentClient)
const mythos = new DynamoMythosStore(doc, 'vtter-game')
const A = 'sub-author'
const WORLD = '11111111-1111-4111-8111-111111111111'
const entries = [{ id: 'ashfall', type: 'region', name: 'Ashfall', text: 'Grey shores', gmNotes: 'secret' }]
const draft = parseMythos({ title: 'The Shattered Isles', entries })
const stored = { ...draft, kind: 'mythos', ownerId: A, id: `mythos#${WORLD}`, createdAt: 'c', updatedAt: 'u' }

beforeEach(() => ddb.reset())

describe('DynamoMythosStore', () => {
  it('saves under mythos#<id> with a kind, the entries as a native list and no gsi1 entry', async () => {
    ddb.on(UpdateCommand).resolves({ Attributes: stored })
    const saved = await mythos.save(A, WORLD, draft)
    expect(saved).toMatchObject({ id: WORLD, title: 'The Shattered Isles', entries })
    expect(saved).not.toHaveProperty('kind')
    const input = ddb.commandCalls(UpdateCommand)[0].args[0].input
    expect(input.Key).toEqual({ ownerId: A, id: `mythos#${WORLD}` })
    expect(input.ExpressionAttributeValues?.[':kind']).toBe('mythos')
    expect(input.ExpressionAttributeValues?.[':entries']).toEqual(entries)
    expect(JSON.stringify(input)).not.toContain('gsi1')
  })

  it('reads one Mythos strongly consistent and strips the prefix', async () => {
    ddb.on(GetCommand).resolves({ Item: stored })
    expect(await mythos.get(A, WORLD)).toMatchObject({ id: WORLD, ownerId: A, entries })
    expect(ddb.commandCalls(GetCommand)[0].args[0].input).toMatchObject({ Key: { ownerId: A, id: `mythos#${WORLD}` }, ConsistentRead: true })
  })

  it('lists by prefix, newest first, as summaries with no owner and no entries', async () => {
    ddb.on(QueryCommand).resolves({ Items: [{ ...stored, updatedAt: '1' }, { ...stored, id: 'mythos#b', updatedAt: '2' }] })
    const list = await mythos.list(A)
    expect(list.map(m => m.id)).toEqual(['b', WORLD])
    expect(list[0]).toEqual({ id: 'b', title: 'The Shattered Isles', summary: '', gameSet: 'emberreach', visibility: 'private', entryCount: 1, updatedAt: '2' })
    expect(ddb.commandCalls(QueryCommand)[0].args[0].input.ExpressionAttributeValues).toEqual({ ':o': A, ':p': 'mythos#' })
  })

  it('reads refs in one BatchGetItem, without entries or owner', async () => {
    ddb.on(BatchGetCommand).resolves({
      Responses: { 'vtter-game': [{ ownerId: A, id: `mythos#${WORLD}`, title: 'Isles', gameSet: 'emberreach', visibility: 'friends' }] },
    })
    const found = await mythos.refs(A, [WORLD, WORLD, '22222222-2222-4222-8222-222222222222'])
    expect(found.get(WORLD)).toEqual({ id: WORLD, title: 'Isles', gameSet: 'emberreach', visibility: 'friends' })
    const input = ddb.commandCalls(BatchGetCommand)[0].args[0].input.RequestItems?.['vtter-game']
    expect(input?.Keys).toHaveLength(2)
    expect(Object.values(input?.ExpressionAttributeNames ?? {})).not.toContain('entries')
    expect(ddb.commandCalls(GetCommand)).toHaveLength(0)
  })

  it('reads nothing for no ids', async () => {
    expect((await mythos.refs(A, [])).size).toBe(0)
    expect(ddb.commandCalls(BatchGetCommand)).toHaveLength(0)
  })

  it('deletes and says whether there was one', async () => {
    ddb.on(DeleteCommand).resolvesOnce({ Attributes: stored }).resolvesOnce({})
    expect(await mythos.delete(A, WORLD)).toBe(true)
    expect(await mythos.delete(A, WORLD)).toBe(false)
  })
})

describe('DynamoSagaStore and mythosId', () => {
  it('reads a Saga saved before Mythos as mythosId null', async () => {
    const sagas = new DynamoSagaStore(doc, 'vtter-game')
    const { mythosId: _m, ...old } = parseSaga({ title: 'Old' })
    ddb.on(GetCommand).resolves({ Item: { ...old, kind: 'saga', ownerId: A, id: 'saga#x', createdAt: 'c', updatedAt: 'u' } })
    expect((await sagas.get(A, 'x'))?.mythosId).toBeNull()
  })
})
