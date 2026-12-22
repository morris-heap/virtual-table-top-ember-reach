// The throwaway database: DynamoDB's API in memory, with the one table the API uses (infra/lib/data-stack.ts).
import { createRequire } from 'node:module'
import { join } from 'node:path'
import dynalite from 'dynalite'

export const TABLE = 'screens'

export async function startDb(root) {
  const server = dynalite({ createTableMs: 0 })
  await new Promise((ok, no) => server.listen(0, '127.0.0.1', e => (e ? no(e) : ok())))
  const url = `http://127.0.0.1:${server.address().port}`
  const { DynamoDBClient, CreateTableCommand, waitUntilTableExists } = createRequire(join(root, 'api/package.json'))('@aws-sdk/client-dynamodb')
  const client = new DynamoDBClient({ endpoint: url, region: 'us-east-2', credentials: { accessKeyId: 'none', secretAccessKey: 'none' } })
  const S = n => ({ AttributeName: n, AttributeType: 'S' })
  const key = (hash, range) => [{ AttributeName: hash, KeyType: 'HASH' }, { AttributeName: range, KeyType: 'RANGE' }]
  await client.send(new CreateTableCommand({
    TableName: TABLE, BillingMode: 'PAY_PER_REQUEST',
    AttributeDefinitions: [S('ownerId'), S('id'), S('gsi1pk'), S('gsi1sk')],
    KeySchema: key('ownerId', 'id'),
    GlobalSecondaryIndexes: [{ IndexName: 'gsi1', KeySchema: key('gsi1pk', 'gsi1sk'), Projection: { ProjectionType: 'ALL' } }],
  }))
  await waitUntilTableExists({ client, maxWaitTime: 10, minDelay: 0.1, maxDelay: 0.5 }, { TableName: TABLE })
  client.destroy()
  return { url, stop: () => server.close() }
}
