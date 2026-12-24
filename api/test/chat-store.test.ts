import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { BatchGetCommand, DynamoDBDocumentClient, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { mockClient } from 'aws-sdk-client-mock'
import { beforeEach, describe, expect, it } from 'vitest'
import { CHAT_LIMITS } from '../src/chat.ts'
import { DynamoChatStore, threadKey } from '../src/chat-store.ts'

const doc = DynamoDBDocumentClient.from(new DynamoDBClient({ region: 'us-east-2' }))
const ddb = mockClient(DynamoDBDocumentClient)
const NOW = new Date('2026-11-26T12:00:00.000Z')
const chat = new DynamoChatStore(doc, 'vtter-game', () => NOW)
const ANA = 'ana-1'
const BEN = 'ben-1'
const conditionFailed = () => Object.assign(new Error('condition'), { name: 'ConditionalCheckFailedException' })

beforeEach(() => ddb.reset())

describe('threadKey', () => {
  it('is the same from either side, so both friends share one partition', () => {
    expect(threadKey(ANA, BEN)).toBe(threadKey(BEN, ANA))
    expect(threadKey(BEN, ANA)).toBe(`chat#${ANA}#${BEN}`)
  })
})

describe('DynamoChatStore', () => {
  it('stores a message with kind, an expiry and the sender, under the pair partition', async () => {
    ddb.on(UpdateCommand).resolves({})
    const sent = await chat.send(BEN, ANA, 'hello')
    expect(sent).toMatchObject({ from: BEN, text: 'hello', createdAt: NOW.toISOString() })
    expect(sent!.id).toMatch(/^2026-11-26T12:00:00\.000Z#[0-9a-f]{8}$/)

    const message = ddb.commandCalls(UpdateCommand).map(c => c.args[0].input).find(i => i.Key?.id === `msg#${sent!.id}`)!
    expect(message.Key?.ownerId).toBe(`chat#${ANA}#${BEN}`)
    expect(message.ExpressionAttributeValues).toMatchObject({
      ':k': 'message', ':f': BEN, ':t': 'hello', ':ttl': Math.floor(NOW.getTime() / 1000) + CHAT_LIMITS.ttlDays * 86400,
    })
  })

  it('counts the minute first, refuses at the cap, and writes nothing else when refused', async () => {
    ddb.on(UpdateCommand).rejects(conditionFailed())
    expect(await chat.send(ANA, BEN, 'too many')).toBeNull()
    const calls = ddb.commandCalls(UpdateCommand)
    expect(calls).toHaveLength(1)
    const input = calls[0].args[0].input
    expect(input.Key?.ownerId).toBe(`ratelimit#${ANA}`)
    expect(input.ConditionExpression).toContain('#n < :max')
    expect(input.ExpressionAttributeValues?.[':max']).toBe(CHAT_LIMITS.maxPerMinute)
  })

  it('marks the receiver unread and the sender read, without recreating a removed friendship', async () => {
    ddb.on(UpdateCommand).resolves({})
    await chat.send(ANA, BEN, 'hi')
    const marks = ddb.commandCalls(UpdateCommand).map(c => c.args[0].input).filter(i => String(i.Key?.id).startsWith('friend#'))
    expect(marks).toHaveLength(2)
    const toBen = marks.find(m => m.Key?.ownerId === BEN)!
    const toAna = marks.find(m => m.Key?.ownerId === ANA)!
    expect(toBen.Key?.id).toBe(`friend#${ANA}`)
    // One more waiting for Ben, none for Ana, and both sides know which message is the newest (VTTER-342).
    expect(toBen.UpdateExpression).toBe('SET lastMessageAt = :lastMessageAt, lastMessageId = :lastMessageId ADD unreadCount :one')
    expect(toAna.UpdateExpression).toBe('SET lastReadAt = :lastReadAt, lastMessageId = :lastMessageId, unreadCount = :unreadCount')
    expect(toAna.ExpressionAttributeValues?.[':unreadCount']).toBe(0)
    expect(toBen.ExpressionAttributeValues?.[':lastMessageId']).toBe(toAna.ExpressionAttributeValues?.[':lastMessageId'])
    // The text stays on the message, which expires. The friend items don't.
    expect(JSON.stringify(marks)).not.toContain('"hi"')
    for (const m of marks) expect(m.ConditionExpression).toBe('attribute_exists(#id)')
  })

  it('survives a friendship removed mid-send (the marker write finds no item)', async () => {
    ddb.on(UpdateCommand).callsFake(input => {
      if (String(input.Key?.id).startsWith('friend#')) throw conditionFailed()
      return {}
    })
    await expect(chat.send(ANA, BEN, 'hi')).resolves.toMatchObject({ text: 'hi' })
    await expect(chat.markRead(ANA, BEN)).resolves.toBeUndefined()
  })

  it('reads the newest page with a prefix range, no filter, consistently, and returns it oldest first', async () => {
    const rows = [3, 2, 1].map(n => ({ id: `msg#2026-11-26T12:00:0${n}.000Z#aaaaaaa${n}`, from: ANA, text: `m${n}`, createdAt: 'x' }))
    ddb.on(QueryCommand).resolves({ Items: rows })
    const page = await chat.list(BEN, ANA, {})
    expect(page.messages.map(m => m.text)).toEqual(['m1', 'm2', 'm3'])
    expect(page.messages[0].id).toBe('2026-11-26T12:00:01.000Z#aaaaaaa1') // prefix stripped
    expect(page.hasMore).toBe(false)
    const input = ddb.commandCalls(QueryCommand)[0].args[0].input
    expect(input.KeyConditionExpression).toContain('begins_with')
    expect(input.FilterExpression).toBeUndefined()
    expect(input.ScanIndexForward).toBe(false)
    expect(input.ConsistentRead).toBe(true)
    expect(input.Limit).toBe(CHAT_LIMITS.pageSize + 1)
  })

  it('says there is more when the page overflows by one', async () => {
    const rows = Array.from({ length: CHAT_LIMITS.pageSize + 1 }, (_, i) => ({ id: `msg#t${i}`, from: ANA, text: 'x', createdAt: 'x' }))
    ddb.on(QueryCommand).resolves({ Items: rows })
    const page = await chat.list(ANA, BEN, { before: 'z' })
    expect(page.messages).toHaveLength(CHAT_LIMITS.pageSize)
    expect(page.hasMore).toBe(true)
  })

  it('reads forward from a cursor for polling', async () => {
    ddb.on(QueryCommand).resolves({ Items: [] })
    await chat.list(ANA, BEN, { after: '2026-11-26T12:00:00.000Z#aaaaaaaa' })
    const input = ddb.commandCalls(QueryCommand)[0].args[0].input
    expect(input.KeyConditionExpression).toContain('> :c')
    expect(input.ExpressionAttributeValues?.[':c']).toBe('msg#2026-11-26T12:00:00.000Z#aaaaaaaa')
    expect(input.ScanIndexForward).toBe(true)
  })

  describe('latest (VTTER-342)', () => {
    const CAL = 'cal-1'
    const id = '2026-11-26T12:00:01.000Z#aaaaaaaa'
    const row = { ownerId: threadKey(ANA, BEN), id: `msg#${id}`, from: BEN, text: 'Friday?', createdAt: 'x' }

    it('reads every known last message in one batch, and leaves out one that has expired', async () => {
      ddb.on(BatchGetCommand).resolves({ Responses: { 'vtter-game': [row] } })
      const latest = await chat.latest(ANA, [
        { userId: BEN, status: 'accepted', lastMessageId: id },
        { userId: CAL, status: 'accepted', lastMessageId: '2026-01-01T12:00:01.000Z#aaaaaaaa' },
      ])
      expect(latest).toEqual({ [BEN]: { id, from: BEN, text: 'Friday?', createdAt: 'x' } })
      expect(ddb.commandCalls(BatchGetCommand)).toHaveLength(1)
      expect(ddb.commandCalls(QueryCommand)).toHaveLength(0)
      expect(ddb.commandCalls(UpdateCommand)).toHaveLength(0)
    })

    it('looks once for a chat from before the marker, and keeps what it found', async () => {
      ddb.on(QueryCommand).resolves({ Items: [{ id: row.id }] })
      ddb.on(UpdateCommand).rejects(conditionFailed()) // a message that arrived meanwhile set it first
      ddb.on(BatchGetCommand).resolves({ Responses: { 'vtter-game': [row] } })
      expect((await chat.latest(ANA, [{ userId: BEN, status: 'accepted' }]))[BEN].text).toBe('Friday?')
      const kept = ddb.commandCalls(UpdateCommand)[0].args[0].input
      expect(kept.Key).toEqual({ ownerId: ANA, id: `friend#${BEN}` })
      expect(kept.ExpressionAttributeValues).toEqual({ ':m': id })
      expect(kept.ConditionExpression).toContain('attribute_not_exists(lastMessageId)')
    })

    it('remembers that a thread is empty, and then reads nothing', async () => {
      ddb.on(QueryCommand).resolves({ Items: [] })
      ddb.on(UpdateCommand).resolves({})
      expect(await chat.latest(ANA, [{ userId: BEN, status: 'accepted' }])).toEqual({})
      expect(ddb.commandCalls(UpdateCommand)[0].args[0].input.ExpressionAttributeValues).toEqual({ ':m': '' })
      ddb.resetHistory()
      expect(await chat.latest(ANA, [{ userId: BEN, status: 'accepted', lastMessageId: '' }])).toEqual({})
      expect(ddb.calls()).toHaveLength(0)
    })
  })
})
