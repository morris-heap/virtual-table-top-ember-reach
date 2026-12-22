// The colours of this device's dice, for the tray on the Test roller (VTTER-79) and the one at the table (VTTER-266).
import { useState } from 'react'
import {
  BODY_PRESETS, defaultSettings, FINISHES, lowContrast, NUMBER_PRESETS, styleFor,
  type DiceStyle, type Finish, type StyleSettings,
} from '../engine/diceStyle'
import { DIE_KINDS, type DieKind } from '../engine/polyhedra'

function Swatches({ label, colors, value, onPick }: { label: string; colors: readonly string[]; value: string; onPick: (c: string) => void }) {
  return (
    <div className="dice-row">
      <span className="dice-row-label">{label}</span>
      <div className="swatches">
        {colors.map(c => (
          <button key={c} type="button" className="swatch" style={{ background: c }} aria-label={`${label} ${c}`}
            aria-pressed={c === value} onClick={() => onPick(c)} />
        ))}
        <input type="color" value={value} aria-label={`Custom ${label.toLowerCase()}`} onChange={e => onPick(e.target.value)} />
      </div>
    </div>
  )
}

interface Props {
  settings: StyleSettings
  onChange: (settings: StyleSettings) => void
  /** The kinds that may have colours of their own. */
  kinds?: readonly DieKind[]
  note?: string
}

export default function DiceColors({ settings, onChange, kinds = DIE_KINDS, note }: Props) {
  const [editKind, setEditKind] = useState<DieKind>('d20')
  const kind = kinds.includes(editKind) ? editKind : kinds[0]
  const target = settings.perType ? styleFor(settings, kind) : settings.all
  function restyle(patch: Partial<DiceStyle>) {
    onChange(settings.perType
      ? { ...settings, types: { ...settings.types, [kind]: { ...target, ...patch } } }
      : { ...settings, all: { ...settings.all, ...patch } })
  }
  return (
    <section className="panel" aria-label="Dice colors">
      <h2>Dice colors</h2>
      <div className="dice-row">
        <span className="dice-row-label">Apply to</span>
        <div className="seg" role="group" aria-label="Apply colors to">
          <button type="button" aria-pressed={!settings.perType} onClick={() => onChange({ ...settings, perType: false })}>All dice</button>
          <button type="button" aria-pressed={settings.perType} onClick={() => onChange({ ...settings, perType: true })}>Per die type</button>
        </div>
        {settings.perType && (
          <select aria-label="Die type to color" value={kind} onChange={e => setEditKind(e.target.value as DieKind)}>
            {kinds.map(k => <option key={k} value={k}>{k}</option>)}
          </select>
        )}
      </div>
      <Swatches label="Dice body" colors={BODY_PRESETS} value={target.body} onPick={body => restyle({ body })} />
      <Swatches label="Numbers" colors={NUMBER_PRESETS} value={target.number} onPick={number => restyle({ number })} />
      <div className="dice-row">
        <span className="dice-row-label">Finish</span>
        <div className="seg" role="group" aria-label="Finish">
          {FINISHES.map((f: Finish) => (
            <button key={f} type="button" aria-pressed={target.finish === f} onClick={() => restyle({ finish: f })}>{f[0].toUpperCase() + f.slice(1)}</button>
          ))}
        </div>
        <button type="button" className="link-btn" onClick={() => onChange(defaultSettings())}>Reset colors</button>
      </div>
      {lowContrast(target) && <p className="dice-warn" role="status">These numbers will be hard to read on this body color. Pick a lighter or darker number color.</p>}
      <p className="mod">Colors are saved on this device only.{note}</p>
    </section>
  )
}
