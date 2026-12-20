// The state behind the Test roller's tokens (VTTER-217): one character's, on this device only, run by the same token
// rules as the live table (api/src/tokens.ts).
import { useState } from 'react'
import { applyTokens, bagLeft, earnedTokens, emptyPot, type Counts, type TokenAction, type TokenTable, type TokensDef } from '../../api/src/tokens.ts'
import { tokenCount } from './engine/live.ts'

/** The one hand on this device. */
const ME = 'me'

/** Null for a game with no tokens. */
export function useTokens(def: TokensDef | undefined) {
  const [level, setLevel] = useState(def?.cap.levels.min ?? 1)
  const [table, setTable] = useState<Pick<TokenTable, 'held' | 'pot' | 'extra'>>({ held: { [ME]: {} }, pot: 0, extra: emptyPot() })
  const [betting, setBetting] = useState('')
  const [error, setError] = useState<string | null>(null)
  if (!def) return null
  const held: Counts = table.held[ME]
  const cap = def.cap.base + level * def.cap.perLevel
  const full = { atTable: [ME], caps: { [ME]: cap }, potStart: 0 }
  const act = (action: TokenAction) => {
    try {
      const out = applyTokens(def, action, { ...table, ...full })
      setTable({ held: out.held, pot: out.pot, extra: out.extra })
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const bag = bagLeft(def, [held, ...Object.values(table.extra.lost)])
  /** Takes one for a result, saying nothing when there's no room or none left. */
  const gain = (colour: string) =>
    setTable(t => {
      const mine = t.held[ME]
      const left = bagLeft(def, [mine, ...Object.values(t.extra.lost)])
      if (tokenCount(def.prop, mine) >= cap || !left[colour]) return t
      return { ...t, held: { [ME]: { ...mine, [colour]: (mine[colour] ?? 0) + 1 } } }
    })
  /** What a rise in a property earns, such as one more Wound. */
  const earn = (property: string) =>
    setTable(t => {
      const out = earnedTokens(def, {}, { [property]: 1 }, ME, { held: t.held, caps: full.caps, extra: t.extra })
      return { ...t, held: { [ME]: out.held } }
    })
  return {
    def, id: ME, earn, held, bag, cap, level, setLevel, act, gain, error, pot: table.pot,
    // A bet on a colour you no longer hold is off.
    betting: (held[betting] ?? 0) > 0 ? betting : '', setBetting,
  }
}

export type RollerTokens = NonNullable<ReturnType<typeof useTokens>>
