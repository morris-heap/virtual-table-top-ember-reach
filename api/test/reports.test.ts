// Problem reports (VTTER-336): what is stored, what never is, and that no route gives one back.
import { ConditionalCheckFailedException, DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { mockClient } from 'aws-sdk-client-mock'
import { beforeEach, describe, expect, it } from 'vitest'
import { versionOf } from '../../app/src/engine/about.ts'
import { REPORT_LIMITS } from '../../app/src/engine/report.ts'
import shipped from '../../data/gamesets/shipped.json'
import type { GameRecord } from '../src/game.ts'
import { handle, type Deps, type ReportStore } from '../src/handler.ts'
import { DynamoReportStore } from '../src/report-store.ts'
import type { ReportRecord } from '../src/report.ts'

const ANA = 'sub-ana-0001'
const BEN = 'sub-ben-0002'
const G1 = '11111111-1111-4111-8111-111111111111'
/** Not the default GameSet, so a report that guessed would be wrong. */
const GAME_SET = Object.keys(shipped.gameSets).at(-1)!
const IDS: Record<string, string> = { [ANA]: 'EMBER-AAAAAA', [BEN]: 'EMBER-BBBBBB' }

class MemoryReports implements ReportStore {
  kept: ReportRecord[] = []
  sent: Record<string, number> = {}
  async allow(sender: string) { return (this.sent[sender] = (this.sent[sender] ?? 0) + 1) <= REPORT_LIMITS.perHour }
  async add(report: ReportRecord) { this.kept.push(report) }
}

let reports: MemoryReports
beforeEach(() => { reports = new MemoryReports() })

const game = { id: G1, ownerId: BEN, memberIds: [BEN, ANA], gameSet: GAME_SET } as unknown as GameRecord
const call = (method: string, path: string, body?: unknown, as: string | null = ANA, extra: Partial<Deps> = {}) => handle(
  new Request(`https://api.example${path}`, {
    method, headers: as ? { Authorization: `Bearer token-${as}` } : {}, body: body === undefined ? undefined : JSON.stringify(body),
  }),
  {
    reports, allowedOrigins: [], verifyToken: async (t: string) => t.slice('token-'.length),
    profiles: { getOrCreate: async (id: string) => ({ playerId: IDS[id], displayName: 'ana@example.com' }) },
    games: { getForMember: async (who: string, id: string) => (id === G1 && game.memberIds.includes(who) ? game : null) },
    ...extra,
  } as unknown as Deps,
)
const report = { kind: 'bug', text: 'The turn never ended', page: `/games/${G1}`, appVersion: 'd384579', browser: 'Mozilla/5.0', screen: '390 × 844' }

describe('POST /reports', () => {
  it("stores what was sent, with the sender's public id and the Game's GameSet and version", async () => {
    const res = await call('POST', '/reports', report)
    expect(res.status).toBe(204)
    expect(await res.text()).toBe('')
    expect(reports.kept).toEqual([{ ...report, playerId: IDS[ANA], gameSet: GAME_SET, gameSetVersion: versionOf(GAME_SET) }])
    expect(versionOf(GAME_SET)).toBeTruthy()
  })

  it('takes the sender from the sign-in and the GameSet from the Game, whatever the request says', async () => {
    await call('POST', '/reports', { ...report, ownerId: BEN, playerId: IDS[BEN], gameSet: 'made-up', gameSetVersion: '9', sheet: { name: 'Kite' }, chat: ['hi'] })
    expect(reports.kept).toEqual([{ ...report, playerId: IDS[ANA], gameSet: GAME_SET, gameSetVersion: versionOf(GAME_SET) }])
  })

  it('keeps no Cognito id, email, token or query, wherever they were put', async () => {
    const token = 'eyJhbGciOi.eyJzdWIiOi.c2lnbmF0dXJl'
    await call('POST', '/reports', {
      ...report, text: `I am ${ANA}, ana@example.com, ${token}`, page: `/games/${G1}?code=${token}`, browser: `Mozilla ana@example.com ${token}`,
    })
    const stored = JSON.stringify(reports.kept)
    for (const secret of [ANA, 'ana@example.com', token, 'code=']) expect(stored).not.toContain(secret)
    expect(reports.kept[0].page).toBe(`/games/${G1}`)
  })

  it("names no GameSet away from a Game, or for a Game the sender isn't in", async () => {
    await call('POST', '/reports', { ...report, page: '/maps' })
    await call('POST', '/reports', { ...report, page: '/games/22222222-2222-4222-8222-222222222222' })
    expect(reports.kept.map(r => [r.gameSet, r.gameSetVersion])).toEqual([[undefined, undefined], [undefined, undefined]])
  })

  it('refuses no text, too much text and an unknown kind, and counts none of them', async () => {
    for (const bad of [{ text: ' \n ' }, { text: 7 }, { text: 'x'.repeat(REPORT_LIMITS.textMax + 1) }, { kind: 'other' }]) {
      expect((await call('POST', '/reports', { ...report, ...bad })).status).toBe(400)
    }
    expect(reports.sent).toEqual({})
    expect((await call('POST', '/reports', { ...report, text: 'x'.repeat(REPORT_LIMITS.textMax) })).status).toBe(204)
  })

  it('stops one person at the hourly limit, and nobody else', async () => {
    for (let i = 0; i < REPORT_LIMITS.perHour; i++) expect((await call('POST', '/reports', report)).status).toBe(204)
    const res = await call('POST', '/reports', report)
    expect(res.status).toBe(429)
    expect(res.headers.get('Retry-After')).toBeTruthy()
    expect(reports.kept).toHaveLength(REPORT_LIMITS.perHour)
    expect((await call('POST', '/reports', report, BEN)).status).toBe(204)
  })

  it('needs a sign-in', async () => {
    expect((await call('POST', '/reports', report, null)).status).toBe(401)
    expect(reports.kept).toEqual([])
  })
})

it('has no route that reads, changes or deletes a report, for a player or a GM', async () => {
  await call('POST', '/reports', report)
  for (const as of [ANA, BEN]) {
    for (const method of ['GET', 'PUT', 'DELETE']) expect((await call(method, '/reports', method === 'PUT' ? report : undefined, as)).status).toBe(405)
    expect((await call('GET', '/reports/1', undefined, as)).status).toBe(404)
  }
})

describe('DynamoReportStore', () => {
  const ddb = mockClient(DynamoDBDocumentClient)
  const now = new Date('2026-12-27T18:30:00.000Z')
  const store = new DynamoReportStore(DynamoDBDocumentClient.from(new DynamoDBClient({ region: 'us-east-2' })), 'vtter-game', () => now)
  beforeEach(() => { ddb.reset(); ddb.on(UpdateCommand).resolves({}) })

  it('keeps a report in a partition of its own, with a kind and the day it expires', async () => {
    await store.add({ ...report, kind: 'bug', playerId: IDS[ANA], gameSet: GAME_SET, gameSetVersion: '1.2' })
    const { Key, ExpressionAttributeValues: values } = ddb.commandCalls(UpdateCommand)[0].args[0].input
    expect(Key).toEqual({ ownerId: '_report', id: expect.stringMatching(/^report#2026-12-27T18:30:00\.000Z#[0-9a-f]{8}$/) })
    expect(values).toMatchObject({ ':kind': 'report', ':about': 'bug', ':text': report.text, ':playerId': IDS[ANA], ':gameSet': GAME_SET, ':createdAt': now.toISOString() })
    expect(values![':ttl']).toBe(now.getTime() / 1000 + REPORT_LIMITS.keptDays * 24 * 60 * 60)
    expect(values).not.toHaveProperty(':gsi1pk')
  })

  it('counts by the hour, and says no once the count is refused', async () => {
    expect(await store.allow(ANA)).toBe(true)
    const { Key, ExpressionAttributeValues: values } = ddb.commandCalls(UpdateCommand)[0].args[0].input
    expect(Key).toEqual({ ownerId: `ratelimit#${ANA}`, id: 'report#2026-12-27T18' })
    expect(values![':max']).toBe(REPORT_LIMITS.perHour)
    ddb.on(UpdateCommand).rejects(new ConditionalCheckFailedException({ message: 'no', $metadata: {} }))
    expect(await store.allow(ANA)).toBe(false)
  })
})
