// A book as one page of HTML to print: its cover, contents and chapters. The look is print.css. Names no game. Pure, apart from
// the stylesheet and fonts it reads once.
import { readFileSync } from 'node:fs'
import { linesOf, wordsOf } from '../importer/src/gameset/books.ts'

const file = (name) => readFileSync(new URL(name, import.meta.url))
const CSS = file('./print.css').toString()
  .replace(/url\('(\.\/fonts\/[\w-]+\.woff2)'\)/g, (_, path) => `url(data:font/woff2;base64,${file(path).toString('base64')})`)

const escape = (text) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
/** A string of CSS. Nothing in it can end the string, or the style element. */
const quoted = (text) => `"${text.replace(/["\\<\n]/g, (c) => `\\${c.charCodeAt(0).toString(16)} `)}"`
/** An address in the book as an id. A PDF writes a slash another way, so it goes. */
export const idOf = (address) => address.replace('/', '--')

const words = (text) => text.map((w) => {
  if (typeof w === 'string') return escape(w)
  if ('b' in w) return `<strong>${words(w.b)}</strong>`
  if ('i' in w) return `<em>${words(w.i)}</em>`
  if ('code' in w) return `<code>${escape(w.code)}</code>`
  // Another book is another PDF, so only this one's references are links.
  return w.book ? escape(w.text) : `<a href="#${idOf(w.to)}">${escape(w.text)}</a>`
}).join('')

const longest = (cells) => Math.max(...cells.map((c) => wordsOf(c).length))
/** A table with this many rows or fewer is kept in one piece. */
const WHOLE = 10
/** Whether a table needs the width of the page: its columns' longest cells wouldn't sit side by side in one column of text. */
const isWide = ({ head, rows }) => {
  const columns = head.map((h, i) => longest([h, ...rows.map((r) => r[i] ?? [])]))
  return head.length > 2 && columns.reduce((a, b) => a + b, 0) > (head.length > 3 ? 60 : 90)
}

/** Whether a block is the title of what follows: a heading, or a line that is all bold. */
const isTitle = (b) => b?.t === 'h' || (b?.t === 'p' && b.text.length === 1 && typeof b.text[0] === 'object' && 'b' in b.text[0])
/** A wide table's title crosses the page with it, so it isn't left at the foot of one column. */
const titleLook = (next) => ` class="title${next?.t === 'table' && isWide(next) ? ' wide' : ''}"`

/** @param {string} chapter the chapter's id, which the headings under a section belong to */
function blocks(list, chapter) {
  return list.map((b, i) => {
    const look = isTitle(b) ? titleLook(list[i + 1]) : ''
    switch (b.t) {
      case 'p': return `<p${look}>${words(b.text)}</p>`
      case 'h': return `<h${b.level > 3 ? 4 : 3} id="${idOf(`${chapter}/${b.id}`)}"${look}>${words(b.text)}</h${b.level > 3 ? 4 : 3}>`
      case 'quote': return `<blockquote>${blocks(b.blocks, chapter)}</blockquote>`
      case 'list': {
        const tag = b.ordered ? 'ol' : 'ul'
        return `<${tag}>${b.items.map((item) => `<li>${blocks(item, chapter)}</li>`).join('')}</${tag}>`
      }
      case 'table': {
        const head = b.head.some((h) => h.length) ? `<thead><tr>${b.head.map((h) => `<th scope="col">${words(h)}</th>`).join('')}</tr></thead>` : ''
        const size = [isWide(b) && 'wide', b.rows.length <= WHOLE && 'whole'].filter(Boolean).join(' ')
        return `<table class="${size}">${head}<tbody>${b.rows.map((r) => `<tr>${r.map((c) => `<td>${words(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`
      }
    }
  }).join('\n')
}

const numbered = ({ number, title }) => `${number ? `<span class="number">${escape(number)}</span> ` : ''}${escape(title)}`

/** Below this many letters a chapter, on average, chapters follow on instead of each starting a page that stays mostly empty. */
const SHORT = 2500
const lettersIn = (c) => [c, ...c.sections].flatMap((part) => part.blocks.flatMap(linesOf)).join('').length

/**
 * The whole book. `pages` is the page each heading is on, by id. Without it the contents hold their places with zeros, so the
 * second printing breaks where the first did.
 */
export function bookHtml({ game, tagline, icon, title, def, book }, pages) {
  const line = (address, part, kind) => {
    const id = idOf(address)
    if (pages && !pages.has(id)) throw new Error(`The heading "${part.title}" isn't on any page`)
    return `<li class="${kind}"><a href="#${id}"><span>${numbered(part)}</span><i></i><b>${pages?.get(id) ?? '000'}</b></a></li>`
  }
  const versions = book.sources.map((s) => `${s.title}${s.version ? ` ${s.version}` : ''}`).join(' · ')
  const together = book.chapters.reduce((n, c) => n + lettersIn(c), 0) / book.chapters.length < SHORT
  // Each chapter is a named page, so its name can run along the top of every page it is on. Chapters that share pages share a name.
  const pageName = (i) => (together ? 'chapters' : `chapter-${i}`)
  const heads = (together ? [''] : book.chapters.map((c) => `${c.number}  ${c.title}`))
    .map((name, i) => `@page ${pageName(i)} { @top-left { content: ${quoted(title)} } @top-right { content: ${quoted(name)} } }`).join('\n')
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escape(title)}</title>
<style>
${CSS}
${heads}
:root { --cover: ${/^#[0-9a-f]{6}$/i.test(def.colour ?? '') ? def.colour : '#3b2c24'}; }
</style>
</head>
<body>
<header class="cover">
${icon ? `<img alt="" src="data:image/svg+xml;base64,${Buffer.from(icon).toString('base64')}">` : ''}
<p class="game">${escape([game, tagline].filter(Boolean).join(' · '))}</p>
<div class="name">${escape(title)}</div>
${def.blurb ? `<p class="blurb">${escape(def.blurb)}</p>` : ''}
${def.warning ? `<p class="warning"><strong>${escape(def.warning.title)}.</strong> ${escape(def.warning.body)}</p>` : ''}
<footer><p>${escape(versions)}</p>${def.note ? `<p>${escape(def.note)}</p>` : ''}</footer>
</header>
<nav class="contents">
<h1>Contents</h1>
<ul>
${book.chapters.map((c) => `<li class="group"><ul>${line(c.id, c, 'chapter')}${c.sections.map((s) => line(`${c.id}/${s.id}`, s, 'section')).join('')}</ul></li>`).join('\n')}
</ul>
</nav>
${book.chapters.map((c, i) => `<section class="chapter${together && i ? ' follows' : ''}" style="page: ${pageName(i)}">
<h1 id="${idOf(c.id)}">${numbered(c)}</h1>
<div class="text">
${blocks(c.blocks, c.id)}
${c.sections.map((s) => `<h2 id="${idOf(`${c.id}/${s.id}`)}"${titleLook(s.blocks[0])}>${numbered(s)}</h2>\n${blocks(s.blocks, c.id)}`).join('\n')}
</div>
</section>`).join('\n')}
</body>
</html>`
}
