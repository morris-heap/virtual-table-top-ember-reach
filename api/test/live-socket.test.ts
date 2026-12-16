// The WebSocket function and the fan-out (VTTER-87, ADR 0017).
import { describe, expect, it } from 'vitest'
import { handleSocket, type SocketDeps, type SocketEvent } from '../src/live-lambda.ts'
import { nudgeTable, type Sockets } from '../src/notify.ts'

const ORIGIN = 'https://emberreach.morris-heap.com'
const ANA = 'sub-ana'
const G1 = '11111111-1111-4111-8111-111111111111'
const TICKET = 'a'.repeat(32)

function deps(opts: { ticket?: { memberId: string; gameId: string } | null; member?: boolean } = {}) {
  const log: string[] = []
  const d: SocketDeps = {
    sockets: {
      takeTicket: async t => { log.push(`take ${t}`); return opts.ticket === undefined ? { memberId: ANA, gameId: G1 } : opts.ticket },
      connect: async (c, g, m) => { log.push(`connect ${c} ${g} ${m}`) },
      disconnect: async c => { log.push(`disconnect ${c}`) },
    },
    games: { getForMember: async () => (opts.member === false ? null : ({ id: G1 } as never)) },
    allowedOrigins: [ORIGIN],
    now: () => 1,
  }
  return { d, log }
}

const connect = (headers: Record<string, string> = { origin: ORIGIN }, ticket: string | null = TICKET): SocketEvent => ({
  requestContext: { routeKey: '$connect', connectionId: 'conn=1' }, headers, queryStringParameters: ticket === null ? null : { ticket },
})

describe('handleSocket', () => {
  it('opens a socket for a member with a good ticket from the app’s own origin', async () => {
    const { d, log } = deps()
    expect(await handleSocket(connect(), d)).toEqual({ statusCode: 200 })
    expect(log).toEqual([`take ${TICKET}`, `connect conn=1 ${G1} ${ANA}`])
  })

  it('refuses another origin, or none, before touching the ticket', async () => {
    for (const headers of [{ origin: "https://evil.example" }, {}] as Record<string, string>[]) {
      const { d, log } = deps()
      expect(await handleSocket(connect(headers), d)).toEqual({ statusCode: 403 })
      expect(log).toEqual([])
    }
  })

  it('refuses a missing, used or expired ticket', async () => {
    const { d, log } = deps({ ticket: null })
    expect(await handleSocket(connect(undefined, null), d)).toEqual({ statusCode: 401 })
    expect(log).toEqual(['take '])
  })

  it('refuses a ticket whose member was removed since it was issued', async () => {
    const { d, log } = deps({ member: false })
    expect(await handleSocket(connect(), d)).toEqual({ statusCode: 403 })
    expect(log.some(l => l.startsWith('connect'))).toBe(false)
  })

  it('forgets a socket when it closes, and accepts pings', async () => {
    const { d, log } = deps()
    expect(await handleSocket({ requestContext: { routeKey: '$disconnect', connectionId: 'conn=1' } }, d)).toEqual({ statusCode: 200 })
    expect(await handleSocket({ requestContext: { routeKey: '$default', connectionId: 'conn=1' } }, d)).toEqual({ statusCode: 200 })
    expect(log).toEqual(['disconnect conn=1'])
  })
})

describe('nudgeTable', () => {
  function table(open: { connectionId: string; memberId: string }[]) {
    const dropped: string[] = []
    const sockets: Sockets = { list: async () => open, drop: async (_g, c) => { dropped.push(c) } }
    return { sockets, dropped }
  }

  it('posts the message to each current member’s socket', async () => {
    const { sockets, dropped } = table([{ connectionId: 'a', memberId: 'gm' }, { connectionId: 'b', memberId: ANA }])
    const sent: [string, string][] = []
    await nudgeTable(sockets, async (c, data) => { sent.push([c, data]); return 'ok' }, G1, ['gm', ANA], { type: 'changed', rev: 7 })
    expect(sent).toEqual([['a', '{"type":"changed","rev":7}'], ['b', '{"type":"changed","rev":7}']])
    expect(dropped).toEqual([])
  })

  it('drops a removed member’s socket without a message, and a socket that is gone', async () => {
    const { sockets, dropped } = table([{ connectionId: 'old', memberId: 'removed' }, { connectionId: 'gone', memberId: ANA }])
    const sent: string[] = []
    await nudgeTable(sockets, async c => { sent.push(c); return 'gone' }, G1, [ANA], { type: 'roster' })
    expect(sent).toEqual(['gone'])
    expect(dropped.sort()).toEqual(['gone', 'old'])
  })

  it('keeps going when one socket fails', async () => {
    const { sockets } = table([{ connectionId: 'bad', memberId: ANA }, { connectionId: 'good', memberId: ANA }])
    const sent: string[] = []
    await nudgeTable(sockets, async c => { if (c === 'bad') throw new Error('boom'); sent.push(c); return 'ok' }, G1, [ANA], { type: 'roster' })
    expect(sent).toEqual(['good'])
  })
})
