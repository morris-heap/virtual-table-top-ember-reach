/**
 * Checks a rule against docs/object-model/rule-format.md. It reads the rule as data and returns a list of problems.
 * It doesn't run rules, and it can't know whether a Property exists: that needs a whole GameSet, which
 * src/gameset/schema.ts checks.
 */
import { FormulaError, lookedUp, namesIn, parseFormula } from './formula.ts'

export const ACTIONS = ['set', 'add', 'roll', 'pick', 'apply', 'remove', 'move', 'ask', 'note'] as const
export const FREQUENCIES = ['each', 'once', 'once-per-entity', 'once-per-round'] as const
/** The triggers the app supplies (data/map.json). A rule names any other event it listens for in `events`. */
export const APP_EVENTS = ['enter', 'leave', 'start-of-turn', 'touch'] as const
/**
 * Events the turn order fires besides `start-of-turn`: `end-of-turn` for the Entity whose turn it was, and
 * `start-of-round` and `end-of-round` for every Entity in play (VTTER-133).
 */
export const TURN_EVENTS = ['end-of-turn', 'start-of-round', 'end-of-round'] as const
export const ROLL_TYPES = ['add-and-beat', 'result-bands', 'dice-pool', 'roll-under', 'custom', 'manual'] as const
export const MODIFIER_OPS = ['add', 'set', 'at-least', 'at-most', 'extra-dice', 'keep', 'die-floor'] as const
export const TIME_UNITS = ['round', 'minute', 'hour', 'day'] as const
/** When an action can be taken. Left out, it is taken on your own turn. */
export const TIMINGS = ['own-turn', 'off-turn', 'any-time', 'downtime', 'exploration'] as const
/** What a use limit counts per. Any other value must be an event the rule lists. */
export const LIMIT_PER = ['turn', 'round', 'battle', 'scene', 'session', 'rest', 'day'] as const
/** Turn orders the app has built, or will. */
export const TURN_ORDERS = ['side-phases', 'initiative', 'free'] as const
/** Events an action economy refreshes on, beyond the ones a rule lists. */
export const REFRESHES = ['start-of-turn', 'start-of-round', 'end-of-turn', 'end-of-round'] as const
/** An `until` that isn't an event: the end of the holder's next turn, never of the one they are taking (VTTER-359). */
export const NEXT_TURN = 'end-of-next-turn'
/** What an action does with no effect of its own: move or attack the app's way, or show its text for a person to resolve. */
export const BUILT_INS = ['move', 'attack', 'manual'] as const

const RULE_KEYS = ['uses', 'events', 'tables', 'formulas', 'diceChecks', 'effects', 'handlers', 'modifiers', 'conditions',
  'actionEconomy', 'actions', 'features']
const ACTION_KEYS = ['cost', 'effect', 'steps', 'builtIn', 'traits', 'timing', 'trigger', 'when', 'limit', 'grantedBy', 'time',
  'area', 'instance', 'each', 'points', 'many', 'self']
/** The longest text a `note` step shows. */
const MAX_NOTE_TEXT = 500
/** A value shown in a `note`'s text: `{dealt} damage` (VTTER-89). */
export const NOTE_HOLE = /\{([^{}]+)\}/g
/** How a check meets its target: the actor rolls against a defense, or each target rolls against a DC. */
export const RESOLUTIONS = ['attack-roll', 'save'] as const
/** Traits that say how the check resolves, so a check with one of them names its `resolution`. */
const RESOLVED_TRAITS = ['attack', 'save']
/** A feature: what a creature keeps until something removes it, granted with `apply` and `feature`. */
const FEATURE_KEYS = ['actions', 'modifiers', 'handlers']
const COMMON = ['do', 'target', 'when']
const STEP_KEYS: Record<(typeof ACTIONS)[number], string[]> = {
  set: ['property', 'as', 'value'],
  add: ['property', 'value', 'row'],
  roll: ['as', 'dice', 'check', 'add', 'by', 'area', 'into', 'explode', 'times', 'look'],
  pick: ['from', 'bands', 'table'],
  apply: ['effect', 'condition', 'feature', 'until', 'amount', 'with', 'for', 'area'],
  remove: ['condition', 'feature', 'property', 'row'],
  move: ['distance', 'within', 'jumps', 'toward', 'away'],
  ask: ['who', 'as', 'options', 'offer', 'from', 'count', 'filter', 'min', 'max'],
  note: ['text', 'degree', 'margin', 'against', 'sum'],
}
/** What one part of a note's `sum` does: the dice of a roll, a number added, or all so far multiplied or divided. */
const SUM_PARTS = ['roll', 'add', 'times', 'divide']
const CHECK_KEYS = ['type', 'dice', 'faces', 'add', 'against', 'bands', 'again', 'keep', 'count', 'zero', 'traits', 'resolution']
/** The app's own events: `changed:x` when a Property or condition x changes, `rolled:x` before a roll of x is used. */
const APP_EVENT = /^(changed|rolled):(.+)$/

const NAME = /^[A-Za-z_][\w-]*(\.[\w-]+)*$/
// "1d20", "d6", or a count that is a name: "rods d6".
export const DICE = /^(?:(?:\d+|[A-Za-z_][\w.-]* )?d(?:\d+|F|\{[A-Za-z_][\w.-]*\}))$/
// A modifier may take dice away: "-1d4".
const SIGNED_DICE = /^-?(?:(?:\d+|[A-Za-z_][\w.-]* )?d(?:\d+|F))$/
// `condition`: the condition whose handler started the effect, for the values it carries. `group:<type>`: the group of
// that type `self` belongs to, such as a crew (docs/object-model/README.md#groups).
// `@name`: the Entity whose id a name holds.
const TARGET = /^(self|target|actor|side|all|game|condition|@[A-Za-z_][\w.-]*|group:[A-Za-z_][\w-]*|within (\d+|[A-Za-z_][\w.-]*))$/
const GROUP_TARGET = /^group:(.+)$/

type Obj = Record<string, unknown>
const isObject = (value: unknown): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value)
const isName = (value: unknown): value is string => typeof value === 'string' && NAME.test(value)
/** A value that takes away: a negative number, or a formula that starts with a minus sign. */
const isNegative = (value: unknown) => (typeof value === 'number' && value < 0) || (typeof value === 'string' && value.trim().startsWith('-'))

/** The slots of a game's action economy that a cost can name, and which of them are spent off your turn. */
export interface Economy {
  slots: string[]
  offTurn: string[]
}

export interface Outside {
  /** Roll types the game defines apart from its rules. */
  checks?: string[]
  /** The game's action economy. `null`: the game says it has none. Left out: not known here. */
  economy?: Economy | null
  /** Properties some action of the game pays with, such as Ember. Only an action's `cost` may spend them. */
  resources?: string[]
  /** The turn orders an action economy may name. Left out: TURN_ORDERS. A GameSet adds its own (src/gameset/schema.ts). */
  turnOrders?: readonly string[]
  /** The group types the game declares, such as `crew`. Left out: not known here, so any `group:<type>` passes. */
  groups?: string[]
  /** Every trait the game's DiceChecks carry, for `trait:<name>`. Left out: not known here, so any trait passes. */
  traits?: string[]
  /** The game's area shapes and the parameters each takes (its `areas` table). Left out: not known here. */
  areas?: Record<string, string[]>
  /** What the game defines once, apart from this rule (its shared definitions), so the rule needn't list it in uses. */
  defined?: { tables?: string[]; effects?: string[]; conditions?: string[]; features?: string[] }
}

export interface Checked {
  problems: string[]
  /** Event loops: a handler on `changed:x` whose effect changes x. Allowed, but listed for review. */
  loops: string[]
  /** What the rule says, for the checks across a whole game in records.ts. */
  facts: Facts
}

/** Names a rule defines, starts, writes and reads. One rule may start an effect or read a Property that another defines. */
export interface Facts {
  effects: string[]
  started: string[]
  writes: string[]
  reads: string[]
  /** Properties some action of this rule pays with. */
  pays: string[]
  /** Local values the rule binds with `as`, such as a roll it names. */
  locals: string[]
  /** The values a condition is handed with `with`, which its handlers read as `condition.<name>`. */
  carried: string[]
  /**
   * Locals that hold one live instance of a table's row, by local: bound by `ask … from: <table>`, or by an action's
   * `instance`. `clock.ticks` then names the Property `ticks` of the clocks table's instances.
   */
  instances: Record<string, string>
  /**
   * Locals that hold one row of a `table` Property the Entity has, by local: bound by an action's `each`, which offers
   * the action once for each row. `weapon.charge` then names the column `charge` of that Property's table.
   */
  rows: Record<string, string>
}

/** A Property name that spends an action slot by hand: `actions`, `bonusActions` or `reactions` for the slots. */
export function slotProperty(property: string, economy: Economy | null | undefined): string | undefined {
  const plain = (name: string) => name.toLowerCase().replace(/[-_]/g, '').replace(/s$/, '')
  return economy?.slots.find((slot) => plain(slot) === plain(property))
}

export function checkRule(rule: unknown, outside: Outside = {}): Checked {
  const problems: string[] = []
  const say = (at: string, message: string) => problems.push(`${at}: ${message}`)
  const facts: Facts = { effects: [], started: [], writes: [], reads: [], pays: [], locals: [], carried: [], instances: {}, rows: {} }
  if (!isObject(rule)) return { problems: ['rule: must be an object'], loops: [], facts }

  const unknown = (at: string, value: Obj, allowed: string[]) => {
    for (const key of Object.keys(value)) if (!allowed.includes(key)) say(at, `unknown key "${key}"`)
  }
  unknown('rule', rule, RULE_KEYS)

  const section = (key: string): Obj => {
    const value = rule[key]
    if (value === undefined) return {}
    if (isObject(value)) return value
    say(key, 'must be an object')
    return {}
  }
  const names = (key: string): string[] => {
    const value = rule[key] ?? []
    if (Array.isArray(value) && value.every(isName)) return value
    say(key, 'must be a list of names')
    return []
  }

  /** Effects, tables, DiceChecks and conditions the rule relies on but another rule of the game defines. */
  const uses = names('uses')
  const events = [...APP_EVENTS, ...TURN_EVENTS, ...names('events')]
  const tables = section('tables')
  const effects = section('effects')
  let economy = outside.economy
  if (rule.actionEconomy !== undefined) {
    const declared = checkEconomy(rule.actionEconomy, 'actionEconomy', events, outside.turnOrders)
    problems.push(...declared.problems)
    economy = declared.economy
  }
  const checks = section('diceChecks')
  const defined = outside.defined ?? {}
  const known = (own: Obj, name: string, kind?: keyof NonNullable<Outside['defined']>) =>
    Object.hasOwn(own, name) || uses.includes(name) || (kind !== undefined && !!defined[kind]?.includes(name))
  const conditionsDefined = section('conditions')
  const condition = (at: string, name: unknown) => {
    if (!isName(name)) return say(at, 'condition must be a name')
    if (!known(conditionsDefined, name, 'conditions')) say(at, `no condition "${name}": define it or list it in uses`)
  }
  const features = section('features')
  const feature = (at: string, name: unknown) => {
    if (!isName(name)) return say(at, 'feature must be a name')
    if (!known(features, name, 'features')) say(at, `no feature "${name}": define it or list it in uses`)
  }
  /** A trait some DiceCheck of the game carries: the rule's own checks', and the roll types'. */
  const traitsKnown = outside.traits === undefined ? undefined : new Set([...outside.traits,
    ...Object.values(checks).flatMap((c) => (isObject(c) && Array.isArray(c.traits) ? c.traits.map(String) : []))])
  const trait = (at: string, name: string) => {
    if (traitsKnown && !traitsKnown.has(name)) say(at, `no DiceCheck of the game has the trait "${name}"`)
  }
  /** `{ shape, from, ...parameters }`: one row of the game's areas table, given exactly that shape's parameters. */
  const area = (at: string, value: unknown) => {
    if (!isObject(value) || !isName(value.shape)) return say(at, 'area is { shape, from, and the shape\'s parameters }')
    if (value.from !== undefined && !(typeof value.from === 'string' && TARGET.test(value.from))) {
      say(at, 'area.from is self, target or "within N"')
    }
    const given = Object.keys(value).filter((key) => key !== 'shape' && key !== 'from')
    for (const key of given) formula(`${at}.${key}`, value[key])
    const shapes = outside.areas
    if (shapes === undefined) return
    if (!Object.keys(shapes).length) return say(at, 'the game has no areas table, so it has no shapes')
    const parameters = shapes[value.shape]
    if (!parameters) return say(at, `no area shape "${value.shape}"`)
    for (const p of parameters) if (!given.includes(p)) say(at, `a ${value.shape} needs "${p}"`)
    for (const g of given) if (!parameters.includes(g)) say(at, `a ${value.shape} has no "${g}"`)
  }
  /** An event: one the rule lists, an app trigger, `changed:x`, or `rolled:x` for a DiceCheck the game has. */
  const isEvent = (name: unknown): boolean => {
    if (typeof name !== 'string') return false
    const app = APP_EVENT.exec(name)
    if (!app) return isName(name) && events.includes(name)
    // `rolled:trait:attack` fires before any roll of a check with that trait is used.
    const byTrait = app[1] === 'rolled' ? /^trait:([A-Za-z_][\w-]*)$/.exec(app[2]!) : null
    if (byTrait) return !traitsKnown || traitsKnown.has(byTrait[1]!)
    if (!isName(app[2])) return false
    return app[1] === 'changed' || known(checks, app[2]) || !!outside.checks?.includes(app[2])
  }

  /** Who reads each name, by owner: an effect, a handler, or "rule" for formulas, modifiers and DiceChecks. */
  const readers = new Map<string, Set<string>>()
  let owner = 'rule'
  let reads: string[] = []
  const formula = (at: string, value: unknown) => {
    if (typeof value === 'number' || typeof value === 'boolean') return
    if (typeof value !== 'string') return say(at, 'must be a formula, a number or true/false')
    try {
      const parsed = parseFormula(value)
      for (const table of lookedUp(parsed)) {
        if (!known(tables, table, 'tables')) say(at, `no table "${table}": define it or list it in uses`)
      }
      const found = namesIn(parsed)
      for (const name of found.conditions) condition(at, name)
      for (const name of found.names) {
        reads.push(name)
        ;(readers.get(name) ?? readers.set(name, new Set()).get(name)!).add(owner)
      }
    } catch (error) {
      if (!(error instanceof FormulaError)) throw error
      say(at, error.message)
    }
  }
  const row = (at: string, value: unknown) => {
    if (!isObject(value)) return say(at, 'must be an object of column values')
    for (const [column, cell] of Object.entries(value)) formula(`${at}.${column}`, cell)
  }
  /** A span of time: { count, unit }. */
  const span = (at: string, value: unknown) => {
    if (!isObject(value) || !TIME_UNITS.includes(value.unit as never)) return say(at, 'needs a count and a unit')
    unknown(at, value, ['count', 'unit'])
    formula(`${at}.count`, value.count)
  }
  const modifiers = (at: string, value: unknown) => {
    if (!Array.isArray(value) || value.length === 0) return say(at, 'must be a list of modifiers')
    value.forEach((modifier, index) => {
      const here = `${at}[${index}]`
      if (!isObject(modifier)) return say(here, 'must be an object')
      unknown(here, modifier, ['on', 'op', 'value', 'when', 'once'])
      const on = typeof modifier.on === 'string' ? modifier.on.replace(/^(roll|slot|trait):/, '') : ''
      if (!isName(on)) {
        say(here, '"on" must name a Property, a roll as "roll:name", every roll with a trait as "trait:name" or an action slot as "slot:name"')
      } else if (String(modifier.on).startsWith('trait:')) trait(here, on)
      else if (String(modifier.on).startsWith('slot:') && !economy?.slots.includes(on)) {
        say(here, economy === null ? 'the game has no action economy' : `no slot "${on}" in the action economy`)
      } else if (!String(modifier.on).includes(':') && slotProperty(on, economy)) {
        say(here, `"${on}" is the "${slotProperty(on, economy)}" slot: write "slot:${slotProperty(on, economy)}"`)
      }
      const op = MODIFIER_OPS.find((o) => o === modifier.op)
      if (!op) say(here, `unknown op "${String(modifier.op)}"`)
      if (op === 'keep') {
        if (modifier.value !== 'highest' && modifier.value !== 'lowest') say(here, '"keep" is highest or lowest')
      } else if (!(op === 'extra-dice' || op === 'add') || !(typeof modifier.value === 'string' && SIGNED_DICE.test(modifier.value))) {
        formula(`${here}.value`, modifier.value)
      }
      if (modifier.when !== undefined) formula(`${here}.when`, modifier.when)
      if (modifier.once !== undefined && typeof modifier.once !== 'boolean') say(here, '"once" must be true or false')
    })
  }
  /** What a condition keeps rules from changing: { property, against, note }. */
  const bars = (at: string, value: unknown) => {
    if (!Array.isArray(value) || value.length === 0) return say(at, 'must be a list of bars')
    value.forEach((bar, index) => {
      const here = `${at}[${index}]`
      if (!isObject(bar)) return say(here, 'must be an object')
      unknown(here, bar, ['property', 'against', 'note'])
      if (!isName(bar.property)) say(here, '"property" must name a Property')
      else formula(`${here}.property`, bar.property)
      if (bar.against !== 'less' && bar.against !== 'more') say(here, '"against" is less or more')
      if (bar.note === undefined) return
      if (typeof bar.note !== 'string') return say(here, '"note" must be text')
      for (const [, hole] of bar.note.matchAll(NOTE_HOLE)) formula(`${here}.note`, hole)
    })
  }
  const effectName = (at: string, value: unknown) => {
    if (!isName(value)) return say(at, 'must name an effect')
    if (!known(effects, value, 'effects')) say(at, `no effect "${value}": define it or list it in uses`)
  }
  const bands = (at: string, value: unknown, outcome: (at: string, value: unknown) => void) => {
    if (!Array.isArray(value) || value.length === 0) return say(at, 'must be a list of bands')
    let last = -Infinity
    value.forEach((band, index) => {
      if (!Array.isArray(band) || band.length !== 2) return say(`${at}[${index}]`, 'must be [upTo, outcome]')
      const [upTo, result] = band as [unknown, unknown]
      if (upTo === null) {
        if (index !== value.length - 1) say(`${at}[${index}]`, 'only the last band may be open (null)')
      } else if (typeof upTo !== 'number' || upTo <= last) say(`${at}[${index}]`, 'upper limits must be rising numbers')
      else last = upTo
      outcome(`${at}[${index}]`, result)
    })
  }

  for (const [name, table] of Object.entries(tables)) {
    if (!isObject(table) || !isObject(table.rows)) say(`tables.${name}`, 'must have rows')
  }
  for (const [name, value] of Object.entries(section('formulas'))) formula(`formulas.${name}`, value)
  for (const [name, check] of Object.entries(checks)) problems.push(...checkRoll(check, `diceChecks.${name}`))

  /**
   * The effects each effect applies or picks, for the cycle check; the Properties and conditions it changes; and the
   * Properties each one sets, for the check on temporary values.
   */
  const calls = new Map<string, string[]>()
  const changes = new Map<string, string[]>()
  const writers = new Map<string, Set<string>>()
  /** Properties whose old value matters: an owner reads one before writing it, or adds to it. */
  const kept = new Set<string>()
  const seenIn = new Map<string, Set<string>>()
  const locals = new Set<string>()
  /** Effects started from outside any effect: by an action, a handler that names one, or an overdraw. */
  const startedHere: string[] = []

  /**
   * `rolled`: the list was started by a `rolled:x` event, so `roll` names that roll: `add` to it changes its total and
   * `set` replaces it, as when a rule adds a die to a failed Test or rolls it again.
   */
  const steps = (at: string, value: unknown, listOwner: string, rolled = false) => {
    if (!Array.isArray(value) || value.length === 0) return say(at, 'must be a list of steps')
    const called = calls.get(listOwner) ?? calls.set(listOwner, []).get(listOwner)!
    const changed = changes.get(listOwner) ?? changes.set(listOwner, []).get(listOwner)!
    // Local values: the names `as` binds. They hold only for the rest of this list.
    const bound = new Set<string>()
    const later = new Set(value.flatMap((s) => (isObject(s) && typeof s.as === 'string' ? [s.as] : [])))
    owner = listOwner
    value.forEach((step, index) => {
      const here = `${at}[${index}]`
      if (!isObject(step)) return say(here, 'must be an object')
      reads = []
      let wrote: { name: string; add: boolean } | undefined
      const action = ACTIONS.find((a) => a === step.do)
      if (!action) return say(here, `unknown action "${String(step.do)}"`)
      unknown(here, step, [...COMMON, ...STEP_KEYS[action]])
      if (step.target !== undefined && !(typeof step.target === 'string' && TARGET.test(step.target))) {
        say(here, 'target must be self, target, side, all, game, condition, "group:<type>" or "within N"')
      } else if (typeof step.target === 'string' && outside.groups) {
        const group = GROUP_TARGET.exec(step.target)?.[1]
        if (group !== undefined && !outside.groups.includes(group)) say(here, `no group type "${group}": the game declares it in groups`)
      }
      if (step.when !== undefined) formula(`${here}.when`, step.when)
      if (typeof step.target === 'string' && step.target.startsWith('@')) formula(`${here}.target`, step.target.slice(1))

      const oneOf = (...keys: string[]) => {
        if (keys.filter((key) => step[key] !== undefined).length !== 1) say(here, `needs exactly one of ${keys.join(', ')}`)
      }
      const property = () => {
        if (!isName(step.property)) return say(here, 'needs a property')
        if (step.property === 'roll' || step.property.startsWith('roll.')) {
          if (!rolled) say(here, 'only a handler or action started by "rolled:x" can change the roll')
          else if (step.property !== 'roll' || (action !== 'add' && action !== 'set')) say(here, 'change the roll with add or set on "roll"')
          return
        }
        changed.push(step.property)
        if (action === 'set' || action === 'add') {
          ;(writers.get(step.property) ?? writers.set(step.property, new Set()).get(step.property)!).add(listOwner)
          wrote = { name: step.property, add: action === 'add' }
        }
      }
      switch (action) {
        case 'set':
          oneOf('property', 'as')
          if (step.property !== undefined) property()
          if (step.as !== undefined && !isName(step.as)) say(here, '"as" must be a name')
          if (!(Array.isArray(step.value) && step.value.length === 0)) formula(`${here}.value`, step.value)
          break
        case 'add':
          property()
          oneOf('value', 'row')
          if (step.value !== undefined) formula(`${here}.value`, step.value)
          if (step.row !== undefined) row(`${here}.row`, step.row)
          break
        case 'roll':
          oneOf('dice', 'check')
          // Dice, or a `dice` Property that holds them, such as a weapon's `weapon.damageDie` (design round 2, section 3.4).
          if (step.dice !== undefined && !(typeof step.dice === 'string' && DICE.test(step.dice))) {
            if (isName(step.dice)) formula(`${here}.dice`, step.dice)
            else say(here, 'dice must look like "2d6", or name a dice Property such as "weapon.damageDie"')
          }
          if (step.check !== undefined) {
            const name = String(step.check)
            if (!known(checks, name) && !outside.checks?.includes(name)) say(here, `no DiceCheck "${name}"`)
          }
          if (step.add !== undefined) formula(`${here}.add`, step.add)
          if (step.explode !== undefined) formula(`${here}.explode`, step.explode)
          if (step.times !== undefined) formula(`${here}.times`, step.times)
          if (step.look !== undefined) formula(`${here}.look`, step.look)
          if (typeof step.dice === 'string') {
            const named = /d\{([A-Za-z_][\w.-]*)\}$/.exec(step.dice)?.[1]
            if (named) formula(`${here}.dice`, named)
          }
          if (step.area !== undefined) area(`${here}.area`, step.area)
          if (step.as !== undefined && !isName(step.as)) say(here, '"as" must be a name')
          if (step.by !== undefined && step.by !== 'player' && step.by !== 'gm') say(here, '"by" must be player or gm')
          // `into` keeps every die in a pool Property, to spend one at a time (VTTER-133).
          if (step.into !== undefined) {
            if (!isName(step.into)) say(here, '"into" names the pool Property that keeps the dice')
            else {
              changed.push(step.into)
              ;(writers.get(step.into) ?? writers.set(step.into, new Set()).get(step.into)!).add(listOwner)
            }
          }
          break
        case 'pick':
          formula(`${here}.from`, step.from)
          oneOf('bands', 'table')
          if (step.bands !== undefined) {
            bands(`${here}.bands`, step.bands, (where, outcome) => {
              if (outcome === null) return
              effectName(where, outcome)
              called.push(String(outcome))
            })
          }
          if (step.table !== undefined) {
            const table = tables[String(step.table)]
            if (!known(tables, String(step.table), 'tables')) say(here, `no table "${String(step.table)}"`)
            if (isObject(table) && isObject(table.rows)) {
              for (const [key, outcome] of Object.entries(table.rows)) {
                effectName(`tables.${String(step.table)}.${key}`, outcome)
                called.push(String(outcome))
              }
            }
          }
          break
        case 'apply':
          oneOf('effect', 'condition', 'feature')
          if (step.effect !== undefined) {
            effectName(`${here}.effect`, step.effect)
            called.push(String(step.effect))
          }
          if (step.condition !== undefined) {
            condition(here, step.condition)
            changed.push(String(step.condition))
          }
          if (step.feature !== undefined) feature(here, step.feature)
          if (step.until !== undefined) {
            // `changed:x` and `rolled:x` are the app's own events, so a rule needn't list them.
            if (typeof step.until !== 'string' || !(isName(step.until) || APP_EVENT.test(step.until))) say(here, 'until must name an event')
            else if (step.until !== NEXT_TURN && !isEvent(step.until)) say(here, `no event "${step.until}": list it in events`)
          }
          if (step.amount !== undefined) formula(`${here}.amount`, step.amount)
          if (step.with !== undefined) {
            row(`${here}.with`, step.with)
            if (isObject(step.with)) facts.carried.push(...Object.keys(step.with))
          }
          if (step.for !== undefined) span(`${here}.for`, step.for)
          if (step.area !== undefined) area(`${here}.area`, step.area)
          break
        case 'remove':
          oneOf('condition', 'feature', 'property')
          if (step.condition !== undefined) {
            condition(here, step.condition)
            changed.push(String(step.condition))
          }
          if (step.feature !== undefined) feature(here, step.feature)
          if (step.property !== undefined) {
            property()
            row(`${here}.row`, step.row)
          }
          break
        case 'move':
          // So many zones, or anywhere inside a range band of the map, such as `within: "'far'"` (VTTER-359).
          oneOf('distance', 'within')
          if (step.distance !== undefined) formula(`${here}.distance`, step.distance)
          if (step.within !== undefined) formula(`${here}.within`, step.within)
          if (step.jumps !== undefined && step.jumps !== true) say(here, 'jumps is true, or left out')
          for (const key of ['toward', 'away']) if (step[key] !== undefined && !isName(step[key])) say(here, `${key} must be a name`)
          break
        case 'ask':
          if (!['player', 'gm', 'target'].includes(step.who as string)) say(here, '"who" must be player, gm or target')
          if (!isName(step.as)) say(here, 'needs "as", the name of the answer')
          // A number between `min` and `max`, such as how many dice to roll (VTTER-133).
          if (step.min !== undefined || step.max !== undefined) {
            if (step.min === undefined || step.max === undefined) say(here, 'a number needs both "min" and "max"')
            if (step.options !== undefined || step.from !== undefined) say(here, 'asks for a number, so it has no options or from')
            formula(`${here}.min`, step.min)
            formula(`${here}.max`, step.max)
          } else oneOf('options', 'from')
          if (step.options !== undefined &&
            (!Array.isArray(step.options) || step.options.length < 2 || !step.options.every(isName))) {
            say(here, 'needs at least two options')
          }
          if (step.offer !== undefined) {
            if (!isObject(step.offer) || !Array.isArray(step.options)) say(here, '"offer" gives some of "options" a formula each')
            else {
              for (const [option, when] of Object.entries(step.offer)) {
                if (!(step.options as unknown[]).includes(option)) say(here, `"offer" names "${option}", which is no option`)
                formula(`${here}.offer.${option}`, when)
              }
            }
          }
          if (step.from !== undefined && !known(tables, String(step.from), 'tables')) say(here, `no table "${String(step.from)}"`)
          // An answer chosen from a table holds one of its rows, or one live instance of them, such as a clock.
          if (step.from !== undefined && isName(step.as)) facts.instances[step.as] = String(step.from)
          if (step.count !== undefined) formula(`${here}.count`, step.count)
          // A filter reads each offered row as `row`, so `row.level` names a column, not a Property.
          if (step.filter !== undefined) {
            if (step.from === undefined) say(here, 'a filter needs rows: ask from a table')
            const before = reads.length
            formula(`${here}.filter`, step.filter)
            reads.splice(before).filter((name) => name !== 'row' && !name.startsWith('row.')).forEach((name) => reads.push(name))
          }
          break
        // Text for whoever runs the table to apply by hand. `{formula}` in it shows a value; it changes nothing.
        // With a `degree` it is how the last check came out, and the text may be left out (VTTER-333).
        case 'note':
          for (const key of ['degree', 'margin', 'against']) {
            if (step[key] === undefined) continue
            formula(`${here}.${key}`, step[key])
            if (step.degree === undefined) say(here, `"${key}" is for a note with a "degree"`)
          }
          // How a number in the text adds up, for people to read. It changes nothing either.
          if (step.sum !== undefined) {
            const { sum } = step
            if (!isObject(sum) || typeof sum.name !== 'string' || !sum.name.trim() || !Array.isArray(sum.parts) || !sum.parts.length ||
              Object.keys(sum).some((key) => !['name', 'total', 'parts'].includes(key))) say(here, '"sum" needs a name, a total and parts')
            else {
              formula(`${here}.sum.total`, sum.total)
              sum.parts.forEach((part: unknown, n) => {
                const at = `${here}.sum.parts[${n}]`
                const kinds = isObject(part) ? SUM_PARTS.filter((key) => part[key] !== undefined) : []
                if (!isObject(part) || kinds.length !== 1 || Object.keys(part).some((key) => !['label', 'when', ...SUM_PARTS].includes(key))) {
                  say(at, `needs one of ${SUM_PARTS.join(', ')}, and may have a label and when`)
                  return
                }
                if (part.label !== undefined && (typeof part.label !== 'string' || !part.label.trim())) say(at, 'a label is text')
                if (part.roll !== undefined && !(isName(part.roll) && bound.has(part.roll))) say(at, '"roll" names a roll made before it')
                else formula(at, part[kinds[0]!])
                if (part.when !== undefined) formula(`${at}.when`, part.when)
              })
            }
          }
          if (step.text === undefined && (step.degree !== undefined || step.sum !== undefined)) break
          if (typeof step.text !== 'string' || !step.text.trim() || step.text.length > MAX_NOTE_TEXT) {
            say(here, `needs "text", of at most ${MAX_NOTE_TEXT} characters`)
            break
          }
          for (const [, hole] of step.text.matchAll(NOTE_HOLE)) formula(`${here}.text`, hole)
          if (/[{}]/.test(step.text.replace(NOTE_HOLE, ''))) say(here, 'a brace in "text" isn\'t closed: write a value as {formula}')
          break
      }
      // Spending a slot or a resource is an action's cost, never a step (design round 2, section 2.2). The economy
      // also refreshes the slots, so a step never writes one at all.
      if ((action === 'add' || action === 'set') && isName(step.property)) {
        const slot = slotProperty(step.property, economy)
        if (slot) {
          say(here, action === 'add' && isNegative(step.value)
            ? `spends the "${slot}" slot by hand: put it in an action's cost`
            : `keeps the "${slot}" slot by hand: the action economy refreshes it, and a modifier on "slot:${slot}" changes it`)
        } else if (action === 'add' && isNegative(step.value) && outside.resources?.includes(step.property)) {
          say(here, `pays ${step.property} by hand: put it in an action's cost`)
        }
      }
      if (typeof step.dice === 'string') {
        const count = /^([A-Za-z_][\w.-]*) d/.exec(step.dice)?.[1]
        if (count) {
          reads.push(count)
          ;(readers.get(count) ?? readers.set(count, new Set()).get(count)!).add(listOwner)
        }
      }
      const seen = seenIn.get(listOwner) ?? seenIn.set(listOwner, new Set()).get(listOwner)!
      for (const name of reads) {
        if (later.has(name) && !bound.has(name)) say(here, `reads "${name}" before it is set`)
        if (!seen.has(name)) kept.add(`${listOwner}\n${name}`)
        seen.add(name)
      }
      if (wrote) {
        if (wrote.add && !seen.has(wrote.name)) kept.add(`${listOwner}\n${wrote.name}`)
        seen.add(wrote.name)
      }
      if (typeof step.as === 'string') {
        bound.add(step.as)
        locals.add(step.as)
      }
    })
    owner = 'rule'
  }

  for (const [name, list] of Object.entries(effects)) steps(`effects.${name}`, list, name)

  const loops: string[] = []
  const handlerList = (at: string, list: unknown) => {
    if (!Array.isArray(list)) return say(at, 'must be a list')
    list.forEach((handler, index) => {
      const here = `${at}[${index}]`
      if (!isObject(handler)) return say(here, 'must be an object')
      unknown(here, handler, ['on', 'when', 'every', 'apply'])
      const on = typeof handler.on === 'string' ? handler.on : ''
      // `changed:x` fires when the Property x changes, or the condition x is applied or removed.
      const watched = on.startsWith('changed:') ? on.slice('changed:'.length) : undefined
      if (!isEvent(on)) say(here, `no event "${on}": list it in events`)
      owner = here
      reads = []
      if (handler.when !== undefined) formula(`${here}.when`, handler.when)
      for (const name of reads) kept.add(`${here}\n${name}`)
      seenIn.set(here, new Set(reads))
      owner = 'rule'
      if (handler.every !== undefined && !FREQUENCIES.includes(handler.every as never)) say(here, 'unknown frequency')
      const applied = typeof handler.apply === 'string' ? handler.apply : here
      if (typeof handler.apply === 'string') {
        effectName(`${here}.apply`, handler.apply)
        startedHere.push(handler.apply)
      }
      else steps(`${here}.apply`, handler.apply, here, APP_EVENT.exec(on)?.[1] === 'rolled')
      if (watched !== undefined && reach(applied, calls).some((effect) => changes.get(effect)?.includes(watched))) {
        loops.push(`${here}: ${on} can change ${watched} again`)
        if (handler.when === undefined) say(here, `${on} can set itself off again: give it a "when" that stops it`)
      }
    })
  }
  const handlers = rule.handlers ?? []
  handlerList('handlers', handlers)
  if (rule.modifiers !== undefined) modifiers('modifiers', rule.modifiers)
  const conditions = section('conditions')
  for (const [name, condition] of Object.entries(conditions)) {
    const here = `conditions.${name}`
    if (!isObject(condition)) {
      say(here, 'must be an object')
      continue
    }
    unknown(here, condition, ['modifiers', 'handlers', 'bars', 'lasts'])
    if (condition.modifiers !== undefined) modifiers(`${here}.modifiers`, condition.modifiers)
    if (condition.handlers !== undefined) handlerList(`${here}.handlers`, condition.handlers)
    if (condition.bars !== undefined) bars(`${here}.bars`, condition.bars)
    if (condition.lasts !== undefined) span(`${here}.lasts`, condition.lasts)
  }

  const actionList = (at: string, list: unknown) => {
    if (!isObject(list)) return say(at, 'must be an object')
    for (const [name, action] of Object.entries(list)) actionEntry(`${at}.${name}`, action)
  }
  const actionEntry = (here: string, action: unknown) => {
    if (!isObject(action)) return say(here, 'must be an object')
    unknown(here, action, ACTION_KEYS)
    // The action of one live instance, such as a potion: its cost and steps read that instance by the name in `as`.
    if (action.instance !== undefined) {
      const instance = action.instance
      if (!isObject(instance) || !isName(instance.table) || !isName(instance.as) || Object.keys(instance).length !== 2) {
        say(here, 'instance is { table, as }: the table whose live instance takes this action, and the name it is read by')
      } else {
        if (!known(tables, instance.table, 'tables')) say(here, `no table "${instance.table}"`)
        facts.instances[instance.as] = instance.table
        locals.add(instance.as)
      }
    }
    // Offered once for each row of a table Property the Entity has, such as each weapon it carries (VTTER-133).
    if (action.each !== undefined) {
      const each = action.each
      if (!isObject(each) || !isName(each.in) || !isName(each.as) || Object.keys(each).length !== 2) {
        say(here, 'each is { in, as }: the table Property whose rows each get the action, and the name a row is read by')
      } else {
        if (action.instance !== undefined) say(here, 'an action belongs to one instance, or is offered for each row: not both')
        facts.rows[each.as] = each.in
        locals.add(each.as)
        ;(readers.get(each.in) ?? readers.set(each.in, new Set()).get(each.in)!).add(here)
      }
    }
    if (action.area !== undefined) area(`${here}.area`, action.area)
    // Aimed at any number of targets: `before` runs once, the effect once for each, then `then` with their number as `amount`.
    if (action.many !== undefined) {
      const many = action.many
      if (!isObject(many)) say(here, 'many is { before?, then? }')
      else {
        unknown(`${here}.many`, many, ['before', 'then'])
        for (const effect of Object.values(many)) {
          effectName(`${here}.many`, effect)
          startedHere.push(String(effect))
        }
      }
    }
    if (action.self !== undefined && action.self !== true) say(here, 'self is true, or left out')
    // What the action is worth against a budget of its GameSet. It is for whoever writes the rules; play never reads it.
    if (action.points !== undefined) {
      const points = action.points
      if (!isObject(points) || !isName(points.budget) || !isObject(points.pieces)) {
        say(`${here}.points`, 'is { budget, pieces, extra? }')
      } else {
        unknown(`${here}.points`, points, ['budget', 'pieces', 'extra'])
        for (const [piece, worth] of Object.entries(points.pieces)) {
          if (!Number.isInteger(worth) || (worth as number) < 0) say(`${here}.points.pieces.${piece}`, 'must be a whole number, 0 or more')
        }
        if (points.extra !== undefined && !Number.isInteger(points.extra)) say(`${here}.points.extra`, 'must be a whole number')
      }
    }
    if (['effect', 'steps', 'builtIn'].filter((key) => action[key] !== undefined).length !== 1) {
      say(here, 'needs exactly one of effect, steps, builtIn')
    }
    if (action.effect !== undefined) {
      effectName(`${here}.effect`, action.effect)
      startedHere.push(String(action.effect))
    }
    if (action.steps !== undefined) {
      steps(`${here}.steps`, action.steps, here, typeof action.trigger === 'string' && action.trigger.startsWith('rolled:'))
    }
    if (action.builtIn !== undefined && !BUILT_INS.includes(action.builtIn as never)) say(here, `builtIn is one of ${BUILT_INS.join(', ')}`)
    owner = here
    let offTurn = false
    if (action.cost !== undefined) {
      const cost = action.cost
      if (!isObject(cost)) say(`${here}.cost`, 'must be an object')
      else {
        unknown(`${here}.cost`, cost, ['slots', 'pay', 'overdraw'])
        if (cost.slots !== undefined) {
          if (!isObject(cost.slots)) say(`${here}.cost.slots`, 'must be an object')
          else {
            for (const [slot, count] of Object.entries(cost.slots)) {
              if (!economy?.slots.includes(slot)) {
                say(`${here}.cost`, economy === null ? `the game has no action economy, so it has no "${slot}"` : `no slot "${slot}" in the action economy`)
              }
              if (economy?.offTurn.includes(slot)) offTurn = true
              formula(`${here}.cost.slots.${slot}`, count)
            }
          }
        }
        if (cost.pay !== undefined) {
          if (!isObject(cost.pay)) say(`${here}.cost.pay`, 'must be an object')
          else {
            for (const [property, amount] of Object.entries(cost.pay)) {
              if (!isName(property)) say(`${here}.cost.pay`, `"${property}" is not a Property name`)
              facts.pays.push(property)
              // A number or formula takes that much away; { row } removes a matching row, such as a spell slot; and
              // { atLeast } spends one die of a pool showing at least that (VTTER-133).
              if (isObject(amount)) {
                unknown(`${here}.cost.pay.${property}`, amount, ['row', 'atLeast'])
                if ((amount.row === undefined) === (amount.atLeast === undefined)) say(`${here}.cost.pay.${property}`, 'needs exactly one of row, atLeast')
                if (amount.row !== undefined) row(`${here}.cost.pay.${property}.row`, amount.row)
                else formula(`${here}.cost.pay.${property}.atLeast`, amount.atLeast)
              } else formula(`${here}.cost.pay.${property}`, amount)
            }
          }
        }
        if (cost.overdraw !== undefined) {
          effectName(`${here}.cost.overdraw`, cost.overdraw)
          startedHere.push(String(cost.overdraw))
        }
      }
    }
    if (action.traits !== undefined && !(Array.isArray(action.traits) && action.traits.every(isName))) say(here, 'traits must be a list of names')
    if (action.timing !== undefined && !TIMINGS.includes(action.timing as never)) say(here, `timing is one of ${TIMINGS.join(', ')}`)
    if (action.trigger !== undefined) {
      if (!isEvent(action.trigger)) say(here, `no event "${String(action.trigger)}": list it in events`)
    } else if (offTurn || action.timing === 'off-turn') say(here, 'an action taken off your turn needs a trigger')
    if (action.when !== undefined) {
      // An action is offered only while `when` is true, so what it reads there is read before its steps run.
      reads = []
      formula(`${here}.when`, action.when)
      for (const name of reads) kept.add(`${here}\n${name}`)
    }
    if (action.limit !== undefined) {
      const limit = action.limit
      if (!isObject(limit)) say(`${here}.limit`, 'needs a count and a per')
      else {
        unknown(`${here}.limit`, limit, ['count', 'per'])
        formula(`${here}.limit.count`, limit.count)
        if (!LIMIT_PER.includes(limit.per as never) && !isEvent(limit.per)) {
          say(`${here}.limit`, `per is one of ${LIMIT_PER.join(', ')}, or an event the rule lists`)
        }
      }
    }
    owner = 'rule'
    const granted = action.grantedBy
    if (granted !== 'basic' && !(isObject(granted) && Object.keys(granted).length === 1 && Object.values(granted).every((v) => typeof v === 'string' && v))) {
      say(here, 'grantedBy is "basic", or one { kind: name }, such as { "talent": "Taunt" }')
    }
    if (action.time !== undefined) span(`${here}.time`, action.time)
  }
  actionList('actions', rule.actions ?? {})
  for (const [name, entry] of Object.entries(features)) {
    const here = `features.${name}`
    if (!isObject(entry)) {
      say(here, 'must be an object')
      continue
    }
    unknown(here, entry, FEATURE_KEYS)
    if (entry.actions !== undefined) actionList(`${here}.actions`, entry.actions)
    if (entry.modifiers !== undefined) modifiers(`${here}.modifiers`, entry.modifiers)
    if (entry.handlers !== undefined) handlerList(`${here}.handlers`, entry.handlers)
  }

  for (const name of Object.keys(effects)) {
    if ((calls.get(name) ?? []).some((next) => reach(next, calls).includes(name))) {
      say(`effects.${name}`, 'applies itself, directly or through another effect')
    }
  }

  // A Property set only to carry a value through one effect, or into the effects it applies, is a temporary value.
  for (const [name, wrote] of writers) {
    if (locals.has(name)) say('rule', `"${name}" is both a local value and a Property`)
    const read = readers.get(name)
    if (wrote.size !== 1 || !read?.size) continue
    const [writer] = [...wrote]
    if (kept.has(`${writer}\n${name}`)) continue
    const within = new Set(reach(writer!, calls))
    if ([...read].every((r) => within.has(r))) {
      say(Object.hasOwn(effects, writer!) ? `effects.${writer}` : writer!,
        `"${name}" is only read while this runs: make it a local value with "as", or hand it on with "with"`)
    }
  }

  if (!Object.keys(effects).length && !Object.keys(tables).length && !Object.keys(checks).length &&
    !Object.keys(section('formulas')).length && !(Array.isArray(handlers) && handlers.length) &&
    rule.modifiers === undefined && !Object.keys(conditions).length && !Object.keys(section('actions')).length &&
    rule.actionEconomy === undefined && !Object.keys(features).length) {
    say('rule', 'is empty')
  }
  facts.effects = Object.keys(effects)
  facts.started = [...new Set([...startedHere, ...[...calls.values()].flat()])]
  facts.writes = [...writers.keys()]
  facts.reads = [...readers.keys()].filter((name) => !locals.has(name) && name !== 'row' && !name.startsWith('row.'))
  facts.locals = [...locals]
  facts.carried = [...new Set(facts.carried)]
  return { problems, loops, facts }
}

/**
 * A game's action economy: the slots a creature gets and when they refresh, trades between them, composites that spend
 * several at once, a movement budget apart from the slots, and the turn order it plugs into.
 */
export function checkEconomy(value: unknown, at: string, events: readonly string[] = [],
  turnOrders: readonly string[] = TURN_ORDERS): { problems: string[]; economy: Economy } {
  const problems: string[] = []
  const economy: Economy = { slots: [], offTurn: [] }
  const say = (where: string, message: string) => problems.push(`${where}: ${message}`)
  if (!isObject(value)) return { problems: [`${at}: must be an object`], economy }
  for (const key of Object.keys(value)) {
    if (!['slots', 'trades', 'composites', 'movement', 'turnOrder', 'pool', 'firstSide', 'cards'].includes(key)) say(at, `unknown key "${key}"`)
  }
  const refresh = (where: string, event: unknown) => {
    if (!REFRESHES.includes(event as never) && !events.includes(event as string)) say(where, `no event "${String(event)}" to refresh on`)
  }
  const number = (where: string, n: unknown) => {
    if (typeof n === 'number' ? n < 0 : typeof n !== 'string') return say(where, 'must be a number or a formula')
    if (typeof n === 'string') {
      try {
        parseFormula(n)
      } catch (error) {
        if (!(error instanceof FormulaError)) throw error
        say(where, error.message)
      }
    }
  }
  // A pool of rolled dice is the economy of a game that spends dice, not slots (VTTER-133).
  if (value.pool !== undefined) {
    const pool = value.pool
    if (!isObject(pool) || !isName(pool.property)) say(`${at}.pool`, 'is { property, clears }: the pool Property, and the event that empties it')
    else {
      for (const key of Object.keys(pool)) if (!['property', 'clears'].includes(key)) say(`${at}.pool`, `unknown key "${key}"`)
      refresh(`${at}.pool`, pool.clears)
    }
  }
  // Which Side acts first each round: the one whose Entities' total of a Property is lowest, ties rolled off.
  if (value.firstSide !== undefined) {
    const first = value.firstSide
    if (!isObject(first) || !isName(first.lowest) || Object.keys(first).length !== 1) say(`${at}.firstSide`, 'is { lowest: <Property> }')
  }
  if (value.slots === undefined && (value.pool !== undefined || value.cards !== undefined)) {
    // No slots: the pool is what a turn spends, or the economy only says how cards are drawn so far.
  } else if (!isObject(value.slots) || !Object.keys(value.slots).length) say(at, 'needs slots, or a pool')
  else {
    economy.slots.push(...Object.keys(value.slots))
    for (const [name, slot] of Object.entries(value.slots)) {
      const here = `${at}.slots.${name}`
      if (!isName(name)) say(here, 'must be a name')
      if (!isObject(slot)) {
        say(here, 'must be an object')
        continue
      }
      for (const key of Object.keys(slot)) if (!['count', 'refresh', 'offTurn', 'shares'].includes(key)) say(here, `unknown key "${key}"`)
      number(`${here}.count`, slot.count)
      refresh(here, slot.refresh)
      if (slot.offTurn !== undefined && typeof slot.offTurn !== 'boolean') say(here, 'offTurn must be true or false')
      if (slot.offTurn === true) economy.offTurn.push(name)
      // Spending this slot spends another, such as an immediate action using the next turn's swift action.
      if (slot.shares !== undefined && (!Object.hasOwn(value.slots, slot.shares as string) || slot.shares === name)) {
        say(here, `shares must name another slot`)
      }
    }
  }
  const slotName = (where: string, name: unknown) => {
    if (!economy.slots.includes(name as string)) say(where, `no slot "${String(name)}"`)
  }
  if (value.trades !== undefined) {
    if (!Array.isArray(value.trades)) say(at, 'trades must be a list')
    else value.trades.forEach((trade, i) => {
      if (!isObject(trade)) return say(`${at}.trades[${i}]`, 'must be { give, get }')
      slotName(`${at}.trades[${i}].give`, trade.give)
      slotName(`${at}.trades[${i}].get`, trade.get)
    })
  }
  if (value.composites !== undefined) {
    if (!isObject(value.composites)) say(at, 'composites must be an object')
    else for (const [name, parts] of Object.entries(value.composites)) {
      if (!Array.isArray(parts) || parts.length < 2) say(`${at}.composites.${name}`, 'must list two or more slots')
      else parts.forEach((part) => slotName(`${at}.composites.${name}`, part))
      if (economy.slots.includes(name)) say(`${at}.composites.${name}`, 'is also a slot')
    }
    // A composite is spent like a slot, so a cost may name it.
    if (isObject(value.composites)) economy.slots.push(...Object.keys(value.composites))
  }
  if (value.movement !== undefined) {
    const movement = value.movement
    if (!isObject(movement) || !isName(movement.property)) say(`${at}.movement`, 'needs a property')
    else {
      for (const key of Object.keys(movement)) if (!['property', 'amount', 'refresh'].includes(key)) say(`${at}.movement`, `unknown key "${key}"`)
      number(`${at}.movement.amount`, movement.amount)
      refresh(`${at}.movement`, movement.refresh)
    }
  }
  if (!turnOrders.includes(value.turnOrder as never)) say(at, `turnOrder is one of ${turnOrders.join(', ')}`)
  return { problems, economy }
}

/** An effect and every effect it can lead to. */
function reach(from: string, calls: Map<string, string[]>): string[] {
  const seen = new Set<string>()
  const queue = [from]
  while (queue.length) {
    const next = queue.pop()!
    if (seen.has(next)) continue
    seen.add(next)
    queue.push(...(calls.get(next) ?? []))
  }
  return [...seen]
}

/** A d20 check that adds nothing is allowed, but usually a bonus was left out (design round 2, section 3.2). */
export function rollWarning(check: unknown): string | undefined {
  if (isObject(check) && typeof check.dice === 'string' && /^1?d20$/.test(check.dice) && check.type !== 'manual' && check.add === undefined) {
    return 'a d20 check that adds nothing: is a bonus missing?'
  }
  return undefined
}

/** One DiceCheck. A roll type file must name each check's `type`; a rule may leave it out. */
export function checkRoll(check: unknown, at: string, needsType = false): string[] {
  if (!isObject(check)) return [`${at}: must be an object`]
  const problems: string[] = []
  const say = (message: string) => problems.push(`${at}: ${message}`)
  for (const key of Object.keys(check)) if (!CHECK_KEYS.includes(key)) say(`unknown key "${key}"`)

  const type = check.type
  if (type !== undefined && !ROLL_TYPES.includes(type as never)) say(`unknown roll type "${String(type)}"`)
  if (needsType && type === undefined) say('needs a type')
  if (type === 'manual') return problems

  if (type === 'custom') {
    if (!Array.isArray(check.faces) || check.faces.length < 2) say('custom dice need their faces')
    if (typeof check.dice !== 'string' && typeof check.dice !== 'number') say('needs the number of dice')
  } else if (typeof check.dice !== 'string' || !DICE.test(check.dice)) say('dice must look like "2d6"')

  const required: Record<string, string> = { 'add-and-beat': 'against', 'roll-under': 'against', 'result-bands': 'bands' }
  const needed = required[type as string]
  if (needed && check[needed] === undefined) say(`${String(type)} needs "${needed}"`)
  if (type === 'dice-pool' && check.keep === undefined && check.count === undefined) say('a dice pool needs "keep" or "count"')
  // `all` keeps every die, as a pool to spend (VTTER-133).
  if (check.keep !== undefined && !['highest', 'lowest', 'all'].includes(check.keep as string)) say('"keep" must be highest, lowest or all')
  if (check.again !== undefined && typeof check.again !== 'number') say('"again" must be a number')
  // What a dice pool rolls when it has no dice, such as 2d6 keeping the lowest.
  if (check.zero !== undefined) {
    const zero = check.zero
    if (type !== 'dice-pool') say('only a dice pool has "zero"')
    if (!isObject(zero) || typeof zero.dice !== 'string' || !DICE.test(zero.dice) || (zero.keep !== 'highest' && zero.keep !== 'lowest') ||
      Object.keys(zero).some((key) => key !== 'dice' && key !== 'keep')) {
      say('"zero" is { dice, keep }, such as { "dice": "2d6", "keep": "lowest" }')
    }
  }
  for (const key of ['add', 'against', 'count']) {
    const value = check[key]
    if (value === undefined || typeof value === 'number') continue
    try {
      parseFormula(String(value))
    } catch (error) {
      if (!(error instanceof FormulaError)) throw error
      say(error.message)
    }
  }
  if (check.traits !== undefined) {
    const traits = check.traits
    if (!Array.isArray(traits) || !traits.length || !traits.every(isName) || new Set(traits).size !== traits.length) {
      say('traits must be a list of different names, such as ["attack", "ranged", "spell"]')
    }
  }
  if (check.resolution !== undefined && !RESOLUTIONS.includes(check.resolution as never)) {
    say(`resolution is one of ${RESOLUTIONS.join(', ')}`)
  }
  const resolved = Array.isArray(check.traits) ? check.traits.filter((t) => RESOLVED_TRAITS.includes(t as string)) : []
  if (resolved.length && check.resolution === undefined) {
    say(`a check with the trait ${resolved.join(' and ')} says how it resolves: resolution is ${RESOLUTIONS.join(' or ')}`)
  }
  if (check.bands !== undefined) {
    const list = check.bands
    const ok = Array.isArray(list) && list.length > 0 && list.every((band, index) =>
      Array.isArray(band) && band.length === 2 && isName(band[1]) &&
      (band[0] === null ? index === list.length - 1 : typeof band[0] === 'number' &&
        (index === 0 || band[0] > (list[index - 1] as number[])[0]!)))
    if (!ok) say('bands must be rising [upTo, outcome] pairs, with only the last open')
  }
  return problems
}
