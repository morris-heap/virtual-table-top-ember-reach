import { describe, expect, it, vi } from 'vitest'
import { errorMessage, jsonInit, request } from './request.ts'

describe('jsonInit', () => {
  it('sends the bearer token and no body for a GET', () => {
    expect(jsonInit('GET', 'abc')).toEqual({ method: 'GET', headers: { Authorization: 'Bearer abc' }, body: undefined })
  })
  it('sends JSON with a content type for a PUT', () => {
    expect(jsonInit('PUT', 'abc', { gameMaster: true })).toEqual({
      method: 'PUT',
      headers: { Authorization: 'Bearer abc', 'Content-Type': 'application/json' },
      body: '{"gameMaster":true}',
    })
  })
  it('never puts a user id in the request: the API reads it from the token', () => {
    expect(JSON.stringify(jsonInit('GET', 'abc'))).not.toMatch(/owner|user/i)
  })
})

describe('errorMessage', () => {
  const res = (status: number, body: unknown) => ({ status, json: async () => body })

  it("uses the API's own message when there is one", async () => {
    expect(await errorMessage(res(400, { error: 'title must be 1-80 characters' }))).toBe('title must be 1-80 characters')
  })
  it('falls back to a plain line for the status', async () => {
    expect(await errorMessage(res(401, {}))).toMatch(/Sign in again/)
    expect(await errorMessage(res(503, {}))).toMatch(/busy/)
    expect(await errorMessage(res(500, {}))).toBe('Something went wrong (500).')
  })
  it('copes with a body that is not JSON', async () => {
    expect(await errorMessage({ status: 502, json: async () => { throw new Error('html') } })).toBe('Something went wrong (502).')
  })
})

describe('request, when the API is too busy (VTTER-279)', () => {
  const answer = (status: number, body: unknown = {}, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers })
  const token = async () => 'abc'
  const refused = () => { throw new TypeError('Failed to fetch') }
  /** A server that gives these answers in turn, and the waits between them. */
  function server(...answers: (() => Response)[]) {
    const waits: number[] = []
    const fetcher = vi.fn<typeof fetch>(async () => (answers.length > 1 ? answers.shift()! : answers[0])())
    return { fetcher, waits, tools: { fetcher, wait: async (ms: number) => { waits.push(ms) }, random: () => 0, online: () => true } }
  }

  it('tries a read again until it gets through, waiting longer each time', async () => {
    const { fetcher, waits, tools } = server(refused, () => answer(429), () => answer(503), () => answer(200, { ok: true }))
    expect(await request('/games', 'GET', token, undefined, tools)).toEqual({ ok: true })
    expect(fetcher).toHaveBeenCalledTimes(4)
    expect(waits).toEqual([...waits].sort((a, b) => a - b))
    expect(new Set(waits).size).toBe(3)
  })
  it('spreads the waits, so people who arrived together do not return together', async () => {
    const early = server(refused, () => answer(200)), late = server(refused, () => answer(200))
    await request('/games', 'GET', token, undefined, early.tools)
    await request('/games', 'GET', token, undefined, { ...late.tools, random: () => 0.9 })
    expect(late.waits[0]).toBeGreaterThan(early.waits[0])
  })
  it('gives up after a few tries, and does not blame only the connection', async () => {
    const { fetcher, tools } = server(refused)
    await expect(request('/games', 'GET', token, undefined, tools)).rejects.toMatchObject({ status: 0, message: expect.stringMatching(/busy/) })
    expect(fetcher).toHaveBeenCalledTimes(4)
  })
  it('says to check the connection, at once, when the browser knows it is offline', async () => {
    const { fetcher, tools } = server(refused)
    await expect(request('/games', 'GET', token, undefined, { ...tools, online: () => false })).rejects.toThrow(/Check your connection/)
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
  it.each(['PUT', 'POST', 'DELETE'])('never repeats a %s that may have been carried out', async method => {
    for (const lost of [refused, () => answer(503)]) {
      const { fetcher, tools } = server(lost)
      await expect(request('/games', method, token, {}, tools)).rejects.toThrow(/busy/)
      expect(fetcher).toHaveBeenCalledTimes(1)
    }
  })
  it('repeats any method the gateway refused with a 429, which never reached the API', async () => {
    const { fetcher, tools } = server(() => answer(429, { message: 'Too Many Requests' }), () => answer(200, { sent: 1 }))
    expect(await request('/games', 'POST', token, {}, tools)).toEqual({ sent: 1 })
    expect(fetcher).toHaveBeenCalledTimes(2)
  })
  it("hands back the API's own refusals, which say when to return", async () => {
    const { fetcher, tools } = server(() => answer(429, { error: 'You are searching too fast.' }, { 'Retry-After': '30' }))
    await expect(request('/players', 'GET', token, undefined, tools)).rejects.toMatchObject({ message: 'You are searching too fast.', retryAfter: 30000 })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
  it('still refreshes an expired token once while it is trying again', async () => {
    const { tools } = server(() => answer(401), refused, () => answer(200, { ok: true }))
    const forced: (boolean | undefined)[] = []
    expect(await request('/games', 'GET', async force => { forced.push(force); return 'abc' }, undefined, tools)).toEqual({ ok: true })
    expect(forced).toEqual([false, true, false])
  })
})
