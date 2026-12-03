/**
 * The labeled set: one record for each sampled rule, and the roll types of each game. The rubric for `coverage` and the
 * gap codes are in docs/object-model/rule-format.md. They were fixed before the first label.
 */
import { approvedSource, type Manifest, Refusal } from '../manifest.ts'
import { checkEconomy, checkRoll, checkRule, TURN_ORDERS, type Economy } from './check.ts'

export const COVERAGE = ['full', 'partial', 'manual'] as const
export type Coverage = (typeof COVERAGE)[number]

export const GAPS = {
  judgment: 'A person must decide what happens',
  'narrative-outcome': 'The result is information or a story change with no value to store',
  modifier: 'A lasting or conditional change to a number',
  'roll-change': 'Changes a roll: reroll, extra or removed dice, automatic result, naturals or margins',
  interrupt: 'Acts before another event finishes: reaction, prevention or replacement',
  duration: 'Lasts a span of time or a count of rounds that no event ends',
  trigger: 'Starts on a moment the format cannot name or filter',
  spatial: 'Areas, range, sight, position or terrain',
  entity: 'Creates, replaces or controls an Entity or an item',
  choice: 'Picks several things, or from a list built during play',
  grant: 'Gives an Entity a rule, ability, tag or permission',
  repeat: 'Repeats for each of several targets or dice',
  'rule-change': 'Changes how another rule works',
  cost: 'A price or limit on using the rule',
  parameter: 'Hands an effect a value other than an amount, such as a damage type',
  'turn-order': 'Says who acts when',
} as const
export type Gap = keyof typeof GAPS

export interface Rating {
  coverage: Coverage
  gaps: Gap[]
}

export interface RuleRecord extends Rating {
  id: string
  sourceId: string
  license: string
  attribution: string
  category: string
  locator: string
  /** SHA-256 of the rule's text, which stays in the source. */
  sha256: string
  /** In our own words: what was left to a person, or how the rule was read. */
  note?: string
  rule: object | null
  /** The rating against the format as first drafted, when a later change to the format moved it. */
  draft?: Rating
  labeledBy: string
  reviewed: false | 'agree' | 'disagree'
  /** Which spot-check round looked at it, and for a disagreement what was wrong and why. */
  review?: Review
}

export const REVIEW_KINDS = ['rating', 'rule'] as const
/**
 * Why a disagreement happened. `labeling`: the format could express the rule and the record got it wrong. `format`:
 * the record was right for the format of its day, and a later design changed how the rule is written. `both`: each.
 */
export const REVIEW_CAUSES = ['labeling', 'format', 'both'] as const
/** Round 1 was checked before causes were split, so a cause is needed from this round on. */
export const CAUSE_FROM_ROUND = 2
export interface Review {
  round: number
  kind?: (typeof REVIEW_KINDS)[number]
  cause?: (typeof REVIEW_CAUSES)[number]
}

export interface LabelFile {
  records: RuleRecord[]
}

export interface RollTypes {
  sourceId: string
  license: string
  attribution: string
  checks: Record<string, Rating & { note?: string; check: object }>
}

/**
 * What a game declares once, apart from its rules: its action economy, or why it has none, and its actions. Each action
 * is rated like a record. `choices` say which tables build a character, for `npm run rules -- actions`.
 */
export interface GameSetFile {
  sourceId: string
  license: string
  attribution: string
  actionEconomy?: object
  /** Why the game has no action economy. Such a game gives its turn order here instead. */
  none?: string
  turnOrder?: string
  events?: string[]
  uses?: string[]
  tables?: object
  effects?: object
  conditions?: object
  choices?: Record<string, Choice>
  actions: Record<string, Rating & { note?: string } & Record<string, unknown>>
}

/**
 * One choice in building a character: a row of `table`. `match` keeps rows whose column equals an earlier choice, or a
 * column of it (`calling.spell-list`). `count` is how many to take, a number or such a column.
 */
export interface Choice {
  table: string
  match?: Record<string, string>
  count?: number | string
}

const RATING_KEYS = ['coverage', 'gaps', 'note']

/** The action economy a game's records are checked against: `null` if the game says it has none. */
export function economyOf(file: GameSetFile | undefined): Economy | null | undefined {
  if (!file) return undefined
  if (file.none !== undefined) return null
  return checkEconomy(file.actionEconomy, 'actionEconomy', file.events ?? []).economy
}

/** The rule a game set file amounts to, its actions without their ratings. */
export function gameSetRule(file: GameSetFile): Record<string, unknown> {
  const actions = Object.fromEntries(Object.entries(file.actions ?? {}).map(([name, entry]) =>
    [name, Object.fromEntries(Object.entries(entry).filter(([key]) => !RATING_KEYS.includes(key)))]))
  const rule: Record<string, unknown> = { actions }
  for (const key of ['actionEconomy', 'events', 'uses', 'tables', 'effects', 'conditions'] as const) {
    if (file[key] !== undefined) rule[key] = file[key]
  }
  return rule
}

export function checkGameSet(file: GameSetFile, manifest: Manifest, rollTypes: RollTypes[] = []): string[] {
  const at = `game set ${file.sourceId}`
  const problems = stamp(manifest, file, at)
  for (const key of Object.keys(file)) {
    if (!['sourceId', 'license', 'attribution', 'actionEconomy', 'none', 'turnOrder', 'events', 'uses', 'tables', 'effects',
      'conditions', 'choices', 'actions'].includes(key)) problems.push(`${at}: unknown field "${key}"`)
  }
  if ((file.actionEconomy === undefined) === (file.none === undefined)) {
    problems.push(`${at}: declare an actionEconomy, or say in "none" why the game has none`)
  }
  if (file.none !== undefined) {
    if (typeof file.none !== 'string' || !file.none) problems.push(`${at}: "none" says why`)
    if (!TURN_ORDERS.includes(file.turnOrder as never)) problems.push(`${at}: a game with no action economy gives its turnOrder`)
  } else if (file.turnOrder !== undefined) problems.push(`${at}: the turnOrder goes in the actionEconomy`)
  for (const [name, entry] of Object.entries(file.actions ?? {})) {
    problems.push(...checkRating(entry as Rating, `${at}.${name}`))
    if (entry.note !== undefined && (typeof entry.note !== 'string' || entry.note.length > MAX_NOTE)) {
      problems.push(`${at}.${name}: a note has at most ${MAX_NOTE} characters`)
    }
  }
  const rule = gameSetRule(file)
  problems.push(...checkRule(rule, {
    economy: file.none !== undefined ? null : undefined,
    checks: Object.keys(rollTypes.find((r) => r.sourceId === file.sourceId)?.checks ?? {}),
  }).problems.map((p) => `${at}: ${p}`))
  for (const [name, choice] of Object.entries(file.choices ?? {})) {
    if (typeof choice?.table !== 'string') problems.push(`${at}: choice ${name} needs a table`)
  }
  return problems
}

export const MAX_NOTE = 200
const KEYS = ['id', 'sourceId', 'license', 'attribution', 'category', 'locator', 'sha256', 'coverage', 'gaps', 'note',
  'rule', 'draft', 'labeledBy', 'reviewed', 'review']

export function checkRating(rating: Rating, at: string): string[] {
  const problems: string[] = []
  if (!COVERAGE.includes(rating.coverage)) problems.push(`${at}: coverage must be full, partial or manual`)
  if (!Array.isArray(rating.gaps)) return [...problems, `${at}: gaps must be a list`]
  for (const gap of rating.gaps) if (!Object.hasOwn(GAPS, gap)) problems.push(`${at}: unknown gap "${gap}"`)
  if (new Set(rating.gaps).size !== rating.gaps.length) problems.push(`${at}: a gap is listed twice`)
  if (rating.coverage === 'full' && rating.gaps.length) problems.push(`${at}: a full rule has no gaps`)
  if (rating.coverage !== 'full' && !rating.gaps.length) problems.push(`${at}: a ${rating.coverage} rule names its gaps`)
  return problems
}

function stamp(manifest: Manifest, holder: { sourceId: string; license: string; attribution: string }, at: string) {
  try {
    const source = approvedSource(manifest, holder.sourceId)
    const problems: string[] = []
    if (holder.license !== source.license) problems.push(`${at}: license differs from the manifest`)
    if (holder.attribution !== source.attribution) problems.push(`${at}: attribution differs from the manifest`)
    return problems
  } catch (error) {
    if (!(error instanceof Refusal)) throw error
    return [`${at}: ${error.message}`]
  }
}

export function checkRecord(record: RuleRecord, manifest: Manifest, rollTypes: RollTypes[], gameSets: GameSetFile[] = []): string[] {
  const at = record.id || '(no id)'
  const problems = stamp(manifest, record, at)
  for (const key of ['id', 'category', 'locator', 'labeledBy'] as const) {
    if (typeof record[key] !== 'string' || !record[key]) problems.push(`${at}: needs ${key}`)
  }
  // Any other field, such as the rule's text, is refused.
  for (const key of Object.keys(record)) if (!KEYS.includes(key)) problems.push(`${at}: unknown field "${key}"`)
  if (!/^[0-9a-f]{64}$/.test(record.sha256 ?? '')) problems.push(`${at}: needs the SHA-256 of the rule text`)
  if (![false, 'agree', 'disagree'].includes(record.reviewed)) problems.push(`${at}: reviewed must be false, agree or disagree`)
  if (record.reviewed !== false) {
    if (!Number.isInteger(record.review?.round) || record.review!.round < 1) problems.push(`${at}: a checked record names its review round`)
    if (record.reviewed === 'disagree' && !REVIEW_KINDS.includes(record.review?.kind as never)) {
      problems.push(`${at}: a disagreement says whether the rating or the rule was wrong`)
    }
    if (record.reviewed === 'agree' && record.review?.kind !== undefined) problems.push(`${at}: an agreement has no kind`)
    const cause = record.review?.cause
    if (record.reviewed === 'agree' && cause !== undefined) problems.push(`${at}: an agreement has no cause`)
    if (cause !== undefined && !REVIEW_CAUSES.includes(cause)) problems.push(`${at}: a cause is labeling, format or both`)
    if (record.reviewed === 'disagree' && cause === undefined && (record.review?.round ?? 0) >= CAUSE_FROM_ROUND) {
      problems.push(`${at}: a disagreement from round ${CAUSE_FROM_ROUND} on says whether it was labeling, format or both`)
    }
  } else if (record.review !== undefined) problems.push(`${at}: an unchecked record has no review`)
  if (record.note !== undefined && (typeof record.note !== 'string' || record.note.length > MAX_NOTE)) {
    problems.push(`${at}: a note has at most ${MAX_NOTE} characters`)
  }
  problems.push(...checkRating(record, at))
  if (record.draft) problems.push(...checkRating(record.draft, `${at}.draft`))
  if (record.coverage === 'manual') {
    if (record.rule !== null) problems.push(`${at}: a manual rule is null`)
  } else if (record.rule === null) problems.push(`${at}: a ${record.coverage} rule needs its rule`)
  else {
    const checks = Object.keys(rollTypes.find((r) => r.sourceId === record.sourceId)?.checks ?? {})
    const economy = economyOf(gameSets.find((g) => g.sourceId === record.sourceId))
    problems.push(...checkRule(record.rule, { checks, economy }).problems.map((p) => `${at}: ${p}`))
  }
  return problems
}

export function checkRollTypes(file: RollTypes, manifest: Manifest): string[] {
  const at = `roll types of ${file.sourceId}`
  const problems = stamp(manifest, file, at)
  for (const [name, entry] of Object.entries(file.checks ?? {})) {
    problems.push(...checkRating(entry, `${at}.${name}`))
    if (entry.coverage !== 'manual') problems.push(...checkRoll(entry.check, `${at}.${name}`, true))
  }
  if (!Object.keys(file.checks ?? {}).length) problems.push(`${at}: lists no checks`)
  return problems
}

export function checkSet(files: LabelFile[], manifest: Manifest, rollTypes: RollTypes[], gameSets: GameSetFile[] = []): string[] {
  const records = files.flatMap((file) => file.records)
  const problems = [
    ...rollTypes.flatMap((file) => checkRollTypes(file, manifest)),
    ...gameSets.flatMap((file) => checkGameSet(file, manifest, rollTypes)),
    ...records.flatMap((record) => checkRecord(record, manifest, rollTypes, gameSets)),
  ]
  const seen = new Set<string>()
  for (const { id } of records) {
    if (seen.has(id)) problems.push(`${id}: id used twice`)
    seen.add(id)
  }
  return problems
}
