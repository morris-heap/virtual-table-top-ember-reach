// The form for calling a check starts from the last one called in this Game since the page's tab was opened (VTTER-347).
import { useState } from 'react'
import { rulesOf } from './engine/adventure.ts'
import { newDraft, readDraft, type CallDraft } from './engine/callDraft.ts'
import { rollerOf } from './engine/roller.ts'
import { storageKey } from './product.ts'

const keyOf = (gameId: string) => storageKey(`check.last.${gameId}`)

export function useCallDraft(gameId: string, gameSet: string): { draft: CallDraft; set: (part: Partial<CallDraft>) => void; called: () => void } {
  const [draft, setDraft] = useState(() => {
    const roller = rollerOf(gameSet)
    const rules = rulesOf(gameSet)
    if (!roller?.table) return newDraft(rules)
    let saved: string | null = null
    try { saved = sessionStorage.getItem(keyOf(gameId)) } catch { /* private mode: it starts afresh */ }
    return readDraft(saved, rules, roller)
  })
  return {
    draft,
    set: part => setDraft(d => ({ ...d, ...part })),
    called: () => {
      // The next one isn't secret unless it is ticked again.
      setDraft(d => ({ ...d, secret: false }))
      try { sessionStorage.setItem(keyOf(gameId), JSON.stringify(draft)) } catch { /* private mode: only this form remembers it */ }
    },
  }
}
