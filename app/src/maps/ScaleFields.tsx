// A map's unit and scale (VTTER-273), on the new map form and in the editor. Both come from the map's GameSet; one with no
// units shows nothing.
import { unitsOf } from '../engine/mapModel.ts'
import { countsAs, unitOf, withScale, type MapScale } from '../engine/mapUnits.ts'
import { pieceRulesOf } from '../engine/pieces.ts'

export default function ScaleFields({ gameSet, value, onUnit, onScale }: {
  gameSet: string; value: Partial<MapScale>; onUnit(id: string): void; onScale(scale: number): void
}) {
  const units = unitsOf(gameSet)
  const unit = unitOf(units, value)
  if (!unit) return null
  const { scale } = withScale(units, value)
  const fights = countsAs(units, !!pieceRulesOf(gameSet)?.measure, value)
  return (
    <fieldset className="map-scale">
      <legend>Scale</legend>
      <div className="map-new-dims">
        <label className="field">
          <span>One hex is</span>
          <input type="number" min={1} max={unit.max} step={1} value={scale || ''} onChange={e => onScale(Number(e.target.value))} />
        </label>
        <label className="field">
          <span>Unit</span>
          <select value={unit.id} onChange={e => onUnit(e.target.value)}>
            {units.map(u => <option key={u.id} value={u.id}>{u.label}</option>)}
          </select>
        </label>
      </div>
      {fights && <p className="muted">Moves and ranges in a fight still count each hex as {fights}, whatever the scale.</p>}
    </fieldset>
  )
}
