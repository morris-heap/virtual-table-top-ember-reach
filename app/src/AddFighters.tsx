// Who the GM is adding to the fight under way (VTTER-353), over the stage while the map takes the taps (useAddFighters.ts).
// The lists have everyone the map does, for a keyboard or a screen reader.
import { canPick } from './engine/fightStart.ts'
import { FoeCounts, MapFoe } from './FightFields.tsx'
import PickForm from './PickForm.tsx'
import { firstActs, type Adding } from './useAddFighters.ts'

export default function AddFighters({ gameSet, adding, busy, waits }: { gameSet: string; adding: Adding; busy: boolean; /** The fight waits for an answer or a roll, and takes nobody until then. */ waits: boolean }) {
  const { picking, size, counted, types } = adding
  if (!picking) return null
  const { joining, tokens, counts, who, note } = picking
  const onMap = (joining.tokens ?? []).filter(canPick)
  const ask = onMap.length ? 'Tap the enemies to add.' : 'Pick who to add.'
  return (
    <PickForm label="Add to the fight" says={[note, ask, firstActs(joining.when), waits && 'The fight is waiting for a roll or an answer first.'].filter(Boolean).join(' ')} onCancel={adding.cancel} onSubmit={() => { if (size && !waits && !busy) adding.add() }}>
      <button type="submit" className="account-btn primary" disabled={busy || waits || !size}>{size ? `Add ${size}` : 'Add'}</button>
      {counted > 0 && types.length > 0 && <button type="button" className="account-btn" disabled={busy || waits} onClick={adding.place}>Place on the map</button>}
      <button type="button" className="account-btn" onClick={adding.cancel}>Cancel</button>
      {joining.who.length > 0 && (
        <fieldset>
          <legend>At the table</legend>
          <ul className="rows">
            {joining.who.map(w => (
              <li key={w.id} className="row on-map">
                <label className="check">
                  <input type="checkbox" checked={who.includes(w.id)} disabled={busy} onChange={() => adding.toggleWho(w.id)} />
                  <span>{w.name}</span>
                </label>
                {w.ally && <span className="map-tag">Ally</span>}
              </li>
            ))}
          </ul>
        </fieldset>
      )}
      {onMap.length > 0 && (
        <details>
          <summary>Pick from a list</summary>
          <fieldset>
            <legend>On the map</legend>
            <ul className="rows">
              {onMap.map(t => <MapFoe key={t.id} gameSet={gameSet} token={t} checked={tokens.includes(t.id)} busy={busy} onCheck={() => adding.toggle(t.id)} />)}
            </ul>
          </fieldset>
        </details>
      )}
      <details open={onMap.length === 0 || undefined}>
        <summary>Add foes who aren't here yet</summary>
        <FoeCounts gameSet={gameSet} legend="How many of each" foes={joining.foes} counts={counts} onCounts={adding.setCounts} bestiary />
        {counted > 0 && types.length > 1 && (
          <label className="field">
            <span>Kind of token</span>
            <select value={picking.type} onChange={e => adding.setType(e.target.value)}>
              {types.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          </label>
        )}
      </details>
    </PickForm>
  )
}
