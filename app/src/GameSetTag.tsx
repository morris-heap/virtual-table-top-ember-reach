// Which game a Game, character, adventure or map belongs to (VTTER-144). Anything saved without a GameSet is Emberreach's.
import { DEFAULT_GAME_SET, findGameSet } from './engine/gameSets.ts'

export default function GameSetTag({ id = DEFAULT_GAME_SET }: { id?: string }) {
  return <span className="chip-tag">{findGameSet(id)?.label ?? id}</span>
}
