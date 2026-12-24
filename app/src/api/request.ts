// Pure helpers for talking to the API. Kept free of config and browser globals so they are unit-testable.

export class ApiError extends Error {
  retryAfter = 5000
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

/** Waits between tries when the API was too busy to take a request (VTTER-279). Each is stretched at random, up to double. */
const RETRY_MS = [300, 700, 1500]
/** No answer reads the same to a browser whether the connection is down or the gateway refused the request, so say both. */
const NO_ANSWER = "The server didn't answer. It may be busy, or your connection may be down. Try again in a moment."

export interface RequestTools {
  fetcher?: typeof fetch
  wait?: (ms: number) => Promise<void>
  random?: () => number
  /** False only when the browser knows it has no connection, so trying again is pointless. */
  online?: () => boolean
}

/**
 * One call to the API. A request the shared limit refused is tried again a few times, further apart each time and at
 * random, so a group that arrived together doesn't come back together (VTTER-279).
 *
 * - A 429 from the gateway never reached the API, so any method is safe to repeat. The API's own 429s (search, chat)
 *   carry `Retry-After` and go back to the caller.
 * - No answer at all, or a 503, may come after the work was done, so only a GET is repeated.
 */
export async function request<T>(
  url: string, method: string, token: (force?: boolean) => Promise<string | null>, body?: unknown,
  { fetcher = fetch, wait = ms => new Promise(done => setTimeout(done, ms)), random = Math.random, online = () => navigator.onLine !== false }: RequestTools = {},
): Promise<T> {
  let refreshed = false, force = false
  for (let tries = 0; ;) {
    const access = await token(force)
    force = false
    if (!access) throw new ApiError('Your session expired. Sign in again.', 401)
    const again = async () => {
      if (tries >= RETRY_MS.length) return false
      await wait(RETRY_MS[tries++] * (1 + random()))
      return true
    }
    let res: Response
    try { res = await fetcher(url, jsonInit(method, access, body)) }
    catch {
      if (method === 'GET' && online() && await again()) continue
      throw new ApiError(online() ? NO_ANSWER : "Can't reach the server. Check your connection.", 0)
    }
    if (res.status === 401 && !refreshed) {
      refreshed = force = true
      continue
    }
    if (!res.ok) {
      const retry = res.headers.get('Retry-After')
      if (!retry && (res.status === 429 || (res.status === 503 && method === 'GET')) && await again()) continue
      const error = new ApiError(res.status === 401 ? 'Your session expired. Sign in again.' : await errorMessage(res), res.status)
      if (retry) {
        const ms = /^\d+$/.test(retry) ? Number(retry) * 1000 : Date.parse(retry) - Date.now()
        if (Number.isFinite(ms)) error.retryAfter = Math.max(1000, ms)
      }
      throw error
    }
    return res.status === 204 ? undefined as T : await res.json() as T
  }
}

/** fetch options for a call with a bearer token and an optional JSON body. */
export function jsonInit(method: string, token: string, body?: unknown): RequestInit {
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  return { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }
}

/** The API's `{ "error": "..." }` message if it sent one, otherwise a generic line for the status. */
export async function errorMessage(res: Pick<Response, 'status' | 'json'>): Promise<string> {
  try {
    const body = (await res.json()) as { error?: unknown }
    if (typeof body.error === 'string' && body.error) return body.error
  } catch {
    // Not JSON: fall through.
  }
  if (res.status === 401) return 'Your session expired. Sign in again.'
  if (res.status === 429 || res.status === 503) return 'The server is busy. Try again in a moment.'
  return `Something went wrong (${res.status}).`
}
