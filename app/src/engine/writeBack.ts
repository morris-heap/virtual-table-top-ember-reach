// What the end of an adventure wrote to a character's sheet (VTTER-229), as one line for people. Pure. The words come
// from the GameSet's live properties (data/gamesets/<id>/character.json), so this file names none of them.
import { liveDefinition } from '../../../api/src/live-props.ts'
import type { WriteBackChange } from '../../../api/src/write-back.ts'

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

export function describeWriteBack(changes: WriteBackChange[], gameSet?: string): string {
  const props = liveDefinition(gameSet).character
  const parts: string[] = []
  for (const c of changes) {
    const p = props.find(x => x.id === c.property)
    const label = p?.label ?? c.property
    if (c.gained) parts.push(`${label} +${c.gained}`)
    if (c.lost) parts.push(`${label} −${c.lost}`)
    if (c.steps && c.steps > 0) parts.push(`${label} ${plural(c.steps, 'step')} lower`)
    if (c.steps && c.steps < 0) parts.push(`${label} ${plural(-c.steps, 'step')} higher`)
    if (c.leftPlay) parts.push(p?.options.find(o => o.id === c.leftPlay)?.label ?? c.leftPlay)
  }
  return parts.length ? parts.join(', ') : 'no change'
}
