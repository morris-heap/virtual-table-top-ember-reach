import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { mockClient } from 'aws-sdk-client-mock'
import { beforeEach, describe, expect, it } from 'vitest'
import { CHAT_LIMITS } from '../src/chat.ts'
import { DynamoLogStore, logKey } from '../src/log-store.ts'
import { gainLines } from '../src/table-log.ts'
import type { LiveProp } from '../src/live-props.ts'

const doc = DynamoDBDocumentClient.from(new DynamoDBClient({ region: 'us-east-2' }))
const ddb = mockClient(DynamoDBDocumentClient)
const NOW = new Date('2026-12-19T12:00:00.000Z')
const log = new DynamoLogStore(doc, 'vtter-game', () => NOW)
const conditionFailed = () => Object.assign(new Error('condition'), { name: 'ConditionalCheckFailedException' })

beforeEach(() => ddb.reset())

describe('DynamoLogStore', () => {
  it('writes an entry under the GM and the Game, with its kind and expiry', async () => {
    ddb.on(UpdateCommand).resolves({})
    const e = await log.add('gm', 'g1', 'event', 'ana', 'Ana', 'Something happened')
    const input = ddb.commandCalls(UpdateCommand)[0].args[0].input
    expect(input.Key).toEqual({ ownerId: logKey('gm', 'g1'), id: `log#${e.id}` })
    expect(input.ExpressionAttributeValues).toMatchObject({
      ':k': 'log', ':e': 'event', ':ttl': Math.floor(NOW.getTime() / 1000) + CHAT_LIMITS.ttlDays * 86400,
    })
  })

  it('keeps an entry that is for the GM alone marked, and marks no other', async () => {
    ddb.on(UpdateCommand).resolves({})
    expect(await log.add('gm', 'g1', 'event', 'gm', 'Gil', 'A roll', true)).toMatchObject({ gmOnly: true })
    const input = ddb.commandCalls(UpdateCommand)[0].args[0].input
    expect(input.UpdateExpression).toContain('#gmOnly = :g')
    expect(input.ExpressionAttributeNames!['#gmOnly']).toBe('gmOnly')
    expect(input.ExpressionAttributeValues![':g']).toBe(true)
    ddb.on(QueryCommand).resolves({ Items: [{ id: 'log#2', entry: 'event', from: 'gm', text: 'A roll', gmOnly: true }, { id: 'log#1', entry: 'event', from: 'ana', text: 't' }] })
    expect((await log.list('gm', 'g1')).entries.map(e => e.gmOnly)).toEqual([undefined, true])
  })

  it('keeps a roll\'s card beside its words (VTTER-228)', async () => {
    ddb.on(UpdateCommand).resolves({})
    const roll = { who: 'Ash', what: 'Wits', dice: [{ sides: 20, faces: [12] }], added: [], total: 12, result: { label: '', dc: 12, degree: 'Success', tone: 'success' as const } }
    expect(await log.add('gm', 'g1', 'roll', 'ana', 'Ana', 'words', false, roll)).toMatchObject({ type: 'roll', roll })
    const input = ddb.commandCalls(UpdateCommand)[0].args[0].input
    expect(input.UpdateExpression).toContain('#roll = :r')
    expect(input.ExpressionAttributeValues).toMatchObject({ ':e': 'roll', ':t': 'words', ':r': roll })
    ddb.on(QueryCommand).resolves({ Items: [{ id: 'log#1', entry: 'roll', from: 'ana', text: 'words', roll }] })
    expect((await log.list('gm', 'g1')).entries).toMatchObject([{ type: 'roll', roll }])
  })

  it('writes no message once the sender is over the cap', async () => {
    ddb.on(UpdateCommand).rejects(conditionFailed())
    expect(await log.send('gm', 'g1', 'ana', 'Ana', 'hi')).toBeNull()
    expect(ddb.commandCalls(UpdateCommand)).toHaveLength(1)
  })

  it('reads the newest page oldest first, and says when there is more', async () => {
    const items = Array.from({ length: CHAT_LIMITS.pageSize + 1 }, (_, i) => ({ id: `log#${1000 - i}`, entry: 'message', from: 'ana', text: 't' }))
    ddb.on(QueryCommand).resolves({ Items: items })
    const page = await log.list('gm', 'g1')
    expect(page.hasMore).toBe(true)
    expect(page.entries).toHaveLength(CHAT_LIMITS.pageSize)
    expect(page.entries.at(-1)!.id).toBe('1000')
    expect(ddb.commandCalls(QueryCommand)[0].args[0].input.ScanIndexForward).toBe(false)
  })

  it('hides only a message that is there', async () => {
    ddb.on(UpdateCommand).rejects(conditionFailed())
    expect(await log.setHidden('gm', 'g1', 'x', true)).toBeNull()
    expect(ddb.commandCalls(UpdateCommand)[0].args[0].input.ConditionExpression).toBe('#entry = :m')
  })
})

describe('gainLines', () => {
  it('words a gain the way any GameSet’s property says, and nothing else', () => {
    const props = [{ id: 'scars', logGain: 'gained a Scar' }, { id: 'fuel' }] as LiveProp[]
    expect(gainLines('Vex', { scars: 0, fuel: 1 }, { scars: 1, fuel: 5 }, 'x', props)).toEqual(['Vex gained a Scar'])
    expect(gainLines('Vex', { scars: 1 }, { scars: 0 }, 'x', props)).toEqual([])
  })
})
