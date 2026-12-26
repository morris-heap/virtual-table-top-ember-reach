// Opens the page's own rulebook over it (VTTER-316). A GameSet with none has no button.
import { useContext } from 'react'
import { RulesContext } from './rulesContext.ts'

export function RulesButton() {
  const rules = useContext(RulesContext)
  return rules && <button type="button" className="account-btn" aria-haspopup="dialog" onClick={() => rules.open()}>Rules</button>
}
