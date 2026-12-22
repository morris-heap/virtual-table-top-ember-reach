/** A number with a button to lower it and one to raise it. */
export default function Stepper({ label, value, min, max, signed = false, onChange }: {
  label: string; value: number; min: number; max: number; signed?: boolean; onChange: (v: number) => void
}) {
  return (
    <div className="stepper">
      <span className="stepper-label">{label}</span>
      <div className="stepper-controls">
        <button type="button" aria-label={`Decrease ${label}`} onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min}>−</button>
        <output aria-live="polite">{signed && value > 0 ? `+${value}` : value}</output>
        <button type="button" aria-label={`Increase ${label}`} onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max}>+</button>
      </div>
    </div>
  )
}
