// A character who has left play (VTTER-159, decision 2026-12-18): why, and when. Pure.
//
// The field is the same for every GameSet; the causes are each GameSet's own (data/gamesets/<id>/character.json), so this
// file names none of them. Who may change the mark is decided in one place, `leftPlayOnSave`, so sealing (VTTER-244)
// can tighten it there.
import mapData from '../../data/map.json'
import shipped from '../../data/gamesets/shipped.json'
import { fail, obj, text } from './sheet.ts'

export interface LeftPlay {
  /** One of the character's GameSet's causes. */
  cause: string
  /** When it was recorded (ISO), stamped by the API. */
  at: string
}

/** Characters don't store a GameSet yet, so every character is the default GameSet's. */
export const CHARACTER_GAMESET = mapData.defaultGameSet

type CharacterRules = { leftPlay?: { causes: { id: string }[] } }

/** Each shipped GameSet's left-play causes (data/gamesets/<id>/character.json, through data/gamesets/shipped.json). */
const CAUSES = new Map<string, string[]>(
  Object.entries(shipped.gameSets as Record<string, { character?: CharacterRules }>)
    .filter(([, g]) => g.character?.leftPlay)
    .map(([id, g]) => [id, g.character!.leftPlay!.causes.map(c => c.id)]),
)

export function leftPlayCauses(gameSet: string = CHARACTER_GAMESET): string[] {
  return CAUSES.get(gameSet) ?? []
}

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/

/**
 * What a request asks for: `undefined` when it doesn't mention the field (keep what's stored), `null` to clear it,
 * or a value. A value is checked here, and `leftPlayOnSave` decides whether the caller may send it.
 */
export function parseLeftPlay(v: unknown, gameSet: string = CHARACTER_GAMESET): LeftPlay | null | undefined {
  if (v === undefined) return undefined
  if (v === null) return null
  const o = obj(v, 'leftPlay')
  const causes = leftPlayCauses(gameSet)
  const cause = text(o.cause, 'leftPlay.cause', { min: 1, max: 40 })
  if (!causes.includes(cause)) fail(`leftPlay.cause must be one of: ${causes.join(', ')}`)
  const at = text(o.at, 'leftPlay.at', { min: 1, max: 30 })
  if (!ISO.test(at) || Number.isNaN(Date.parse(at))) fail('leftPlay.at must be an ISO date and time')
  return { cause, at }
}

const same = (a: LeftPlay | null, b: LeftPlay | null) => a?.cause === b?.cause && a?.at === b?.at

/**
 * The owner's save: the one rule for who may change the mark. It returns what to write: `undefined` leaves the stored
 * attribute untouched, so a save that doesn't mention it can neither clear it by accident (an older app) nor undo a
 * write-back that lands between this read and the write. The owner may clear it (bringing the character back by story) but
 * never set or change it: only the end-of-adventure write-back sets it (`markLeftPlay`).
 */
export function leftPlayOnSave(stored: LeftPlay | null, requested: LeftPlay | null | undefined): LeftPlay | null | undefined {
  if (requested === undefined) return undefined
  if (requested === null) return null
  if (same(stored, requested)) return stored
  fail('A character leaves play only at the end of an adventure')
}

/**
 * The write-back (VTTER-229) recording that a character died or was otherwise lost during the adventure. Safe to repeat: a character
 * already out of play keeps its first cause and date.
 */
export function markLeftPlay(stored: LeftPlay | null, cause: string, at: string, gameSet: string = CHARACTER_GAMESET): LeftPlay {
  if (stored) return stored
  if (!leftPlayCauses(gameSet).includes(cause)) throw new Error(`"${cause}" is not a way to leave play in ${gameSet}`)
  return { cause, at }
}
