// DynamoDB calls for the live table (VTTER-87, ADR 0017): numbered writes, single-use tickets and socket records.
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb'
import { BatchGetCommand, DeleteCommand, DynamoDBDocumentClient, GetCommand, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { mockClient } from 'aws-sdk-client-mock'
import { beforeEach, describe, expect, it } from 'vitest'
import gameData from '../../data/game.json'
import { CONNECTION_LOOKUP_OWNER, CONNECTION_PREFIX, DynamoConnectionStore, DynamoLiveStore, LIVE_PREFIX, TICKET_OWNER } from '../src/live-store.ts'
import type { LiveState } from '../src/live.ts'

const doc = DynamoDBDocumentClient.from(new DynamoDBClient({ region: 'us-east-2' }))
const ddb = mockClient(DynamoDBDocumentClient)
const live = new DynamoLiveStore(doc, 'vtter-game')
const sockets = new DynamoConnectionStore(doc, 'vtter-game')
const GM = 'sub-gm'
const ANA = 'sub-ana'
const G1 = '11111111-1111-4111-8111-111111111111'
const NOW = 1_700_000_000_000
const conditionFailed = () => new ConditionalCheckFailedException({ message: 'no', $metadata: {} })

const state = (rev: number): LiveState => ({ rev, runId: 'run-1', table: { dread: 2 }, stage: { sceneId: null, mapId: null, rev: 0 }, characters: {}, lastChange: null, updatedAt: 't' })

beforeEach(() => ddb.reset())

describe('DynamoLiveStore', () => {
  it('reads the state from the GM’s partition, strongly consistent', async () => {
    ddb.on(GetCommand).resolves({ Item: { ownerId: GM, id: `${LIVE_PREFIX}${G1}`, kind: 'live', rev: 3, dread: 1, heroes: {}, updatedAt: 't' } })
    expect(await live.get(GM, G1)).toEqual({ rev: 3, runId: '', table: { dread: 1 }, stage: { sceneId: null, mapId: null, rev: 0 }, characters: {}, lastChange: null, updatedAt: 't' })
    const input = ddb.commandCalls(GetCommand)[0].args[0].input
    expect(input).toMatchObject({ Key: { ownerId: GM, id: `live#${G1}` }, ConsistentRead: true })
  })

  it('keeps the stored name `heroes` for the characters, both ways, so live tables saved before still read (VTTER-253)', async () => {
    const characters = { c1: { memberId: ANA, values: { grit: 3 } } } as unknown as LiveState['characters']
    ddb.on(GetCommand).resolves({ Item: { ownerId: GM, id: `${LIVE_PREFIX}${G1}`, kind: 'live', rev: 3, dread: 1, heroes: characters, updatedAt: 't' } })
    const read = await live.get(GM, G1)
    expect(read!.characters).toEqual(characters)
    expect(read!.table).toEqual({ dread: 1 })
    ddb.on(UpdateCommand).resolves({})
    await live.save(GM, G1, { ...state(4), characters })
    const input = ddb.commandCalls(UpdateCommand)[0].args[0].input
    expect(input.ExpressionAttributeNames?.['#heroes']).toBe('heroes')
    expect(input.ExpressionAttributeValues?.[':heroes']).toEqual(characters)
    expect(Object.values(input.ExpressionAttributeNames!)).not.toContain('characters')
  })

  it('reads how far many Games are in one batch, with nothing else of their tables (VTTER-320)', async () => {
    const stage = { sceneId: 's', mapId: null, rev: 1, slides: { ids: ['a'], at: 0, shown: false } }
    ddb.on(BatchGetCommand).resolves({ Responses: { 'vtter-game': [{ id: `live#${G1}`, play: { status: 'running', session: 1, startedAt: 't', played: [] }, stage }] } })
    expect(await live.glimpses([{ gmId: GM, gameId: G1 }, { gmId: ANA, gameId: 'never-opened' }])).toEqual({
      [G1]: { play: { status: 'running', session: 1, startedAt: 't', played: [] }, characters: {}, stage },
    })
    const asked = ddb.commandCalls(BatchGetCommand)[0].args[0].input.RequestItems!['vtter-game']
    expect(asked.Keys).toEqual([{ ownerId: GM, id: `live#${G1}` }, { ownerId: ANA, id: 'live#never-opened' }])
    expect(Object.values(asked.ExpressionAttributeNames!)).toEqual(['id', 'play', 'stage', 'heroes'])
  })

  it('reads nothing for nobody', async () => {
    expect(await live.glimpses([])).toEqual({})
    expect(ddb.calls()).toHaveLength(0)
  })

  it('keeps every part of the state, so what one member does reaches the rest', async () => {
    // Required: a new part of the state doesn't compile here until it is in this list, and then fails until it is stored.
    const whole: Required<LiveState> = {
      rev: 6, runId: 'run-1', table: { dread: 2 }, stage: { sceneId: 's', mapId: null, rev: 5, npcs: ['oss'], met: ['mara'], slides: { ids: ['a'], at: 0, shown: true }, found: 4 },
      pot: { lost: {}, apart: 1, used: ['draw'] }, places: { [G1]: { 'e:rat': { at: 3, shown: true } } }, doors: { [G1]: { o5: { open: true, barred: false, found: true } } },
      walls: { [G1]: [{ id: 'w1', label: 'Ice', by: 'Ash', cells: [3, 4], does: 'blocks', only: 'foes', hostile: false, until: 4 }] },
      characters: { c1: { memberId: ANA, values: { grit: 3 }, start: {} } }, fight: { round: 1 } as unknown as NonNullable<LiveState['fight']>,
      play: { status: 'paused', session: 2, startedAt: 't', played: [] },
      throws: [{ n: 6, by: ANA, who: 'Ash', dice: [{ kind: 'd20', faces: [12], look: 'check-up' }], label: 'Wits', total: 14 }],
      checks: [{ n: 5, label: 'Spot it', attribute: 'Wits', skill: null, kind: 'single', dc: 12, ups: 0, downs: 1, seats: [{ characterId: 'c1', result: { total: 14, natural: 12, degree: 'success' } }] }],
      autoRoll: [ANA], autoDraw: [ANA],
      ended: { n: 6, text: 'The crew wins', last: 12, gm: { rolls: [], cards: [] }, players: { rolls: [], cards: [] } },
      story: {
        attitudes: { 'npcs/oss': { now: 'friendly', shown: true } }, allies: [{ list: 'enemies', id: 'rat', name: 'Rat', characterId: 'c1' }], counters: { drift: 2 },
        rest: { n: 5, id: 'short', done: ['c1'] },
      },
      undo: [{ n: 6, label: 'Ash rolled', told: 'Ash rolled', from: 3, steps: [{ at: ['table', 'dread'], was: 1 }, { at: ['checks'], cut: [0, 1], was: [] }, { at: ['doors'] }] }],
      lastChange: { playerId: 'EMBER-AAAA22', what: 'Ash rolled', at: 't' }, updatedAt: 't',
    }
    ddb.on(UpdateCommand).resolves({})
    await live.save(GM, G1, whole)
    const { UpdateExpression, ExpressionAttributeNames: names, ExpressionAttributeValues: values, Key } = ddb.commandCalls(UpdateCommand)[0].args[0].input
    const Item = { ...Key, ...Object.fromEntries([...UpdateExpression!.matchAll(/(#\w+) = (:\w+)/g)].map(([, n, v]) => [names![n], values![v]])) }
    ddb.on(GetCommand).resolves({ Item })
    expect(await live.get(GM, G1)).toEqual(whole)
  })

  it('writes the first change only if no state exists yet', async () => {
    ddb.on(UpdateCommand).resolves({})
    expect(await live.save(GM, G1, state(1))).toBe(true)
    const input = ddb.commandCalls(UpdateCommand)[0].args[0].input
    expect(input.ConditionExpression).toBe('attribute_not_exists(#id)')
    expect(input.ExpressionAttributeValues).toMatchObject({ ':k': 'live', ':rev': 1 })
  })

  it('writes a later change only if the stored number is the one before it', async () => {
    ddb.on(UpdateCommand).resolves({})
    await live.save(GM, G1, state(5))
    const input = ddb.commandCalls(UpdateCommand)[0].args[0].input
    expect(input.ConditionExpression).toBe('#rev = :prev')
    expect(input.ExpressionAttributeValues).toMatchObject({ ':rev': 5, ':prev': 4 })
  })

  it('answers false, writing nothing, when someone else changed it first', async () => {
    ddb.on(UpdateCommand).rejects(conditionFailed())
    expect(await live.save(GM, G1, state(2))).toBe(false)
  })

  it('issues a random single-use ticket that expires in seconds and is tidied by ttl', async () => {
    ddb.on(UpdateCommand).resolves({})
    const t = await live.issueTicket(ANA, G1, NOW)
    expect(t).toMatch(/^[0-9a-f]{32}$/)
    expect(await live.issueTicket(ANA, G1, NOW)).not.toBe(t)
    const input = ddb.commandCalls(UpdateCommand)[0].args[0].input
    expect(input.Key).toEqual({ ownerId: TICKET_OWNER, id: t })
    expect(input.ExpressionAttributeValues).toMatchObject({
      ':k': 'ticket', ':m': ANA, ':g': G1, ':exp': NOW + gameData.live.ticketSeconds * 1000,
    })
    expect(input.ExpressionAttributeValues![':ttl']).toBeGreaterThan(NOW / 1000)
  })
})

describe('DynamoConnectionStore', () => {
  it('takes a ticket with a conditional delete, so it works once and only before it expires', async () => {
    ddb.on(DeleteCommand).resolves({ Attributes: { memberId: ANA, gameId: G1 } })
    expect(await sockets.takeTicket('a'.repeat(32), NOW)).toEqual({ memberId: ANA, gameId: G1 })
    const input = ddb.commandCalls(DeleteCommand)[0].args[0].input
    expect(input).toMatchObject({
      Key: { ownerId: TICKET_OWNER, id: 'a'.repeat(32) }, ReturnValues: 'ALL_OLD',
      ConditionExpression: 'attribute_exists(#id) AND #exp > :now', ExpressionAttributeValues: { ':now': NOW },
    })
  })

  it('refuses a used or expired ticket, and never queries for a malformed one', async () => {
    ddb.on(DeleteCommand).rejects(conditionFailed())
    expect(await sockets.takeTicket('a'.repeat(32), NOW)).toBeNull()
    ddb.reset()
    expect(await sockets.takeTicket('not-a-ticket', NOW)).toBeNull()
    expect(await sockets.takeTicket('A'.repeat(32), NOW)).toBeNull()
    expect(ddb.commandCalls(DeleteCommand)).toHaveLength(0)
  })

  it('records a socket under its Game, with a lookup for $disconnect, both with a ttl', async () => {
    ddb.on(UpdateCommand).resolves({})
    await sockets.connect('conn=1', G1, ANA, NOW)
    const keys = ddb.commandCalls(UpdateCommand).map(c => c.args[0].input.Key)
    expect(keys).toEqual([{ ownerId: CONNECTION_LOOKUP_OWNER, id: 'conn=1' }, { ownerId: `${CONNECTION_PREFIX}${G1}`, id: 'conn=1' }])
    for (const c of ddb.commandCalls(UpdateCommand)) {
      expect(c.args[0].input.ExpressionAttributeValues![':ttl']).toBe(Math.floor(NOW / 1000) + gameData.live.connectionTtlSeconds)
    }
  })

  it('on disconnect, finds the Game from the lookup and deletes both records', async () => {
    ddb.on(GetCommand).resolves({ Item: { gameId: G1 } })
    ddb.on(DeleteCommand).resolves({})
    await sockets.disconnect('conn=1')
    expect(ddb.commandCalls(DeleteCommand).map(c => c.args[0].input.Key)).toEqual([
      { ownerId: `conn#${G1}`, id: 'conn=1' }, { ownerId: '_conn', id: 'conn=1' },
    ])
  })

  it('lists a Game’s sockets with one Query on its own partition, paging, and no filter', async () => {
    ddb.on(QueryCommand)
      .resolvesOnce({ Items: [{ id: 'c1', memberId: ANA }], LastEvaluatedKey: { ownerId: 'x', id: 'c1' } })
      .resolvesOnce({ Items: [{ id: 'c2', memberId: GM }] })
    expect(await sockets.list(G1)).toEqual([{ connectionId: 'c1', memberId: ANA }, { connectionId: 'c2', memberId: GM }])
    const input = ddb.commandCalls(QueryCommand)[0].args[0].input
    expect(input.ExpressionAttributeValues).toEqual({ ':o': `conn#${G1}` })
    expect(input.FilterExpression).toBeUndefined()
  })
})
