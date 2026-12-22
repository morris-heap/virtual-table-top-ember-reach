import { useState } from 'react'
import { storageKey } from './product.ts'

/** Text kept on this device, and never sent anywhere. */
export function useSavedText(name: string): [string, (text: string) => void] {
  const key = storageKey(name)
  const [text, setText] = useState(() => {
    try { return localStorage.getItem(key) ?? '' } catch { return '' }
  })
  return [text, next => {
    setText(next)
    try { localStorage.setItem(key, next) } catch { /* private mode: the list just isn't remembered */ }
  }]
}
