/**
 * A GameSet's combat.json (VTTER-36, ADR 0020): how a Game's characters and an adventure's foes become a fight run by the
 * table engine, and which live values follow it. `npm run gameset -- check` holds every GameSet's file to this, against
 * the version it names, and the app's engine (app/src/engine/gameset/fight.ts) reads it with these types. It reads the
 * file with its pointers already read (data/gamesets/fights.json). Nothing here names any one game.
 */
import { TONES, type Tone } from '../../../../app/src/engine/tones.ts'
import { WALL_DOES, type WallRule } from '../../../../app/src/engine/walls.ts'
import { type Formula, FormulaError, namesIn, parseFormula } from '../rules/formula.ts'

type Obj = Record<string, unknown>
type Say = (at: string, message: string) => void
const isObject = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Where one value of an Entity's row comes from, and what is done to it. */
export interface FieldRule {
  /** A path into the saved sheet, or the adventure's foe stat block. */
  sheet?: string
  field?: string
  /** A sheet maximum, by name. */
  max?: string
  /** A list of rows (each found by `id` or `name`) or an object of rows by key, to find the value in. */
  lookup?: unknown
  /** A column to read: of the row found, or of each item of a list. */
  path?: string
  lower?: boolean
  /** Names to row ids: lower case, words joined by `-`, kept only where the property's table has the row. */
  slug?: boolean
  /** True when the value is this. */
  equals?: string
  /** For a flag: the value when it is set, and when it isn't. */
  then?: unknown
  else?: unknown
  /** True when any item's text holds this. */
  contains?: string
  /** Rows of the property's table, or its options: the first item that names one by its id or an example picks it. `skip` passes items whose text holds it. */
  match?: { id: string; examples?: string }[]
  skip?: string
  /** `NdM + K` text read as its dice or its bonus. */
  dice?: 'dice' | 'bonus'
  /** Other stat block fields to try, in order, when `field` is blank. */
  or?: string[]
  /** Taken off a number, such as a target that becomes a bonus. */
  less?: number
  default?: unknown
}

/** One live property and the Entity value it follows, both ways unless it says `when` (out only). */
export interface MirrorRule {
  live: string
  value?: string
  /** The value is a table Property of rows: the live list holds this column of each. */
  column?: string
  /** The live flag is whether the Entity holds this condition. */
  condition?: string
  /** The live set is the Entity's conditions that it names. */
  conditions?: boolean
  /** Tokens: the Entity value each colour follows, and the one held apart. */
  colours?: Record<string, string>
  apart?: string
  /** Out only: when this Entity value is true, the live value becomes `set`. */
  when?: string
  set?: string
}

export interface SetupRule { game: string; label: string; options: Record<string, string> }
export interface ByHandRule { game: string; label: string }
/** Holds while a game value is this. */
export interface WhenGame { game: string; is: string }
/**
 * `when` shows the value only while that game value is so. `knows` is a condition (VTTER-359): a player is sent the value only while
 * a character of theirs has it, and never of a fighter whose token they can't see. `has` is a value of the fighter's own that must
 * hold something for this to be shown to anyone. `once` is one of its own too, a yes or no: a `gmOnly` value is everyone's once it
 * is yes (VTTER-370).
 */
export interface ShowRule { value: string; of?: string; label: string; column?: string; gmOnly?: boolean; when?: WhenGame; knows?: string; has?: string; once?: string }


/** One number an attack line writes, such as `1d8 + 2`: the column it is in and the formula for what the rules give. */
export interface WrittenRule {
  column: string
  label: string
  rules: string
  /** The weapon column that takes what the sheet adds to the rules' number. */
  into: string
}
/** How each attack a character has written on its sheet becomes a weapon of its own (VTTER-89). */
export interface AttacksRule {
  /** The sheet's list of attacks, and the column that names one. */
  sheet: string
  name: string
  /** The Entity's table Property that lists its attacks' rows, and the reference to the one in use. */
  lines: string
  held: string
  /** The action that picks another, offered for each of `lines`. */
  action: string
  match: { id: string; examples?: string }[]
  /** How an attack made from something carried finds its row: the sheet's items field, the table there, and each grip's dice column. */
  linked?: { items: string; table: string; grips: { id: string; column: string }[] }
  skip?: string
  default: string
  /** What an attack that names no known row has in place of the default row's columns, such as a reach nobody can tell. */
  unmatched?: Record<string, unknown>
  /** Rows a character's own rules put in place of the one matched, such as a fighter whose bare hands hit harder. The first that holds. */
  swap?: { row: string; when: string; to: string }[]
  /** `die` is the die the check rolls, so any other is no number the app can read. */
  hit: WrittenRule & { die: string }
  /** `dice` are the weapon's dice columns. `extra` is a flag: the rules already roll what is written after a comma. */
  deals: WrittenRule & { dice: string[]; extra?: string }
}
/** An attack tried from the sheet, outside a Game (VTTER-89). */
export interface PracticeRule {
  action: string
  /** The values of the made-up target. */
  dummy: Record<string, unknown>
  /** What the Game itself holds for the roll, such as an empty bag, so nothing is drawn. */
  game?: Record<string, unknown>
  target: { value: string; label: string; default: number; min: number; max: number }
  amounts: { value: string; label: string; max: number }[]
  choices: { label: string; options: { label: string; set: Record<string, unknown> }[] }[]
}

export interface AlliesRule {
  /** The row of the characters' table it starts from, the values it always has, and those its stat block gives. */
  row: string
  set: Record<string, unknown>
  fields: Record<string, FieldRule>
  /** The value that names the character whose turns it acts on. */
  leader: string
}

/**
 * What an action covers: a circle around a place picked within reach, one around whoever acts, or a line or a cone from whoever acts,
 * turned towards a place picked.
 */
export const AIM_SHAPES = ['burst', 'around', 'line', 'cone', 'strip'] as const
/** How far one action reaches on a map (VTTER-240). */
export interface AimRule {
  /** A formula read on whoever acts, which gives a range band's id (map.json `pieces.ranges`). Without one, nobody can tell. */
  reach?: string
  shape?: (typeof AIM_SHAPES)[number]
  /** A burst's size, how far it goes past the place picked, or a wall's length: in the map's `pieces.measure`, or in hexes where it has none (VTTER-372). */
  size?: number
  /** How many degrees wide a cone is. */
  angle?: number
  /** What a strip does for as long as it stays, as a wall on the map. `reach` is how far off it may start. */
  stays?: WallRule
}
/** By action. One that isn't listed has no range to speak of. */
export interface AimsRule {
  /** What a reach formula gives when the rules can't tell how far it is. */
  unknown?: string
  actions: Record<string, AimRule>
}

/** When someone who joins a fight under way takes their first turn (VTTER-353): once the next round begins, or in this one. */
export const ARRIVALS = ['next-round', 'this-round'] as const

/** How a Side's hands are drawn as a round starts (VTTER-360): always by themselves, or by themselves for each player who picks that. */
export const DRAWS = ['always', 'choice'] as const

/** What a fight does with nobody asking (VTTER-360). Whatever isn't said here is done by hand. */
export interface ByItselfRule {
  /** A round ends, and the next begins, once its last card is spent. It waits where a further turn can still be bought. */
  rounds?: boolean
  /**
   * The turn of whoever is next on the card in play starts at once. With several still to act on it, such as a pair or a group, someone
   * picks who goes first.
   */
  turns?: boolean
  /** The fight closes once fewer than two Sides are left in it. */
  end?: boolean
  /** By Side. A Side left out draws by hand. */
  draws?: Record<string, (typeof DRAWS)[number]>
}

/** What a turn of one Entity table has to spend (VTTER-310). A table with no rule ends its turns by hand. */
export interface TurnRule {
  /**
   * The values a turn spends, in the order they are shown. The turn ends by itself once nothing can use what is left of them,
   * without waiting for one that is `extra` (VTTER-354).
   */
  spend: { value: string; label: string; extra?: boolean }[]
  /** The headings its actions are listed under, in order: each goes under the first whose `from` (what grants it) and `trait` fit (VTTER-354). */
  groups?: { label: string; from?: string; trait?: string }[]
  /** What to say when an action can't be taken because this part of its `when` fails. One held back by any other part isn't shown (VTTER-354). */
  needs?: { when: string; why: string }[]
  /** What else its actions cost, for saying one of it, such as a use of something a round gives. The turn doesn't wait for these. */
  also?: { value: string; label: string }[]
  /** Any-time actions that only matter during the turn: it stays open while one of them can be taken. */
  waitFor?: string[]
  /** Any-time actions shown beside what a target can be hit with (VTTER-311), such as a stake on the roll. `value` is, while one is on, its `is`. */
  beside?: { label: string; value: string; options: { action: string; label: string; is: string }[] }
  /** The action a player takes by moving their token on the map (VTTER-307). Without one, a token's move costs nothing. */
  move?: string
  /** The value added to how far their token goes in one Move, which may be less than nothing (VTTER-359). */
  stride?: string
  /** A true-or-false value: while it is true their token's Move passes through foes (VTTER-359). */
  passes?: string
  /** The action a character takes by trying a lock on the map (VTTER-209). Without one, trying costs nothing. */
  unlock?: string
}

export interface CombatDef {
  sides: [string, string]
  characters: { table: string; row: string; fields: Record<string, FieldRule>; attacks?: AttacksRule }
  foes: { table: string; fields: Record<string, FieldRule> }
  /** How someone from the adventure's stat blocks fights for a character: an Entity of the characters' table that follows one. */
  allies?: AlliesRule
  aims?: AimsRule
  /** By Entity table. */
  turns?: Record<string, TurnRule>
  /** `next-round` where it isn't said. */
  arrivals?: (typeof ARRIVALS)[number]
  byItself?: ByItselfRule
  mirror: MirrorRule[]
  table: { live: string; game: string }[]
  bag?: Record<string, string>
  pot?: Record<string, string>
  apart?: { held: string; pot: string }
  /** What can be used once an adventure, by the live table's name for it (tokens.json), and the game flag that says it was. */
  once?: Record<string, string>
  /** Actions only whoever runs the table may set off, for anyone. */
  gmActions?: string[]
  /**
   * Actions that take from everyone on a Side (VTTER-374): every other player with a character in the fight is asked first, in these
   * words, with {who} and {target} in them. Nothing happens until all of them agree.
   */
  agree?: Record<string, { ask: string; yes: string; no: string }>
  /**
   * Any-time actions that can be taken once an attack is made and before its target rolls, for that target (VTTER-359): each with
   * the actions it answers. Only counts while `targetRolls` has the target roll.
   */
  answers?: Record<string, string[]>
  setup: SetupRule[]
  byHand: ByHandRule[]
  /** By Entity table, the values whoever runs the table may put right by hand, from 0 to the value `of`. */
  correct?: Record<string, { value: string; of: string; label: string; has?: string }[]>
  practice?: PracticeRule
  targetRolls?: WhenGame & { label: string }
  show: Record<string, ShowRule[]>
  labels: { suits: Record<string, string>; cards?: CardLabels; dice?: Record<string, DiceLook>; degrees?: DegreeLabel[]; target?: string; actions?: Record<string, ActionLabel>; joker: string; extraTurn: string; draw: string; won: Record<string, string> }
}

/** What an action does, in a line, and what it costs that its `pay` doesn't say (VTTER-354). */
/** `name` is what people read in place of the action's id. */
export interface ActionLabel { name?: string; about?: string; cost?: string }

/** How a card is said and drawn. A rank with no name of its own is said as it is written. */
export interface CardLabels {
  /** With `{rank}` and `{suit}` in it. */
  name: string
  ranks?: Record<string, string>
  /** `ink` is the suit's colour on the card's light face, as #rrggbb. */
  suits: Record<string, { name: string; ink: string }>
}

/** What a degree of result is called and which colour it has, by the id a `note` step's `degree` gives (VTTER-333). */
export interface DegreeLabel { id: string; label: string; tone: Tone }

/** How dice a roll step gives a `look` are named and coloured, both as #rrggbb. */
export interface DiceLook { name: string; body: string; number: string }

/** What the check reads the file against: the version it runs and the GameSet's live properties. */
export interface CombatContext {
  /** The version file the fight runs, whole. */
  version: unknown
  /** The live properties' ids: a character's and the table's (character.json `live` and `table`). */
  live: { character: string[]; table: string[] }
}

const FIELD_KEYS = ['sheet', 'field', 'max', 'lookup', 'path', 'lower', 'slug', 'equals', 'then', 'else', 'contains', 'match', 'skip', 'dice', 'or', 'less', 'default']
const MIRROR_KEYS = ['live', 'value', 'column', 'condition', 'conditions', 'colours', 'apart', 'when', 'set']

export function checkCombat(file: unknown, context: CombatContext, say: Say): void {
  if (!isObject(file)) return say('', 'is an object')
  const keys = (at: string, o: Obj, allowed: string[]) => {
    for (const k of Object.keys(o)) if (!k.startsWith('$') && !allowed.includes(k)) say(at, `unknown key "${k}"`)
  }
  const object = (v: unknown, at: string, allowed?: string[]): Obj => {
    if (!isObject(v)) { say(at, 'is an object'); return {} }
    if (allowed) keys(at, v, allowed)
    return v
  }
  const list = (v: unknown, at: string): unknown[] => (Array.isArray(v) ? v : (say(at, 'is a list'), []))
  const text = (v: unknown, at: string) => { if (typeof v !== 'string' || !v) say(at, 'is text') }

  keys('', file, ['sides', 'characters', 'foes', 'allies', 'aims', 'turns', 'arrivals', 'byItself', 'mirror', 'table', 'bag', 'pot', 'apart', 'once', 'gmActions', 'agree', 'answers', 'setup', 'byHand', 'correct', 'practice', 'targetRolls', 'show', 'labels'])
  const version = isObject(context.version) ? context.version : {}
  const tables = (isObject(version.tables) ? version.tables : {}) as Record<string, Obj>
  const gameProps = (isObject(version.properties) ? version.properties : {}) as Obj
  const propsOf = (table: string) => (isObject(tables[table]?.properties) ? tables[table]!.properties : {}) as Obj
  const conditions = isObject(version.conditions) ? Object.keys(version.conditions) : []
  const entityTable = (v: unknown, at: string) => {
    text(v, at)
    if (typeof v === 'string' && tables[v]?.object !== 'entity') say(at, `"${v}" is no Entity table of the version`)
  }
  const prop = (table: string, name: unknown, at: string) => {
    if (typeof name !== 'string' || !Object.hasOwn(propsOf(table), name)) say(at, `"${String(name)}" is no property of ${table}`)
  }
  const game = (name: unknown, at: string) => {
    if (typeof name !== 'string' || !Object.hasOwn(gameProps, name)) say(at, `"${String(name)}" is no game property of the version`)
  }

  const sides = list(file.sides, 'sides')
  const versionSides = isObject(version.sides) && Array.isArray(version.sides.fixed) ? version.sides.fixed : []
  if (sides.length !== 2 || sides.some((s, i) => s !== versionSides[i])) say('sides', 'is the version\'s two fixed Sides, in order')

  const fields = (v: unknown, at: string, table: string) => {
    for (const [name, raw] of Object.entries(object(v, at))) {
      const rule = object(raw, `${at}.${name}`, FIELD_KEYS)
      prop(table, name, `${at}.${name}`)
      const from = ['sheet', 'field', 'max'].filter((k) => rule[k] !== undefined)
      if (from.length !== 1) say(`${at}.${name}`, 'reads one of sheet, field or max')
      if (rule.dice !== undefined && rule.dice !== 'dice' && rule.dice !== 'bonus') say(`${at}.${name}.dice`, 'is dice or bonus')
      if (rule.or !== undefined && (rule.field === undefined || !Array.isArray(rule.or) || rule.or.some((f) => typeof f !== 'string'))) say(`${at}.${name}.or`, 'is a list of stat block fields to try after field')
      if (rule.less !== undefined && !Number.isInteger(rule.less)) say(`${at}.${name}.less`, 'is a whole number')
      if (rule.match !== undefined && !Array.isArray(rule.match)) say(`${at}.${name}.match`, 'is a list of rows')
      const options = (propsOf(table)[name] as Obj | undefined)?.options
      if (Array.isArray(rule.match) && Array.isArray(options)) {
        for (const m of rule.match) if (!options.includes((m as Obj | null)?.id)) say(`${at}.${name}.match`, `"${String((m as Obj | null)?.id)}" is no option of ${name}`)
        if (rule.default !== undefined && !options.includes(rule.default)) say(`${at}.${name}.default`, `"${String(rule.default)}" is no option of ${name}`)
      }
    }
  }

  const characters = object(file.characters, 'characters', ['table', 'row', 'fields', 'attacks'])
  entityTable(characters.table, 'characters.table')
  const characterTable = String(characters.table)
  text(characters.row, 'characters.row')
  if (typeof characters.row === 'string' && !isObject((tables[characterTable]?.rows as Obj | undefined)?.[characters.row])) {
    say('characters.row', `"${characters.row}" is no row of ${characterTable}`)
  }
  fields(characters.fields, 'characters.fields', characterTable)

  const actions = isObject(version.actions) ? version.actions : {}
  const action = (v: unknown, at: string) => { if (typeof v !== 'string' || !Object.hasOwn(actions, v)) say(at, `no action "${String(v)}" in the version`) }
  const whole = (v: unknown, at: string) => { if (!Number.isInteger(v) || (v as number) < 0) say(at, 'is a whole number from 0') }
  const formula = (v: unknown, at: string) => {
    try {
      for (const name of namesIn(parseFormula(String(v))).names) prop(characterTable, name.split('.')[0], at)
    } catch (e) {
      if (!(e instanceof FormulaError)) throw e
      say(at, e.message)
    }
  }
  if (characters.attacks !== undefined) {
    const at = 'characters.attacks'
    const a = object(characters.attacks, at, ['sheet', 'name', 'lines', 'held', 'action', 'match', 'linked', 'skip', 'default', 'unmatched', 'swap', 'hit', 'deals'])
    for (const k of ['sheet', 'name']) text(a[k], `${at}.${k}`)
    prop(characterTable, a.lines, `${at}.lines`)
    prop(characterTable, a.held, `${at}.held`)
    action(a.action, `${at}.action`)
    const weapons = (propsOf(characterTable)[String(a.held)] as Obj | undefined)?.table
    if ((propsOf(characterTable)[String(a.lines)] as Obj | undefined)?.table !== weapons) say(`${at}.lines`, 'lists rows of the table that held refers to')
    const rows = isObject(tables[String(weapons)]?.rows) ? tables[String(weapons)]!.rows as Obj : {}
    if (!Object.hasOwn(rows, String(a.default))) say(`${at}.default`, `"${String(a.default)}" is no row of ${String(weapons)}`)
    for (const [column, value] of Object.entries(object(a.unmatched ?? {}, `${at}.unmatched`))) {
      prop(String(weapons), column, `${at}.unmatched.${column}`)
      const options = (propsOf(String(weapons))[column] as Obj | undefined)?.options
      if (Array.isArray(options) && !options.includes(value)) say(`${at}.unmatched.${column}`, `"${String(value)}" is no option of ${column}`)
    }
    list(a.swap ?? [], `${at}.swap`).forEach((raw, n) => {
      const s = object(raw, `${at}.swap.${n}`, ['row', 'when', 'to'])
      for (const k of ['row', 'to']) if (!Object.hasOwn(rows, String(s[k]))) say(`${at}.swap.${n}.${k}`, `"${String(s[k])}" is no row of ${String(weapons)}`)
      formula(s.when, `${at}.swap.${n}.when`)
    })
    if (!Array.isArray(a.match)) say(`${at}.match`, 'is a list of rows')
    const written = (k: 'hit' | 'deals', more: string[]) => {
      const w = object(a[k], `${at}.${k}`, ['column', 'label', 'rules', 'into', ...more])
      text(w.column, `${at}.${k}.column`)
      text(w.label, `${at}.${k}.label`)
      formula(w.rules, `${at}.${k}.rules`)
      prop(String(weapons), w.into, `${at}.${k}.into`)
      return w
    }
    if (!/^d\d+$/.test(String(written('hit', ['die']).die))) say(`${at}.hit.die`, 'is one die, such as d20')
    const deals = written('deals', ['dice', 'extra'])
    const dice = list(deals.dice, `${at}.deals.dice`)
    if (!dice.length) say(`${at}.deals.dice`, 'names at least one column')
    for (const column of dice) prop(String(weapons), column, `${at}.deals.dice`)
    if (a.linked !== undefined) {
      const l = object(a.linked, `${at}.linked`, ['items', 'table', 'grips'])
      for (const k of ['items', 'table']) text(l[k], `${at}.linked.${k}`)
      list(l.grips, `${at}.linked.grips`).forEach((raw, n) => {
        const g = object(raw, `${at}.linked.grips.${n}`, ['id', 'label', 'column'])
        text(g.id, `${at}.linked.grips.${n}.id`)
        if (!dice.includes(g.column)) say(`${at}.linked.grips.${n}.column`, `"${String(g.column)}" isn't one of the dice columns`)
      })
    }
    if (deals.extra !== undefined) prop(characterTable, deals.extra, `${at}.deals.extra`)
  }

  const foes = object(file.foes, 'foes', ['table', 'fields'])
  entityTable(foes.table, 'foes.table')
  fields(foes.fields, 'foes.fields', String(foes.table))

  if (file.allies !== undefined) {
    const a = object(file.allies, 'allies', ['row', 'leader', 'set', 'fields'])
    if (!isObject((tables[characterTable]?.rows as Obj | undefined)?.[String(a.row)])) say('allies.row', `"${String(a.row)}" is no row of ${characterTable}`)
    for (const name of Object.keys(object(a.set, 'allies.set'))) prop(characterTable, name, `allies.set.${name}`)
    fields(a.fields, 'allies.fields', characterTable)
    const economy = isObject(version.actionEconomy) ? version.actionEconomy : {}
    if (!isObject(economy.cards) || economy.cards.follower !== a.leader) say('allies.leader', 'is the property the version\'s cards name as follower')
  }

  if (file.aims !== undefined) checkAims(file.aims, [characterTable, String(foes.table)])

  list(file.mirror, 'mirror').forEach((raw, n) => {
    const at = `mirror.${n}`
    const m = object(raw, at, MIRROR_KEYS)
    if (!context.live.character.includes(String(m.live))) say(`${at}.live`, `"${String(m.live)}" is no live property of a character`)
    const kinds = ['value', 'condition', 'conditions', 'colours', 'when'].filter((k) => m[k] !== undefined)
    if (kinds.length !== 1) say(at, 'follows one of value, condition, conditions, colours or when')
    if (m.value !== undefined) prop(characterTable, m.value, `${at}.value`)
    if (m.when !== undefined) { prop(characterTable, m.when, `${at}.when`); text(m.set, `${at}.set`) }
    if (m.condition !== undefined && !conditions.includes(String(m.condition))) say(`${at}.condition`, `"${String(m.condition)}" is no condition`)
    if (m.colours !== undefined) {
      for (const [colour, value] of Object.entries(object(m.colours, `${at}.colours`))) prop(characterTable, value, `${at}.colours.${colour}`)
      if (m.apart !== undefined) prop(characterTable, m.apart, `${at}.apart`)
    }
  })
  list(file.table, 'table').forEach((raw, n) => {
    const t = object(raw, `table.${n}`, ['live', 'game'])
    if (!context.live.table.includes(String(t.live))) say(`table.${n}.live`, `"${String(t.live)}" is no live property of the table`)
    game(t.game, `table.${n}.game`)
  })
  for (const key of ['bag', 'pot'] as const) {
    if (file[key] === undefined) continue
    for (const [colour, name] of Object.entries(object(file[key], key))) game(name, `${key}.${colour}`)
  }
  if (file.apart !== undefined) {
    const a = object(file.apart, 'apart', ['held', 'pot'])
    game(a.held, 'apart.held')
    game(a.pot, 'apart.pot')
  }
  if (file.once !== undefined) {
    for (const [what, name] of Object.entries(object(file.once, 'once', ['draw', 'crewAllIn']))) {
      game(name, `once.${what}`)
      if ((gameProps[String(name)] as Obj | undefined)?.type !== 'boolean') say(`once.${what}`, 'is a boolean')
    }
  }
  if (file.gmActions !== undefined) {
    for (const name of list(file.gmActions, 'gmActions')) action(name, 'gmActions')
  }
  if (file.agree !== undefined) {
    for (const [name, raw] of Object.entries(object(file.agree, 'agree'))) {
      action(name, `agree.${name}`)
      const words = object(raw, `agree.${name}`, ['ask', 'yes', 'no'])
      for (const k of ['ask', 'yes', 'no']) text(words[k], `agree.${name}.${k}`)
      if (Array.isArray(file.gmActions) && file.gmActions.includes(name)) say(`agree.${name}`, 'is only the GM\'s, so nobody else can ask for it')
    }
  }
  if (file.answers !== undefined) {
    for (const [name, answered] of Object.entries(object(file.answers, 'answers'))) {
      action(name, `answers.${name}`)
      const own = actions[name] as Obj | undefined
      if (own && (own.timing !== 'any-time' || own.many !== undefined)) say(`answers.${name}`, 'is an any-time action for one')
      if (!list(answered, `answers.${name}`).length) say(`answers.${name}`, 'lists at least one action it answers')
      for (const other of Array.isArray(answered) ? answered : []) action(other, `answers.${name}`)
    }
  }
  list(file.setup, 'setup').forEach((raw, n) => {
    const s = object(raw, `setup.${n}`, ['game', 'label', 'options'])
    game(s.game, `setup.${n}.game`)
    text(s.label, `setup.${n}.label`)
    const allowed = (gameProps[String(s.game)] as Obj | undefined)?.options
    for (const option of Object.keys(object(s.options, `setup.${n}.options`))) {
      if (!Array.isArray(allowed) || !allowed.includes(option)) say(`setup.${n}.options.${option}`, 'is one of the game property\'s options')
    }
  })
  list(file.byHand, 'byHand').forEach((raw, n) => {
    const b = object(raw, `byHand.${n}`, ['game', 'label'])
    game(b.game, `byHand.${n}.game`)
    text(b.label, `byHand.${n}.label`)
  })
  for (const [table, rules] of Object.entries(object(file.correct ?? {}, 'correct'))) {
    if (tables[table]?.object !== 'entity') say(`correct.${table}`, `"${table}" is no Entity table of the version`)
    list(rules, `correct.${table}`).forEach((raw, n) => {
      const r = object(raw, `correct.${table}.${n}`, ['value', 'of', 'label', 'has'])
      prop(table, r.value, `correct.${table}.${n}.value`)
      prop(table, r.of, `correct.${table}.${n}.of`)
      if (r.has !== undefined) prop(table, r.has, `correct.${table}.${n}.has`)
      text(r.label, `correct.${table}.${n}.label`)
    })
  }
  // Every part of an action's `when` that must hold by itself.
  const partsOf = (f: Formula): Formula[] => (f.kind === 'binary' && f.op === 'and' ? [...partsOf(f.left), ...partsOf(f.right)] : [f])
  const parsed = (v: unknown): Formula | undefined => {
    try { return parseFormula(String(v)) } catch { return undefined }
  }
  const keyOf = (v: unknown) => JSON.stringify(parsed(v))
  const asked = new Set((Object.values(actions) as Obj[]).flatMap((a) => {
    const when = a.when === undefined ? undefined : parsed(a.when)
    return when ? partsOf(when).map((f) => JSON.stringify(f)) : []
  }))
  for (const [table, raw] of Object.entries(object(file.turns ?? {}, 'turns'))) {
    const at = `turns.${table}`
    if (tables[table]?.object !== 'entity') say(at, `"${table}" is no Entity table of the version`)
    const rule = object(raw, at, ['spend', 'also', 'waitFor', 'beside', 'move', 'stride', 'passes', 'unlock', 'groups', 'needs'])
    const named = (key: 'spend' | 'also') => list(rule[key] ?? [], `${at}.${key}`).map((s, n) => {
      const spend = object(s, `${at}.${key}.${n}`, key === 'spend' ? ['value', 'label', 'extra'] : ['value', 'label'])
      prop(table, spend.value, `${at}.${key}.${n}.value`)
      text(spend.label, `${at}.${key}.${n}.label`)
      return spend.value
    })
    const spends = named('spend')
    const waits = list(rule.spend ?? [], `${at}.spend`).filter((s, n) => {
      const { extra } = (isObject(s) ? s : {}) as Obj
      if (extra !== undefined && typeof extra !== 'boolean') say(`${at}.spend.${n}.extra`, 'is true or false')
      return extra !== true
    })
    if (!spends.length) say(`${at}.spend`, 'lists at least one value')
    else if (!waits.length) say(`${at}.spend`, 'has something the turn waits for: they can\'t all be extra')
    list(rule.groups ?? [], `${at}.groups`).forEach((raw, n) => {
      const g = object(raw, `${at}.groups.${n}`, ['label', 'from', 'trait'])
      text(g.label, `${at}.groups.${n}.label`)
      const fits = (Object.values(actions) as Obj[]).some((a) => (g.from === undefined || g.from === (isObject(a.grantedBy) ? Object.keys(a.grantedBy)[0] : a.grantedBy))
        && (g.trait === undefined || (Array.isArray(a.traits) && a.traits.includes(g.trait))))
      if (!fits) say(`${at}.groups.${n}`, 'fits no action of the version')
    })
    list(rule.needs ?? [], `${at}.needs`).forEach((raw, n) => {
      const need = object(raw, `${at}.needs.${n}`, ['when', 'why'])
      text(need.why, `${at}.needs.${n}.why`)
      if (!asked.has(keyOf(need.when))) say(`${at}.needs.${n}.when`, `no action asks "${String(need.when)}"`)
    })
    const values = [...spends, ...named('also')]
    if (new Set(values).size !== values.length) say(at, 'names each value once')
    const timing = (name: unknown) => (actions[String(name)] as Obj | undefined)?.timing
    for (const name of rule.waitFor === undefined ? [] : list(rule.waitFor, `${at}.waitFor`)) {
      action(name, `${at}.waitFor`)
      if (timing(name) !== 'any-time') say(`${at}.waitFor`, `"${String(name)}" is an any-time action`)
    }
    if (rule.beside !== undefined) {
      const b = object(rule.beside, `${at}.beside`, ['label', 'value', 'options'])
      text(b.label, `${at}.beside.label`)
      prop(table, b.value, `${at}.beside.value`)
      list(b.options, `${at}.beside.options`).forEach((o, n) => {
        const where = `${at}.beside.options.${n}`
        const option = object(o, where, ['action', 'label', 'is'])
        action(option.action, `${where}.action`)
        if (timing(option.action) !== 'any-time') say(`${where}.action`, `"${String(option.action)}" is an any-time action`)
        text(option.label, `${where}.label`)
        text(option.is, `${where}.is`)
      })
    }
    if (rule.stride !== undefined) prop(table, rule.stride, `${at}.stride`)
    if (rule.passes !== undefined) prop(table, rule.passes, `${at}.passes`)
    for (const key of ['move', 'unlock'] as const) {
      if (rule[key] === undefined) continue
      action(rule[key], `${at}.${key}`)
      const taken = actions[String(rule[key])] as Obj | undefined
      if (taken && (taken.timing === 'any-time' || taken.each !== undefined || taken.many !== undefined || /\btarget\b/.test(String(taken.when ?? '')))) say(`${at}.${key}`, 'is taken on a turn, and aimed at nobody')
    }
  }
  if (file.practice !== undefined) {
    const p = object(file.practice, 'practice', ['action', 'dummy', 'game', 'target', 'amounts', 'choices'])
    action(p.action, 'practice.action')
    for (const name of Object.keys(object(p.dummy, 'practice.dummy'))) prop(String(foes.table), name, `practice.dummy.${name}`)
    if (p.game !== undefined) for (const name of Object.keys(object(p.game, 'practice.game'))) game(name, `practice.game.${name}`)
    const t = object(p.target, 'practice.target', ['value', 'label', 'default', 'min', 'max'])
    prop(String(foes.table), t.value, 'practice.target.value')
    text(t.label, 'practice.target.label')
    for (const k of ['default', 'min', 'max']) whole(t[k], `practice.target.${k}`)
    list(p.amounts, 'practice.amounts').forEach((raw, n) => {
      const m = object(raw, `practice.amounts.${n}`, ['value', 'label', 'max'])
      prop(characterTable, m.value, `practice.amounts.${n}.value`)
      text(m.label, `practice.amounts.${n}.label`)
      whole(m.max, `practice.amounts.${n}.max`)
    })
    list(p.choices, 'practice.choices').forEach((raw, n) => {
      const c = object(raw, `practice.choices.${n}`, ['label', 'options'])
      text(c.label, `practice.choices.${n}.label`)
      list(c.options, `practice.choices.${n}.options`).forEach((option, k) => {
        const o = object(option, `practice.choices.${n}.options.${k}`, ['label', 'set'])
        text(o.label, `practice.choices.${n}.options.${k}.label`)
        for (const name of Object.keys(object(o.set, `practice.choices.${n}.options.${k}.set`))) prop(characterTable, name, `practice.choices.${n}.options.${k}.set.${name}`)
      })
    })
  }
  const alone = object(file.byItself ?? {}, 'byItself', ['rounds', 'turns', 'end', 'draws'])
  for (const k of ['rounds', 'turns', 'end']) if (alone[k] !== undefined && typeof alone[k] !== 'boolean') say(`byItself.${k}`, 'is true or false')
  for (const [side, how] of Object.entries(object(alone.draws ?? {}, 'byItself.draws'))) {
    if (!sides.includes(side)) say('byItself.draws', `no Side "${side}"`)
    if (!(DRAWS as readonly unknown[]).includes(how)) say(`byItself.draws.${side}`, `is one of ${DRAWS.join(', ')}`)
  }
  // Rounds, turns and hands to draw are the card turn order's.
  if ((alone.rounds || alone.turns || alone.draws) && version.turnOrder !== 'card-hands') say('byItself', 'rounds, turns and draws need the card-hands turn order')
  if (file.arrivals !== undefined && !(ARRIVALS as readonly unknown[]).includes(file.arrivals)) say('arrivals', `is one of ${ARRIVALS.join(', ')}`)
  if (file.targetRolls !== undefined) {
    const t = object(file.targetRolls, 'targetRolls', ['game', 'is', 'label'])
    game(t.game, 'targetRolls.game')
    text(t.is, 'targetRolls.is')
    text(t.label, 'targetRolls.label')
  }
  for (const [table, rules] of Object.entries(object(file.show, 'show'))) {
    if (tables[table]?.object !== 'entity') say(`show.${table}`, `"${table}" is no Entity table of the version`)
    list(rules, `show.${table}`).forEach((raw, n) => {
      const r = object(raw, `show.${table}.${n}`, ['value', 'of', 'label', 'column', 'gmOnly', 'when', 'knows', 'has', 'once'])
      prop(table, r.value, `show.${table}.${n}.value`)
      if (r.of !== undefined) prop(table, r.of, `show.${table}.${n}.of`)
      text(r.label, `show.${table}.${n}.label`)
      if (r.has !== undefined) prop(table, r.has, `show.${table}.${n}.has`)
      if (r.once !== undefined) {
        prop(table, r.once, `show.${table}.${n}.once`)
        if (r.gmOnly !== true) say(`show.${table}.${n}.once`, 'is for a gmOnly value: any other is everyone\'s already')
      }
      if (r.knows !== undefined) {
        if (!conditions.includes(String(r.knows))) say(`show.${table}.${n}.knows`, `"${String(r.knows)}" is no condition`)
        if (r.gmOnly !== undefined) say(`show.${table}.${n}.gmOnly`, 'is for a value no player is sent, whatever they know')
      }
      if (r.when !== undefined) {
        const w = object(r.when, `show.${table}.${n}.when`, ['game', 'is'])
        game(w.game, `show.${table}.${n}.when.game`)
        text(w.is, `show.${table}.${n}.when.is`)
      }
    })
  }
  /** Every action's reach gives nothing but bands of the version's map, whatever its table's rows and formulas say. */
  function checkAims(raw: unknown, sideTables: string[]) {
    const aims = object(raw, 'aims', ['unknown', 'actions'])
    if (aims.unknown !== undefined) text(aims.unknown, 'aims.unknown')
    const pieces = isObject(version.map) && isObject(version.map.pieces) ? version.map.pieces : {}
    const bands = (Array.isArray(pieces.ranges) ? pieces.ranges : []).map((b) => (isObject(b) ? String(b.id) : ''))
    const known = (v: unknown, at: string) => {
      if (v !== aims.unknown && !bands.includes(String(v))) say(at, `"${String(v)}" is no range of the version's map`)
    }
    /** Checks what a formula can give, following the properties it reads. */
    const gives = (e: Formula, table: string, at: string, seen: string[]): void => {
      if (e.kind === 'string') return known(e.value, at)
      if (e.kind === 'call' && e.fn === 'if') { for (const branch of e.args.slice(1)) gives(branch, table, at, seen); return }
      if (e.kind !== 'name') return say(at, 'gives a range by its id, a property that holds one, or if() of those')
      const [first, column] = e.name.split('.') as [string, string?]
      const decl = propsOf(table)[first] as Obj | undefined
      if (!decl) return say(at, `"${first}" is no property of ${table}`)
      const holder = column === undefined ? table : String(decl.table)
      const own = column === undefined ? decl : propsOf(holder)[column] as Obj | undefined
      if (!own) return say(at, `"${e.name}" is no property of ${holder}`)
      const key = `${holder}.${column ?? first}`
      if (seen.includes(key)) return
      if (own.type === 'formula') {
        try { return gives(parseFormula(String(own.value)), holder, at, [...seen, key]) } catch (error) {
          if (!(error instanceof FormulaError)) throw error
          return say(at, error.message)
        }
      }
      if (own.type !== 'string' || !Array.isArray(own.options)) return say(at, `"${e.name}" lists its options, each a range`)
      for (const option of own.options) known(option, at)
    }
    for (const [name, rule] of Object.entries(object(aims.actions, 'aims.actions'))) {
      const at = `aims.actions.${name}`
      action(name, at)
      const r = object(rule, at, ['reach', 'shape', 'size', 'angle', 'stays'])
      if (r.shape !== undefined && !(AIM_SHAPES as readonly unknown[]).includes(r.shape)) say(`${at}.shape`, `is one of ${AIM_SHAPES.join(', ')}`)
      if ((r.shape === 'burst' || r.shape === 'strip') !== (r.size !== undefined)) say(`${at}.size`, 'is a burst\'s size or a strip\'s length, and only theirs')
      if ((r.shape === 'strip') !== (r.stays !== undefined)) say(`${at}.stays`, 'is what a strip does while it stays, and only a strip\'s')
      if (r.stays !== undefined) {
        const w = object(r.stays, `${at}.stays`, ['does', 'only', 'rounds'])
        if (!(WALL_DOES as readonly unknown[]).includes(w.does)) say(`${at}.stays.does`, `is one of ${WALL_DOES.join(', ')}`)
        if (w.only !== undefined && w.only !== 'foes') say(`${at}.stays.only`, 'is foes, or left out for everyone')
        if (w.rounds !== undefined && !(Number.isInteger(w.rounds) && Number(w.rounds) >= 1)) say(`${at}.stays.rounds`, 'is a whole number from 1')
      }
      if (r.size !== undefined) {
        whole(r.size, `${at}.size`)
        const hex = isObject(pieces.measure) ? Number(pieces.measure.hex) : 1
        if (Number(r.size) % hex !== 0) say(`${at}.size`, `is a whole number of hexes, each ${hex}`)
      }
      if ((r.shape === 'cone') !== (r.angle !== undefined)) say(`${at}.angle`, 'is how many degrees wide a cone is, and only a cone\'s')
      if (r.angle !== undefined && !(Number.isInteger(r.angle) && Number(r.angle) >= 60 && Number(r.angle) <= 180)) say(`${at}.angle`, 'is a whole number from 60 to 180')
      if (r.shape !== undefined && r.shape !== 'burst' && r.reach === undefined) say(`${at}.reach`, `is how far ${r.shape === 'around' ? 'it covers' : r.shape === 'strip' ? 'off it may start' : `the ${String(r.shape)} runs`}`)
      if (r.shape === 'strip' && isObject(actions[name]) && ((actions[name] as Obj).many !== undefined || /\btarget\b/.test(String((actions[name] as Obj).when)))) say(`${at}.shape`, 'is for an action aimed at nobody')
      if (r.shape !== undefined && r.shape !== 'strip' && isObject(actions[name]) && (actions[name] as Obj).many === undefined) say(`${at}.shape`, 'is for an action with many targets')
      if (r.reach === undefined) continue
      let parsed: Formula
      try { parsed = parseFormula(String(r.reach)) } catch (error) {
        if (!(error instanceof FormulaError)) throw error
        say(`${at}.reach`, error.message)
        continue
      }
      // Either side's table may act, so it is held to those that have what it names, and one must.
      const names = namesIn(parsed).names.map((n) => n.split('.')[0]!)
      const fit = sideTables.filter((t) => names.every((n) => Object.hasOwn(propsOf(t), n)))
      if (!fit.length) say(`${at}.reach`, `reads what neither ${sideTables.join(' nor ')} has`)
      for (const table of names.length ? fit : fit.slice(0, 1)) gives(parsed, table, `${at}.reach`, [])
    }
  }

  const labels = object(file.labels, 'labels', ['suits', 'cards', 'dice', 'degrees', 'target', 'actions', 'joker', 'extraTurn', 'draw', 'won'])
  object(labels.suits, 'labels.suits')
  if (labels.cards !== undefined) {
    const cards = object(labels.cards, 'labels.cards', ['name', 'ranks', 'suits'])
    if (typeof cards.name !== 'string' || !cards.name.includes('{rank}') || !cards.name.includes('{suit}')) say('labels.cards.name', 'is text with {rank} and {suit} in it')
    const economy = isObject(version.actionEconomy) ? version.actionEconomy : {}
    const rules = isObject(economy.cards) ? economy.cards : {}
    const deck = isObject(rules.deck) ? rules.deck : {}
    const has = (list: 'ranks' | 'suits', id: string) => Array.isArray(deck[list]) && deck[list].includes(id)
    for (const [rank, name] of Object.entries(object(cards.ranks ?? {}, 'labels.cards.ranks'))) {
      if (!has('ranks', rank)) say(`labels.cards.ranks.${rank}`, `the deck has no rank "${rank}"`)
      text(name, `labels.cards.ranks.${rank}`)
    }
    const suits = object(cards.suits, 'labels.cards.suits')
    for (const [suit, raw] of Object.entries(suits)) {
      if (!has('suits', suit)) say(`labels.cards.suits.${suit}`, `the deck has no suit "${suit}"`)
      const s = object(raw, `labels.cards.suits.${suit}`, ['name', 'ink'])
      text(s.name, `labels.cards.suits.${suit}.name`)
      if (typeof s.ink !== 'string' || !/^#[0-9a-f]{6}$/i.test(s.ink)) say(`labels.cards.suits.${suit}.ink`, 'is a colour, #rrggbb')
    }
    for (const suit of Array.isArray(deck.suits) ? deck.suits : []) if (!Object.hasOwn(suits, String(suit))) say(`labels.cards.suits.${String(suit)}`, 'is missing')
  }
  for (const [look, raw] of Object.entries(object(labels.dice ?? {}, 'labels.dice'))) {
    const at = `labels.dice.${look}`
    const l = object(raw, at, ['name', 'body', 'number'])
    text(l.name, `${at}.name`)
    for (const k of ['body', 'number']) if (typeof l[k] !== 'string' || !/^#[0-9a-f]{6}$/i.test(l[k])) say(`${at}.${k}`, 'is a colour, #rrggbb')
  }
  if (labels.degrees !== undefined) {
    const ids = list(labels.degrees, 'labels.degrees').map((raw, i) => {
      const at = `labels.degrees.${i}`
      // The roller's own list may be used as it is, so what else is in one is not checked here.
      const d = isObject(raw) ? raw : {}
      for (const k of ['id', 'label']) text(d[k], `${at}.${k}`)
      if (!TONES.includes(d.tone as Tone)) say(`${at}.tone`, `is one of ${TONES.join(', ')}`)
      return d.id
    })
    if (new Set(ids).size !== ids.length) say('labels.degrees', 'names one twice')
  }
  if (labels.target !== undefined) text(labels.target, 'labels.target')
  for (const [name, raw] of Object.entries(object(labels.actions ?? {}, 'labels.actions'))) {
    const at = `labels.actions.${name}`
    action(name, at)
    const said = object(raw, at, ['name', 'about', 'cost'])
    for (const k of ['name', 'about', 'cost']) if (said[k] !== undefined) text(said[k], `${at}.${k}`)
  }
  for (const k of ['joker', 'extraTurn', 'draw']) text(labels[k], `labels.${k}`)
  const won = object(labels.won, 'labels.won')
  for (const side of sides) text(won[String(side)], `labels.won.${String(side)}`)
}
