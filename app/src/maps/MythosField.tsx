// The Mythos a map belongs to (VTTER-340): none, or one of yours made for the map's game.
import { mythosApi } from '../api/client.ts'
import { worldChoices } from '../engine/saga.ts'
import { useLoad } from '../useLoad.ts'

export default function MythosField({ gameSet, value, onPick }: { gameSet: string; value: string | null; onPick: (id: string | null) => void }) {
  const mythoi = useLoad(mythosApi.list)
  const ready = mythoi.state.status === 'ready'
  const choices = mythoi.state.status === 'ready' ? worldChoices({ gameSet }, mythoi.state.data) : []
  return (
    <label className="field">
      <span>Mythos</span>
      <select value={value ?? ''} disabled={!ready} onChange={e => onPick(e.target.value || null)} aria-describedby="map-mythos-help">
        <option value="">None</option>
        {value && !choices.some(m => m.id === value) && <option value={value}>{ready ? 'No longer available' : 'Loading…'}</option>}
        {choices.map(m => <option key={m.id} value={m.id}>{m.title}</option>)}
      </select>
      <small id="map-mythos-help" className="muted">
        {mythoi.state.status === 'error' ? `Your Mythoi didn't load. ${mythoi.state.message}` : 'Your maps are grouped by the Mythos they belong to. You can change it any time.'}
      </small>
    </label>
  )
}
