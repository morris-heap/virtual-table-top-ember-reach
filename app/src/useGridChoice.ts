// Whether the grid shows over a map all the time (VTTER-346): this device's choice, kept apart for the table and the map
// editor. It is off until someone turns it on.
import { useState } from 'react'
import { storageKey } from './product.ts'

export function useGridChoice(where: 'table' | 'editor'): [boolean, () => void] {
  const key = storageKey(`grid.${where}`)
  const [on, setOn] = useState(() => {
    try { return localStorage.getItem(key) === '1' } catch { return false }
  })
  return [on, () => {
    setOn(!on)
    try { localStorage.setItem(key, on ? '0' : '1') } catch { /* private mode: the choice just isn't remembered */ }
  }]
}
