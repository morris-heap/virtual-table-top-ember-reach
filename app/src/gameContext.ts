// The game being looked at, for every page (VTTER-343). GameProvider.tsx fills it for someone signed in; without one it
// is the default game, as a visitor sees it.
import { createContext, useContext } from 'react'
import { offeredGameSets } from './engine/about.ts'
import { chosenGameSet, showsIn } from './engine/gameChoice.ts'

export interface GameChoice {
  /** The GameSet picked. */
  current: string
  /** The GameSets there are to pick from. With one, or none, nothing in the app offers a choice. */
  offered: string[]
  /** False until it is known which one this account picked. */
  ready: boolean
  pick: (gameSet: string) => void
}

export const GameContext = createContext<GameChoice | null>(null)

/** The game being looked at. `shows` says whether a thing of a GameSet belongs on a list now. */
export function useGame() {
  const choice = useContext(GameContext) ?? { current: chosenGameSet(null), offered: offeredGameSets(), ready: true, pick: () => {} }
  return { ...choice, canSwitch: choice.offered.length > 1, shows: (gameSet?: string) => showsIn(choice.current, gameSet, choice.offered) }
}
