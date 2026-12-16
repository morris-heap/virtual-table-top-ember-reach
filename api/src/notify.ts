// Nudging a table (VTTER-87, docs/adr/0017-live-shared-table.md). After a change is saved, every socket open on that Game's
// page is told "the Game changed", and each page fetches its own view over REST. A nudge never carries state, so what a
// member may see is decided in one place, the REST read, and a socket can leak nothing.
import { ApiGatewayManagementApiClient, GoneException, PostToConnectionCommand } from '@aws-sdk/client-apigatewaymanagementapi'
import type { Connection } from './live-store.ts'
import type { LiveNudge } from './live.ts'

/** What fan-out needs from the connection store, so a test can hand in a fake. */
export interface Sockets {
  list(gameId: string): Promise<Connection[]>
  drop(gameId: string, connectionId: string): Promise<void>
}

/** Sends one message to one socket, and answers `gone` for a socket that has closed. */
export type Post = (connectionId: string, data: string) => Promise<'ok' | 'gone'>

/**
 * Send `message` to each socket on the Game held by a current member. A socket whose member has left or been removed is
 * dropped without a message, and so is one API Gateway says is gone. One failed socket never stops the others.
 */
export async function nudgeTable(sockets: Sockets, post: Post, gameId: string, memberIds: string[], message: LiveNudge) {
  const members = new Set(memberIds)
  const data = JSON.stringify(message)
  const open = await sockets.list(gameId)
  await Promise.allSettled(open.map(async c => {
    if (!members.has(c.memberId)) return sockets.drop(gameId, c.connectionId)
    if ((await post(c.connectionId, data)) === 'gone') await sockets.drop(gameId, c.connectionId)
  }))
}

/** `Post` through the WebSocket API's management endpoint (https://<api>.execute-api.<region>.amazonaws.com/<stage>). */
export function apiGatewayPost(endpoint: string): Post {
  const client = new ApiGatewayManagementApiClient({ endpoint })
  return async (connectionId, data) => {
    try {
      await client.send(new PostToConnectionCommand({ ConnectionId: connectionId, Data: new TextEncoder().encode(data) }))
      return 'ok'
    } catch (err) {
      if (err instanceof GoneException || (err as { name?: string }).name === 'GoneException') return 'gone'
      throw err
    }
  }
}
