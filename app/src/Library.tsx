// The Library (VTTER-315, VTTER-349): the books of one GameSet, and each book's cover, with a search, where to
// begin and every chapter, and a page for each chapter with an address for each of its sections. Anyone can read it,
// signed in or not. What a book says is built from the files in rules/ and docs/lore/, and which books there are is the
// GameSet's rulebook.json and books.json, so nothing here names a game.
import { createContext, Fragment, useContext, useEffect, useId, useMemo, useState, type ReactNode } from 'react'
import books from 'virtual:books'
import type { Block, Book, BookChapter, Inline } from '../../tools/importer/src/gameset/books.ts'
import type { Auth } from './auth/useAuth.ts'
import { findBook, libraryPath, searchBook, shelfOf, type BookEntry, type Hit, type Shelf } from './engine/books.ts'
import { useGame } from './gameContext.ts'
import Link from './Link.tsx'
import Shell from './Shell.tsx'
import { useMedia } from './useMedia.ts'
import { storageKey } from './product.ts'
import './library.css'

/** Shows a section, or the top of the page, and puts the reader's focus there. */
function goTo(id: string | undefined) {
  const at = document.getElementById(id ? `rule-${id}` : 'rule-top')
  at?.focus({ preventScroll: true })
  if (id) at?.scrollIntoView()
}

/** The book open over another page (RulesDialog.tsx), and how to go to another place in it. Without one, a book has its own addresses. */
const Over = createContext<{ book: string; go: (to: string) => void } | null>(null)

/** A link into a book, `<GameSet>/<book>`. `to` is `<chapter>` or `<chapter>/<section>`, or empty for the cover. */
function BookLink({ book, to, onClick, ...rest }: { book: string; to: string; className?: string; onClick?: () => void; 'aria-label'?: string; 'aria-current'?: 'page' | 'location'; title?: string; children: ReactNode }) {
  const over = useContext(Over)
  const href = `/library/${book}${to && `/${to}`}`
  // Over another page only its own book turns; one it refers to opens beside it, so the page is still there.
  if (over && over.book !== book) return <a {...rest} href={href} target="_blank" rel="noreferrer" />
  // The link to the section you are already at changes no address, so it goes there itself.
  return <Link {...rest} to={href} go={over ? () => over.go(to) : undefined} onClick={() => { onClick?.(); requestAnimationFrame(() => goTo(to.split('/')[1])) }} />
}

function Words({ text, book }: { text: Inline[]; book: string }): ReactNode {
  return text.map((w, i) => (
    <Fragment key={i}>
      {typeof w === 'string' ? w
        : 'b' in w ? <strong><Words text={w.b} book={book} /></strong>
          : 'i' in w ? <em><Words text={w.i} book={book} /></em>
            : 'code' in w ? <code>{w.code}</code>
              : <BookLink book={w.book ? `${book.split('/')[0]}/${w.book}` : book} to={w.to} title={w.label} aria-label={w.label}>{w.text}</BookLink>}
    </Fragment>
  ))
}

/** Past this many columns, a phone stacks each row, with every cell under its own heading. */
const STACKED = 4

function Table({ block, book }: { block: Extract<Block, { t: 'table' }>; book: string }) {
  const names = block.head.map((h, i) => <Words key={i} text={h} book={book} />)
  // The roles say what the tags do, because a stacked table is no longer laid out as one.
  return (
    <div className="rb-table">
      <table role="table" className={block.head.length >= STACKED ? 'rb-stacked' : undefined}>
        <thead role="rowgroup"><tr role="row">{names.map((n, i) => <th key={i} role="columnheader" scope="col">{n}</th>)}</tr></thead>
        <tbody role="rowgroup">
          {block.rows.map((row, r) => (
            <tr key={r} role="row">
              {row.map((cell, i) => (
                <td key={i} role="cell" className={cell.length ? undefined : 'rb-empty'}>
                  {block.head.length >= STACKED && <span className="rb-name" aria-hidden="true">{names[i]}</span>}
                  <span><Words text={cell} book={book} /></span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Blocks({ blocks, book }: { blocks: Block[]; book: string }): ReactNode {
  return blocks.map((b, i) => {
    switch (b.t) {
      case 'p': return <p key={i}><Words text={b.text} book={book} /></p>
      case 'h': { const H = b.level > 3 ? 'h4' : 'h3'; return <H key={i}><Words text={b.text} book={book} /></H> }
      case 'quote': return <blockquote key={i}><Blocks blocks={b.blocks} book={book} /></blockquote>
      case 'table': return <Table key={i} block={b} book={book} />
      case 'list': {
        const List = b.ordered ? 'ol' : 'ul'
        return <List key={i}>{b.items.map((item, n) => <li key={n}><Item blocks={item} book={book} /></li>)}</List>
      }
    }
  })
}
/** A list item's first line needs no paragraph of its own. */
const Item = ({ blocks: [first, ...rest], book }: { blocks: Block[]; book: string }) => (
  <>{first?.t === 'p' ? <Words text={first.text} book={book} /> : first && <Blocks blocks={[first]} book={book} />}<Blocks blocks={rest} book={book} /></>
)

function Search({ label, query, onQuery }: { label: string; query: string; onQuery: (q: string) => void }) {
  const id = useId()
  return (
    <form className="rb-search" role="search" onSubmit={e => e.preventDefault()}>
      <label htmlFor={id} className="sr-only">{label}</label>
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5" /><path d="M12.7 12.7 17 17" /></svg>
      <input id={id} type="search" placeholder={label} autoComplete="off" value={query}
        onChange={e => onQuery(e.target.value)} onKeyDown={e => {
          // Escape empties it first, and only then closes a book open over a page.
          if (e.key === 'Escape' && query) { e.preventDefault(); onQuery('') }
        }} />
    </form>
  )
}

const placesFor = (n: number, query: string) =>
  (n ? `${n} ${n === 1 ? 'place' : 'places'} for “${query.trim()}”` : `Nothing for “${query.trim()}”. Try fewer words, or another one.`)

function Hits({ hits, id, onPick }: { hits: Hit[]; id: string; onPick?: () => void }) {
  return (
    <ol className="rb-hits">
      {hits.map(h => (
        <li key={h.to}>
          <BookLink book={id} to={h.to} onClick={onPick}>
            <b>{h.title}</b>{h.chapter && <small>{h.chapter}</small>}
            <span>{h.line.map((piece, i) => (i % 2 ? <mark key={i}>{piece}</mark> : piece))}</span>
          </BookLink>
        </li>
      ))}
    </ol>
  )
}

function Results({ book, id, query, onPick }: { book: Book; id: string; query: string; onPick: () => void }) {
  const hits = useMemo(() => searchBook(book, query), [book, query])
  return (
    <section aria-label="What the search found">
      <p className="muted" role="status">{placesFor(hits.length, query)}</p>
      <Hits hits={hits} id={id} onPick={onPick} />
    </section>
  )
}

const HOW_MANY = ['', 'this one', 'these two', 'these three', 'these four', 'these five', 'these six']

function Cover({ book, entry: { key: id, def } }: { book: Book; entry: BookEntry }) {
  return (
    <>
      {def.start && (
        <section>
          <h2>New here? Read {HOW_MANY[def.start.length] ?? 'these'}</h2>
          <ul className="rb-start">
            {def.start.map(s => (
              <li key={s.title}>
                <BookLink book={id} to={s.anchor} className={s.red ? 'red' : undefined}>
                  {s.corner && <span className="rb-corner" aria-hidden="true">{[...s.corner].join('\n')}</span>}
                  <b>{s.title}</b><span>{s.body}</span>
                </BookLink>
              </li>
            ))}
          </ul>
        </section>
      )}
      {def.lookups && (
        <section>
          <h2>Looked up most at the table</h2>
          <ul className="rb-lookups">{def.lookups.map(l => <li key={l.label}><BookLink book={id} to={l.anchor}>{l.label}</BookLink></li>)}</ul>
        </section>
      )}
      <section>
        <h2>All chapters</h2>
        <ol className="rb-chapters">
          {book.chapters.map(c => (
            <li key={c.id}>
              <BookLink book={id} to={c.id}>
                <span className="rb-number" aria-hidden="true">{c.number}</span>
                <b>{c.title}</b>
                {c.sections.length > 0 && <span className="rb-inside">{c.sections.map(s => shortTitle(s.title)).join(', ')}</span>}
              </BookLink>
            </li>
          ))}
        </ol>
      </section>
    </>
  )
}

/** A heading without what it says in brackets, for a list of them. */
const shortTitle = (title: string) => title.replace(/\s*\([^)]*\)/g, '')

function Contents({ book, id, chapter, section }: { book: Book; id: string; chapter: BookChapter; section?: string }) {
  return (
    <ol className="rb-contents">
      {book.chapters.map(c => (
        <li key={c.id}>
          <BookLink book={id} to={c.id} aria-current={c === chapter ? 'page' : undefined}><span className="rb-number" aria-hidden="true">{c.number}</span>{c.title}</BookLink>
          {c === chapter && c.sections.length > 0 && (
            <ol>{c.sections.map(s => <li key={s.id}><BookLink book={id} to={`${c.id}/${s.id}`} aria-current={s.id === section ? 'location' : undefined}>{shortTitle(s.title)}</BookLink></li>)}</ol>
          )}
        </li>
      ))}
    </ol>
  )
}

function Chapter({ book, id, chapter }: { book: Book; id: string; chapter: BookChapter }) {
  const n = book.chapters.indexOf(chapter)
  const [before, after] = [book.chapters[n - 1], book.chapters[n + 1]]
  return (
    <article className="rb-text">
      <p className="rb-kicker">Chapter {chapter.number}</p>
      <h1 id="rule-top" tabIndex={-1}>{chapter.title}</h1>
      <Blocks blocks={chapter.blocks} book={id} />
      {chapter.sections.map(s => (
        <section key={s.id} aria-labelledby={`rule-${s.id}`}>
          <h2 id={`rule-${s.id}`} tabIndex={-1}>{s.title}{s.number && <span className="rb-ref" aria-hidden="true">§{s.number}</span>}</h2>
          <Blocks blocks={s.blocks} book={id} />
        </section>
      ))}
      <nav className="rb-turn" aria-label="Next and previous chapter">
        {before && <BookLink book={id} to={before.id} aria-label={`Previous chapter: ${before.title}`}>{before.title}</BookLink>}
        {after && <BookLink book={id} to={after.id} className="next" aria-label={`Next chapter: ${after.title}`}>{after.title}</BookLink>}
      </nav>
    </article>
  )
}

/** Books as they load, by key. Asking again after a failure loads them afresh. */
function useBooks(keys: string[]) {
  const [state, setState] = useState<{ wanted: string; books?: Book[] }>()
  const [tries, setTries] = useState(0)
  const wanted = keys.join(' ')
  useEffect(() => {
    if (!wanted) return
    let live = true
    Promise.all(wanted.split(' ').map(key => books[key]!())).then(
      found => { if (live) setState({ wanted, books: found.map(m => m.default) }) },
      () => { if (live) setState({ wanted }) },
    )
    return () => { live = false }
  }, [wanted, tries])
  return { ...(state?.wanted === wanted ? { loaded: true, books: state.books } : { loaded: false, books: undefined }), retry: () => { setState(undefined); setTries(tries + 1) } }
}

/** What stands in for a book, or several, that isn't there yet. */
const Waiting = ({ loaded, retry }: { loaded: boolean; retry: () => void }) => (loaded
  ? <p className="notice error" role="alert">That didn’t open. <button type="button" className="link-btn" onClick={retry}>Try again</button></p>
  : <p className="muted" role="status">Opening…</p>)

/** Every book on the shelf without a warning, searched at once. */
function ShelfResults({ shelf: { books: all }, query }: { shelf: Shelf; query: string }) {
  const [open, shut] = useMemo(() => [all.filter(b => !b.def.warning), all.filter(b => b.def.warning)], [all])
  const { loaded, books: found, retry } = useBooks(open.map(b => b.key))
  const hits = useMemo(() => found?.map(book => searchBook(book, query)), [found, query])
  if (!hits) return <Waiting loaded={loaded} retry={retry} />
  return (
    <section aria-label="What the search found">
      <p className="muted" role="status">
        {placesFor(hits.reduce((n, h) => n + h.length, 0), query)}
        {shut.length > 0 && `${hits.some(h => h.length) ? '.' : ''} Not searched: ${shut.map(b => `${b.title} (${b.def.warning!.tag.toLowerCase()})`).join(', ')}.`}
      </p>
      {open.map((b, i) => hits[i]!.length > 0 && <Fragment key={b.key}><h2>{b.title}</h2><Hits hits={hits[i]!} id={b.key} /></Fragment>)}
    </section>
  )
}

function Books({ shelf }: { shelf: Shelf }) {
  const [query, setQuery] = useState('')
  useTitle('Library')
  return (
    <div className="rb rb-cover">
      <header>
        <h1 id="rule-top" tabIndex={-1}>Library</h1>
        <p className="muted">Every {shelf.label} book, free to read. Anyone with the link can open one, no account needed.</p>
      </header>
      <Search label="Search every book" query={query} onQuery={setQuery} />
      {query.trim().length > 1 ? <ShelfResults shelf={shelf} query={query} /> : (
        <ul className="rb-shelf">
          {shelf.books.map(b => (
            <li key={b.id}>
              <BookLink book={b.key} to="">
                <span className="rb-book" style={b.def.colour ? { backgroundColor: b.def.colour } : undefined}><b>{b.title}</b></span>
                {b.def.blurb && <span>{b.def.blurb}</span>}
                {b.def.warning && <span className="rb-spoils">{b.def.warning.tag}</span>}
              </BookLink>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** The books with a warning that this visit has opened anyway. */
const OPENED = storageKey('books.opened')
const readOpened = (): string[] => {
  try { return JSON.parse(sessionStorage.getItem(OPENED) ?? '[]') as string[] } catch { return [] }
}

function Warning({ entry, onOpen }: { entry: BookEntry; onOpen: () => void }) {
  const { title, body } = entry.def.warning!
  const { current } = useGame()
  useTitle(entry.title)
  return (
    <div className="rb rb-warning">
      <Link to={libraryPath(entry.gameSet, current)} className="rb-home">Library</Link>
      <p className="rb-kicker">{entry.title}</p>
      <h1 id="rule-top" tabIndex={-1}>{title}</h1>
      <p>{body}</p>
      <div className="rb-choice">
        <button type="button" className="btn" onClick={onOpen}>Open it anyway</button>
        <Link to={libraryPath(entry.gameSet, current)}>Back to the Library</Link>
      </div>
    </div>
  )
}

/** Names the window's tab. Nothing leaves it as it is. */
function useTitle(title: string | undefined) {
  useEffect(() => {
    if (title === undefined) return
    const before = document.title
    document.title = title
    return () => { document.title = before }
  }, [title])
}

export default function Library({ auth, gameSet, bookId, chapter, section }: { auth: Auth; gameSet?: string; bookId?: string; chapter?: string; section?: string }) {
  const [opened, setOpened] = useState(readOpened)
  // With no game in the address it is the one being looked at (VTTER-343), or the default if that one has no books.
  const { current } = useGame()
  const shelf = gameSet ? shelfOf(gameSet) : shelfOf(current) ?? shelfOf()
  const entry = gameSet && bookId ? findBook(gameSet, bookId) : undefined
  const open = (key: string) => {
    const now = [...opened, key]
    setOpened(now)
    try { sessionStorage.setItem(OPENED, JSON.stringify(now)) } catch { /* It asks again next time. */ }
    requestAnimationFrame(() => goTo(undefined))
  }
  return (
    <Shell auth={auth} wide gameSet={shelf?.gameSet}>
      {!bookId && shelf ? <Books key={shelf.gameSet} shelf={shelf} />
        : !entry ? <div className="rb"><h1>No such book</h1><p><Link to={libraryPath(shelf?.gameSet, current)}>See the Library</Link></p></div>
          : entry.def.warning && !opened.includes(entry.key) ? <Warning entry={entry} onOpen={() => open(entry.key)} />
            : <Reader key={entry.key} entry={entry} chapterId={chapter} section={section} />}
    </Shell>
  )
}

/** A book open over another page: `to` is the place it is at, and `onGo` is told the next. Nothing about the page changes. */
export function BookOver({ entry, to, onGo }: { entry: BookEntry; to: string; onGo: (to: string) => void }) {
  const over = useMemo(() => ({ book: entry.key, go: onGo }), [entry.key, onGo])
  const [chapter, section] = to.split('/')
  return <Over value={over}><Reader key={entry.key} entry={entry} chapterId={chapter || undefined} section={section} /></Over>
}

/** A book: its cover, or one of its chapters. */
function Reader({ entry, chapterId, section }: { entry: BookEntry; chapterId?: string; section?: string }) {
  const { key: id, title } = entry
  const { current } = useGame()
  const over = useContext(Over)
  const { loaded, books: found, retry } = useBooks([id])
  const book = found?.[0]
  // What is typed and whether the contents are open belong to one page: going to another clears both.
  const place = [chapterId, section].join('/')
  const [typed, setTyped] = useState({ place, query: '' })
  const query = typed.place === place ? typed.query : ''
  const setQuery = (q: string) => setTyped({ place, query: q })
  const phone = useMedia('(max-width: 860px)')
  const [opened, setOpened] = useState<string>()
  const chapter = book?.chapters.find(c => c.id === chapterId)
  useTitle(over ? undefined : chapter ? `${chapter.title} · ${title}` : title)

  // An address with a section opens at it, also when someone goes back to it.
  useEffect(() => {
    if (!chapter || !section) return
    const frame = requestAnimationFrame(() => goTo(section))
    return () => cancelAnimationFrame(frame)
  }, [chapter, section])

  if (!book) return <div className="rb"><Waiting loaded={loaded} retry={retry} /></div>
  const search = <Search label="Search this book" query={query} onQuery={setQuery} />
  const results = query.trim().length > 1 && <Results book={book} id={id} query={query} onPick={() => setQuery('')} />
  if (!chapter) {
    return (
      <div className="rb rb-cover">
        <header>
          {!over && <Link to={libraryPath(entry.gameSet, current)} className="rb-home">Library</Link>}
          <h1 id="rule-top" tabIndex={-1}>{title}</h1>
          <p className="muted">{book.sources.map(s => [s.title, s.version].filter(Boolean).join(' ')).join(', ')}. {entry.def.note}</p>
          {chapterId && <p className="notice" role="status">That page isn’t in this book any more. Search for it, or pick a chapter.</p>}
        </header>
        {search}
        {results || <Cover book={book} entry={entry} />}
      </div>
    )
  }
  const contents = <Contents book={book} id={id} chapter={chapter} section={section} />
  return (
    <div className="rb rb-page">
      <div className="rb-side">
        <p className="rb-home">{!over && <><Link to={libraryPath(entry.gameSet, current)}>Library</Link><span aria-hidden="true">/</span></>}<BookLink book={id} to="">{title}</BookLink></p>
        {search}
        {phone
          ? <details open={opened === place} onToggle={e => setOpened(e.currentTarget.open ? place : undefined)}><summary>Contents</summary><nav aria-label="Contents">{contents}</nav></details>
          : <nav aria-label="Contents">{contents}</nav>}
      </div>
      {results || <Chapter book={book} id={id} chapter={chapter} />}
    </div>
  )
}
