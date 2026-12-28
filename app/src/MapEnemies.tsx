// Who stands on the stage map (VTTER-305): the GM adds enemies from the adventure or the GameSet's bestiary with a tap on the
// map, puts back those taken off it, and puts them all back as the map was saved. All of it is the Game's own: the map never
// changes. The API sends it to the GM alone, and says what may be added.
import { useState } from 'react'
import { libraryOf } from './engine/library.ts'
import type { LiveTable as Live } from './useLiveTable.ts'

/** Enemies waiting for the GM to tap where they go. */
export interface Placing { type: string; id: string; name: string; count: number; /** They join the fight under way too (VTTER-353). */ join?: true }

/** The most at once from this form. The API's own limit is the room left in the Game. */
const AT_ONCE = 20

export default function MapEnemies({ table, onPlace }: { table: Live; onPlace: (placing: Placing) => void }) {
  const { live, busy, change } = table
  const [picked, setPicked] = useState('')
  const [count, setCount] = useState(1)
  const [typeId, setType] = useState('')
  const [join, setJoin] = useState(false)
  const enemies = live?.enemies
  if (!live || !enemies) return null
  const { types, foes, room, removed } = enemies
  const ready = (libraryOf(live.gameSet)?.enemies.entries ?? []).filter(e => !foes.some(f => f.id === e.id))
  const enemy = [...foes, ...ready].find(e => e.id === picked)
  const type = types.find(t => t.id === typeId) ?? types[0]
  const most = Math.min(room, AT_ONCE)
  const some = Math.min(count, most)
  // Left out unless the GM says so.
  const fighting = live.joining !== undefined
  const any = removed.length > 0 || (live.pieces ?? []).some(p => p.kind === 'entity')
  if (!any && !(type && foes.length + ready.length)) return null
  const reset = () => {
    if (window.confirm('Put the enemies back as the map was saved? Those you added go, those you took off come back, and all of them are hidden again.')) {
      void change({ pieces: { do: 'reset' } })
    }
  }
  return (
    <section className="panel" aria-labelledby="map-enemies-title">
      <h2 id="map-enemies-title">Enemies on the map</h2>
      {type && foes.length + ready.length > 0 && (room > 0
        ? (
          <form className="map-enemies" onSubmit={e => { e.preventDefault(); if (enemy) onPlace({ type: type.id, id: enemy.id, name: enemy.name, count: some, ...(fighting && join ? { join: true } : {}) }) }}>
            <label className="field">
              <span>Enemy</span>
              <select value={enemy?.id ?? ''} onChange={e => setPicked(e.target.value)}>
                <option value="" disabled>Pick an enemy…</option>
                {foes.length > 0 && <optgroup label="This adventure">{foes.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</optgroup>}
                {ready.length > 0 && <optgroup label="The bestiary">{ready.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</optgroup>}
              </select>
            </label>
            <label className="field">
              <span>How many</span>
              <input type="number" min={1} max={most} value={some} onChange={e => setCount(Math.max(1, Math.floor(Number(e.target.value)) || 1))} />
            </label>
            {types.length > 1 && (
              <label className="field">
                <span>Kind of token</span>
                <select value={type.id} onChange={e => setType(e.target.value)}>
                  {types.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
                </select>
              </label>
            )}
            {fighting && (
              <label className="check">
                <input type="checkbox" checked={join} onChange={e => setJoin(e.target.checked)} />
                <span>Add to the fight</span>
              </label>
            )}
            <button type="submit" className="btn" disabled={busy || !enemy}>Place on the map</button>
            <p className="fine">Then tap where they go. {fighting && join ? 'Players see them as they join.' : 'Players see them once you show them.'}</p>
          </form>
        )
        : <p className="muted">This Game holds no more added enemies. Take some off the map first.</p>)}
      {removed.length > 0 && (
        <div role="group" aria-label="Taken off the map">
          <h3>Taken off the map</h3>
          <ul className="rows">
            {removed.map(r => (
              <li key={r.id} className="row map-off">
                <span>{r.name}</span>
                <button type="button" className="account-btn" disabled={busy} aria-label={`Put back ${r.name}`} onClick={() => void change({ pieces: { do: 'restore', pieces: [r.id] } })}>Put back</button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {any && <button type="button" className="btn ghost" disabled={busy} onClick={reset}>Reset to the saved map</button>}
    </section>
  )
}
