// Whether everyone else's cards and tokens show at the table (VTTER-264): this device's choice. Until one is made they show on a
// small screen, where they are in a panel of their own, and not on a computer, where they take room from the stage.
import { useState } from 'react'
import { storageKey } from './product.ts'

const KEY = storageKey('table.others')

function saved(): boolean | null {
  try {
    const v = localStorage.getItem(KEY)
    return v === null ? null : v === '1'
  } catch {
    return null
  }
}

export function useOthers(small: boolean): [boolean, (on: boolean) => void] {
  const [picked, setPicked] = useState(saved)
  return [picked ?? small, on => {
    setPicked(on)
    try { localStorage.setItem(KEY, on ? '1' : '0') } catch { /* private mode: the choice just isn't remembered */ }
  }]
}
