// The People button on the stage (VTTER-373): everyone whose portrait you may see, in a window over the table, and a close-up of
// the one you pick (VTTER-350). It covers the side panel and never changes it. Who is in it is engine/gallery.ts's, from what
// the API sent this member. Looking changes nothing for anyone else.
import { useEffect, useId, useRef, useState } from 'react'
import type { Game } from './api/types.ts'
import CastFace from './CastFace.tsx'
import { galleryOf, type Pictured } from './engine/gallery.ts'
import type { PartyFaces } from './usePartyFaces.ts'
import type { LiveTable } from './useLiveTable.ts'
import type { Portraits } from './usePortraits.ts'

interface Props { game: Game; table: LiveTable; faces: PartyFaces; portraits: Portraits }

export default function PeopleButton({ asked, ...props }: Props & {
  /** What this member is asked to roll, if anything. Being asked puts the portraits away, or they would hide it. */
  asked?: string
}) {
  const [open, setOpen] = useState(false)
  const [seen, setSeen] = useState(asked)
  if (asked !== seen) {
    setSeen(asked)
    if (asked) setOpen(false)
  }
  // However the list closes, the focus goes back to its button. Not every browser does that by itself.
  const button = useRef<HTMLButtonElement>(null)
  const was = useRef(open)
  useEffect(() => {
    if (was.current && !open) button.current?.focus({ preventScroll: true })
    was.current = open
  }, [open])
  return (
    <>
      <button ref={button} type="button" className="account-btn stage-people" aria-label="People" title="People" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-4 2.9-6 6.5-6s6.5 2 6.5 6M15.5 4.8a3.5 3.5 0 0 1 0 6.4M18 14.6c2.2.8 3.5 2.6 3.5 5.4" />
        </svg>
        <b>People</b>
      </button>
      {open && <Gallery {...props} onClose={() => setOpen(false)} />}
    </>
  )
}

function Gallery({ game, table, faces, portraits, onClose }: Props & { onClose: () => void }) {
  const id = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  // A modal dialog keeps the focus inside, and closes on Escape.
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal() }, [])
  const [picked, setPicked] = useState<string | null>(null)
  const groups = table.live ? galleryOf(game, table.live, faces, portraits) : []
  // Someone the GM hides leaves the list, and their close-up with it.
  const person = groups.flatMap(g => g.people).find(p => p.key === picked)
  if (picked !== null && !person) setPicked(null)
  return (
    <>
      <dialog
        ref={dialog} className="people-over" aria-labelledby={id} onClose={onClose}
        onClick={e => { if (e.target === dialog.current) dialog.current?.close() }} onKeyDown={e => { if (e.key === 'Escape') e.stopPropagation() }}
      >
        <div className="people-over-head">
          <h2 id={id}>People</h2>
          <button type="button" className="account-btn" onClick={() => dialog.current?.close()}>Close</button>
        </div>
        <div className="people-over-in">
          {!table.live && <p className="muted">{table.error ?? 'Loading the table…'}</p>}
          {groups.map(g => (
            <section key={g.id} className="gallery" aria-labelledby={`${id}-${g.id}`}>
              <h3 id={`${id}-${g.id}`}>{g.label}</h3>
              {g.people.length === 0 ? <p className="muted">{g.none}</p> : (
                <ul className="people">
                  {g.people.map(p => (
                    <li key={p.key}>
                      <button type="button" className="gallery-pick" aria-haspopup="dialog" onClick={() => setPicked(p.key)}>
                        <Face person={p} size="large" onStale={portraits.stale} />
                        <b>{p.name}</b>
                      </button>
                      {p.attitude && <span className="chip-tag">{p.attitude}</span>}
                      {p.note && <span className="muted fine">{p.note}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      </dialog>
      {/* Beside the list, not in it: closing the picture would tell the list that it closed too. */}
      {person && <CloseUp person={person} onStale={portraits.stale} onClose={() => setPicked(null)} />}
    </>
  )
}

const Face = ({ person: p, size, onStale }: { person: Pictured; size: 'large' | 'close-up'; onStale: () => void }) =>
  <CastFace name={p.name} url={p.url} tone={p.tone} colour={p.colour} size={size} onStale={onStale} />

function CloseUp({ person, onStale, onClose }: { person: Pictured; onStale: () => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useId()
  // A modal dialog keeps the focus inside, closes on Escape, and gives the focus back to what opened it.
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal() }, [])
  return (
    // A tap on the dialog itself is one outside what is in it. Escape puts away the picture alone, not the list under it.
    <dialog
      ref={dialog} className="portrait-over" aria-labelledby={title} onClose={onClose}
      onClick={e => { if (e.target === dialog.current) dialog.current?.close() }} onKeyDown={e => { if (e.key === 'Escape') e.stopPropagation() }}
    >
      <div className="portrait-over-in">
        <div className="portrait-over-head">
          <h2 id={title}>{person.name}</h2>
          {person.attitude && <span className="chip-tag">{person.attitude}</span>}
          <button type="button" className="account-btn" onClick={() => dialog.current?.close()}>Close</button>
        </div>
        <Face person={person} size="close-up" onStale={onStale} />
      </div>
    </dialog>
  )
}
