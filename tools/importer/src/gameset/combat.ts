/**
 * A GameSet's combat.json (VTTER-36, ADR 0020): how a Game's characters and an adventure's foes become a fight run by the
 * table engine, and which live values follow it. `npm run gameset -- check` holds every GameSet's file to this, against
 * the version it names, and the app's engine (app/src/engine/gameset/fight.ts) reads it with these types. It reads the
 * file with its pointers already read (data/gamesets/fights.json). Nothing here names any one game.
 */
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
  /** A list of rows: the first item that names one by its id or an example picks it. `skip` passes items whose text holds it. */
  match?: { id: string; examples?: string }[]
  skip?: string
  /** `NdM + K` text read as its dice or its bonus. */
  dice?: 'dice' | 'bonus'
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
export interface ShowRule { value: string; of?: string; label: string; column?: string; gmOnly?: boolean }

export interface CombatDef {
  sides: [string, string]
  characters: { table: string; row: string; fields: Record<string, FieldRule> }
  foes: { table: string; fields: Record<string, FieldRule> }
  mirror: MirrorRule[]
  table: { live: string; game: string }[]
  bag?: Record<string, string>
  pot?: Record<string, string>
  apart?: { held: string; pot: string }
  /** What can be used once an adventure, by the live table's name for it (tokens.json), and the game flag that says it was. */
  once?: Record<string, string>
  /** Actions only whoever runs the table may set off, for anyone. */
  gmActions?: string[]
  setup: SetupRule[]
  byHand: ByHandRule[]
  targetRolls?: { game: string; is: string; label: string }
  show: Record<string, ShowRule[]>
  labels: { suits: Record<string, string>; cards?: CardLabels; joker: string; extraTurn: string; draw: string; won: Record<string, string> }
}

/** How a card is said and drawn. A rank with no name of its own is said as it is written. */
export interface CardLabels {
  /** With `{rank}` and `{suit}` in it. */
  name: string
  ranks?: Record<string, string>
  /** `ink` is the suit's colour on the card's light face, as #rrggbb. */
  suits: Record<string, { name: string; ink: string }>
}

/** What the check reads the file against: the version it runs and the GameSet's live properties. */
export interface CombatContext {
  /** The version file the fight runs, whole. */
  version: unknown
  /** The live properties' ids: a character's and the table's (character.json `live` and `table`). */
  live: { character: string[]; table: string[] }
}

const FIELD_KEYS = ['sheet', 'field', 'max', 'lookup', 'path', 'lower', 'slug', 'equals', 'then', 'else', 'contains', 'match', 'skip', 'dice', 'default']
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

  keys('', file, ['sides', 'characters', 'foes', 'mirror', 'table', 'bag', 'pot', 'apart', 'once', 'gmActions', 'setup', 'byHand', 'targetRolls', 'show', 'labels'])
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
      if (rule.match !== undefined && !Array.isArray(rule.match)) say(`${at}.${name}.match`, 'is a list of rows')
    }
  }

  const characters = object(file.characters, 'characters', ['table', 'row', 'fields'])
  entityTable(characters.table, 'characters.table')
  const characterTable = String(characters.table)
  text(characters.row, 'characters.row')
  if (typeof characters.row === 'string' && !isObject((tables[characterTable]?.rows as Obj | undefined)?.[characters.row])) {
    say('characters.row', `"${characters.row}" is no row of ${characterTable}`)
  }
  fields(characters.fields, 'characters.fields', characterTable)

  const foes = object(file.foes, 'foes', ['table', 'fields'])
  entityTable(foes.table, 'foes.table')
  fields(foes.fields, 'foes.fields', String(foes.table))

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
    const actions = isObject(version.actions) ? version.actions : {}
    for (const action of list(file.gmActions, 'gmActions')) if (!Object.hasOwn(actions, String(action))) say('gmActions', `no action "${String(action)}" in the version`)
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
  if (file.targetRolls !== undefined) {
    const t = object(file.targetRolls, 'targetRolls', ['game', 'is', 'label'])
    game(t.game, 'targetRolls.game')
    text(t.is, 'targetRolls.is')
    text(t.label, 'targetRolls.label')
  }
  for (const [table, rules] of Object.entries(object(file.show, 'show'))) {
    if (tables[table]?.object !== 'entity') say(`show.${table}`, `"${table}" is no Entity table of the version`)
    list(rules, `show.${table}`).forEach((raw, n) => {
      const r = object(raw, `show.${table}.${n}`, ['value', 'of', 'label', 'column', 'gmOnly'])
      prop(table, r.value, `show.${table}.${n}.value`)
      if (r.of !== undefined) prop(table, r.of, `show.${table}.${n}.of`)
      text(r.label, `show.${table}.${n}.label`)
    })
  }
  const labels = object(file.labels, 'labels', ['suits', 'cards', 'joker', 'extraTurn', 'draw', 'won'])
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
  for (const k of ['joker', 'extraTurn', 'draw']) text(labels[k], `labels.${k}`)
  const won = object(labels.won, 'labels.won')
  for (const side of sides) text(won[String(side)], `labels.won.${String(side)}`)
}
