// Who is in the scene (VTTER-224): the NPCs the GM has shown, with their portraits. The GM sees everyone the scene lists and
// shows or hides each one, and takes back anyone the players met earlier (VTTER-350); the API sends a player only those
// shown, so nothing here filters them. A player finds those met earlier behind the People button on the stage.
import { useId } from 'react'
import type { LivePerson } from './api/types.ts'
import CastFace from './CastFace.tsx'
import type { LiveTable as Live } from './useLiveTable.ts'
import { NO_PORTRAITS, type Portraits } from './usePortraits.ts'

export default function ScenePeople({ table, portraits = NO_PORTRAITS }: { table: Live; portraits?: Portraits }) {
  const people = table.live?.people ?? []
  const here = people.filter(p => !p.away)
  const met = people.filter(p => p.away && p.personId !== undefined)
  return (
    <>
      {here.length > 0 && <Group title="In this scene" people={here} table={table} portraits={portraits} />}
      {met.length > 0 && <Group title="Met earlier" people={met} table={table} portraits={portraits} />}
    </>
  )
}

function Group({ title, people, table, portraits }: { title: string; people: LivePerson[]; table: Live; portraits: Portraits }) {
  const id = useId()
  const set = (p: LivePerson, shown: boolean) => (
    <button type="button" className="account-btn" disabled={table.busy} aria-label={`${shown ? 'Show' : 'Hide'} ${p.name}`}
      onClick={() => void table.change({ person: { id: p.personId!, shown } })}>
      {shown ? 'Show to players' : 'Hide from players'}
    </button>
  )
  return (
    <section className="panel" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <ul className="people">
        {people.map(p => (
          <li key={p.key}>
            <CastFace name={p.name} url={portraits.people[p.key]} size="large" onStale={portraits.stale} />
            <b>{p.name}</b>
            {p.attitude && <span className="chip-tag">{p.attitude}</span>}
            {/* Players can still look at one met earlier, but aren't told that they are here until they are shown. */}
            {p.met && !p.shown && !p.away && <span className="muted fine">Met earlier</span>}
            {p.personId !== undefined && !p.shown && !p.away && set(p, true)}
            {p.personId !== undefined && (p.shown || p.met) && set(p, false)}
          </li>
        ))}
      </ul>
    </section>
  )
}
