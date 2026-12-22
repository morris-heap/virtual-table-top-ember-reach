// What the deck and the wheel on the Quick picks tab share (VTTER-300): a choice of kinds, and a list of your own.

export function Choice<T extends string>({ label, options, names, value, disabled, onPick }: {
  label: string; options: readonly T[]; names: Record<T, string>; value: T; disabled?: boolean; onPick: (v: T) => void
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map(o => <button key={o} type="button" disabled={disabled} aria-pressed={o === value} onClick={() => onPick(o)}>{names[o]}</button>)}
    </div>
  )
}

export function OwnList({ label, hint, value, disabled, onChange }: {
  label: string; hint: string; value: string; disabled?: boolean; onChange: (v: string) => void
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <textarea rows={5} value={value} disabled={disabled} onChange={e => onChange(e.target.value)} />
      <span>{hint}</span>
    </label>
  )
}
