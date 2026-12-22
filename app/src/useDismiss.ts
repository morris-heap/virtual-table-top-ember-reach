// For something that opens from a card or a stack in the hand (VTTER-263): it scrolls into view on a small screen, where
// the hand scrolls, and closes when a person presses Escape in it or points anywhere else.
import { useEffect, useRef, type KeyboardEvent, type RefObject } from 'react'

/** Does the keyboard's place belong to this area: in it, or nowhere since its button greyed out? */
export const holdsFocus = (area: HTMLElement | null) => document.activeElement === document.body || !!area?.contains(document.activeElement)

export function useDismiss(ref: RefObject<HTMLElement | null>, open: boolean, close: () => void): (e: KeyboardEvent) => void {
  const latest = useRef(close)
  useEffect(() => { latest.current = close })
  useEffect(() => {
    if (!open) return
    // Only the hand scrolls. scrollIntoView would also move the page, which never scrolls.
    const area = ref.current
    const tray = area?.closest('.ts-hand')
    if (area && tray) tray.scrollTop += area.getBoundingClientRect().top - tray.getBoundingClientRect().top - 12
    const onDown = (e: Event) => { if (!ref.current?.contains(e.target as Node)) latest.current() }
    // A button that greys out once pressed drops the focus to the page, where the area never hears the key.
    const onKey = (e: Event) => { if ((e as globalThis.KeyboardEvent).key === 'Escape' && document.activeElement === document.body) latest.current() }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey) }
  }, [ref, open])
  return e => {
    if (!open || e.key !== 'Escape') return
    // Only this closes, not what it sits in.
    e.stopPropagation()
    close()
  }
}
