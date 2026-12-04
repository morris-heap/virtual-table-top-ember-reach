/**
 * The labeled set: one record for each sampled rule, and the roll types of each game. The rubric for `coverage` and the
 * gap codes are in docs/object-model/rule-format.md. They were fixed before the first label.
 */
import { definitionReads, readSet, storedName, storedReads, unresolvedNames, unusedProblems, type Owner } from '../gameset/resolve.ts'
import { areaShapes, checkDeclarations, type GameSetDefinition } from '../gameset/schema.ts'
import { approvedSource, type Manifest, Refusal } from '../manifest.ts'
import { checkEconomy, checkRoll, checkRule, rollWarning, TURN_ORDERS, type Economy, type Outside } from './check.ts'
import { FormulaError, numbersIn, parseFormula } from './formula.ts'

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
  /** Group types, such as a crew: a named set of Entities with its own Properties (docs/object-model/README.md#groups). */
  groups?: Record<string, { properties: Record<string, unknown> }>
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

/**
 * What a game defines once and its rules refer to by name (design round 2, section 3): derived stats as formula
 * Properties of its creature table, game Properties, tables (weapons, areas, hazards, clocks, items and the like), and
 * the effects and conditions many rules share. Each entry is labeled like a record, with its `locator` and rating, and
 * stays out of the sample's numbers. It belongs to one game and is copied into a version when one is published.
 */
export interface SharedFile {
  sourceId: string
  license: string
  attribution: string
  properties?: Record<string, Labeled & Record<string, unknown>>
  /** Group types, such as a crew, and their Properties (docs/object-model/README.md#groups). */
  groups?: Record<string, Labeled & { properties: Record<string, unknown> }>
  formulas?: Record<string, Labeled & { value: string }>
  tables?: Record<string, Labeled & Record<string, unknown>>
  effects?: Record<string, Labeled & { steps: unknown[] }>
  conditions?: Record<string, Labeled & Record<string, unknown>>
  /** A kind the game has none of, and why: `{ "clocks": "…" }`. */
  none?: Record<string, string>
  /** For our own games: where each number comes from in /data, by its path in this file (`tables.x.rows.y.z`). */
  data?: Record<string, string>
}
export type Labeled = Rating & { locator: string; note?: string }
/** The kinds of definition a shared file holds. */
export const SHARED_SECTIONS = ['properties', 'groups', 'formulas', 'tables', 'effects', 'conditions'] as const
/**
 * The kinds a game may say it has none of: the shared tables of design round 2, sections 3.3, 3.4 and 3.9 to 3.11, and
 * `attacks`, the named attack and save checks of section 3.2 (in labels/rolltypes/).
 */
export const SHARED_KINDS = ['areas', 'weapons', 'hazards', 'clocks', 'items', 'attacks'] as const
/** The license of our own work in data-sources.json. Only it can be published, and it never takes `readBy`. */
export const OWN_WORK = 'Our own work'

const LABEL_KEYS = ['locator', 'coverage', 'gaps', 'note']
const RATING_KEYS = ['coverage', 'gaps', 'note']

/** The action economy a game's records are checked against: `null` if the game says it has none. */
export function economyOf(file: GameSetFile | undefined): Economy | null | undefined {
  if (!file) return undefined
  if (file.none !== undefined) return null
  return checkEconomy(file.actionEconomy, 'actionEconomy', file.events ?? []).economy
}

/** The group types a game declares, or undefined when there is no game set file to say. */
export function groupsOf(file: GameSetFile | undefined): string[] | undefined {
  return file ? Object.keys(file.groups ?? {}) : undefined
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

/** Every Property an action pays with, anywhere in these rules: a game's resources, such as Ember or a spell slot table. */
export function paysIn(...rules: unknown[]): string[] {
  const found = new Set<string>()
  const walk = (value: unknown) => {
    if (Array.isArray(value)) value.forEach(walk)
    else if (value && typeof value === 'object') {
      for (const [key, inner] of Object.entries(value)) {
        if (key === 'pay' && inner && typeof inner === 'object' && !Array.isArray(inner)) Object.keys(inner).forEach((k) => found.add(k))
        walk(inner)
      }
    }
  }
  rules.forEach(walk)
  return [...found]
}

export function checkGameSet(file: GameSetFile, manifest: Manifest, rollTypes: RollTypes[] = [], resources: string[] = [],
  shared: SharedFile[] = []): string[] {
  const at = `game set ${file.sourceId}`
  const problems = stamp(manifest, file, at)
  for (const key of Object.keys(file)) {
    if (!['sourceId', 'license', 'attribution', 'actionEconomy', 'none', 'turnOrder', 'events', 'uses', 'tables', 'effects',
      'conditions', 'groups', 'choices', 'actions'].includes(key)) problems.push(`${at}: unknown field "${key}"`)
  }
  if (file.groups !== undefined) {
    if (typeof file.groups !== 'object' || file.groups === null || Array.isArray(file.groups)) problems.push(`${at}: groups must be an object`)
    else {
      for (const [name, group] of Object.entries(file.groups)) {
        if (!/^[A-Za-z_][\w-]*$/.test(name)) problems.push(`${at}: group type "${name}" must be a name`)
        const properties = (group as { properties?: unknown })?.properties
        if (typeof properties !== 'object' || properties === null || Array.isArray(properties) || !Object.keys(properties).length) {
          problems.push(`${at}: group ${name} lists its properties`)
        }
      }
    }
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
    ...outsideOf(file.sourceId, rollTypes, [file], shared, resources),
    // The file declares its own economy, so the rule check reads it there.
    economy: file.none !== undefined ? null : undefined,
  }).problems.map((p) => `${at}: ${p}`))
  for (const [name, choice] of Object.entries(file.choices ?? {})) {
    if (typeof choice?.table !== 'string') problems.push(`${at}: choice ${name} needs a table`)
  }
  return problems
}

/**
 * An action labeled apart from its record: one added in VTTER-132 so an effect of the record has something to start it.
 * It names the source rule it comes from and is rated like a record (`added: { locator, coverage, gaps, note }`), so the
 * report can count and list them. Only labels take it: the rule check never sees it.
 */
export interface Added extends Rating {
  locator: string
  note?: string
}

/** The actions of a rule, and of its features, by where they are. */
function actionsOf(rule: unknown): { at: string; action: Obj }[] {
  if (!isObject(rule)) return []
  const found: { at: string; action: Obj }[] = []
  const take = (at: string, actions: unknown) => {
    for (const [name, action] of Object.entries(isObject(actions) ? actions : {})) if (isObject(action)) found.push({ at: `${at}.${name}`, action })
  }
  take('actions', rule.actions)
  for (const [name, feature] of Object.entries(isObject(rule.features) ? rule.features : {})) take(`features.${name}.actions`, isObject(feature) ? feature.actions : undefined)
  return found
}

/** A record's rule without the labels on its added actions: the rule as the rule format reads it. */
export function unlabeledRule(rule: unknown): unknown {
  if (!actionsOf(rule).some(({ action }) => action.added !== undefined)) return rule
  const copy = structuredClone(rule)
  for (const { action } of actionsOf(copy)) delete action.added
  return copy
}

/** Every action added to start an effect, with its record, for the report and the changelog. */
export function addedActions(records: RuleRecord[]): { id: string; at: string; added: Added }[] {
  return records.flatMap((record) => actionsOf(record.rule).filter(({ action }) => action.added !== undefined)
    .map(({ at, action }) => ({ id: record.id, at, added: action.added as Added })))
}

function checkAdded(rule: unknown, at: string): string[] {
  const problems: string[] = []
  for (const { at: where, action } of actionsOf(rule)) {
    if (action.added === undefined) continue
    const added = action.added
    const here = `${at}: ${where}.added`
    if (!isObject(added)) {
      problems.push(`${here}: is { locator, coverage, gaps, note }`)
      continue
    }
    for (const key of Object.keys(added)) if (!LABEL_KEYS.includes(key)) problems.push(`${here}: unknown key "${key}"`)
    if (typeof added.locator !== 'string' || !added.locator.trim()) problems.push(`${here}: names the source rule the action comes from`)
    if (added.note !== undefined && (typeof added.note !== 'string' || added.note.length > MAX_NOTE)) problems.push(`${here}: a note has at most ${MAX_NOTE} characters`)
    problems.push(...checkRating(added as unknown as Rating, here))
  }
  return problems
}

export const MAX_NOTE = 200
const KEYS =['id', 'sourceId', 'license', 'attribution', 'category', 'locator', 'sha256', 'coverage', 'gaps', 'note',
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

export function checkRecord(record: RuleRecord, manifest: Manifest, rollTypes: RollTypes[], gameSets: GameSetFile[] = [],
  resources: string[] = [], shared: SharedFile[] = []): string[] {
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
    const outside = outsideOf(record.sourceId, rollTypes, gameSets, shared, resources)
    problems.push(...checkAdded(record.rule, at))
    problems.push(...checkRule(unlabeledRule(record.rule), outside).problems.map((p) => `${at}: ${p}`))
    const file = gameSets.find((g) => g.sourceId === record.sourceId)
    problems.push(...costsWithoutAction(record.rule, resources, file).map((p) => `${at}: ${p}`))
  }
  return problems
}

/**
 * A table cell that states a price: a number or formula in one of the game's resources, such as a spell's Ember. What
 * an item holds (`uses`, `charges`) is its stock, not a price, and a true/false cell says only that something exists.
 */
const STOCK = ['uses', 'charges']
const priced = (column: string, value: unknown, resources: string[]) =>
  (typeof value === 'number' ? value > 0 : typeof value === 'string') && !STOCK.includes(column) &&
  resources.map((r) => r.replace(/^game\./, '')).includes(column)

/**
 * A spell, talent, feature or item row with a price needs an action that pays it, in the same rule or in the game set
 * file (design round 2, section 2.2). Otherwise nothing ever charges the price.
 */
export function costsWithoutAction(rule: object, resources: string[], file?: GameSetFile): string[] {
  const { tables = {}, actions = {}, features = {} } = rule as {
    tables?: Record<string, { rows?: Record<string, Record<string, unknown> | unknown> }>
    actions?: object
    features?: Record<string, { actions?: object }>
  }
  const hasAction = Object.keys(actions).length > 0 || Object.values(features).some((f) => Object.keys(f?.actions ?? {}).length > 0)
  const granted = new Set(Object.values(file?.actions ?? {}).flatMap((a) =>
    typeof a.grantedBy === 'object' && a.grantedBy ? Object.values(a.grantedBy as Record<string, string>) : []).map(slug))
  const problems: string[] = []
  for (const [name, table] of Object.entries(tables)) {
    for (const [row, cells] of Object.entries(table?.rows ?? {})) {
      if (!cells || typeof cells !== 'object') continue
      const price = Object.entries(cells).find(([column, value]) => priced(column, value, resources))?.[0]
      if (price && !hasAction && !granted.has(slug(row))) {
        problems.push(`tables.${name}.${row}: costs ${price} but no action pays it`)
      }
    }
  }
  return problems
}

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-')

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

/** The Properties each game pays its actions with, from its game set file and every record. */
export function resourcesOf(records: RuleRecord[], gameSets: GameSetFile[]): Map<string, string[]> {
  const games = new Set([...records.map((r) => r.sourceId), ...gameSets.map((g) => g.sourceId)])
  return new Map([...games].map((game) => [game, [...new Set(paysIn(
    ...gameSets.filter((g) => g.sourceId === game).map(gameSetRule),
    ...records.filter((r) => r.sourceId === game).map((r) => r.rule)).map(bare))]]))
}

export function checkSet(files: LabelFile[], manifest: Manifest, rollTypes: RollTypes[], gameSets: GameSetFile[] = [],
  shared: SharedFile[] = []): string[] {
  const records = files.flatMap((file) => file.records)
  const resources = resourcesOf(records, gameSets)
  const problems = [
    ...rollTypes.flatMap((file) => checkRollTypes(file, manifest)),
    ...shared.flatMap((file) => checkShared(file, manifest)),
    ...shared.filter((file) => Object.keys(sharedRule(file)).length).flatMap((file) =>
      checkRule(sharedRule(file), outsideOf(file.sourceId, rollTypes, gameSets, shared, resources.get(file.sourceId)))
        .problems.map((p) => `shared ${file.sourceId}: ${p}`)),
    ...gameSets.flatMap((file) => checkGameSet(file, manifest, rollTypes, resources.get(file.sourceId), shared)),
    ...records.flatMap((record) => checkRecord(record, manifest, rollTypes, gameSets, resources.get(record.sourceId), shared)),
    ...gameProblems(files, rollTypes, gameSets, shared),
  ]
  const seen = new Set<string>()
  for (const { id } of records) {
    if (seen.has(id)) problems.push(`${id}: id used twice`)
    seen.add(id)
  }
  return problems
}

type Obj = Record<string, unknown>
const isObject = (value: unknown): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value)
/** A Property name as written to: `target.grit` and `game.momentum` are the Properties grit and momentum. */
const bare = (name: string) => storedName(name)
const strip = (entry: unknown, keys: string[]) =>
  (isObject(entry) ? Object.fromEntries(Object.entries(entry).filter(([key]) => !keys.includes(key))) : entry)

/**
 * A shared file's definitions as a GameSet version holds them: each entry without its label (`locator`, rating), an
 * effect as its list of steps, and, unless `readBy` is kept for the checks here, no `readBy`.
 */
export function sharedDefinition(file: SharedFile, keepReadBy = false): Obj {
  const unlabeled = (section: unknown) => Object.fromEntries(Object.entries(isObject(section) ? section : {})
    .map(([name, entry]) => [name, strip(entry, LABEL_KEYS)]))
  const declarations = (decls: unknown) => (keepReadBy || !isObject(decls) ? decls
    : Object.fromEntries(Object.entries(decls).map(([name, decl]) => [name, strip(decl, ['readBy'])])))
  const def: Obj = {}
  if (file.properties) def.properties = declarations(unlabeled(file.properties))
  if (file.groups) {
    def.groups = Object.fromEntries(Object.entries(unlabeled(file.groups)).map(([name, group]) =>
      [name, isObject(group) ? { ...group, properties: declarations(group.properties) } : group]))
  }
  if (file.formulas) def.formulas = Object.fromEntries(Object.entries(file.formulas).map(([name, entry]) => [name, entry?.value]))
  if (file.tables) {
    def.tables = Object.fromEntries(Object.entries(unlabeled(file.tables)).map(([name, table]) => {
      if (!isObject(table)) return [name, table]
      const out: Obj = { ...table }
      if (table.properties !== undefined) out.properties = declarations(table.properties)
      if (table.instance !== undefined) out.instance = declarations(table.instance)
      return [name, out]
    }))
  }
  if (file.effects) def.effects = Object.fromEntries(Object.entries(file.effects).map(([name, entry]) => [name, entry?.steps]))
  if (file.conditions) def.conditions = unlabeled(file.conditions)
  return def
}

/**
 * The Properties a shared file says a rule outside the sample reads, by stored name, with where `readBy` is: a game or
 * column Property is its own name, and an instance Property `<table>.<name>`, as a rule writes it through a local.
 */
export function readByOf(file: SharedFile | undefined): Map<string, string> {
  const found = new Map<string, string>()
  if (!file) return found
  const take = (decls: unknown, at: string, prefix = '') => {
    for (const [name, decl] of Object.entries(isObject(decls) ? decls : {})) {
      if (isObject(decl) && decl.readBy !== undefined) found.set(`${prefix}${name}`, `${at}.${name}`)
    }
  }
  take(file.properties, 'properties')
  // A step on `group:crew` writes a crew Property by its own name, as it writes a game Property.
  for (const [group, value] of Object.entries(file.groups ?? {})) take(value?.properties, `groups.${group}.properties`)
  for (const [table, value] of Object.entries(file.tables ?? {})) {
    take(value?.properties, `tables.${table}.properties`)
    take(value?.instance, `tables.${table}.instance`, `${table}.`)
  }
  return found
}

/** A shared file's rules (its formulas, effects and conditions) in the rule format, for checkRule. */
function sharedRule(file: SharedFile): Obj {
  const def = sharedDefinition(file)
  const rule: Obj = {}
  for (const key of ['formulas', 'effects', 'conditions'] as const) if (def[key] !== undefined) rule[key] = def[key]
  // Outcome tables carry their rows; the rest are data, so the rule check sees only that they exist.
  if (isObject(def.tables)) {
    rule.tables = Object.fromEntries(Object.entries(def.tables).map(([name, table]) =>
      [name, isObject(table) && table.properties === undefined ? table : { rows: {} }]))
  }
  return rule
}

/** Each kind of thing the game defines apart from a rule: its shared definitions, and its game set file. */
function definedFor(shared: SharedFile | undefined, file: GameSetFile | undefined): NonNullable<Outside['defined']> {
  const keys = (value: unknown) => Object.keys(isObject(value) ? value : {})
  return {
    tables: [...keys(shared?.tables), ...keys(file?.tables)],
    effects: [...keys(shared?.effects), ...keys(file?.effects)],
    conditions: [...keys(shared?.conditions), ...keys(file?.conditions)],
  }
}

/** Every trait a game's roll types carry. */
export function traitsOf(rollTypes: RollTypes | undefined): string[] {
  return [...new Set(Object.values(rollTypes?.checks ?? {}).flatMap(({ check }) =>
    (isObject(check) && Array.isArray(check.traits) ? check.traits.map(String) : [])))]
}

/** What a game knows apart from one rule, to check that rule against. */
function outsideOf(game: string, rollTypes: RollTypes[], gameSets: GameSetFile[], shared: SharedFile[], resources: string[] = []): Outside {
  const own = rollTypes.find((r) => r.sourceId === game)
  const file = gameSets.find((g) => g.sourceId === game)
  const sharedFile = shared.find((s) => s.sourceId === game)
  return {
    checks: Object.keys(own?.checks ?? {}),
    economy: economyOf(file),
    resources,
    groups: file || sharedFile ? [...groupsOf(file) ?? [], ...Object.keys(sharedFile?.groups ?? {})] : undefined,
    traits: traitsOf(own),
    // Known only once the game has its shared definitions; until then, any shape passes.
    ...(sharedFile ? { areas: areaShapes(sharedDefinition(sharedFile).tables), defined: definedFor(sharedFile, file) } : {}),
  }
}

export function checkShared(file: SharedFile, manifest: Manifest): string[] {
  const at = `shared ${file.sourceId}`
  const problems = stamp(manifest, file, at)
  const say = (where: string, message: string) => problems.push(`${at}: ${where}: ${message}`)
  const own = file.license === OWN_WORK
  for (const key of Object.keys(file)) {
    if (!['sourceId', 'license', 'attribution', 'none', 'data', ...SHARED_SECTIONS].includes(key)) problems.push(`${at}: unknown field "${key}"`)
  }
  for (const section of SHARED_SECTIONS) {
    const entries = file[section]
    if (entries === undefined) continue
    if (!isObject(entries)) {
      say(section, 'must be an object')
      continue
    }
    for (const [name, entry] of Object.entries(entries)) {
      const here = `${section}.${name}`
      if (!isObject(entry)) {
        say(here, 'must be an object')
        continue
      }
      problems.push(...checkRating(entry as unknown as Rating, `${at}: ${here}`))
      if (typeof entry.locator !== 'string' || !entry.locator.trim()) say(here, 'needs the locator of the rule it comes from')
      if (entry.note !== undefined && (typeof entry.note !== 'string' || entry.note.length > MAX_NOTE)) say(here, `a note has at most ${MAX_NOTE} characters`)
      if (section === 'effects') {
        for (const key of Object.keys(entry)) if (![...LABEL_KEYS, 'steps'].includes(key)) say(here, `unknown key "${key}"`)
      }
      if (section === 'formulas') {
        for (const key of Object.keys(entry)) if (![...LABEL_KEYS, 'value'].includes(key)) say(here, `unknown key "${key}"`)
        if (typeof entry.value !== 'string') say(here, 'a formula needs its value')
      }
    }
  }
  for (const [kind, why] of Object.entries(isObject(file.none) ? file.none : {})) {
    if (!SHARED_KINDS.includes(kind as never)) say(`none.${kind}`, `is one of ${SHARED_KINDS.join(', ')}`)
    if (typeof why !== 'string' || !why.trim()) say(`none.${kind}`, 'says why the game has none')
    if (Object.hasOwn(file.tables ?? {}, kind)) say(`none.${kind}`, 'the game says it has none, but defines the table')
  }
  if (file.none !== undefined && !isObject(file.none)) say('none', 'must be an object')
  if (own) {
    for (const where of readByOf(file).values()) say(where, `readBy is for labeled third-party games: our own games need a real rule that reads it`)
  } else if (file.data !== undefined) say('data', 'only our own games point at /data')
  checkDeclarations(sharedDefinition(file, true), say, { readBy: true })
  return problems
}

/**
 * Everything one labeled game defines, merged as a GameSet would hold it, and the facts of each of its rules: its game set
 * file, its shared definitions and its records.
 */
function gameView(game: string, records: RuleRecord[], rollTypes: RollTypes[], gameSets: GameSetFile[], shared: SharedFile[]) {
  const outside = outsideOf(game, rollTypes, gameSets, shared)
  const file = gameSets.find((g) => g.sourceId === game)
  const sharedFile = shared.find((s) => s.sourceId === game)
  const rules: { at: string; rule: Obj }[] = [
    ...(sharedFile ? [{ at: `shared ${game}`, rule: sharedRule(sharedFile) }] : []),
    ...(file ? [{ at: `game set ${game}`, rule: gameSetRule(file) }] : []),
    ...records.filter((r) => r.sourceId === game && r.rule).map((r) => ({ at: r.id, rule: unlabeledRule(r.rule) as Obj })),
  ]
  const owners: Owner[] = rules.map(({ at, rule }) => ({ at, facts: checkRule(rule, outside).facts }))
  const merged = (key: string) => Object.assign({}, ...rules.map(({ rule }) => (isObject(rule[key]) ? rule[key] : {})))
  const sharedDef = sharedFile ? sharedDefinition(sharedFile, true) : {}
  // Keyed apart from the rules' own checks, so a rule that defines a check of the same name hides neither one's reads.
  const checks = Object.fromEntries(Object.entries(rollTypes.find((r) => r.sourceId === game)?.checks ?? {}).map(([name, entry]) => [`roll-type ${name}`, entry.check]))
  const definition = {
    properties: sharedDef.properties ?? {},
    // Shared tables carry their declarations; a rule's own tables only say that they exist.
    tables: { ...merged('tables'), ...(isObject(sharedDef.tables) ? sharedDef.tables : {}) },
    formulas: merged('formulas'),
    diceChecks: { ...checks, ...merged('diceChecks') },
    groups: { ...file?.groups, ...(isObject(sharedDef.groups) ? sharedDef.groups : {}) },
  } as unknown as GameSetDefinition
  return { owners, definition, readBy: readByOf(sharedFile) }
}

/** An action economy's movement budget: moving spends it, so the economy reads it. */
export function movementOf(economy: unknown): string[] {
  const movement = isObject(economy) && isObject(economy.movement) ? economy.movement : undefined
  // A pool of dice is read by the economy too: it is what a turn spends (VTTER-133).
  const pool = isObject(economy) && isObject(economy.pool) ? economy.pool : undefined
  return [movement?.property, pool?.property].filter((p): p is string => typeof p === 'string')
}

const gamesOf = (records: RuleRecord[], gameSets: GameSetFile[], shared: SharedFile[]) =>
  [...new Set([...records.map((r) => r.sourceId), ...gameSets.map((g) => g.sourceId), ...shared.map((s) => s.sourceId)])].sort()

/**
 * Problems across a whole game, because one rule may start an effect or read a Property that another defines: a name
 * nothing resolves (design round 2, section 3.1), an effect that nothing starts, and a Property that is written and that
 * no rule reads, unless the shared file names the rule outside the sample that does (`readBy`). A `readBy` that a rule in
 * the sample now covers is stale, so the excuses stay true.
 */
export function gameProblems(files: LabelFile[], rollTypes: RollTypes[], gameSets: GameSetFile[] = [], shared: SharedFile[] = []): string[] {
  const records = files.flatMap((file) => file.records)
  const problems: string[] = []
  for (const game of gamesOf(records, gameSets, shared)) {
    const { owners, definition, readBy } = gameView(game, records, rollTypes, gameSets, shared)
    const definitionNames = [...storedReads(definitionReads(definition)), ...movementOf(gameSets.find((g) => g.sourceId === game)?.actionEconomy)]
    problems.push(...unusedProblems(owners, definitionNames, new Set(readBy.keys())))
    const read = readSet(owners, definitionNames)
    const written = new Set(owners.flatMap(({ facts }) => facts.writes.map((name) => storedName(name, facts.instances))))
    for (const [name, where] of readBy) {
      if (read.has(name)) problems.push(`shared ${game}: ${where}: readBy is stale: a rule in the sample reads "${name}" now, so remove it`)
      else if (!written.has(name)) problems.push(`shared ${game}: ${where}: readBy excuses a Property no rule writes, so remove it`)
    }
    for (const name of unresolved(owners, definition)) problems.push(`${game}: "${name}" is read, but no formula, table, Property or local value defines it`)
  }
  return problems
}

function unresolved(owners: Owner[], definition: GameSetDefinition): string[] {
  return unresolvedNames(definition, {
    reads: owners.flatMap(({ facts }) => facts.reads),
    locals: owners.flatMap(({ facts }) => facts.locals),
    carried: owners.flatMap(({ facts }) => facts.carried),
    instances: Object.assign({}, ...owners.map(({ facts }) => facts.instances)),
    rows: Object.assign({}, ...owners.map(({ facts }) => facts.rows)),
  })
}

/** The names each labeled game reads that nothing it defines resolves, by the same rules as a GameSet (src/gameset/resolve.ts). */
export function unresolvedByGame(files: LabelFile[], rollTypes: RollTypes[], gameSets: GameSetFile[] = [],
  shared: SharedFile[] = []): Map<string, string[]> {
  const records = files.flatMap((file) => file.records)
  return new Map(gamesOf(records, gameSets, shared).map((game) => {
    const { owners, definition } = gameView(game, records, rollTypes, gameSets, shared)
    return [game, unresolved(owners, definition)]
  }))
}

/** Warnings only: a d20 roll type or DiceCheck that adds nothing. */
export function rollWarnings(files: LabelFile[], rollTypes: RollTypes[]): string[] {
  const warnings: string[] = []
  for (const file of rollTypes) {
    for (const [name, { check }] of Object.entries(file.checks ?? {})) {
      const warning = rollWarning(check)
      if (warning) warnings.push(`roll types of ${file.sourceId}.${name}: ${warning}`)
    }
  }
  for (const record of files.flatMap((f) => f.records)) {
    const checks = isObject(record.rule) && isObject((record.rule as Obj).diceChecks) ? (record.rule as Obj).diceChecks as Obj : {}
    for (const [name, check] of Object.entries(checks)) {
      const warning = rollWarning(check)
      if (warning) warnings.push(`${record.id}: diceChecks.${name}: ${warning}`)
    }
  }
  return warnings
}

/**
 * Our own games' shared definitions copy their numbers from /data, so they can't drift from it. Every number in the
 * definitions but 0, and every text with a digit in it that isn't a formula of 0s and 1s (dice such as "d8", a formula
 * such as "8 + level"), needs a pointer in `data` (`"tables.x.rows.y.z": "core.json#momentum.cap"`) to a /data value it
 * equals. A pointer whose path holds no such value is stale. `read` gives a /data file's parsed JSON.
 */
export function dataProblems(file: SharedFile, read: (name: string) => unknown): string[] {
  if (file.license !== OWN_WORK) return []
  const at = `shared ${file.sourceId}`
  const problems: string[] = []
  const pointers = isObject(file.data) ? file.data : {}
  const found = new Map<string, unknown>()
  const walk = (value: unknown, path: string[]) => {
    if (Array.isArray(value)) value.forEach((item, index) => walk(item, [...path, String(index)]))
    else if (isObject(value)) {
      for (const [key, inner] of Object.entries(value)) if (!LABEL_KEYS.includes(key)) walk(inner, [...path, key])
    } else if (typeof value === 'number') {
      // Zero is a floor or a starting point (`"min": 0`), not a number the rules set.
      if (value !== 0) found.set(path.join('.'), value)
    }
    else if (typeof value === 'string' && /\d/.test(value)) {
      let plain = false
      try {
        plain = numbersIn(parseFormula(value)).every((n) => n === 0 || n === 1)
      } catch (error) {
        if (!(error instanceof FormulaError)) throw error
      }
      if (!plain) found.set(path.join('.'), value)
    }
  }
  for (const section of SHARED_SECTIONS) if (file[section] !== undefined) walk(file[section], [section])
  for (const [path, value] of found) {
    const pointer = pointers[path]
    if (pointer === undefined) {
      problems.push(`${at}: ${path} is ${JSON.stringify(value)}: point it at the /data value it copies in "data"`)
      continue
    }
    const [name, inner = ''] = pointer.split('#')
    let target: unknown
    try {
      target = inner.split('.').filter(Boolean).reduce<unknown>((node, key) => (isObject(node) || Array.isArray(node)
        ? (node as Record<string, unknown>)[key] : undefined), read(name!))
    } catch {
      target = undefined
    }
    if (target === undefined) problems.push(`${at}: data.${path}: no value at ${pointer}`)
    else if (JSON.stringify(target) !== JSON.stringify(value)) {
      problems.push(`${at}: ${path} is ${JSON.stringify(value)}, but ${pointer} is ${JSON.stringify(target)}: they must agree`)
    }
  }
  for (const path of Object.keys(pointers)) if (!found.has(path)) problems.push(`${at}: data.${path} points at nothing in this file, so remove it`)
  return problems
}

/** How many of each kind a game's shared file defines, and how many `readBy` excuses it holds, for the report. */
export function sharedCounts(file: SharedFile): { kinds: Record<string, number>; readBy: number; none: string[] } {
  const kinds: Record<string, number> = {}
  for (const section of SHARED_SECTIONS) {
    const count = Object.keys(file[section] ?? {}).length
    if (count) kinds[section] = count
  }
  return { kinds, readBy: readByOf(file).size, none: Object.keys(file.none ?? {}) }
}

/**
 * The escapes the shared definitions and the relabel needed (VTTER-132), as a Markdown section for the report: each
 * `readBy`, with the Property, where it is declared and the rule outside the sample that reads it, and each action added
 * to start an effect, with its record and source rule. VTTER-147 drives the `readBy` list down.
 */
export function escapesReport(shared: SharedFile[], records: RuleRecord[]): string {
  const lines = ['## Escapes', '']
  const readBy = shared.flatMap((file) => [...readByOf(file)].map(([name, where]) => {
    const decl = where.split('.').reduce<unknown>((node, key) => (isObject(node) ? node[key] : undefined), file)
    return `| ${file.sourceId} | \`${name}\` | ${where} | ${isObject(decl) ? String(decl.readBy) : ''} |`
  }))
  lines.push(`${readBy.length} Properties are read only by rules outside the sample (\`readBy\`):`, '',
    '| Game | Property | Declared at | Read by |', '|---|---|---|---|', ...readBy, '')
  const added = addedActions(records)
  lines.push(`${added.length} actions were added to start an effect:`, '', '| Record | Action | Source rule | Rating |', '|---|---|---|---|',
    ...added.map(({ id, at, added: a }) => `| ${id} | ${at} | ${a.locator} | ${a.coverage}${a.gaps.length ? ` (${a.gaps.join(', ')})` : ''} |`), '')
  lines.push(`${readBy.length + added.length} escapes in all.`)
  return lines.join('\n')
}

/**
 * Every action a game has: its game set file's, and those its records grant, since an action lives in the record of the
 * rule that grants it. The game set file wins a name both use, as it holds the basic actions.
 */
export function gameActions(file: GameSetFile, records: RuleRecord[]): GameSetFile['actions'] {
  const actions = { ...file.actions }
  for (const record of records.filter((r) => r.sourceId === file.sourceId)) {
    const rule = (record.rule ?? {}) as { actions?: GameSetFile['actions']; features?: Record<string, { actions?: GameSetFile['actions'] }> }
    for (const granted of [rule.actions, ...Object.values(rule.features ?? {}).map((f) => f.actions)]) {
      for (const [name, action] of Object.entries(granted ?? {})) actions[name] ??= action
    }
  }
  return actions
}
