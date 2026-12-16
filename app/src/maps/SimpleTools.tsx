// The map editor's Simple mode (VTTER-120): the brush palette, and the short panel for what you tapped. Simple mode
// never names the model's kinds; "More" opens the full property panel, in its simple form.
import { useState } from 'react'
import { actsNow, BRUSHES, ERASER } from '../engine/mapBrush.ts'
import { objectLabel, type MapDoc, type MapObject } from '../engine/mapModel.ts'
import PropertyPanel from './PropertyPanel.tsx'

/** The brushes, then the Eraser. Tapping the brush in hand puts it down, so a drag pans instead. */
export function BrushPalette({ value, onChange, disabled }: { value: string | null; onChange(id: string | null): void; disabled?: boolean }) {
  const pick = (id: string) => onChange(value === id ? null : id)
  return (
    <div className="map-row map-brushes" role="toolbar" aria-label="Brushes">
      {BRUSHES.map(b => (
        <button key={b.id} type="button" className="account-btn map-kind" aria-pressed={value === b.id} disabled={disabled} onClick={() => pick(b.id)}>
          <i aria-hidden="true">{b.icon}</i>{b.label}
        </button>
      ))}
      <button type="button" className="account-btn map-kind" aria-pressed={value === ERASER} disabled={disabled} onClick={() => pick(ERASER)}>
        <i aria-hidden="true">⌫</i>Eraser
      </button>
    </div>
  )
}

/** The short panel for the tapped object: its name, what it does now in plain words, and the rest behind More. */
export function SimplePanel({ map, object, onChange, onEditMap, onRemove }: {
  map: Pick<MapDoc, 'objects' | 'width' | 'height' | 'gameSet'>
  object: MapObject
  onChange(patch: Partial<MapObject>): void
  onEditMap(edit: <M extends Pick<MapDoc, 'objects' | 'gameSet'>>(map: M) => M): void
  onRemove(): void
}) {
  const [more, setMore] = useState(false)
  const acts = actsNow(object, map.gameSet)
  if (more) {
    return (
      <div>
        <button type="button" className="link-btn" onClick={() => setMore(false)}>Less</button>
        <PropertyPanel simple map={map} object={object} onChange={onChange} onEditMap={onEditMap} onRemove={onRemove} />
      </div>
    )
  }
  return (
    <div className="map-props">
      <h2>{objectLabel(object)}</h2>
      <h3>Acts now</h3>
      {acts.length
        ? <ul className="map-acts">{acts.map(a => <li key={a}>{a}</li>)}</ul>
        : <p className="muted">Nothing special: you can walk here as normal.</p>}
      {object.gmOnly && <p className="muted">GM-only: players never see it.</p>}
      <div className="row-actions">
        <button type="button" className="account-btn" onClick={() => setMore(true)}>More</button>
        <button type="button" className="account-btn danger" onClick={onRemove}>Remove</button>
      </div>
    </div>
  )
}
