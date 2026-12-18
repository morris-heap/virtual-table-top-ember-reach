// The write-back at the end of an adventure (VTTER-229; decisions 2026-12-06 point 7 and 2026-12-08). Pure: the store
// does the conditional write, the handler decides when it runs and for whom.
//
// It writes changes, not copies: the Wounds gained and healed and the Supply steps lost or bought, measured from the
// sheet's values when the hero came into the Game (`HeroLive.start`), are applied to the hero record as it stands at
// the end. So a hero who also played in another Game keeps that Game's Wounds. Grit and Ember go back to their
// maximums, and death rolls, Down, conditions and chips are dropped: none of those are on the record to begin with.
import character from '../../data/character.json'
import { markLeftPlay, type LeftPlay } from './left-play.ts'
import { maximaOf, type HeroLive } from './live.ts'
import type { CharacterSheet } from './sheet.ts'

const SUPPLY: string[] = character.supplyDice

/** What one hero's adventure changed, worked out from its live state. */
export interface WriteBackDelta {
  /** The Attributes of Wounds taken (and not healed) in this adventure, blank if not rolled. */
  woundsGained: string[]
  /** The Attributes of Wounds the hero came in with and no longer has. */
  woundsHealed: string[]
  /** Steps down the Supply ladder (positive) or up it (negative), or a die to set when the start wasn't on the ladder. */
  supply: { steps: number } | { set: string }
  /** How the hero left play this adventure, or null. */
  leftPlay: string | null
}

/** Shown to the hero's owner on the sheet: what the end of an adventure changed. Never names a person. */
export interface LastWriteBack {
  game: string
  at: string
  woundsGained: number
  woundsHealed: number
  /** Positive: Supply went down that many steps; negative: up. */
  supplySteps: number
  leftPlay: string | null
}

/** The fields the write-back sets on the hero record. Nothing else on the record is touched. */
export interface WriteBackPatch {
  wounds: string[]
  supplyDie: string
  leftPlay: LeftPlay | null
  lastWriteBack: LastWriteBack
}

/** Removes each of `take` from `from`, as multisets. Returns what is left of `from`. */
function minus(from: string[], take: string[]): string[] {
  const left = [...from]
  for (const t of take) {
    const i = left.indexOf(t)
    if (i >= 0) left.splice(i, 1)
  }
  return left
}

export function writeBackOf(hero: HeroLive): WriteBackDelta {
  const start = hero.start ?? { wounds: hero.wounds, supplyDie: hero.supplyDie }
  const from = SUPPLY.indexOf(start.supplyDie)
  const to = SUPPLY.indexOf(hero.supplyDie)
  const supply = from >= 0 && to >= 0 ? { steps: to - from }
    : to >= 0 && hero.supplyDie !== start.supplyDie ? { set: hero.supplyDie }
    : { steps: 0 }
  return {
    woundsGained: minus(hero.wounds, start.wounds),
    woundsHealed: minus(start.wounds, hero.wounds),
    supply,
    leftPlay: hero.leftPlay,
  }
}

/** Whether a delta changes nothing on the record: such a hero isn't written at all, so its last write-back stands. */
export function isEmpty(d: WriteBackDelta) {
  return !d.woundsGained.length && !d.woundsHealed.length && !d.leftPlay && !('set' in d.supply) && d.supply.steps === 0
}

type RecordPart = Pick<CharacterSheet, 'wounds' | 'supplyDie' | 'calling' | 'ancestry' | 'level' | 'attributes'> & { leftPlay?: LeftPlay | null }

/**
 * The record's new Wounds, Supply die and left-play mark after applying the delta to the record as it is now.
 * A healed Wound takes the matching Attribute, else a blank (unrolled) one, else the newest. A gained one goes on the
 * end, up to the hero's Wound slots. The Supply die steps along the ladder and stays on it.
 */
export function applyWriteBack(record: RecordPart, delta: WriteBackDelta, game: string, at: string): WriteBackPatch {
  const wounds = [...record.wounds]
  for (const healed of delta.woundsHealed) {
    let i = wounds.indexOf(healed)
    if (i < 0) i = wounds.indexOf('')
    if (i < 0) i = wounds.length - 1
    if (i >= 0) wounds.splice(i, 1)
  }
  const slots = maximaOf(record).woundSlots
  for (const gained of delta.woundsGained) if (wounds.length < slots) wounds.push(gained)

  let supplyDie = record.supplyDie
  let supplySteps = 0
  if ('set' in delta.supply) {
    supplyDie = delta.supply.set
    supplySteps = SUPPLY.indexOf(supplyDie) - SUPPLY.indexOf(record.supplyDie)
  } else if (delta.supply.steps !== 0) {
    const now = SUPPLY.indexOf(record.supplyDie)
    if (now >= 0) {
      supplyDie = SUPPLY[Math.min(Math.max(now + delta.supply.steps, 0), SUPPLY.length - 1)]
      supplySteps = SUPPLY.indexOf(supplyDie) - now
    }
  }

  const stored = record.leftPlay ?? null
  const leftPlay = delta.leftPlay ? markLeftPlay(stored, delta.leftPlay, at) : stored

  // Still to come, once the hero record has a field for each (decision 2026-12-08; table state holds them now):
  // TODO(VTTER-181): a spent Oath and the Oathbreaks gained or cleared (HeroLive.oathSpent, HeroLive.oathbreaks).
  // TODO(VTTER-186): a Spark's new stage, including Igniting in a Clash.
  // TODO(VTTER-193): the Grudge declared or settled, and Bad Blood gained or cleared.

  return {
    wounds,
    supplyDie,
    leftPlay,
    lastWriteBack: {
      game, at,
      woundsGained: delta.woundsGained.length,
      woundsHealed: delta.woundsHealed.length,
      supplySteps,
      leftPlay: delta.leftPlay && !stored ? delta.leftPlay : null,
    },
  }
}

/** The key that makes a write-back safe to repeat: one per Game and run of an adventure. */
export const writeBackKey = (gameId: string, runId: string) => `${gameId}#${runId}`
