import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DeleteCommand, DynamoDBDocumentClient, GetCommand, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { mockClient } from 'aws-sdk-client-mock'
import { beforeEach, describe, expect, it } from 'vitest'
import { DatabaseUnavailable } from '../src/handler.ts'
import { parseAdventure } from '../src/adventure.ts'
import { parseSheet } from '../src/sheet.ts'
import { DynamoAdventureStore, DynamoCharacterStore, DynamoProfileStore } from '../src/store.ts'

const doc = DynamoDBDocumentClient.from(new DynamoDBClient({ region: 'us-east-2' }))
const ddb = mockClient(DynamoDBDocumentClient)
const store = new DynamoCharacterStore(doc, 'characters')
const A = '11111111-1111-4111-8111-111111111111'
const CHARACTER = '33333333-3333-4333-8333-333333333333'
const ADV = '44444444-4444-4444-8444-444444444444'
const conditionFailed = () => Object.assign(new Error('condition'), { name: 'ConditionalCheckFailedException' })

beforeEach(() => ddb.reset())

describe('DynamoCharacterStore', () => {
  it('saves the whole sheet as one item keyed by owner and id, keeping createdAt', async () => {
    const sheet = parseSheet({ name: 'Kestrel', skills: { Arcana: 2 }, wounds: ['Grace'] })
    ddb.on(UpdateCommand).resolves({ Attributes: { ...sheet, kind: 'hero', ownerId: A, id: `hero#${CHARACTER}` } })
    const saved = await store.save(A, CHARACTER, sheet)
    // Stored under `hero#<uuid>` with a `kind`, but what comes back out is the bare UUID and no `kind`:
    // the prefix is storage, and the app, member pointers and portrait keys all use the bare id.
    expect(saved).toMatchObject({ name: 'Kestrel', ownerId: A, id: CHARACTER })
    expect(saved).not.toHaveProperty('kind')

    const input = ddb.commandCalls(UpdateCommand)[0].args[0].input
    expect(input.TableName).toBe('characters')
    expect(input.Key).toEqual({ ownerId: A, id: `hero#${CHARACTER}` })
    expect(input.ExpressionAttributeValues?.[':kind']).toBe('hero')
    expect(input.ReturnValues).toBe('ALL_NEW')
    expect(input.UpdateExpression).toContain('#createdAt = if_not_exists(#createdAt, :now)')
    // Lists and maps go in as native values, not JSON strings.
    expect(input.ExpressionAttributeValues?.[':skills']).toEqual({ Arcana: 2 })
    expect(input.ExpressionAttributeValues?.[':wounds']).toEqual(['Grace'])
    // Reserved words like "name" and "level" are aliased.
    expect(input.ExpressionAttributeNames?.['#name']).toBe('name')
    expect(input.ExpressionAttributeNames?.['#level']).toBe('level')
  })

  it('stores leftPlay as a native map, removes it on null, and leaves it alone when absent (VTTER-159)', async () => {
    const out = { cause: 'died', at: '2026-12-18T19:00:00.000Z' }
    ddb.on(UpdateCommand).resolves({ Attributes: { name: 'Kestrel', kind: 'hero', ownerId: A, id: `hero#${CHARACTER}` } })
    await store.save(A, CHARACTER, { ...parseSheet({ name: 'Kestrel' }), leftPlay: out })
    await store.save(A, CHARACTER, { ...parseSheet({ name: 'Kestrel' }), leftPlay: null })
    await store.save(A, CHARACTER, parseSheet({ name: 'Kestrel' }))
    const [set, cleared, absent] = ddb.commandCalls(UpdateCommand).map(c => c.args[0].input)
    expect(set.ExpressionAttributeValues?.[':leftPlay']).toEqual(out)
    expect(set.UpdateExpression).not.toContain('REMOVE')
    expect(cleared.UpdateExpression).toMatch(/ REMOVE #leftPlay$/)
    expect(cleared.ExpressionAttributeNames?.['#leftPlay']).toBe('leftPlay')
    expect(cleared.ExpressionAttributeValues).not.toHaveProperty(':leftPlay')
    // Absent: neither set nor removed, so a write-back the save didn't see survives it.
    expect(absent.UpdateExpression).not.toContain('leftPlay')
    expect(absent.ExpressionAttributeNames).not.toHaveProperty('#leftPlay')
  })

  it('lists leftPlay with each summary, so the list can group characters out of play', async () => {
    ddb.on(QueryCommand).resolves({ Items: [] })
    await store.list(A)
    expect(Object.values(ddb.commandCalls(QueryCommand)[0].args[0].input.ExpressionAttributeNames ?? {})).toContain('leftPlay')
  })

  it('reads with a consistent read and returns null when missing', async () => {
    ddb.on(GetCommand).resolves({})
    expect(await store.get(A, CHARACTER)).toBeNull()
    expect(ddb.commandCalls(GetCommand)[0].args[0].input).toMatchObject({ Key: { ownerId: A, id: `hero#${CHARACTER}` }, ConsistentRead: true })
  })

  it('lists every page for the owner, newest first, as summaries', async () => {
    ddb.on(QueryCommand)
      .resolvesOnce({ Items: [{ id: 'hero#1', name: 'Old', updatedAt: '2026-01-01T00:00:00Z' }], LastEvaluatedKey: { ownerId: A, id: 'hero#1' } })
      .resolvesOnce({ Items: [{ id: 'hero#2', name: 'New', updatedAt: '2026-06-01T00:00:00Z' }] })
    const list = await store.list(A)
    expect(list.map(c => c.name)).toEqual(['New', 'Old'])
    // Summaries carry the bare id, so a list row links straight to /heroes/<uuid>.
    expect(list.map(c => c.id)).toEqual(['2', '1'])
    const calls = ddb.commandCalls(QueryCommand)
    expect(calls).toHaveLength(2)
    expect(calls[0].args[0].input.ExpressionAttributeValues).toEqual({ ':o': A, ':p': 'hero#' })
    expect(calls[1].args[0].input.ExclusiveStartKey).toEqual({ ownerId: A, id: 'hero#1' })
  })

  it('lists characters with a range read on the prefix, never a filter over the whole partition', async () => {
    // The profile, adventures, Games and member pointers share this partition. Before VTTER-98 the list
    // read them all and filtered on the absence of `kind`, paying for every item it discarded.
    ddb.on(QueryCommand).resolves({ Items: [] })
    await store.list(A)
    const input = ddb.commandCalls(QueryCommand)[0].args[0].input
    expect(input.KeyConditionExpression).toBe('ownerId = :o AND begins_with(id, :p)')
    expect(input.FilterExpression).toBeUndefined()
  })

  it('reports whether a delete removed anything', async () => {
    ddb.on(DeleteCommand).resolvesOnce({ Attributes: { id: `hero#${CHARACTER}` } }).resolvesOnce({})
    expect(await store.delete(A, CHARACTER)).toBe(true)
    expect(await store.delete(A, CHARACTER)).toBe(false)
    expect(ddb.commandCalls(DeleteCommand)[0].args[0].input.Key).toEqual({ ownerId: A, id: `hero#${CHARACTER}` })
  })

  it('turns throttling into DatabaseUnavailable and rethrows other errors', async () => {
    ddb.on(GetCommand)
      .rejectsOnce(Object.assign(new Error('slow down'), { name: 'ThrottlingException' }))
      .rejectsOnce(Object.assign(new Error('no'), { name: 'AccessDeniedException' }))
    await expect(store.ping()).rejects.toBeInstanceOf(DatabaseUnavailable)
    await expect(store.ping()).rejects.toThrow('no')
  })
})

describe('DynamoAdventureStore', () => {
  const adventures = new DynamoAdventureStore(doc, 'characters')

  it('says which adventures show each map, once per adventure, in one Query (VTTER-340)', async () => {
    const scene = (id: string) => ({ stage: { kind: 'map', map: { id } } })
    ddb.on(QueryCommand).resolves({ Items: [
      { id: 'adv#a1', title: 'One', scenes: [scene('m1'), scene('m1'), scene('m2'), { stage: null }] },
      { id: 'adv#a2', title: 'Two', scenes: [scene('m1')] },
      { id: 'adv#a3', title: 'Old' },
    ] })
    const uses = await adventures.mapUses(A)
    expect(uses).toEqual(new Map([['m1', [{ id: 'a1', title: 'One' }, { id: 'a2', title: 'Two' }]], ['m2', [{ id: 'a1', title: 'One' }]]]))
    expect(ddb.commandCalls(QueryCommand)).toHaveLength(1)
  })

  it('saves under an adv# sort key with a kind marker, and returns the plain id', async () => {
    const draft = parseAdventure({ title: 'The Cold Hearth', scenes: [{ id: 'a', title: 'A', type: 'social' }] })
    ddb.on(UpdateCommand).resolves({ Attributes: { ...draft, kind: 'adventure', ownerId: A, id: `adv#${ADV}`, createdAt: 'c', updatedAt: 'u' } })
    const saved = await adventures.save(A, ADV, draft)
    expect(saved.id).toBe(ADV)
    expect(saved).not.toHaveProperty('kind')

    const input = ddb.commandCalls(UpdateCommand)[0].args[0].input
    expect(input.Key).toEqual({ ownerId: A, id: `adv#${ADV}` })
    expect(input.ExpressionAttributeValues?.[':kind']).toBe('adventure')
    expect(input.ExpressionAttributeValues?.[':scenes']).toEqual(draft.scenes) // native list, not JSON text
    expect(input.UpdateExpression).toContain('#createdAt = if_not_exists(#createdAt, :now)')
  })

  it('reads with a consistent read and hides the prefix and kind', async () => {
    ddb.on(GetCommand).resolvesOnce({}).resolvesOnce({ Item: { ownerId: A, id: `adv#${ADV}`, kind: 'adventure', title: 'T' } })
    expect(await adventures.get(A, ADV)).toBeNull()
    expect(ddb.commandCalls(GetCommand)[0].args[0].input).toMatchObject({ Key: { ownerId: A, id: `adv#${ADV}` }, ConsistentRead: true })
    const got = await adventures.get(A, ADV)
    expect(got).toMatchObject({ id: ADV, title: 'T' })
    expect(got).not.toHaveProperty('kind')
  })

  it('lists only adv# items, newest first, with plain ids', async () => {
    ddb.on(QueryCommand).resolves({ Items: [
      { id: 'adv#1', title: 'Old', updatedAt: '2026-01-01T00:00:00Z' },
      { id: 'adv#2', title: 'New', updatedAt: '2026-06-01T00:00:00Z' },
    ] })
    const list = await adventures.list(A)
    expect(list.map(a => [a.id, a.title])).toEqual([['2', 'New'], ['1', 'Old']])
    const input = ddb.commandCalls(QueryCommand)[0].args[0].input
    expect(input.KeyConditionExpression).toBe('ownerId = :o AND begins_with(id, :p)')
    expect(input.ExpressionAttributeValues).toEqual({ ':o': A, ':p': 'adv#' })
  })

  it("reads an adventure or summary saved before VTTER-248 as the default GameSet's, and keeps one that names its own", async () => {
    ddb.on(GetCommand).resolvesOnce({ Item: { ownerId: A, id: `adv#${ADV}`, kind: 'adventure', title: 'T' } })
      .resolvesOnce({ Item: { ownerId: A, id: `adv#${ADV}`, kind: 'adventure', title: 'T', gameSet: 'other' } })
    expect((await adventures.get(A, ADV))?.gameSet).toBe('emberreach')
    expect((await adventures.get(A, ADV))?.gameSet).toBe('other')
    ddb.on(QueryCommand).resolves({ Items: [{ id: 'adv#1', title: 'Old', updatedAt: '2026-01-01T00:00:00Z' }] })
    expect((await adventures.list(A))[0].gameSet).toBe('emberreach')
    // The list reads gameSet with the summary, in the same one Query.
    expect(Object.values(ddb.commandCalls(QueryCommand)[0].args[0].input.ExpressionAttributeNames ?? {})).toContain('gameSet')
  })

  it('reports whether a delete removed anything', async () => {
    ddb.on(DeleteCommand).resolvesOnce({ Attributes: { id: `adv#${ADV}` } }).resolvesOnce({})
    expect(await adventures.delete(A, ADV)).toBe(true)
    expect(await adventures.delete(A, ADV)).toBe(false)
    expect(ddb.commandCalls(DeleteCommand)[0].args[0].input.Key).toEqual({ ownerId: A, id: `adv#${ADV}` })
  })
})

describe('DynamoProfileStore', () => {
  const ids = ['EMBER-AAAAA', 'EMBER-BBBBB', 'EMBER-CCCCC']
  const profiles = () => { let i = 0; return new DynamoProfileStore(doc, 'characters', () => ids[i++]) }
  const saved = { kind: 'profile', playerId: 'EMBER-AAAAA', displayName: '', gameMaster: false, createdAt: 'c', updatedAt: 'u' }

  it('returns an existing profile without claiming anything, and hides internal fields', async () => {
    ddb.on(GetCommand).resolves({ Item: { ownerId: A, id: 'profile', ...saved } })
    const p = await profiles().getOrCreate(A)
    expect(p).toEqual({ displayName: '', gameMaster: false, findable: false, playerId: 'EMBER-AAAAA', createdAt: 'c', updatedAt: 'u' })
    expect(ddb.commandCalls(UpdateCommand)).toHaveLength(0)
    expect(ddb.commandCalls(GetCommand)[0].args[0].input.ConsistentRead).toBe(true)
  })

  it('claims a unique player ID first, then creates the profile with it', async () => {
    ddb.on(GetCommand).resolves({})
    ddb.on(UpdateCommand).resolvesOnce({}).resolvesOnce({ Attributes: { ...saved } })
    const p = await profiles().getOrCreate(A)
    expect(p.playerId).toBe('EMBER-AAAAA')

    const [claim, create] = ddb.commandCalls(UpdateCommand).map(c => c.args[0].input)
    expect(claim.Key).toEqual({ ownerId: '_player', id: 'EMBER-AAAAA' })
    expect(claim.ConditionExpression).toBe('attribute_not_exists(#id)')
    expect(claim.ExpressionAttributeValues?.[':o']).toBe(A)
    expect(create.Key).toEqual({ ownerId: A, id: 'profile' })
    expect(create.ConditionExpression).toBe('attribute_not_exists(#p)')
    expect(create.ExpressionAttributeValues).toMatchObject({ ':p': 'EMBER-AAAAA', ':g': false, ':d': '', ':k': 'profile' })
  })

  it('picks another player ID when one is taken', async () => {
    ddb.on(GetCommand).resolves({})
    ddb.on(UpdateCommand)
      .rejectsOnce(conditionFailed())
      .resolvesOnce({})
      .resolvesOnce({ Attributes: { ...saved, playerId: 'EMBER-BBBBB' } })
    expect((await profiles().getOrCreate(A)).playerId).toBe('EMBER-BBBBB')
    expect(ddb.commandCalls(UpdateCommand).map(c => c.args[0].input.Key?.id)).toEqual(['EMBER-AAAAA', 'EMBER-BBBBB', 'profile'])
  })

  it('gives up with DatabaseUnavailable after repeated collisions', async () => {
    ddb.on(GetCommand).resolves({})
    ddb.on(UpdateCommand).rejects(conditionFailed())
    const s = new DynamoProfileStore(doc, 'characters', () => 'EMBER-AAAAA')
    await expect(s.getOrCreate(A)).rejects.toBeInstanceOf(DatabaseUnavailable)
  })

  it('on a lost race, releases its claimed ID and returns the winning profile', async () => {
    ddb.on(GetCommand).resolvesOnce({}).resolves({ Item: { ownerId: A, id: 'profile', ...saved, playerId: 'EMBER-WINNR' } })
    ddb.on(UpdateCommand).resolvesOnce({}).rejectsOnce(conditionFailed())
    ddb.on(DeleteCommand).resolves({})
    const p = await profiles().getOrCreate(A)
    expect(p.playerId).toBe('EMBER-WINNR')
    expect(ddb.commandCalls(DeleteCommand)[0].args[0].input.Key).toEqual({ ownerId: '_player', id: 'EMBER-AAAAA' })
  })

  it('saves and gives back the game someone picked, without touching the search index (VTTER-343)', async () => {
    ddb.on(UpdateCommand).resolves({ Attributes: { ownerId: A, id: 'profile', ...saved, gameSet: 'fissionbreak' } })
    expect(await profiles().update(A, { gameSet: 'fissionbreak' })).toEqual({ displayName: '', gameMaster: false, findable: false, gameSet: 'fissionbreak', playerId: 'EMBER-AAAAA', createdAt: 'c', updatedAt: 'u' })
    const input = ddb.commandCalls(UpdateCommand)[0].args[0].input
    expect(input.ExpressionAttributeValues).toMatchObject({ ':gameSet': 'fissionbreak' })
    expect(input.UpdateExpression).not.toContain('gsi1')
    ddb.on(GetCommand).resolves({ Item: { ownerId: A, id: 'profile', ...saved, gameSet: 'fissionbreak' } })
    expect((await profiles().getOrCreate(A)).gameSet).toBe('fissionbreak')
  })

  it('updates only the given fields, and only when the profile exists', async () => {
    ddb.on(UpdateCommand).resolves({ Attributes: { ...saved, gameMaster: true } })
    const p = await profiles().update(A, { gameMaster: true })
    expect(p.gameMaster).toBe(true)
    const input = ddb.commandCalls(UpdateCommand)[0].args[0].input
    expect(input.Key).toEqual({ ownerId: A, id: 'profile' })
    expect(input.ConditionExpression).toBe('attribute_exists(playerId)')
    expect(input.ExpressionAttributeValues).toMatchObject({ ':gameMaster': true })
    expect(input.ExpressionAttributeValues).not.toHaveProperty(':displayName')
    expect(input.ExpressionAttributeValues).not.toHaveProperty(':playerId')
  })
})

// VTTER-173: nothing rewrites the table, so a character saved under the old names is renamed as it is read.
describe('characters saved before rules v0.29', () => {
  const item = { id: `hero#${CHARACTER}`, kind: 'hero', ownerId: A, name: 'Kestrel', updatedAt: '2026-01-01T00:00:00Z' }

  it('are renamed on a single read', async () => {
    ddb.on(GetCommand).resolves({ Item: { ...item, rulesVersion: '0.9', calling: 'Warden', background: 'Deserter' } })
    expect(await store.get(A, CHARACTER)).toMatchObject({ id: CHARACTER, calling: 'Anchor', background: 'Node-war deserter' })
  })

  it('are renamed in the list, which reads only the summary fields', async () => {
    ddb.on(QueryCommand).resolves({ Items: [{ ...item, calling: 'Mender' }] })
    const [summary] = await store.list(A)
    expect(summary.calling).toBe('Flamekeeper')
    expect(summary).not.toHaveProperty('rulesVersion')
  })
})

describe('DynamoCharacterStore.writeBack (VTTER-229)', () => {
  const sheet = parseSheet({ name: 'Kestrel', wounds: ['Grace'] })
  const item = (extra: object = {}) => ({ ...sheet, kind: 'hero', ownerId: A, id: `hero#${CHARACTER}`, updatedAt: 'u1', ...extra })
  const patch = {
    set: { wounds: ['Grace', 'Might'], supplyDie: 'd6' }, remove: ['leftPlay'],
    lastWriteBack: { game: 'G', at: 'now', changes: [{ property: 'wounds', gained: 1, lost: 0 }, { property: 'supplyDie', steps: 1 }] },
  }

  it('writes only the write-back fields, on condition the record is unchanged and the key is new', async () => {
    ddb.on(GetCommand).resolves({ Item: item({ writeBacks: ['old'] }) })
    ddb.on(UpdateCommand).resolves({})
    let seen: unknown
    expect(await store.writeBack(A, CHARACTER, 'g#r', h => { seen = h; return patch })).toBe('written')
    expect(seen).not.toHaveProperty('writeBacks')
    expect(seen).not.toHaveProperty('kind')
    expect(ddb.commandCalls(GetCommand)[0].args[0].input.ConsistentRead).toBe(true)
    const input = ddb.commandCalls(UpdateCommand)[0].args[0].input
    expect(input.Key).toEqual({ ownerId: A, id: `hero#${CHARACTER}` })
    expect(input.ConditionExpression).toContain('#upd = :read')
    expect(input.ExpressionAttributeValues).toMatchObject({ ':read': 'u1', ':s0': patch.set.wounds, ':s1': 'd6', ':marks': ['old', 'g#r'] })
    expect(input.ExpressionAttributeNames).toMatchObject({ '#s0': 'wounds', '#s1': 'supplyDie', '#r0': 'leftPlay' })
    expect(input.UpdateExpression).toContain('REMOVE #r0')
    expect(input.UpdateExpression).not.toMatch(/#name|#skills/)
  })

  it('refuses a write-back that names a key or a field the store keeps for itself', async () => {
    ddb.on(GetCommand).resolves({ Item: item() })
    for (const field of ['ownerId', 'id', 'kind', 'writeBacks']) {
      await expect(store.writeBack(A, CHARACTER, 'k', () => ({ ...patch, set: { [field]: 'x' } }))).rejects.toThrow(/may not set/)
    }
    expect(ddb.commandCalls(UpdateCommand)).toHaveLength(0)
  })

  it('changes nothing when the key was written before, or the character is gone', async () => {
    ddb.on(GetCommand).resolves({ Item: item({ writeBacks: ['g#r'] }) })
    expect(await store.writeBack(A, CHARACTER, 'g#r', () => patch)).toBe('already')
    ddb.on(GetCommand).resolves({})
    expect(await store.writeBack(A, CHARACTER, 'g#r', () => patch)).toBe('missing')
    expect(ddb.commandCalls(UpdateCommand)).toHaveLength(0)
  })

  it('keeps only the newest markers', async () => {
    const many = Array.from({ length: 30 }, (_, i) => `k${i}`)
    ddb.on(GetCommand).resolves({ Item: item({ writeBacks: many }) })
    ddb.on(UpdateCommand).resolves({})
    await store.writeBack(A, CHARACTER, 'new', () => patch)
    const marks = ddb.commandCalls(UpdateCommand)[0].args[0].input.ExpressionAttributeValues?.[':marks'] as string[]
    expect(marks.at(-1)).toBe('new')
    expect(marks.length).toBeLessThan(many.length)
  })

  it('reads again when the owner saved in between, and gives up after three tries', async () => {
    ddb.on(GetCommand).resolves({ Item: item() })
    ddb.on(UpdateCommand).rejectsOnce(conditionFailed()).resolves({})
    expect(await store.writeBack(A, CHARACTER, 'k', () => patch)).toBe('written')
    expect(ddb.commandCalls(GetCommand)).toHaveLength(2)
    ddb.reset()
    ddb.on(GetCommand).resolves({ Item: item() })
    ddb.on(UpdateCommand).rejects(conditionFailed())
    await expect(store.writeBack(A, CHARACTER, 'k', () => patch)).rejects.toBeInstanceOf(DatabaseUnavailable)
  })

  it('never returns the markers from a read', async () => {
    ddb.on(GetCommand).resolves({ Item: item({ writeBacks: ['g#r'], lastWriteBack: patch.lastWriteBack }) })
    const h = await store.get(A, CHARACTER)
    expect(h).not.toHaveProperty('writeBacks')
    expect(h?.lastWriteBack).toEqual(patch.lastWriteBack)
  })
})
