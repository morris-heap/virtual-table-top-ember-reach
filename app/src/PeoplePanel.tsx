// The People tab (VTTER-350): everyone whose portrait you may see, and a close-up of the one you pick. Who is in it is
// engine/gallery.ts's, from what the API sent this member. Looking changes nothing for anyone else.
import { useEffect, useId, useRef, useState } from 'react'
import type { Game } from './api/types.ts'
import CastFace from './CastFace.tsx'
import { galleryOf, type Pictured } from './engine/gallery.ts'
import type { PartyFaces } from './usePartyFaces.ts'
import type { LiveTable } from './useLiveTable.ts'
import type { Portraits } from './usePortraits.ts'

export default function PeoplePanel({ game, table, faces, portraits, open }: {
  game: Game; table: LiveTable; faces: PartyFaces; portraits: Portraits
  /** Is the tab on screen? A close-up goes when it isn't. */
  open: boolean
}) {
  const id = useId()
  const [picked, setPicked] = useState<string | null>(null)
  const groups = table.live ? galleryOf(game, table.live, faces, portraits) : []
  // Someone the GM hides leaves the list, and their close-up with it.
  const person = groups.flatMap(g => g.people).find(p => p.key === picked)
  if (picked !== null && (!open || !person)) setPicked(null)
  return (
    <section className="panel" aria-labelledby={id}>
      <h2 id={id}>People</h2>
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
      {open && person && <CloseUp person={person} onStale={portraits.stale} onClose={() => setPicked(null)} />}
    </section>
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
    // A tap on the dialog itself is one outside what is in it. Escape puts away the picture alone, not the panel under it.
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
