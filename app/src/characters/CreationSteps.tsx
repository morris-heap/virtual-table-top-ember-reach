// The creation guide's progress (VTTER-356), always in view while the sheet is edited: a row of steps, or on a small
// screen one slim bar that opens them (`.cs-progress` in index.css says which). The steps are the GameSet's.
import { useId, useLayoutEffect, useRef, useState } from 'react'
import { creationSteps, type CharacterSheet } from '../engine/sheet.ts'
import type { SheetRules } from '../engine/sheetScreen.ts'
import { useDismiss } from '../useDismiss.ts'

/** Space left between the progress and what the page scrolls to, in px. A text box scrolls to its first line, which is a little below its edge. */
const GAP = 16

export default function CreationSteps({ sheet, rules }: { sheet: CharacterSheet; rules: SheetRules }) {
  const steps = creationSteps(sheet, rules)
  const next = steps.find(s => !s.done)
  const [open, setOpen] = useState(false)
  const area = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const id = useId()
  const onKey = useDismiss(area, open, () => setOpen(false))

  // Whatever the page scrolls to, a field reached with Tab included, stops below the progress. Its height depends on the
  // window and on how many steps the GameSet has, so it is measured.
  useLayoutEffect(() => {
    const el = area.current
    if (!el) return
    const page = document.documentElement
    const measure = () => { page.style.scrollPaddingTop = `${Math.ceil(el.getBoundingClientRect().height) + GAP}px` }
    measure()
    const seen = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    seen?.observe(el)
    return () => { seen?.disconnect(); page.style.scrollPaddingTop = '' }
  }, [])

  function go(step: string) {
    setOpen(false)
    const part = document.getElementById(`cs-${step}`)
    part?.focus({ preventScroll: true })
    // A field's label is above it, and belongs in view too.
    const start = part?.closest('.cs-f') ?? part
    start?.scrollIntoView?.({ block: 'start' })
  }

  return (
    <div
      className={`cs-progress${open ? ' open' : ''}`}
      ref={area}
      onKeyDown={e => { if (open && e.key === 'Escape') toggle.current?.focus(); onKey(e) }}
      onBlur={e => { if (e.relatedTarget && !area.current?.contains(e.relatedTarget)) setOpen(false) }}
    >
      <button ref={toggle} type="button" className="cs-progress-bar" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <span><b>{steps.filter(s => s.done).length} of {steps.length} done.</b>{next && ` Next: ${[next.title, next.summary].filter(Boolean).join(', ')}`}</span>
      </button>
      <nav id={id} aria-label="Character creation steps">
        <ol className="cs-steps">
          {steps.map((s, i) => (
            <li key={s.id}>
              <button type="button" className={`cs-step${s.done ? ' done' : ''}${s === next ? ' now' : ''}`}
                aria-current={s === next ? 'step' : undefined} onClick={() => go(s.id)}>
                <b>{i + 1} {s.title}{s.done && <span className="sr-only"> (done)</span>}</b>{s.summary}
              </button>
            </li>
          ))}
        </ol>
      </nav>
    </div>
  )
}
