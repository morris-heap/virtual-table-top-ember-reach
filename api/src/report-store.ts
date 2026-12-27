// DynamoDB implementation of ReportStore (VTTER-336). Same table as everything else:
//   (_report, report#<ISO>#<hex>)             one report: kind 'report'
//   (ratelimit#<sender>, report#<hour>)       how many a sender has sent this hour: kind 'ratelimit'
// Both expire through the table's `ttl`. Only the counter names the sender's Cognito id, and it is gone in a day. Only
// UpdateItem, which the Lambda role already grants. Nothing here reads reports, so no route can: scripts/reports.ts does.
import { UpdateCommand, type DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb'
import { REPORT_LIMITS } from '../../app/src/engine/report.ts'
import { expiry } from './chat-store.ts'
import { newMessageId } from './chat.ts'
import type { ReportStore } from './handler.ts'
import type { ReportRecord } from './report.ts'
import { guard, isConditionFailure } from './store.ts'

export const REPORT_OWNER = '_report'
export const REPORT_PREFIX = 'report#'

export class DynamoReportStore implements ReportStore {
  constructor(private db: DynamoDBDocumentClient, private table: string, private clock: () => Date = () => new Date()) {}

  async allow(sender: string): Promise<boolean> {
    const now = this.clock()
    try {
      await guard(() => this.db.send(new UpdateCommand({
        TableName: this.table,
        Key: { ownerId: `ratelimit#${sender}`, id: `report#${now.toISOString().slice(0, 13)}` },
        UpdateExpression: 'SET #kind = :k, #ttl = :ttl ADD #n :one',
        ConditionExpression: 'attribute_not_exists(#n) OR #n < :max',
        ExpressionAttributeNames: { '#kind': 'kind', '#ttl': 'ttl', '#n': 'count' },
        ExpressionAttributeValues: { ':k': 'ratelimit', ':ttl': expiry(now, 1), ':one': 1, ':max': REPORT_LIMITS.perHour },
      })))
      return true
    } catch (err) {
      if (isConditionFailure(err)) return false
      throw err
    }
  }

  async add(report: ReportRecord): Promise<void> {
    const now = this.clock()
    const item = {
      kind: 'report', ttl: expiry(now, REPORT_LIMITS.keptDays), createdAt: now.toISOString(),
      // `kind` is what every item in the table has, so the report's own is `about`.
      about: report.kind, text: report.text, playerId: report.playerId, page: report.page, appVersion: report.appVersion,
      browser: report.browser, screen: report.screen,
      ...(report.gameSet ? { gameSet: report.gameSet } : {}),
      ...(report.gameSetVersion ? { gameSetVersion: report.gameSetVersion } : {}),
    }
    const fields = Object.entries(item)
    await guard(() => this.db.send(new UpdateCommand({
      TableName: this.table,
      Key: { ownerId: REPORT_OWNER, id: REPORT_PREFIX + newMessageId(now) },
      UpdateExpression: `SET ${fields.map(([f]) => `#${f} = :${f}`).join(', ')}`,
      ExpressionAttributeNames: Object.fromEntries(fields.map(([f]) => [`#${f}`, f])),
      ExpressionAttributeValues: Object.fromEntries(fields.map(([f, v]) => [`:${f}`, v])),
    })))
  }
}
