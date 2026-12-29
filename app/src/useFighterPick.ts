// Picking fighters on the stage: by tapping tokens on the map, or in a list over the same pick. Starting a fight
// (useStartCombat.ts, VTTER-352) and adding to one under way (useAddFighters.ts, VTTER-353) share it.
import { useEffect, useState, type RefObject } from 'react'
import { canPick, type OnMap } from './engine/fightStart.ts'
import type { MapAim } from './useAim.ts'

export interface Picked {
  /** The tokens picked on the map. */
  tokens: string[]
  /** How many of each foe that isn't on it. */
  counts: Record<string, number>
  /** What the last tap did, or why it did nothing. */
  note: string
}

export interface FighterPick<More> {
  pick: (Picked & More) | null
  open: (first: Picked & More) => void
  patch: (more: Partial<Picked & More>) => void
  /** Picks a token, or lets it go. */
  toggle: (token: string) => void
  /** The pick as the map shows it, where tokens are up. */
  aim?: MapAim
  /** Puts it away, and hands the focus back to the button that opened it. */
  close: () => void
}

/** `on` names what is being picked from: another scene or map ends the pick, and so does an empty one. */
export function useFighterPick<More extends object>({ on, here, onMap, button, stranger }: {
  on: string
  here: OnMap[]
  /** Is there a map with tokens to tap? */
  onMap: boolean
  button: RefObject<HTMLButtonElement | null>
  /** What a tap on a token that isn't in `here` says. */
  stranger: (token: string) => string
}): FighterPick<More> {
  type State = Picked & More & { on: string }
  const [state, setState] = useState<State | null>(null)
  if (state && state.on !== on) setState(null)
  const held = on && state?.on === on ? state : null
  const [back, setBack] = useState(0)
  useEffect(() => { if (back) button.current?.focus() }, [back, button])

  // One taken off the map meanwhile is no longer picked.
  const tokens = held?.tokens.filter(id => here.some(t => t.id === id && canPick(t))) ?? []
  const patch = (more: Partial<Picked & More>) => setState(s => s && { ...s, ...more })
  const say = (note: string) => patch({ note } as Partial<Picked & More>)
  const toggle = (id: string) => {
    const token = here.find(t => t.id === id)
    if (!token) return say(stranger(id))
    if (token.skip === 'concealed') return say(`${token.name} is GM only on the map, so it stays out.`)
    if (token.skip === 'ally') return say(`${token.name} is on the characters' side and joins with them.`)
    const had = tokens.includes(id)
    patch({ tokens: had ? tokens.filter(t => t !== id) : [...tokens, id], note: `${token.name} ${had ? 'is out' : 'is in'}.` } as Partial<Picked & More>)
  }
  const aim: MapAim | undefined = held && onMap
    ? {
        says: null, reach: [], cells: [], placing: false, onMap: true, offMap: [], onHex: () => {},
        marks: Object.fromEntries(here.map(t => [t.id, tokens.includes(t.id) ? 'picked' : canPick(t) ? 'in' : 'far'])),
        why: Object.fromEntries(here.filter(t => !tokens.includes(t.id)).map(t => [t.id, canPick(t) ? 'Can be picked' : t.skip === 'ally' ? 'Ally' : 'Stays out'])),
        onToken: id => (id === null ? say('Tap an enemy\'s token.') : toggle(id)),
        cancel: () => setState(null),
      }
    : undefined
  return {
    pick: held && { ...held, tokens }, open: first => setState({ ...first, on }), patch, toggle, aim,
    close: () => { if (held) setBack(n => n + 1); setState(null) },
  }
}
