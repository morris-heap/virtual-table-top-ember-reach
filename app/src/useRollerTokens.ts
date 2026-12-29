// The state behind the Test roller's tokens (VTTER-217): one character's, on this device only, run by the same token
// rules as the live table (api/src/tokens.ts).
import { useState } from 'react'
import { applyTokens, bagLeft, earnedTokens, emptyPot, potHolds, type Counts, type TokenAction, type TokenTable, type TokensDef } from '../../api/src/tokens.ts'

/** The one hand on this device. */
const ME = 'me'

/** Null for a game with no tokens. */
export function useTokens(def: TokensDef | undefined) {
  const [level, setLevel] = useState(def?.cap.levels.min ?? 1)
  const [table, setTable] = useState<Pick<TokenTable, 'held' | 'pot' | 'extra'>>(() => ({
    // Nobody runs the table here, so the pot draws nothing of its own: it only holds what bets lose.
    held: { [ME]: {} }, pot: def?.pot?.type === 'tokens' ? {} : 0, extra: { ...emptyPot(), used: ['draw'] },
  }))
  const [betting, setBetting] = useState('')
  const [error, setError] = useState<string | null>(null)
  if (!def) return null
  const held: Counts = table.held[ME]
  const cap = def.cap.base + level * def.cap.perLevel
  const full = { atTable: [ME], caps: { [ME]: cap }, potStart: 0, players: 1 }
  const act = (action: TokenAction) => {
    try {
      const out = applyTokens(def, action, { ...table, ...full })
      setTable({ held: out.held, pot: out.pot, extra: out.extra })
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const bag = bagLeft(def, [held, ...potHolds(table.pot, table.extra)])
  /** Whether the bag has one of this colour left, or, with none named, any at all. */
  const has = (colour?: string) => (colour === undefined ? Object.values(bag).some(n => n > 0) : bag[colour] > 0)
  const { pot } = table
  const lost = typeof pot === 'number' ? (pot > 0 ? String(pot) : '')
    : def.prop.colours.filter(c => pot[c.id]).map(c => `${pot[c.id]} ${c.label.toLowerCase()}`).join(', ')
  /** Takes one for a result, saying nothing when there's no room or none left. */
  const gain = (id: string) => {
    // Picked before the update, which must come out the same however often React runs it.
    const at = Math.random()
    setTable(t => {
      try {
        const out = applyTokens(def, { action: 'gain', characterId: ME, id }, { ...t, ...full }, () => at)
        return { held: out.held, pot: out.pot, extra: out.extra }
      } catch { return t }
    })
  }
  /** What a rise in a property earns, such as one more Wound. */
  const earn = (property: string) =>
    setTable(t => {
      const out = earnedTokens(def, {}, { [property]: 1 }, ME, { held: t.held, caps: full.caps, extra: t.extra, pot: t.pot })
      return { ...t, held: { [ME]: out.held } }
    })
  return {
    def, id: ME, earn, held, bag, has, cap, level, setLevel, act, gain, error,
    /** What bets lost to the pot, said in words, or ''. */
    lost,
    // A bet on a colour you no longer hold is off.
    betting: (held[betting] ?? 0) > 0 ? betting : '', setBetting,
  }
}

export type RollerTokens = NonNullable<ReturnType<typeof useTokens>>
