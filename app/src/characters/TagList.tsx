// Properties as short labels (VTTER-357). One with a rule is a button that shows it under the labels, one at a time, so it
// reads the same with a mouse, a finger, a keyboard and a screen reader, and nothing is cut off inside a table.
import { useId, useState } from 'react'
import type { Tag } from '../engine/equipment.ts'

export default function TagList({ tags, name }: { tags: Tag[]; name: string }) {
  const [open, setOpen] = useState<string | null>(null)
  const id = useId()
  if (!tags.length) return null
  const shown = tags.find(t => t.id === open)
  return (
    <span className="cs-tags" role="group" aria-label={`${name} properties`}>
      {tags.map(t => (t.rule
        ? <button key={t.id} type="button" className={`cs-prop${open === t.id ? ' open' : ''}`} aria-expanded={open === t.id} aria-controls={open === t.id ? id : undefined} onClick={() => setOpen(open === t.id ? null : t.id)}>{t.label}</button>
        : <span key={t.id} className="cs-prop">{t.label}</span>))}
      {shown && <span id={id} className="cs-prop-rule" role="status">{shown.rule}</span>}
    </span>
  )
}
