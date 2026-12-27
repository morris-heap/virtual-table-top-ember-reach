// Starting a fight with one button on the GM's stage (VTTER-352). In a scene with enemies one press is enough. Otherwise the
// GM picks who is in it: by tapping tokens on the map, or in a list (StartCombat.tsx), over the same pick. Nothing is sent
// until it starts, so players can't tell. Who may fight and what has to be chosen come from the API, by the Game's GameSet.
import { useEffect, useState, type RefObject } from 'react'
import type { FightSetup, LiveView } from './api/types.ts'
import { atOnce, canPick, countedFoes, firstChoices, readyFoes, sceneSide, startOf } from './engine/fightStart.ts'
import type { MapAim } from './useAim.ts'
import type { LiveTable as Live } from './useLiveTable.ts'

export interface Picking {
  setup: FightSetup
  /** The tokens picked on the map. */
  tokens: string[]
  /** How many of each foe that isn't on it. */
  counts: Record<string, number>
  chosen: Record<string, string>
  /** What the last tap did, or why it did nothing. */
  note: string
}

export interface Combat {
  /** Is there a fight to start now? */
  offered: boolean
  /** One press starts it with the scene's enemies, so choosing others is a button of its own. */
  hasScene: boolean
  press: () => void
  choose: () => void
  picking: Picking | null
  /** The pick as the map shows it. */
  aim?: MapAim
  /** Picks a token, or lets it go. */
  toggle: (token: string) => void
  setCounts: (counts: Record<string, number>) => void
  setChosen: (chosen: Record<string, string>) => void
  /** How many enemies are picked. */
  size: number
  start: () => void
  cancel: () => void
}

type Pending = Omit<Picking, 'setup'> & { on: string }

/** `live` is null whenever this member can't start a fight here: a player, or between sessions. Cancelling hands the focus back to `button`. */
export function useStartCombat(live: LiveView | null, table: Pick<Live, 'change'>, button: RefObject<HTMLButtonElement | null>): Combat {
  const sent = live && !live.fight ? live.fightSetup : undefined
  // A scene that has ended brings nobody by itself.
  const setup = sent && (live!.sceneEnded ? { ...sent, scene: [] } : sent)
  const offered = !!setup && (setup.foes.length > 0 || (setup.tokens ?? []).some(canPick) || readyFoes(live!.gameSet, setup.foes).length > 0)
  // Another scene or map has others on it.
  const on = offered ? `${live!.stage.sceneId ?? ''}|${live!.stage.mapId ?? ''}` : ''
  const [state, setState] = useState<Pending | null>(null)
  if (state && state.on !== on) setState(null)
  const pick = offered && state?.on === on ? state : null

  const [back, setBack] = useState(0)
  useEffect(() => { if (back) button.current?.focus() }, [back, button])

  const here = setup?.tokens ?? []
  // One taken off the map meanwhile is no longer picked.
  const tokens = pick?.tokens.filter(id => here.some(t => t.id === id && canPick(t))) ?? []
  const side = setup && sceneSide(setup)
  const patch = (more: Partial<Pending>) => setState(p => p && { ...p, ...more })
  const choose = () => {
    if (!setup || !side) return
    setState({
      on, tokens: side.tokens, counts: Object.fromEntries(side.foes.map(f => [f.id, f.count])), chosen: firstChoices(setup),
      note: side.crowded.map(c => `The map has ${c.there} × ${setup.foes.find(f => f.id === c.id)?.name ?? c.id} and this scene has ${c.count}.`).join(' '),
    })
  }
  const toggle = (id: string) => {
    const token = here.find(t => t.id === id)
    if (!token) return patch({ note: 'Only an enemy can be picked. The characters always join.' })
    if (token.skip === 'concealed') return patch({ note: `${token.name} is GM only on the map, so it stays out.` })
    if (token.skip === 'ally') return patch({ note: `${token.name} is on the characters' side and joins with them.` })
    const had = tokens.includes(id)
    patch({ tokens: had ? tokens.filter(t => t !== id) : [...tokens, id], note: `${token.name} ${had ? 'is out' : 'is in'}.` })
  }
  const foes = countedFoes(pick?.counts ?? {})
  const aim: MapAim | undefined = pick && live?.pieces
    ? {
        says: null, reach: [], cells: [], placing: false, whole: true, onHex: () => {},
        marks: Object.fromEntries(here.map(t => [t.id, tokens.includes(t.id) ? 'picked' : canPick(t) ? 'in' : 'far'])),
        why: Object.fromEntries(here.filter(t => !tokens.includes(t.id)).map(t => [t.id, canPick(t) ? 'Can be picked' : t.skip === 'ally' ? 'Ally' : 'Stays out'])),
        onToken: id => (id === null ? patch({ note: 'Tap an enemy\'s token.' }) : toggle(id)),
        cancel: () => setState(null),
      }
    : undefined
  return {
    offered, hasScene: !!side && (side.tokens.length > 0 || side.foes.length > 0), choose, toggle, aim,
    press: () => {
      const fight = setup && atOnce(setup)
      if (fight) void table.change({ fight })
      else choose()
    },
    picking: pick && setup ? { setup, tokens, counts: pick.counts, chosen: pick.chosen, note: pick.note } : null,
    setCounts: counts => patch({ counts }),
    setChosen: chosen => patch({ chosen }),
    size: tokens.length + foes.reduce((n, f) => n + f.count, 0),
    start: () => { if (setup && pick) void table.change({ fight: startOf(setup, foes, t => tokens.includes(t.id), pick.chosen, true) }) },
    cancel: () => { if (pick) setBack(n => n + 1); setState(null) },
  }
}
