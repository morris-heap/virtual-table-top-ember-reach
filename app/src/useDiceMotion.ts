// Whether dice roll across the stage or show their faces at once (VTTER-234): this device's choice, or until one is made,
// what its settings say about motion.
import { useState } from 'react'
import { storageKey } from './product.ts'
import { useMedia } from './useMedia.ts'

const KEY = storageKey('dice.motion')

function saved(): boolean | null {
  try {
    const v = localStorage.getItem(KEY)
    return v === null ? null : v === '1'
  } catch {
    return null
  }
}

export function useDiceMotion(): [boolean, (on: boolean) => void] {
  const [picked, setPicked] = useState(saved)
  const reduced = useMedia('(prefers-reduced-motion: reduce)')
  return [picked ?? !reduced, on => {
    setPicked(on)
    try { localStorage.setItem(KEY, on ? '1' : '0') } catch { /* private mode: the choice just isn't remembered */ }
  }]
}
