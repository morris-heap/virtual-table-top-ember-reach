// Takes a picture of each screen of the app (VTTER-276). Signing in is the caller's: pass a `signIn` function, so the
// same code serves the deployed site (screenshots.mjs) and a local copy with its own way in.
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from '@playwright/test'

/** The screens whose address never changes, by name. */
export const SCREENS = {
  home: '/',
  characters: '/characters',
  adventures: '/adventures',
  maps: '/maps',
  games: '/games',
  friends: '/friends',
  profile: '/profile',
  roller: '/roller',
}

/** The browser that Claude's cloud containers come with, for when Playwright's own isn't installed. */
const CLOUD_CHROMIUM = '/opt/pw-browsers/chromium'

export function launchBrowser(options = {}) {
  const executablePath = !existsSync(chromium.executablePath()) && existsSync(CLOUD_CHROMIUM) ? CLOUD_CHROMIUM : undefined
  return chromium.launch({ executablePath, ...options })
}

/** Waits until the page has its data. A page that keeps polling never goes idle, so that wait has a limit. */
export async function settle(page) {
  await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {})
  await page.waitForFunction(() => !/\bLoading\b[^\n]*…/.test(document.body.innerText), null, { timeout: 15_000 })
}

/** Any part of the page that didn't load offers "Try again" (LoadState in Shell.tsx). */
const loadErrors = page => page.getByRole('alert').filter({ has: page.getByRole('button', { name: 'Try again' }) })

/** Opens an address and waits for its data. Tries a second time if part of the page didn't load, then throws. */
export async function openScreen(page, url) {
  await page.goto(url)
  await settle(page)
  if (!await loadErrors(page).count()) return
  await page.waitForTimeout(3000)
  await page.reload()
  await settle(page)
  if (await loadErrors(page).count()) throw new Error(`part of the page didn't load: ${await loadErrors(page).first().innerText()}`)
}

/**
 * Signs in once as `role`, then saves `<out>/<role>-<name>.png` for each screen.
 *
 * - `screens`: `{ name, path }` each. `path` may be an async function of the page, for an address only the site knows.
 * - `signIn(page, baseUrl)`: leaves the page signed in. It may throw.
 * - `pauseMs`: a wait before each page, for a server that limits requests. None by default.
 *
 * One result per screen, `{ role, name, file }` or `{ role, name, error }`. A screen that fails doesn't stop the rest.
 * A failed sign-in throws.
 */
export async function takeScreens(browser, { baseUrl, role, screens, signIn, out, pauseMs = 0 }) {
  mkdirSync(out, { recursive: true })
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 })
  try {
    // The app keeps its session in sessionStorage, so every screen opens in this one tab.
    const page = await context.newPage()
    await signIn(page, baseUrl)
    const results = []
    for (const { name, path } of screens) {
      try {
        await page.waitForTimeout(pauseMs)
        let address = path
        if (typeof path === 'function') {
          address = await path(page, baseUrl)
          await page.waitForTimeout(pauseMs)
        }
        await openScreen(page, new URL(address, baseUrl).href)
        const file = join(out, `${role}-${name}.png`)
        await page.screenshot({ path: file, fullPage: true, animations: 'disabled' })
        results.push({ role, name, file })
      } catch (error) {
        results.push({ role, name, error })
      }
    }
    return results
  } finally {
    await context.close()
  }
}
