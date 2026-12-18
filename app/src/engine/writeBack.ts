// What the end of an adventure wrote to a character's sheet (VTTER-229), as one line for people. Pure.
import heroData from '../../../data/gamesets/emberreach/hero.json'

/** The counts the API sends: the GM's end summary per hero, and `lastWriteBack` on the owner's sheet. */
export interface WriteBackCounts { woundsGained: number; woundsHealed: number; supplySteps: number; leftPlay: string | null }

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

export function describeWriteBack(r: WriteBackCounts): string {
  const parts: string[] = []
  if (r.woundsGained) parts.push(`+${plural(r.woundsGained, 'Wound')}`)
  if (r.woundsHealed) parts.push(`${plural(r.woundsHealed, 'Wound')} healed`)
  if (r.supplySteps > 0) parts.push(`Supply down ${plural(r.supplySteps, 'step')}`)
  if (r.supplySteps < 0) parts.push(`Supply up ${plural(-r.supplySteps, 'step')}`)
  if (r.leftPlay) parts.push(heroData.leftPlay.causes.find(c => c.id === r.leftPlay)?.label ?? r.leftPlay)
  return parts.length ? parts.join(', ') : 'no change'
}
