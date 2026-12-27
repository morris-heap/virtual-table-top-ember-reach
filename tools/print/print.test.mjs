import assert from 'node:assert/strict'
import { test } from 'node:test'
import { allBooks, pick } from './books.mjs'
import { bookHtml, idOf } from './html.mjs'
import { pagesOf } from './pdf.mjs'

const books = allBooks()

/** A made-up book, so a test says what it needs. */
const entry = (chapters, more = {}) => ({
  key: 'a/b', game: 'A game', title: 'A book', def: { files: [] },
  book: { sources: [{ title: 'Rules', version: 'v1.2' }], chapters: chapters.map((c, i) => ({ number: String(i + 1), blocks: [], sections: [], ...c })) },
  ...more,
})
const p = (...text) => ({ t: 'p', text })

test('with nothing asked for, it prints one rulebook', () => {
  const picked = pick(books, [])
  assert.equal(picked.length, 1)
  assert.match(picked[0].key, /\/rulebook$/)
})

test('it prints the books asked for, or all of them', () => {
  assert.deepEqual(pick(books, [books.at(-1).key]), [books.at(-1)])
  assert.equal(pick(books, ['--all']).length, books.length)
})

test('a book that is not there says which are', () => {
  assert.throws(() => pick(books, ['no/such']), (e) => e.message.includes('"no/such"') && books.every((b) => e.message.includes(b.key)))
})

test('a book with a problem is not printed', () => {
  assert.throws(() => pick([{ ...entry([]), problems: ['a note for writers'] }], ['a/b']), /a note for writers/)
})

test('every shipped book has each chapter and section once, and no link to a place it lacks', () => {
  for (const one of books) {
    const html = bookHtml(one)
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1])
    assert.equal(new Set(ids).size, ids.length, `${one.key} repeats an id`)
    for (const c of one.book.chapters) for (const at of [c.id, ...c.sections.map((s) => `${c.id}/${s.id}`)]) assert.ok(ids.includes(idOf(at)), `${one.key} lacks ${at}`)
    for (const [, to] of html.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.includes(to), `${one.key} links to ${to}`)
  }
})

test('the contents give the page of each heading, and refuse one that is on none', () => {
  const one = entry([{ id: 'first', title: 'First', sections: [{ id: 'part', number: '1.1', title: 'Part', blocks: [] }] }])
  assert.match(bookHtml(one), /<b>000<\/b>/)
  const html = bookHtml(one, new Map([['first', 3], ['first--part', 14]]))
  assert.deepEqual([...html.matchAll(/<b>(\d+)<\/b>/g)].map((m) => m[1]), ['3', '14'])
  assert.throws(() => bookHtml(one, new Map([['first', 3]])), /"Part" isn't on any page/)
})

test('text is text, never markup or CSS', () => {
  const title = '</style><b>"\\'
  const html = bookHtml(entry([{ id: 'x', title, blocks: [p('1 < 2 & "so"')] }], { title }))
  assert.equal(html.match(/<\/style>/g).length, 1)
  assert.ok(html.includes('1 &lt; 2 &amp; &quot;so&quot;'))
})

test('a reference is a link in its own book, and plain words into another', () => {
  const html = bookHtml(entry([{ id: 'x', title: 'X', blocks: [p({ to: 'x', label: 'X', text: '§1' }, { to: 'y/z', label: 'Y', text: '§2', book: 'other' })] }]))
  assert.ok(html.includes('<p><a href="#x">§1</a>§2</p>'))
})

test('a table too wide for a column crosses the page, and takes its title along', () => {
  const table = (cell) => ({ t: 'table', head: [['A'], ['B'], ['C']], rows: [[[cell], [cell], [cell]]] })
  const html = (cell) => bookHtml(entry([{ id: 'x', title: 'X', blocks: [p({ b: ['Title'] }), table(cell)] }]))
  assert.match(html('short'), /<p class="title">.*\n<table class="whole">/)
  assert.match(html('a sentence that goes on for a good while'), /<p class="title wide">.*\n<table class="wide whole">/)
})

test('short chapters share pages, and long ones each start their own', () => {
  const chapters = (length) => [1, 2].map((n) => ({ id: `c${n}`, title: `C${n}`, blocks: [p('a'.repeat(length))] }))
  assert.match(bookHtml(entry(chapters(100))), /class="chapter follows"/)
  assert.doesNotMatch(bookHtml(entry(chapters(5000))), /class="chapter follows"/)
})

test('the page of each place is read from the PDF, in the order of its pages', () => {
  const pdf = [
    '1 0 obj\n<</Type /Catalog /Pages 2 0 R /Dests 3 0 R>>\nendobj',
    '2 0 obj\n<</Type /Pages /Kids [9 0 R 4 0 R]>>\nendobj',
    '3 0 obj\n<</first 7 0 R\n/first--part [6 0 R /XYZ 1 2 0]>>\nendobj',
    '4 0 obj\n<</Type /Pages /Kids [5 0 R 6 0 R]>>\nendobj',
    '7 0 obj\n[5 0 R /XYZ 63.2 516.3 0]\nendobj',
    ...[5, 6, 9].map((n) => `${n} 0 obj\n<</Type /Page>>\nendobj`),
  ].join('\n')
  assert.deepEqual([...pagesOf(Buffer.from(pdf))], [['first', 2], ['first--part', 3]])
  assert.throws(() => pagesOf(Buffer.from('%PDF-1.4')), /pdf\.mjs/)
})
