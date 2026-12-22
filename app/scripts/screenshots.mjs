// Signs in as a test account and saves a screenshot of each screen (VTTER-276). It only signs in and opens pages: it
// never creates, changes or deletes anything. See "Screenshots" in app/README.md.
//
// Usage: npm run screenshots -- [--role gm,player] [--screens home,game,/profile] [--base-url URL] [--game NAME] [--out DIR]
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { launchBrowser, openScreen, SCREENS, takeScreens } from './screens.mjs'

/** The Game named by --game. Its address isn't fixed, so it is found from its link on Home. */
const GAME = 'game'
const ROLES = ['gm', 'player']
/** Where Cognito's managed login lives. A password is typed on this host and nowhere else. */
const LOGIN_HOST = /\.amazoncognito\.com$/
/**
 * The API takes about 10 requests a second from everyone together (infra/lib/api-stack.ts), and Home alone makes nine. So
 * open one page at a time, with a gap, or pages come back with "Can't reach the server" for us and for real players.
 */
const PAUSE_MS = 2000

const list = s => s.split(',').map(x => x.trim()).filter(Boolean)

function readOptions() {
  const { values } = parseArgs({
    options: {
      role: { type: 'string', default: ROLES.join(',') },
      screens: { type: 'string', default: Object.keys(SCREENS).join(',') },
      'base-url': { type: 'string', default: process.env.E2E_BASE_URL ?? 'https://emberreach.morris-heap.com' },
      game: { type: 'string', default: 'Screenshot test Game' },
      out: { type: 'string', default: 'test-results/screens' },
    },
  })
  const roles = list(values.role)
  const screens = list(values.screens)
  const badRole = roles.find(r => !ROLES.includes(r))
  if (badRole || !roles.length) throw new Error(`--role takes ${ROLES.join(' or ')}, not "${badRole ?? ''}"`)
  const badScreen = screens.find(s => !(s in SCREENS) && s !== GAME && !s.startsWith('/'))
  if (badScreen || !screens.length) {
    throw new Error(`Unknown screen "${badScreen ?? ''}". Use ${[...Object.keys(SCREENS), GAME].join(', ')}, or a path that starts with /`)
  }
  const accounts = Object.fromEntries(roles.map(role => {
    const [email, password] = ['EMAIL', 'PASSWORD'].map(what => {
      const name = `E2E_${role.toUpperCase()}_${what}`
      if (!process.env[name]) throw new Error(`${name} is not set`)
      return process.env[name]
    })
    return [role, { email, password }]
  }))
  return { roles, screens, accounts, baseUrl: new URL(values['base-url']), game: values.game, out: resolve(values.out) }
}

/** Playwright repeats what it typed in its errors, so take the account out of anything printed. */
function redact(message, { email, password }) {
  return message.replaceAll(password, '[password]').replaceAll(email, '[email]')
}

async function signIn(page, baseUrl, { email, password }) {
  await page.goto(baseUrl.href)
  await page.getByRole('button', { name: 'Sign in', exact: true }).first().click()
  await page.waitForURL(url => LOGIN_HOST.test(url.hostname))
  // The form ignores a click made before its own script is ready, and then stays as it was. So let it load, and
  // press again if nothing happened. A wrong password shows an error, so it isn't tried twice.
  await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {})
  const back = () => page.waitForURL(url => url.host === baseUrl.host, { timeout: 10_000 }).then(() => true, () => false)
  for (let attempt = 1; attempt <= 2; attempt++) {
    if (!LOGIN_HOST.test(new URL(page.url()).hostname)) break
    await page.locator('input[name="username"]').fill(email)
    await page.locator('input[name="password"]').fill(password)
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    if (await back()) break
    if (attempt === 2 || await page.getByText(/incorrect|invalid|attempts exceeded/i).count()) throw new Error('the sign-in form refused the account')
  }
  await page.getByText(/^Welcome,/).waitFor({ timeout: 20_000 })
}

/** The address of the named Game, from its link on Home. */
const gamePath = game => async (page, baseUrl) => {
  await openScreen(page, baseUrl.href)
  const link = page.locator('a[href^="/games/"]').filter({ hasText: game }).first()
  if (!await link.count()) throw new Error(`this account has no Game named "${game}" on Home`)
  return link.getAttribute('href')
}

/** A name or a path from --screens, as a screen. */
function screenOf(asked, game) {
  if (asked === GAME) return { name: GAME, path: gamePath(game) }
  if (asked in SCREENS) return { name: asked, path: SCREENS[asked] }
  return { name: asked.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'home', path: asked }
}

async function shoot(browser, role, { accounts, screens, game, baseUrl, out }) {
  const account = accounts[role]
  try {
    const results = await takeScreens(browser, {
      baseUrl, role, out, pauseMs: PAUSE_MS,
      screens: screens.map(s => screenOf(s, game)), signIn: page => signIn(page, baseUrl, account),
    })
    for (const r of results) {
      if (r.error) console.error(`${role} ${r.name}: FAILED, ${redact(r.error.message, account)}`)
      else console.log(`${role} ${r.name}: ${r.file}`)
    }
    return results.filter(r => r.error).length
  } catch (e) {
    console.error(`${role}: sign-in FAILED, ${redact(e.message, account)}`)
    return 1
  }
}

try {
  const options = readOptions()
  const browser = await launchBrowser()
  try {
    let failures = 0
    for (const role of options.roles) failures += await shoot(browser, role, options)
    process.exitCode = failures ? 1 : 0
  } finally {
    await browser.close()
  }
} catch (e) {
  console.error(e.message)
  process.exitCode = 1
}
