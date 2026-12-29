// Takes the pictures. Each screen gets a PNG and an outline: the headings, buttons, fields and words on it, as a screen
// reader would find them. The outline is what shows that something was removed, whatever the picture looks like.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { launchBrowser, openScreen, settle } from '../../app/scripts/screens.mjs'
import { sameToTheEye } from './compare.mjs'
import { CLOCK, PEOPLE, tokenFor } from './people.mjs'
import { screens } from './screens.mjs'

const AT_ONCE = 6
const CLICK_MS = 10_000
const VIEW = { width: 1280, height: 800 }

/** Signs in without Cognito: puts the made-up person's tokens where the app keeps its own (app/src/auth/session.ts). */
async function signIn(context, person, slug) {
  const token = tokenFor(person)
  const tokens = { accessToken: token, idToken: token, expiresAt: 4102444800000 }
  await context.addInitScript(([key, value]) => sessionStorage.setItem(key, value), [`${slug}.auth.tokens`, JSON.stringify(tokens)])
}

/** The table as it is, and on it the dice someone threw, each on its first face: the API is never told of them. */
async function thrown(stack, req, dice) {
  const at = req.url().replace(stack.site, `http://127.0.0.1:${stack.port}`)
  const live = await (await fetch(at, { headers: { authorization: req.headers().authorization } })).json()
  const n = Math.max(0, ...(live.throws ?? []).map(t => t.n)) + 1
  const rolls = Object.entries(dice).map(([kind, count]) => (
    { n, who: 'You', label: '', sides: Number(kind.slice(1)), dice: Array.from({ length: count }, () => ({ face: 1, wave: 0 })), total: count }
  ))
  return { ...live, throws: [...(live.throws ?? []), { n, mine: true, total: rolls.reduce((sum, r) => sum + r.total, 0), rolls }] }
}

/** The page's own requests only. A picture never changes the data, so every write is answered here, and nothing leaves this machine. */
async function fence(context, stack) {
  const everyone = [stack.ids.playerIds.gm, stack.ids.playerIds.player]
  await context.route('**/*', async route => {
    const req = route.request()
    const url = req.url()
    if (/^(data|blob):/.test(url)) return route.continue()
    // The API on this machine also stands in for the private bucket the portraits are in.
    // An export reads them with a script, so it says that this address may, as the bucket does for the app's.
    if (req.method() === 'GET' && url.startsWith(stack.portraits)) {
      const response = await route.fetch()
      return route.fulfill({ response, headers: { ...response.headers(), 'access-control-allow-origin': '*' } })
    }
    if (!url.startsWith(stack.site + '/')) return route.abort()
    if (req.method() === 'GET' || !url.startsWith(stack.api)) return route.continue()
    if (/\/games\/[^/]+\/presence$/.test(url)) return route.fulfill({ json: { online: everyone } })
    const dice = /\/games\/[^/]+\/live$/.test(url) && req.postDataJSON()?.dice?.throw
    if (dice) return route.fulfill({ json: await thrown(stack, req, dice) })
    if (url.endsWith('/live/ticket')) return route.fulfill({ status: 503, json: { error: 'No socket here' } })
    return route.fulfill({ status: 204 })
  })
}

/** Takes pictures until two in a row are the same, so a map that is still being drawn is never caught halfway.
 * Now and then Chromium repeats the top of a long page further down, and that goes with the next picture too. */
async function steadyPicture(page, fullPage) {
  let last = null
  for (let tries = 0; tries < 20; tries++) {
    const now = await page.screenshot({ fullPage, animations: 'disabled', caret: 'hide' })
    if (last && sameToTheEye(last, now)) return now
    last = now
    await page.waitForTimeout(150)
  }
  throw new Error('the screen never stopped moving')
}

/** Writes down how the page looks now: its outline and its picture. */
async function record(page, file, fullPage) {
  // The browser makes up a new address for each file a page offers.
  const outline = (await page.locator('body').ariaSnapshot()).replace(/blob:\S+/g, 'blob:')
  await writeFile(`${file}.txt`, `${outline}\n`)
  await writeFile(`${file}.png`, await steadyPicture(page, fullPage))
}

/** Presses each button or tab in turn. Returns the first one that isn't there, if any. */
async function press(page, clicks) {
  for (const click of clicks) {
    const { css, name } = typeof click === 'string' ? { name: click } : click
    const target = css ? page.locator(css).first() : page.getByRole('button', { name, exact: true }).or(page.getByRole('tab', { name, exact: true })).first()
    try {
      await target.click({ timeout: CLICK_MS })
    } catch {
      return name
    }
    await settle(page)
  }
  return null
}

/** Pictures of every screen of a running stack, into `dir`. Returns one record per picture. */
export async function capture({ root, stack, dir }) {
  const { slug } = JSON.parse(await readFile(join(root, 'data/app.json'), 'utf8'))
  await mkdir(dir, { recursive: true })
  // Every version is seen at the same address, whatever port it runs on, because some screens show their own link.
  const browser = await launchBrowser({ args: [`--host-resolver-rules=MAP ${new URL(stack.site).host}:80 127.0.0.1:${stack.port}`] })
  const jobs = screens(stack.ids).flatMap(s => s.who.map(who => ({ ...s, who, id: `${who}/${s.name}`, path: typeof s.path === 'function' ? s.path(who) : s.path })))
  const taken = []
  try {
    const contexts = {}
    for (const who of new Set(jobs.map(j => j.who))) {
      await mkdir(join(dir, who), { recursive: true })
      const context = contexts[who] = await browser.newContext({ viewport: VIEW, reducedMotion: 'reduce', colorScheme: 'dark', locale: 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' })
      context.setDefaultTimeout(15_000)
      await context.clock.setFixedTime(CLOCK + 60_000)
      await fence(context, stack)
      await context.addInitScript(() => {
        let s = 1
        const random = () => ((s = (s * 16807) % 2147483647) / 2147483647)
        Math.random = random
        // One screen's choice to show the others' cards, hide the portraits, keep the grid on or fold the dice away isn't the next one's: they share a browser.
        const { setItem } = Storage.prototype
        Storage.prototype.setItem = function (key, value) { if (!/table\.(others|people)$|grid\.(table|editor)$|dice\.folded$/.test(key)) setItem.call(this, key, value) }
        crypto.getRandomValues = a => { for (let i = 0; i < a.length; i++) a[i] = Math.floor(random() * 2 ** 32); return a }
      })
      if (PEOPLE[who]) await signIn(context, PEOPLE[who], slug)
    }
    // A 3D page drawn without a graphics chip takes the whole processor, and the others would time out beside it.
    const take = (queue, atOnce) => Promise.all(Array.from({ length: atOnce }, async () => {
      for (let job; (job = queue.shift());) {
        const page = await contexts[job.who].newPage()
        const errors = []
        page.on('pageerror', e => errors.push(e.message))
        const row = { id: job.id, who: job.who, path: job.path, errors }
        try {
          if (job.view) await page.setViewportSize(job.view)
          await openScreen(page, stack.site + job.path)
          const missing = await press(page, job.click ?? [])
          if (job.halfway) await page.evaluate(() => scrollTo(0, (document.documentElement.scrollHeight - innerHeight) / 2))
          await record(page, join(dir, job.id), !job.halfway)
          // The picture still shows how far it got: on main, how the app looks before this branch adds the button.
          if (missing) Object.assign(row, { failed: `there is no "${missing}" to press`, pictured: true })
        } catch (err) {
          row.failed = err.message.split('\n')[0]
        }
        taken.push(row)
        await page.close()
      }
    }))
    await take(jobs.filter(j => !j.alone), AT_ONCE)
    await take(jobs.filter(j => j.alone), 1)
  } finally {
    await browser.close()
  }
  return taken.sort((a, b) => a.id.localeCompare(b.id))
}
