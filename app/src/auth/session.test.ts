import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { currentUser, getAccessToken } from './session.ts'

const cfg = { domain: 'login.example.test', clientId: 'client', redirectUri: 'https://app.example.test/' }
const idToken = `x.${btoa(JSON.stringify({ sub: 'account-a', name: 'Tester' }))}.x`
let data: Map<string, string>
beforeEach(() => {
  data = new Map([['emberreach.auth.tokens', JSON.stringify({ accessToken: 'old', idToken, refreshToken: 'refresh', expiresAt: Date.now() + 3600000 })]])
  vi.stubGlobal('sessionStorage', { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => data.set(key, value), removeItem: (key: string) => data.delete(key) })
})
afterEach(() => vi.unstubAllGlobals())
it('forces refresh for a rejected token even when its expiry is in the future', async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ access_token: 'new', id_token: idToken, expires_in: 3600 })))
  vi.stubGlobal('fetch', fetcher)
  expect(await getAccessToken(cfg)).toBe('old')
  expect(fetcher).not.toHaveBeenCalled()
  expect(await getAccessToken(cfg, true)).toBe('new')
  expect(fetcher.mock.calls[0][1].body.get('grant_type')).toBe('refresh_token')
})
it('shares concurrent refreshes', async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ access_token: 'new', id_token: idToken })))
  vi.stubGlobal('fetch', fetcher)
  expect(await Promise.all([getAccessToken(cfg, true), getAccessToken(cfg, true)])).toEqual(['new', 'new'])
  expect(fetcher).toHaveBeenCalledTimes(1)
})
it('retains the account identity when refresh is unreachable or revoked', async () => {
  const fetcher = vi.fn().mockRejectedValueOnce(new TypeError('offline')).mockResolvedValueOnce(new Response('{}', { status: 400 }))
  vi.stubGlobal('fetch', fetcher)
  await expect(getAccessToken(cfg, true)).rejects.toMatchObject({ status: 0 })
  expect(currentUser()?.sub).toBe('account-a')
  expect(await getAccessToken(cfg, true)).toBeNull()
  expect(currentUser()?.sub).toBe('account-a')
})
it('does not restore tokens if the user signs out during refresh', async () => {
  let finish!: (response: Response) => void
  vi.stubGlobal('fetch', vi.fn(() => new Promise(resolve => { finish = resolve })))
  const pending = getAccessToken(cfg, true)
  data.clear()
  finish(new Response(JSON.stringify({ access_token: 'new', id_token: idToken })))
  expect(await pending).toBeNull()
  expect(currentUser()).toBeNull()
})

const GAME = '/games/44444444-4444-4444-8444-444444444444'

/** A browser at `address`, and a fresh copy of the module, which finishes a sign-in once per page load. */
async function open(address: string) {
  const at = { url: new URL(address, cfg.redirectUri) }
  const replaced: string[] = []
  const assign = vi.fn()
  vi.stubGlobal('window', {
    location: { get pathname() { return at.url.pathname }, get search() { return at.url.search }, assign },
    history: { replaceState: (_: unknown, __: string, to: string) => { at.url = new URL(to, at.url); replaced.push(to) } },
  })
  vi.resetModules()
  return { at, replaced, assign, session: await import('./session.ts') }
}
const pending = () => JSON.parse(data.get('emberreach.auth.pending')!) as { state: string; nonce: string; returnTo?: string }
function answerWithTokens() {
  const claims = { sub: 'account-a', name: 'Tester', aud: cfg.clientId, iss: 'https://cognito-idp.us-east-2.amazonaws.com/pool', exp: Date.now() / 1000 + 3600, nonce: pending().nonce }
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ access_token: 'new', id_token: `x.${btoa(JSON.stringify(claims))}.x` }))))
}

describe('coming back to the page that was open', () => {
  beforeEach(() => data.clear())

  it.each([
    ['email', 'signin', undefined], ['a new account', 'signup', undefined], ['a social provider', 'signin', 'Google'],
  ] as const)('returns to the Game after signing in with %s, by way of /', async (_, screen, provider) => {
    const left = await open(GAME)
    await left.session.signIn(cfg, screen, provider)
    const sent = new URL(left.assign.mock.calls[0][0])
    expect(sent.searchParams.get('redirect_uri')).toBe(cfg.redirectUri)
    expect(sent.href).not.toContain('games')

    answerWithTokens()
    const back = await open(`/?code=secret&state=${pending().state}`)
    expect(await back.session.completeSignIn(cfg)).toMatchObject({ sub: 'account-a' })
    expect(back.at.url.pathname + back.at.url.search).toBe(GAME)
    expect(back.replaced.join()).not.toContain('secret')
  })

  it('still reaches the Game when a cancelled sign-in is tried again', async () => {
    await (await open(GAME)).session.signIn(cfg)
    const back = await open('/?error=access_denied')
    await expect(back.session.completeSignIn(cfg)).rejects.toThrow('Sign-in cancelled or failed: access_denied')
    expect(back.at.url.pathname + back.at.url.search).toBe(GAME)
    await back.session.signIn(cfg)
    expect(pending().returnTo).toBe(GAME)
  })

  it('goes back to the Game when the code is refused', async () => {
    await (await open(GAME)).session.signIn(cfg)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 400 })))
    const back = await open(`/?code=secret&state=${pending().state}`)
    await expect(back.session.completeSignIn(cfg)).rejects.toThrow('Sign-in failed')
    expect(back.at.url.pathname + back.at.url.search).toBe(GAME)
  })

  it('goes Home with no link', async () => {
    await (await open('/')).session.signIn(cfg)
    answerWithTokens()
    const back = await open(`/?code=secret&state=${pending().state}`)
    await back.session.completeSignIn(cfg)
    expect(back.at.url.href).toBe(cfg.redirectUri)
  })

  it('ignores a stored address of another site', async () => {
    await (await open(GAME)).session.signIn(cfg)
    data.set('emberreach.auth.pending', JSON.stringify({ ...pending(), returnTo: `https://evil.test${GAME}` }))
    answerWithTokens()
    const back = await open(`/?code=secret&state=${pending().state}`)
    await back.session.completeSignIn(cfg)
    expect(back.at.url.href).toBe(cfg.redirectUri)
  })
})
