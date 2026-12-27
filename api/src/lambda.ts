// AWS Lambda entry point (API Gateway HTTP API, payload format 2.0). Turns the event into a fetch
// Request, runs the pure handler, and turns the Response back into an API Gateway result.
// See docs/adr/0003-backend-dynamodb-lambda.md.
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { S3Client } from '@aws-sdk/client-s3'
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb'
import type { APIGatewayProxyEventV2 } from 'aws-lambda'
import { cognitoVerifier } from './auth.ts'
import { handle, type Deps } from './handler.ts'
import { DynamoChatStore } from './chat-store.ts'
import { DynamoLogStore } from './log-store.ts'
import { DynamoFriendStore } from './friend-store.ts'
import { DynamoGameStore } from './game-store.ts'
import { DynamoConnectionStore, DynamoLiveStore } from './live-store.ts'
import { apiGatewayPost, nudgeTable } from './notify.ts'
import { DynamoPresenceStore } from './presence-store.ts'
import { DynamoReportStore } from './report-store.ts'
import { toRequest, toResult } from './http.ts'
import { S3PortraitStore } from './portrait-store.ts'
import { DynamoMapStore } from './map-store.ts'
import { DynamoMythosStore } from './mythos-store.ts'
import { DynamoSagaStore } from './saga-store.ts'
import { DynamoAdventureStore, DynamoCharacterStore, DynamoProfileStore } from './store.ts'

export { toRequest, toResult } from './http.ts'

export function makeHandler(deps: Deps) {
  return async (event: APIGatewayProxyEventV2) => toResult(await handle(toRequest(event), deps))
}

// Created once per execution environment and reused across invocations.
const db = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } })
const table = process.env.TABLE_NAME ?? 'vtter-game'
// The live table (VTTER-87, ADR 0017). LIVE_MANAGEMENT_URL is the WebSocket stage's https endpoint, for PostToConnection;
// LIVE_SOCKET_URL is the wss:// address handed to the app with a ticket. Both come from EmberreachApi.
const sockets = new DynamoConnectionStore(db, table)
const managementUrl = process.env.LIVE_MANAGEMENT_URL
const post = managementUrl ? apiGatewayPost(managementUrl) : null
const deps: Deps = {
  store: new DynamoCharacterStore(db, table),
  profiles: new DynamoProfileStore(db, table),
  adventures: new DynamoAdventureStore(db, table),
  maps: new DynamoMapStore(db, table),
  sagas: new DynamoSagaStore(db, table),
  mythos: new DynamoMythosStore(db, table),
  games: new DynamoGameStore(db, table),
  friends: new DynamoFriendStore(db, table),
  chat: new DynamoChatStore(db, table),
  log: new DynamoLogStore(db, table),
  presence: new DynamoPresenceStore(db, table),
  reports: new DynamoReportStore(db, table),
  live: {
    store: new DynamoLiveStore(db, table),
    nudge: async (gameId, memberIds, message) => { if (post) await nudgeTable(sockets, post, gameId, memberIds, message) },
    socketUrl: process.env.LIVE_SOCKET_URL || null,
  },
  portraits: new S3PortraitStore(new S3Client({}), process.env.PORTRAIT_BUCKET ?? 'missing-portrait-bucket'),
  allowedOrigins: (process.env.ALLOWED_ORIGINS ?? '').split(',').map(s => s.trim()).filter(Boolean),
  verifyToken: cognitoVerifier(process.env.USER_POOL_ID, process.env.USER_POOL_CLIENT_ID),
}

export const handler = makeHandler(deps)
