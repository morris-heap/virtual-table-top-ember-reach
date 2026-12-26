// The rulebook over the page (VTTER-316): looking up a rule at the table or on a sheet without leaving it. The page under it
// stays mounted, so its live connection, its scrolling and what is half typed are all there when the book closes. The
// book is the Library's own reader, loaded when it first opens. It opens again where it was last read, once per visit.
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import Boundary from './Boundary.tsx'
import { readingAt, rulebookOf, type BookEntry } from './engine/books.ts'
import { storageKey } from './product.ts'
import { RulesContext } from './rulesContext.ts'

const BookOver = lazy(() => import('./Library.tsx').then(m => ({ default: m.BookOver })))

/** Where each rulebook was last read, for this visit. */
const placeKey = (entry: BookEntry) => storageKey(`rules.at.${entry.gameSet}`)
const readPlace = (entry: BookEntry) => {
  try { return sessionStorage.getItem(placeKey(entry)) ?? '' } catch { return '' }
}
const keepPlace = (entry: BookEntry, to: string) => {
  try { sessionStorage.setItem(placeKey(entry), to) } catch { /* It opens at its cover next time. */ }
}

/** Gives the page inside it a way to open its GameSet's rulebook. */
export default function RulesProvider({ gameSet, children }: { gameSet: string; children: ReactNode }) {
  const [at, setAt] = useState<string | null>(null)
  const rules = useMemo(() => {
    const entry = rulebookOf(gameSet)
    return entry ? { entry, open: (to?: string) => setAt(to ?? readPlace(entry)) } : null
  }, [gameSet])
  return (
    <RulesContext value={rules}>
      {children}
      {rules && at !== null && <RulesDialog entry={rules.entry} start={at} onClose={() => setAt(null)} />}
    </RulesContext>
  )
}

function RulesDialog({ entry, start, onClose }: { entry: BookEntry; start: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const page = useRef<HTMLDivElement>(null)
  const [to, setTo] = useState(start)
  // A modal dialog keeps the focus inside, closes on Escape, and gives the focus back to what opened it.
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal() }, [])
  useEffect(() => keepPlace(entry, to), [entry, to])

  const go = useCallback((next: string) => {
    setTo(next)
    page.current?.scrollTo?.(0, 0)
  }, [])
  function onScroll() {
    const [chapter, section] = to.split('/')
    const headings = [...page.current!.querySelectorAll('.rb-text section > h2')].map(h => ({ id: h.id.replace(/^rule-/, ''), top: h.getBoundingClientRect().top }))
    // The cover and what a search found have no sections to be at.
    if (!chapter || !headings.length) return
    const reading = readingAt(headings, page.current!.getBoundingClientRect(), section)
    keepPlace(entry, reading ? `${chapter}/${reading}` : chapter)
  }

  return (
    // Escape puts away the book alone, not a panel or a help card under it.
    <dialog ref={dialog} className="rules-over" aria-label={entry.title} onClose={onClose} onKeyDown={e => { if (e.key === 'Escape') e.stopPropagation() }}>
      <div className="rules-over-head">
        <b>{entry.title}</b>
        <button type="button" className="account-btn" onClick={() => dialog.current?.close()}>Close</button>
      </div>
      <div ref={page} className="rules-over-page" onScroll={onScroll}>
        <Boundary label="the rulebook">
          <Suspense fallback={<p className="muted" role="status">Opening…</p>}><BookOver entry={entry} to={to} onGo={go} /></Suspense>
        </Boundary>
      </div>
    </dialog>
  )
}
