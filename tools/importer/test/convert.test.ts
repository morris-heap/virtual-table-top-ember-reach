import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { articleToMarkdown, type Conversion, converted } from '../src/convert.ts'
import { approvedSource, parseManifest } from '../src/manifest.ts'
import type { LabelFile } from '../src/rules/records.ts'
import { anchoredEntries, markdownBlocks, pick, type Candidate, type Sampling, type Skip } from '../src/rules/sample.ts'

const root = fileURLToPath(new URL('..', import.meta.url))
const json = <T>(path: string) => JSON.parse(readFileSync(join(root, path), 'utf8')) as T
const conversions = json<Conversion[]>('labels/conversions.json')
const sampling = json<Sampling>('labels/sampling.json')

describe('converting a web page', () => {
  // Made up, in the shape of a saved page.
  const page = `<html><head><title>x</title></head><body><nav>Menu</nav>
    <article class="node"><h1>Rolling  Dice</h1>
      <p>Roll a pool &amp; keep the <em>highest</em>&nbsp;die.</p>
      <ul><li>One</li><li>Two &#8211; more</li></ul>
      <table><tr><th>Die</th><th>Result</th></tr><tr><td>6</td><td>Full success</td></tr></table>
      <h2>Next</h2><p>Line<br>break</p>
    </article><footer>Footer</footer></body></html>`

  it('keeps only the article, as Markdown', () => {
    expect(articleToMarkdown(page)).toBe([
      '# Rolling Dice', '', 'Roll a pool & keep the highest die.', '', '- One', '- Two – more', '',
      'Die | Result |', '6 | Full success |', '', '## Next', '', 'Line', 'break', '',
    ].join('\n'))
  })

  it('refuses a page with no article', () => {
    expect(() => articleToMarkdown('<p>x</p>')).toThrow(/no <article>/)
  })
})

describe('the conversion steps', () => {
  const manifest = parseManifest(readFileSync(join(root, 'data-sources.json'), 'utf8'))

  it('give every sampled source a step, from an approved source', () => {
    for (const { sourceId } of sampling.sources.filter((s) => s.sourceId !== 'emberreach')) {
      expect(conversions.some((c) => c.sourceId === sourceId)).toBe(true)
    }
    for (const step of conversions) expect(() => approvedSource(manifest, step.sourceId)).not.toThrow()
  })

  it('name every page the sample reads', () => {
    const blades = conversions.find((c) => c.kind === 'html-article')!
    if (blades.kind !== 'html-article') throw new Error('kind')
    const read = sampling.sources.find((s) => s.sourceId === blades.sourceId)!.categories
      .flatMap((c) => (c.from.kind === 'markdown' ? c.from.files : []))
    for (const file of read) expect(blades.pages.map((p) => `${blades.to}/${p}.md`)).toContain(file)
  })
})

// Needs the downloads in sources/ (and pdftotext for the PDF), so it is skipped where they aren't, as in CI.
// `pdftotext -v` exits with a non-zero code even when it is installed, so only a failure to start it counts.
const hasTool = spawnSync('pdftotext', ['-v'], { stdio: 'ignore' }).error === undefined
const ready = (step: Conversion) =>
  step.kind !== 'none' && existsSync(join(root, step.from)) && (step.kind !== 'pdf-text' || hasTool)

describe('rebuilding the sampled text from the downloads', () => {
  const records = readdirSync(join(root, 'labels/records')).flatMap((f) => json<LabelFile>(`labels/records/${f}`).records)
  const skips = json<Skip[]>('labels/skips.json')

  for (const step of conversions.filter((c) => c.kind !== 'none')) {
    it.skipIf(!ready(step))(`gives the same sha256 for every sampled ${step.sourceId} rule`, () => {
      const files = converted(step, root)
      const text = (path: string) => {
        const bytes = files.get(path)
        if (bytes === undefined) throw new Error(`The conversion made no ${path}`)
        return bytes.toString().replace(/^﻿/, '')
      }
      const { categories } = sampling.sources.find((s) => s.sourceId === step.sourceId)!
      const own = records.filter((r) => r.sourceId === step.sourceId)
      let checked = 0
      for (const category of categories) {
        const from = category.from
        const candidates: Candidate[] = from.kind === 'markdown'
          ? from.files.flatMap((file) => markdownBlocks(file, text(file), new RegExp(from.sections)))
          : from.kind === 'anchored' ? anchoredEntries(from.file, text(from.file), from) : []
        for (const p of pick(sampling.seed, step.sourceId, category, candidates, skips)) {
          expect(own.find((r) => r.id === p.id)?.sha256, p.id).toBe(p.sha256)
          checked++
        }
      }
      expect(checked).toBe(own.length)
    })
  }
})
