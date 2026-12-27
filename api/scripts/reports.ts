// Reads the problem reports testers sent from the app (VTTER-336), oldest first, with your AWS CLI profile. It only reads.
//
//   npm run reports                          # the last 7 days
//   npm run reports -- --since 2026-12-27    # from that day (UTC) on
//   npm run reports -- --json                # as JSON
//
// This is the only way to read them: no API route returns one.
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, paginateQuery } from '@aws-sdk/lib-dynamodb'
import { REPORT_KINDS } from '../../app/src/engine/report.ts'
import app from '../../data/app.json'
import { REPORT_OWNER, REPORT_PREFIX } from '../src/report-store.ts'

const args = process.argv.slice(2)
const at = args.indexOf('--since')
const since = at >= 0 ? args[at + 1] ?? '' : new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
if (!/^\d{4}-\d\d-\d\d/.test(since)) {
  console.error('Give a day after --since, such as 2026-12-27.')
  process.exit(2)
}

process.env.AWS_PROFILE ??= app.devAwsProfile
process.env.AWS_REGION ??= 'us-east-2'
const db = DynamoDBDocumentClient.from(new DynamoDBClient({}))

const reports: Record<string, unknown>[] = []
for await (const page of paginateQuery({ client: db }, {
  TableName: process.env.TABLE_NAME ?? 'vtter-game',
  KeyConditionExpression: 'ownerId = :o AND id BETWEEN :from AND :to',
  // `~` sorts after every digit a time starts with.
  ExpressionAttributeValues: { ':o': REPORT_OWNER, ':from': REPORT_PREFIX + since, ':to': `${REPORT_PREFIX}~` },
})) reports.push(...(page.Items ?? []))

if (args.includes('--json')) {
  console.log(JSON.stringify(reports.map(({ ownerId: _, kind: __, ttl: ___, ...r }) => r), null, 2))
} else {
  for (const r of reports) {
    console.log(`${r.createdAt}  ${REPORT_KINDS.find(k => k.id === r.about)?.label ?? r.about}  from ${r.playerId}`)
    console.log(`  ${r.page}${r.gameSet ? `  (${r.gameSet} ${r.gameSetVersion ?? ''})` : ''}  app ${r.appVersion}  ${r.screen}`)
    console.log(`  ${r.browser}`)
    console.log(`${String(r.text).replace(/^/gm, '    ')}\n`)
  }
  console.log(`${reports.length} report${reports.length === 1 ? '' : 's'} since ${since.slice(0, 10)}`)
}
