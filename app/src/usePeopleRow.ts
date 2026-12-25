// Whether the row of portraits shows at the table (VTTER-348): this device's choice. It shows until someone hides it.
import { useState } from 'react'
import { storageKey } from './product.ts'

const KEY = storageKey('table.people')

function saved(): boolean {
  try {
    return localStorage.getItem(KEY) !== '0'
  } catch {
    return true
  }
}

export function usePeopleRow(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(saved)
  return [on, next => {
    setOn(next)
    try { localStorage.setItem(KEY, next ? '1' : '0') } catch { /* private mode: the choice just isn't remembered */ }
  }]
}
