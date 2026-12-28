// The box over the stage while the GM picks fighters: starting a fight (VTTER-352) or adding to one (VTTER-353).
import { useEffect, useRef, type ReactNode } from 'react'

export default function PickForm({ label, says, onSubmit, onCancel, children }: { label: string; says: string; onSubmit: () => void; onCancel: () => void; children: ReactNode }) {
  const line = useRef<HTMLParagraphElement>(null)
  // The button that opened it may have gone, so the focus comes here.
  useEffect(() => { line.current?.focus({ preventScroll: true }) }, [])
  return (
    <form
      className="stage-combat fight-start" aria-label={label}
      onSubmit={e => { e.preventDefault(); onSubmit() }}
      onKeyDown={e => {
        if (e.key !== 'Escape' || e.nativeEvent.isComposing) return
        // It closes this alone, not the panel beside the stage too.
        e.stopPropagation()
        onCancel()
      }}
    >
      <p ref={line} tabIndex={-1} role="status">{says}</p>
      {children}
    </form>
  )
}
