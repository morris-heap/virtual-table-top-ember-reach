// The live table's WebSocket function (VTTER-87, docs/adr/0017-live-shared-table.md): API Gateway WebSocket routes
// $connect, $disconnect and $default. It only keeps track of who has a socket open on which Game. It never sends state:
// the REST function nudges sockets after a change, and each page fetches its own view over REST.
//
// A browser can't put an Authorization header on a WebSocket, and a Cognito token in a URL would land in logs. So the page
// first asks the REST API for a ticket (POST /games/:id/live/ticket, members only), and opens the socket with
// `?ticket=<32 hex>`. The ticket names the member and the Game, works once, and expires in seconds.
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb'
import { DynamoGameStore } from './game-store.ts'
import type { GameStore } from './handler.ts'
import { DynamoConnectionStore } from './live-store.ts'

/** The parts of an API Gateway WebSocket event this function reads. */
export interface SocketEvent {
  requestContext: { routeKey: string; connectionId: string }
  headers?: Record<string, string | undefined>
  queryStringParameters?: Record<string, string | undefined> | null
}

export interface SocketDeps {
  sockets: Pick<DynamoConnectionStore, 'takeTicket' | 'connect' | 'disconnect'>
  games: Pick<GameStore, 'getForMember'>
  allowedOrigins: string[]
  now?: () => number
}

const result = (statusCode: number) => ({ statusCode })

export async function handleSocket(event: SocketEvent, deps: SocketDeps): Promise<{ statusCode: number }> {
  const { routeKey, connectionId } = event.requestContext
  const now = deps.now?.() ?? Date.now()
  try {
    if (routeKey === '$connect') {
      // Only the app's own pages may open a socket. Browsers always send Origin on a WebSocket handshake.
      const origin = event.headers?.origin ?? event.headers?.Origin
      if (!origin || !deps.allowedOrigins.includes(origin)) return result(403)
      const claim = await deps.sockets.takeTicket(event.queryStringParameters?.ticket ?? '', now)
      if (!claim) return result(401)
      // Still a member? The ticket is seconds old, but a GM may have removed them in between.
      if (!(await deps.games.getForMember(claim.memberId, claim.gameId))) return result(403)
      await deps.sockets.connect(connectionId, claim.gameId, claim.memberId, now)
      return result(200)
    }
    if (routeKey === '$disconnect') {
      await deps.sockets.disconnect(connectionId)
      return result(200)
    }
    // $default: the page's keep-alive ping. Any message resets API Gateway's idle timer, so there is nothing to do.
    return result(200)
  } catch (err) {
    console.error('Socket route failed', routeKey, err)
    return result(500)
  }
}

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } })
const table = process.env.TABLE_NAME ?? 'vtter-game'
const deps: SocketDeps = {
  sockets: new DynamoConnectionStore(db, table),
  games: new DynamoGameStore(db, table),
  allowedOrigins: (process.env.ALLOWED_ORIGINS ?? '').split(',').map(s => s.trim()).filter(Boolean),
}

export const handler = (event: SocketEvent) => handleSocket(event, deps)
