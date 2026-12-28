// Starting a fight with one button on the GM's stage (VTTER-352). In a scene with enemies one press is enough. Otherwise the
// GM picks who is in it: by tapping tokens on the map, or in a list (StartCombat.tsx), over the same pick. Nothing is sent
// until it starts, so players can't tell. Who may fight and what has to be chosen come from the API, by the Game's GameSet.
import type { RefObject } from 'react'
import type { FightSetup, LiveView } from './api/types.ts'
import { atOnce, canPick, countedFoes, firstChoices, readyFoes, sceneSide, startOf } from './engine/fightStart.ts'
import type { MapAim } from './useAim.ts'
import { useFighterPick, type Picked } from './useFighterPick.ts'
import type { LiveTable as Live } from './useLiveTable.ts'

export interface Picking extends Picked {
  setup: FightSetup
  chosen: Record<string, string>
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

/** `live` is null whenever this member can't start a fight here: a player, or between sessions. Cancelling hands the focus back to `button`. */
export function useStartCombat(live: LiveView | null, table: Pick<Live, 'change'>, button: RefObject<HTMLButtonElement | null>): Combat {
  const sent = live && !live.fight ? live.fightSetup : undefined
  // A scene that has ended brings nobody by itself.
  const setup = sent && (live!.sceneEnded ? { ...sent, scene: [] } : sent)
  const offered = !!setup && (setup.foes.length > 0 || (setup.tokens ?? []).some(canPick) || readyFoes(live!.gameSet, setup.foes).length > 0)
  const { pick, open, patch, toggle, aim, close } = useFighterPick<{ chosen: Record<string, string> }>({
    // Another scene or map has others on it.
    on: offered ? `${live!.stage.sceneId ?? ''}|${live!.stage.mapId ?? ''}` : '', here: setup?.tokens ?? [], onMap: !!live?.pieces, button,
    stranger: () => 'Only an enemy can be picked. The characters always join.',
  })
  const side = setup && sceneSide(setup)
  const choose = () => {
    if (!setup || !side) return
    open({
      tokens: side.tokens, counts: Object.fromEntries(side.foes.map(f => [f.id, f.count])), chosen: firstChoices(setup),
      note: side.crowded.map(c => `The map has ${c.there} × ${setup.foes.find(f => f.id === c.id)?.name ?? c.id} and this scene has ${c.count}.`).join(' '),
    })
  }
  const foes = countedFoes(pick?.counts ?? {})
  return {
    offered, hasScene: !!side && (side.tokens.length > 0 || side.foes.length > 0), choose, toggle, aim,
    press: () => {
      const fight = setup && atOnce(setup)
      if (fight) void table.change({ fight })
      else choose()
    },
    picking: pick && setup ? { setup, tokens: pick.tokens, counts: pick.counts, chosen: pick.chosen, note: pick.note } : null,
    setCounts: counts => patch({ counts }),
    setChosen: chosen => patch({ chosen }),
    size: (pick?.tokens.length ?? 0) + foes.reduce((n, f) => n + f.count, 0),
    start: () => { if (setup && pick) void table.change({ fight: startOf(setup, foes, t => pick.tokens.includes(t.id), pick.chosen, true) }) },
    cancel: close,
  }
}
