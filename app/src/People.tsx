// Everyone at the table as a row of portraits (VTTER-348): the GM first, then each character whose player is here. Tapping one
// opens its sheet. Who is in it is engine/people.ts's; where it goes is TableScreen.tsx's.
import { useEffect, useRef } from 'react'
import CastFace from './CastFace.tsx'
import type { Person } from './engine/people.ts'
import { characterColour } from './engine/pieces.ts'
import type { PartyFaces } from './usePartyFaces.ts'

interface Props {
  people: Person[]
  faces: PartyFaces
  /** The characters at the table in their order, which gives each the colour its token has. */
  seats: string[]
  onOpen: (characterId: string) => void
}

const askedWords = (a: NonNullable<Person['asked']>) => (a.total === undefined ? 'Asked' : `Rolled ${a.total}`)

export default function People({ people, faces, seats, onOpen }: Props) {
  // Whoever's turn it is comes into view, in a row too long for the screen.
  const row = useRef<HTMLUListElement>(null)
  const acting = people.find(p => p.acting)?.key
  useEffect(() => {
    const el = row.current
    const at = acting && el?.querySelector<HTMLElement>('.sitter.now')
    if (!el || !at) return
    const [box, face] = [el.getBoundingClientRect(), at.getBoundingClientRect()]
    if (face.left < box.left || face.right > box.right) el.scrollLeft += face.left - box.left - 8
    if (face.top < box.top || face.bottom > box.bottom) el.scrollTop += face.top - box.top - 8
  }, [acting])
  return (
    <ul ref={row} className="at-table" aria-label="Who is at the table">
      {people.map(p => {
        const id = p.characterId
        const text = <span className="sitter-text" aria-hidden="true"><b>{p.name}</b><small>{p.by}</small></span>
        return (
          <li key={p.key} className={`sitter${p.acting ? ' now' : ''}${p.here ? '' : ' away'}`} title={`${p.name} · ${p.by}`} aria-current={p.acting ? 'true' : undefined}>
            {id === undefined
              ? <><span className="sitter-face"><GmEmblem /></span>{text}<span className="sr-only">{p.name}, {p.by}{p.here ? '' : ', not here now'}</span></>
              : (
                <button type="button" aria-label={`${p.name}, played by ${p.by}${p.acting ? ', whose turn it is' : ''}${p.asked ? `, ${askedWords(p.asked).toLowerCase()}` : ''}: open the sheet`} onClick={() => onOpen(id)}>
                  <span className="sitter-face">
                    <CastFace name={p.name} url={faces[id]} colour={characterColour(Math.max(0, seats.indexOf(id)))} />
                    {p.acting && <span className="turn-tag" aria-hidden="true">Now</span>}
                    {p.asked && <span className={`asked-tag${p.asked.total === undefined ? '' : ' done'}`} aria-hidden="true">{askedWords(p.asked)}</span>}
                  </span>
                  {text}
                </button>
              )}
          </li>
        )
      })}
    </ul>
  )
}

/** Every GM's portrait, in every game: a crown. */
const GmEmblem = () => (
  <span className="cast-face gm-emblem" aria-hidden="true">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 8l4 4 4-7 4 7 4-4-1.6 8.5H5.6z" fill="currentColor" fillOpacity=".25" /><path d="M5.6 19.5h12.8" />
    </svg>
  </span>
)

/** Shows or hides the row, on this device alone. */
export function PeopleToggle({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  return <button type="button" className="account-btn others-toggle" aria-pressed={on} onClick={() => onChange(!on)}>Portraits</button>
}
