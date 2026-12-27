#!/usr/bin/env node
// Builds a GameSet's books as PDFs (VTTER-30), from the files in rules/ and docs/lore/ that its Library is built from.
//   node tools/print/build.mjs                          the default GameSet's rulebook
//   node tools/print/build.mjs <GameSet>/<book> …       those books
//   node tools/print/build.mjs --all                    every book of every GameSet
// The PDFs go in exports/, which git ignores. The browser is the app's Playwright, so app/ needs its `npm ci` first.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { ROOT, allBooks, pick } from './books.mjs'
import { bookHtml } from './html.mjs'
import { pagesOf } from './pdf.mjs'

const OUT = join(ROOT, 'exports')

/** The PDF of a page of HTML. Its paper size is the stylesheet's. */
async function print(browser, html) {
  const page = await browser.newPage()
  try {
    await page.setContent(html, { waitUntil: 'load' })
    await page.evaluate(() => document.fonts.ready)
    return await page.pdf({ preferCSSPageSize: true, printBackground: true, outline: true, tagged: true })
  } finally {
    await page.close()
  }
}

/** Prints a book twice: once to learn which page each heading lands on, then with those numbers in its contents. */
async function printBook(browser, entry) {
  const pages = pagesOf(await print(browser, bookHtml(entry)))
  const pdf = await print(browser, bookHtml(entry, pages))
  const after = pagesOf(pdf)
  const moved = [...pages].filter(([id, n]) => after.get(id) !== n).map(([id]) => id)
  if (moved.length) throw new Error(`${entry.key}: the page numbers moved these headings: ${moved.join(', ')}`)
  return pdf
}

try {
  const entries = pick(allBooks(), process.argv.slice(2))
  const { launchBrowser } = await import('../../app/scripts/screens.mjs').catch((error) => {
    if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error
    throw new Error('The browser is missing. Run `npm ci` in app/ first.')
  })
  mkdirSync(OUT, { recursive: true })
  const browser = await launchBrowser()
  try {
    for (const entry of entries) {
      const file = join(OUT, `${entry.key.replace('/', '-')}.pdf`)
      writeFileSync(file, await printBook(browser, entry))
      console.log(`${entry.title}: ${relative(process.cwd(), file)}`)
    }
  } finally {
    await browser.close()
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
