// Who is in the scene (VTTER-224): the NPCs the GM has shown, with their portraits. The GM sees everyone the scene lists and
// shows or hides each one; the API sends a player only those shown, so nothing here filters them.
import { useId } from 'react'
import CastFace from './CastFace.tsx'
import type { LiveTable as Live } from './useLiveTable.ts'
import { NO_PORTRAITS, type Portraits } from './usePortraits.ts'

export default function ScenePeople({ table, portraits = NO_PORTRAITS }: { table: Live; portraits?: Portraits }) {
  const id = useId()
  const people = table.live?.people ?? []
  if (!people.length) return null
  return (
    <section className="panel" aria-labelledby={id}>
      <h2 id={id}>In this scene</h2>
      <ul className="people">
        {people.map(p => (
          <li key={p.key}>
            <CastFace name={p.name} url={portraits.people[p.key]} large onStale={portraits.stale} />
            <b>{p.name}</b>
            {p.attitude && <span className="chip-tag">{p.attitude}</span>}
            {p.personId !== undefined && (
              <button type="button" className="account-btn" disabled={table.busy} aria-label={`${p.shown ? 'Hide' : 'Show'} ${p.name}`}
                onClick={() => void table.change({ person: { id: p.personId!, shown: !p.shown } })}>
                {p.shown ? 'Hide from players' : 'Show to players'}
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
