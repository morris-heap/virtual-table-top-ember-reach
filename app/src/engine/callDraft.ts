// The check the GM is about to call for (VTTER-347): what the form holds, what it sends, and the last one called, which the
// form starts from so that asking again takes two clicks. Pure. What can be picked is the GameSet's.
import { MAX_COUNT, MAX_TARGET, type CheckCall } from '../../../api/src/table-checks.ts'
import { CHECK_KINDS, checkSkillsOf, LIMITS, type rulesOf } from './adventure.ts'
import type { RollerDef } from './roller.ts'
import { rollNamed } from './tableCheck.ts'

type Rules = ReturnType<typeof rulesOf>

/** The player picks the skill. */
export const THEIRS = 'theirs'
/** A number of the GM's own, not one of the GameSet's. */
export const OTHER = 'other'

export interface CallDraft {
  label: string
  /** An Attribute, or one of the sheet's own rolls by name. */
  attribute: string
  skill: string
  kind: CheckCall['kind']
  /** One of the GameSet's targets as text, or OTHER. */
  target: string
  other: string
  /** Who it is against, as `<list> <id>`. */
  against: string
  againstAttribute: string
  bonus: number
  ups: number
  downs: number
  /** Who doesn't roll, so anyone who joins later is in. */
  left: string[]
  /** Only for the one it was ticked for. */
  secret: boolean
}

export function newDraft(rules: Rules): CallDraft {
  const start = rules.checks.default
  return {
    label: '', attribute: start.attribute, skill: start.skill, kind: 'single',
    target: String(rules.checks.difficulties.find(d => d.name === start.difficulty)?.dc ?? OTHER), other: '',
    against: '', againstAttribute: start.attribute, bonus: 0, ups: 0, downs: 0, left: [], secret: false,
  }
}

/** What a draft may roll besides an Attribute: the sheet's own rolls. */
export const otherRolls = (roller: RollerDef): string[] => roller.table?.rolls.map(r => r.name) ?? []

/** The last one called, as it was saved: anything the GameSet no longer has, or that isn't what it should be, is as in a new one. */
export function readDraft(saved: string | null, rules: Rules, roller: RollerDef): CallDraft {
  const fresh = newDraft(rules)
  let raw: Record<string, unknown>
  try {
    const parsed: unknown = JSON.parse(saved ?? 'null')
    if (typeof parsed !== 'object' || parsed === null) return fresh
    raw = parsed as Record<string, unknown>
  } catch { return fresh }
  const one = <T extends string>(v: unknown, from: readonly T[], or: T) => (from.includes(v as T) ? v as T : or)
  const count = (v: unknown) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= MAX_COUNT ? v as number : 0)
  const attribute = one(raw.attribute, [...rules.attributes, ...otherRolls(roller)], fresh.attribute)
  return {
    label: typeof raw.label === 'string' ? raw.label.slice(0, LIMITS.checkLabelMax) : '',
    attribute,
    skill: rollNamed(roller.table!, attribute) ? '' : one(raw.skill, ['', THEIRS, ...checkSkillsOf(rules)], fresh.skill),
    kind: one(raw.kind, CHECK_KINDS, fresh.kind),
    target: one(raw.target, [OTHER, ...rules.checks.difficulties.map(d => String(d.dc))], fresh.target),
    other: typeof raw.other === 'string' ? raw.other.slice(0, 3) : '',
    against: typeof raw.against === 'string' ? raw.against : '',
    againstAttribute: one(raw.againstAttribute, rules.attributes, fresh.againstAttribute),
    bonus: count(raw.bonus), ups: count(raw.ups), downs: count(raw.downs),
    left: Array.isArray(raw.left) ? raw.left.filter(x => typeof x === 'string') : [],
    secret: false,
  }
}

/** The call a draft makes for these characters, or null while something is still missing. `cast` is who one may be against. */
export function callOf(d: CallDraft, characterIds: string[], cast: { key: string; list: 'npcs' | 'enemies'; id: string }[], contest: boolean): CheckCall | null {
  const them = d.kind === 'contest' && contest ? cast.find(x => x.key === d.against) : undefined
  const dc = d.target === OTHER ? Number(d.other) : Number(d.target)
  if (!characterIds.length || !(them || (Number.isInteger(dc) && dc >= 1 && dc <= MAX_TARGET))) return null
  return {
    label: d.label.trim(), attribute: d.attribute, skill: d.skill === THEIRS ? null : d.skill, kind: d.kind, ups: d.ups, downs: d.downs, characterIds,
    ...(them ? { against: { list: them.list, id: them.id, attribute: d.againstAttribute, bonus: d.bonus } } : { dc }),
    ...(d.secret ? { secret: true as const } : {}),
  }
}

/** Whether the parts of a draft under More hold anything, which the GM must not miss. */
export const hasMore = (d: CallDraft) => d.label !== '' || d.kind !== 'single' || d.ups > 0 || d.downs > 0 || d.secret

/** The words on the button: who is asked. */
export function askWords(names: string[], all: number): string {
  if (!names.length) return 'Pick who rolls'
  if (names.length === all && all > 1) return 'Everyone rolls'
  return `Ask ${names.length > 2 ? `${names.length} characters` : names.join(', ')}`
}
