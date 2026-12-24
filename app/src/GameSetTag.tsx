// Which game a Game, character, adventure or map belongs to (VTTER-144). Anything saved without a GameSet is Emberreach's.
import { DEFAULT_GAME_SET, findGameSet } from './engine/gameSets.ts'
import { useGame } from './gameContext.ts'

/** `listed` is for a list of one game's things (VTTER-343): once there are games to pick from, only another game's says so. */
export default function GameSetTag({ id = DEFAULT_GAME_SET, listed = false }: { id?: string; listed?: boolean }) {
  const { current, canSwitch } = useGame()
  if (listed && canSwitch && id === current) return null
  return <span className="chip-tag">{findGameSet(id)?.label ?? id}</span>
}
