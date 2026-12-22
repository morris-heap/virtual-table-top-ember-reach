// Whether you throw the dice for your own rolls in a fight by hand (VTTER-301), or the app rolls them when you press the
// button. This device's choice, off until it is made.
import { useState } from 'react'
import { storageKey } from './product.ts'

const KEY = storageKey('dice.byHand')

export function useHandThrows(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(() => {
    try { return localStorage.getItem(KEY) === '1' } catch { return false }
  })
  return [on, next => {
    setOn(next)
    try { localStorage.setItem(KEY, next ? '1' : '0') } catch { /* private mode: the choice just isn't remembered */ }
  }]
}
