/**
 * Turns a source's downloads into the text the labels were drawn from. The steps for each source are in
 * `labels/conversions.json`, so there is no code for any one game. Nothing here is committed output: the downloads and
 * what they become stay in the git-ignored `sources/` folder.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export type Conversion =
  /** Web pages saved as HTML: each page's `<article>` becomes a Markdown file of the same name. */
  | { sourceId: string; kind: 'html-article'; from: string; to: string; baseUrl: string; pages: string[] }
  /** A PDF turned into plain text by `pdftotext`, with no options. */
  | { sourceId: string; kind: 'pdf-text'; from: string; to: string; url: string; tool: string; sha256: string }
  /** Data read as it is downloaded. */
  | { sourceId: string; kind: 'none'; note: string }

const ENTITIES: Record<string, string> = {
  amp: '&', nbsp: ' ', quot: '"', lt: '<', gt: '>', '#039': "'", rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“',
  mdash: '—', ndash: '–', hellip: '…', times: '×',
}

/**
 * The page's `<article>` as Markdown: headings become `#` lines, list items `- ` lines, and table cells end in ` | `.
 * This is the conversion the Blades labels were hashed from (2026-11-29), so changing it changes those hashes.
 */
export function articleToMarkdown(html: string): string {
  const start = html.indexOf('<article')
  const end = html.indexOf('</article>')
  if (start < 0 || end < start) throw new Error('The page has no <article>')
  return html.slice(start, end)
    .replace(/\s+/g, ' ')
    .replace(/<h([1-6])[^>]*>/g, (_, n: string) => `\n\n${'#'.repeat(Number(n))} `)
    .replace(/<\/h[1-6]>/g, '\n\n')
    .replace(/<li[^>]*>/g, '\n- ')
    .replace(/<\/(p|ul|ol|table|blockquote)>/g, '\n\n')
    .replace(/<(br|tr)[^>]*>/g, '\n')
    .replace(/<\/t[dh]>/g, ' | ')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#?\w+);/g, (match, key: string) => ENTITIES[key] ?? (key.startsWith('#') ? String.fromCodePoint(Number(key.slice(1))) : match))
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim() + '\n'
}

/**
 * Each file a conversion makes, by its path from the importer's folder, with its bytes. Writes nothing. The bytes are
 * kept as the tool wrote them: pdftotext writes Latin-1 by default, and the labels were hashed from that file read as
 * UTF-8, so decoding it here would change the hashes.
 */
export function converted(step: Conversion, root: string): Map<string, string | Buffer> {
  const files = new Map<string, string | Buffer>()
  if (step.kind === 'html-article') {
    const saved = new Set(readdirSync(join(root, step.from)))
    for (const page of step.pages) {
      if (!saved.has(`${page}.html`)) throw new Error(`${step.from}/${page}.html is missing: save ${step.baseUrl}${page}`)
      files.set(`${step.to}/${page}.md`, articleToMarkdown(readFileSync(join(root, step.from, `${page}.html`), 'utf8')))
    }
  } else if (step.kind === 'pdf-text') {
    // pdftotext with "-" writes to standard output. It warns on stderr about some links in the PDF; that's harmless.
    files.set(step.to, execFileSync('pdftotext', [join(root, step.from), '-'], { maxBuffer: 64 * 2 ** 20, stdio: ['ignore', 'pipe', 'ignore'] }))
  }
  return files
}

export function writeConverted(files: Map<string, string | Buffer>, root: string): void {
  for (const [path, text] of files) {
    mkdirSync(join(root, path, '..'), { recursive: true })
    writeFileSync(join(root, path), text)
  }
}
