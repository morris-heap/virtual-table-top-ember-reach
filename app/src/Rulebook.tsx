// A GameSet's rulebook (VTTER-315): a cover with a search, where to begin and every chapter, and a page for each chapter
// with an address for each of its sections. Anyone can read it, signed in or not. What it says is built from the rules
// files, and what the cover picks out is the GameSet's rulebook.json, so nothing here names a game.
import { Fragment, useEffect, useId, useMemo, useState, type ReactNode } from 'react'
import books from 'virtual:rulebooks'
import type { Block, BookChapter, Inline, Rulebook as Book } from '../../tools/importer/src/gameset/rulebook.ts'
import type { Auth } from './auth/useAuth.ts'
import { RULEBOOKS, searchBook, type BookEntry } from './engine/rulebook.ts'
import Link from './Link.tsx'
import Shell from './Shell.tsx'
import { useMedia } from './useMedia.ts'
import './rulebook.css'

/** Shows a section, or the top of the page, and puts the reader's focus there. */
function goTo(id: string | undefined) {
  const at = document.getElementById(id ? `rule-${id}` : 'rule-top')
  at?.focus({ preventScroll: true })
  if (id) at?.scrollIntoView()
}

/** A link inside a book. `to` is `<chapter>` or `<chapter>/<section>`, or empty for the cover. */
function BookLink({ book, to, onClick, ...rest }: { book: string; to: string; className?: string; onClick?: () => void; 'aria-label'?: string; 'aria-current'?: 'page' | 'location'; title?: string; children: ReactNode }) {
  // The link to the section you are already at changes no address, so it goes there itself.
  return <Link {...rest} to={`/rules/${book}${to && `/${to}`}`} onClick={() => { onClick?.(); requestAnimationFrame(() => goTo(to.split('/')[1])) }} />
}

function Words({ text, book }: { text: Inline[]; book: string }): ReactNode {
  return text.map((w, i) => (
    <Fragment key={i}>
      {typeof w === 'string' ? w
        : 'b' in w ? <strong><Words text={w.b} book={book} /></strong>
          : 'i' in w ? <em><Words text={w.i} book={book} /></em>
            : 'code' in w ? <code>{w.code}</code>
              : <BookLink book={book} to={w.to} title={w.label} aria-label={w.label}>{w.text}</BookLink>}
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

function Search({ query, onQuery }: { query: string; onQuery: (q: string) => void }) {
  const id = useId()
  return (
    <form className="rb-search" role="search" onSubmit={e => e.preventDefault()}>
      <label htmlFor={id} className="sr-only">Search the rules</label>
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5" /><path d="M12.7 12.7 17 17" /></svg>
      <input id={id} type="search" placeholder="Search the rules" autoComplete="off" value={query}
        onChange={e => onQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') onQuery('') }} />
    </form>
  )
}

function Results({ book, id, query, onPick }: { book: Book; id: string; query: string; onPick: () => void }) {
  const hits = useMemo(() => searchBook(book, query), [book, query])
  return (
    <section aria-label="What the search found">
      <p className="muted" role="status">
        {hits.length ? `${hits.length} ${hits.length === 1 ? 'place' : 'places'} for “${query.trim()}”` : `Nothing for “${query.trim()}”. Try fewer words, or another one.`}
      </p>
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
    </section>
  )
}

const HOW_MANY = ['', 'this one', 'these two', 'these three', 'these four', 'these five', 'these six']

function Cover({ book, entry: { gameSet, def } }: { book: Book; entry: BookEntry }) {
  const others = RULEBOOKS.filter(b => b.gameSet !== gameSet)
  return (
    <>
      {def.start && (
        <section>
          <h2>New here? Read {HOW_MANY[def.start.length] ?? 'these'}</h2>
          <ul className="rb-start">
            {def.start.map(s => (
              <li key={s.title}>
                <BookLink book={gameSet} to={s.anchor} className={s.red ? 'red' : undefined}>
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
          <ul className="rb-lookups">{def.lookups.map(l => <li key={l.label}><BookLink book={gameSet} to={l.anchor}>{l.label}</BookLink></li>)}</ul>
        </section>
      )}
      <section>
        <h2>All chapters</h2>
        <ol className="rb-chapters">
          {book.chapters.map(c => (
            <li key={c.id}>
              <BookLink book={gameSet} to={c.id}>
                <span className="rb-number" aria-hidden="true">{c.number}</span>
                <b>{c.title}</b>
                {c.sections.length > 0 && <span className="rb-inside">{c.sections.map(s => shortTitle(s.title)).join(', ')}</span>}
              </BookLink>
            </li>
          ))}
        </ol>
      </section>
      {others.length > 0 && (
        <p className="muted">Other rulebooks: {others.map((o, i) => <Fragment key={o.gameSet}>{i > 0 && ', '}<Link to={{ name: 'rules', gameSet: o.gameSet }}>{o.label}</Link></Fragment>)}</p>
      )}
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

/** A book as it loads. Asking again after a failure loads it afresh. */
function useBook(gameSet: string | undefined) {
  const [state, setState] = useState<{ gameSet: string; book?: Book }>()
  const [tries, setTries] = useState(0)
  useEffect(() => {
    if (!gameSet) return
    let live = true
    books[gameSet]!().then(m => { if (live) setState({ gameSet, book: m.default }) }, () => { if (live) setState({ gameSet }) })
    return () => { live = false }
  }, [gameSet, tries])
  return { ...(state?.gameSet === gameSet ? { loaded: true, book: state?.book } : { loaded: false, book: undefined }), retry: () => { setState(undefined); setTries(tries + 1) } }
}

export default function Rulebook({ auth, gameSet, chapter: chapterId, section }: { auth: Auth; gameSet?: string; chapter?: string; section?: string }) {
  const entry = gameSet ? RULEBOOKS.find(b => b.gameSet === gameSet) : RULEBOOKS[0]
  const { loaded, book, retry } = useBook(entry?.gameSet)
  // What is typed and whether the contents are open belong to one page: going to another clears both.
  const place = [gameSet, chapterId, section].join('/')
  const [typed, setTyped] = useState({ place, query: '' })
  const query = typed.place === place ? typed.query : ''
  const setQuery = (q: string) => setTyped({ place, query: q })
  const phone = useMedia('(max-width: 860px)')
  const [opened, setOpened] = useState<string>()
  const chapter = book?.chapters.find(c => c.id === chapterId)
  const name = entry ? `${entry.label} rulebook` : 'Rulebook'

  // An address with a section opens at it, also when someone goes back to it.
  useEffect(() => {
    if (!chapter || !section) return
    const frame = requestAnimationFrame(() => goTo(section))
    return () => cancelAnimationFrame(frame)
  }, [chapter, section])
  useEffect(() => {
    const before = document.title
    document.title = chapter ? `${chapter.title} · ${name}` : name
    return () => { document.title = before }
  }, [chapter, name])

  if (!entry) return <Shell auth={auth} wide><div className="rb"><h1>No such rulebook</h1><p><Link to="/rules">See the rulebook</Link></p></div></Shell>
  if (!book) {
    return (
      <Shell auth={auth} wide>
        <div className="rb">
          {loaded
            ? <p className="notice error" role="alert">The rulebook didn’t open. <button type="button" className="link-btn" onClick={retry}>Try again</button></p>
            : <p className="muted" role="status">Opening the rulebook…</p>}
        </div>
      </Shell>
    )
  }

  const id = entry.gameSet
  const asked = query.trim().length > 1
  const search = <Search query={query} onQuery={setQuery} />
  const results = asked && <Results book={book} id={id} query={query} onPick={() => setQuery('')} />
  if (!chapter) {
    return (
      <Shell auth={auth} wide>
        <div className="rb rb-cover">
          <header>
            <h1 id="rule-top" tabIndex={-1}>The {name}</h1>
            <p className="muted">{book.sources.map(s => [s.title, s.version].filter(Boolean).join(' ')).join(', ')}. Anyone with the link can read it, no account needed. {entry.def.note}</p>
            {chapterId && <p className="notice" role="status">That page isn’t in the rulebook any more. Search for it, or pick a chapter.</p>}
          </header>
          {search}
          {results || <Cover book={book} entry={entry} />}
        </div>
      </Shell>
    )
  }
  const contents = <Contents book={book} id={id} chapter={chapter} section={section} />
  return (
    <Shell auth={auth} wide>
      <div className="rb rb-page">
        <div className="rb-side">
          <BookLink book={id} to="" className="rb-home">The {name}</BookLink>
          {search}
          {phone
            ? <details open={opened === place} onToggle={e => setOpened(e.currentTarget.open ? place : undefined)}><summary>Contents</summary><nav aria-label="Rulebook contents">{contents}</nav></details>
            : <nav aria-label="Rulebook contents">{contents}</nav>}
        </div>
        {results || <Chapter book={book} id={id} chapter={chapter} />}
      </div>
    </Shell>
  )
}
