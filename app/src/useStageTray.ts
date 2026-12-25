// Your dice at the bottom of the stage (VTTER-345): what you have picked, for as long as you are at the table, and whether the
// tray is folded away, which this device remembers. Until someone chooses, it starts folded on a small screen or in a narrow window, off the map.
import { useState } from 'react'
import { emptyPool } from './engine/dicePool.ts'
import { storageKey } from './product.ts'

const KEY = storageKey('dice.folded')

function saved(): boolean | null {
  try {
    const v = localStorage.getItem(KEY)
    return v === null ? null : v === '1'
  } catch {
    return null
  }
}

export function useStageTray(small: boolean) {
  const [pool, onPool] = useState(emptyPool)
  const [picked, setPicked] = useState(saved)
  return {
    pool, onPool, folded: picked ?? small,
    onFold: (on: boolean) => {
      setPicked(on)
      try { localStorage.setItem(KEY, on ? '1' : '0') } catch { /* private mode: the choice just isn't remembered */ }
    },
  }
}
