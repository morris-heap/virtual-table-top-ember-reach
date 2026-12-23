import type { LiveView } from '../api/types.ts'
import { rulesOf } from './adventure.ts'

/** Has this game, or its adventure, any of what the GM keeps between scenes now: rests, counters or attitudes (VTTER-232)? */
export function hasStory({ view, running }: { view: LiveView; running: boolean }): boolean {
  const { rests, attitudes } = rulesOf(view.gameSet)
  return (running && !!rests?.length && view.characters.length > 0) || !!view.counters?.length || (!!attitudes && !!view.cast?.length)
}
