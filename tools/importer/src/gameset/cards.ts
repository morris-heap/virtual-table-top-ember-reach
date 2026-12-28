/**
 * The `card-hands` turn order (VTTER-184, docs/object-model/rule-format.md#card-hands): the shape of a GameSet's
 * `actionEconomy.cards`, and its check. Cards are drawn to hands, one card is one turn, and the highest card goes first.
 * The table engine runs it (app/src/engine/gameset/cards.ts). Nothing here names any one game.
 */
import { FormulaError, parseFormula } from '../rules/formula.ts'

export interface CardsConfig {
  /** Ranks and suits from lowest to highest; a suit breaks a tie between equal ranks. Jokers rank above every card. */
  deck: { ranks: string[]; suits: string[]; jokers?: number }
  /**
   * A hand draws `base` cards, then makes `check` once: each `gain` whose margin the roll reaches adds its cards, up to
   * `max` in all.
   */
  draw: { check: string; base: number; gain: { margin: number; cards: number }[]; max: number }
  /** How many cards a hand may hold back for a later turn or an interrupt. */
  sleeves?: number
  /** Sides whose hands everyone sees. A card held back stays hidden from the other Sides. */
  openSides?: string[]
  /** Sides who may pass cards among themselves (VTTER-360). Left out, the `openSides` may, as before the two were apart. */
  passSides?: string[]
  /** Sides where identical Entities share one hand, and each acts once a round across its cards. */
  sharedSides?: string[]
  /** In a shared hand, each card played after the first also allows one action with this trait, by any member. */
  bonusTrait?: string
  /** Rules for some hands, read on the hand's first Entity. Every one that holds applies, in order. */
  hands?: HandRule[]
  /** An Entity Property naming the Entity on whose card this one acts, once a round. It draws no cards. */
  follower?: string
  /** An Entity Property counting the whole turns it takes straight after the one it is on, before anyone else acts (VTTER-359). */
  again?: string
  jokers?: {
    /** By Side: an effect on each Entity that takes a turn on a joker. */
    onPlay?: Record<string, string>
    /** By Side: an effect a hand may use once on a target, this round, for each joker it drew. */
    held?: Record<string, string>
  }
  /** By Side: what a surprised Side's hand draws for the surprise round if its draw check succeeds. Left out, nothing. */
  surprise?: Record<string, number>
  /** Two cards of one rank, held by two Entities, played together as one turn. */
  combos?: CombosConfig
}

/** The effects a combo card brings: `each` for both of the pair, `finisher` for the one who lands it. */
export interface ComboCell {
  each?: string
  finisher?: string
}

export interface CombosConfig {
  /** The ranks that pair, lowest first. Jokers pair when `jokers` is given. */
  ranks: string[]
  /** By Side: formulas, one of which must hold for both of a pair. A Side left out can't combo. */
  sides: Record<string, string[]>
  /** By suit: a cell for each of `ranks`, in order. Each card of a pair adds its suit's. */
  suits: Record<string, ComboCell[]>
  /** By rank: a cell the pair adds once, whatever its suits. */
  rank?: Record<string, ComboCell>
  /** What a pair of jokers does. */
  jokers?: ComboCell
}

/** Every effect the combos name, so the check knows the turn order starts them. */
export function comboEffects(combos: unknown): string[] {
  if (!isObject(combos)) return []
  const cells = [
    ...Object.values(isObject(combos.suits) ? combos.suits : {}).flatMap((list) => (Array.isArray(list) ? list : [])),
    ...Object.values(isObject(combos.rank) ? combos.rank : {}),
    combos.jokers,
  ]
  return cells.flatMap((cell) => (isObject(cell) ? [cell.each, cell.finisher].filter(isText) : []))
}

export interface HandRule {
  when: string
  /** Draws exactly this many, with no check. */
  fixed?: number
  /** A full turn for every member on every card, and no limit on the hand. */
  fullTurns?: boolean
  /** One more card for every this many Entities on other Sides, rounded up. */
  perOpposing?: number
  /** Its cards are played after every other card. */
  last?: boolean
  /** Once a round, after the last card, a further turn bought from a game Property. */
  /** Paid from a game Property, and with `back`, into another. */
  extraTurn?: { property: string; cost: number; back?: string }
}

type Obj = Record<string, unknown>
const isObject = (value: unknown): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value)
const isText = (value: unknown): value is string => typeof value === 'string' && value !== ''
const isCount = (value: unknown, least = 0) => Number.isInteger(value) && (value as number) >= least

export interface CardsContext {
  /** The names of the Sides, when the GameSet fixes them. */
  sides?: string[]
  checks: Obj
  effects: Obj
  game: Obj
  /** Every Property of every Entity table. */
  entity: Set<string>
}

export function checkCards(value: unknown, context: CardsContext, say: (at: string, message: string) => void): void {
  const at = 'actionEconomy.cards'
  if (!isObject(value)) return say(at, 'card-hands needs cards: { deck, draw, … }')
  const keys = (where: string, object: Obj, allowed: string[]) => {
    for (const key of Object.keys(object)) if (!allowed.includes(key)) say(where, `unknown key "${key}"`)
  }
  const count = (where: string, n: unknown, least = 0) => {
    if (!isCount(n, least)) say(where, `is a whole number, ${least} or more`)
  }
  const side = (where: string, name: unknown) => {
    if (!isText(name) || (context.sides && !context.sides.includes(name))) say(where, `no Side "${String(name)}"`)
  }
  keys(at, value, ['deck', 'draw', 'sleeves', 'openSides', 'passSides', 'sharedSides', 'bonusTrait', 'hands', 'follower', 'again', 'jokers', 'surprise', 'combos'])

  const { deck, draw } = value
  if (!isObject(deck)) say(`${at}.deck`, 'is { ranks, suits, jokers }')
  else {
    keys(`${at}.deck`, deck, ['ranks', 'suits', 'jokers'])
    for (const list of ['ranks', 'suits'] as const) {
      const names = deck[list]
      // A card is written `rank:suit`, and a joker `joker:n`.
      if (!Array.isArray(names) || !names.length || !names.every((n) => isText(n) && !n.includes(':') && n !== 'joker')
        || new Set(names).size !== names.length) say(`${at}.deck.${list}`, 'lists different names, lowest first')
    }
    if (deck.jokers !== undefined) count(`${at}.deck.jokers`, deck.jokers)
  }
  if (!isObject(draw)) say(`${at}.draw`, 'is { check, base, gain, max }')
  else {
    keys(`${at}.draw`, draw, ['check', 'base', 'gain', 'max'])
    const check = context.checks[String(draw.check)]
    if (!isObject(check)) say(`${at}.draw.check`, `no DiceCheck "${String(draw.check)}"`)
    else if (check.against === undefined) say(`${at}.draw.check`, 'the draw check needs "against", for its margin')
    count(`${at}.draw.base`, draw.base)
    count(`${at}.draw.max`, draw.max, 1)
    if (!Array.isArray(draw.gain)) say(`${at}.draw.gain`, 'lists { margin, cards }')
    else draw.gain.forEach((gain, i) => {
      if (!isObject(gain) || !Number.isInteger(gain.margin)) return say(`${at}.draw.gain[${i}]`, 'is { margin, cards }')
      count(`${at}.draw.gain[${i}].cards`, gain.cards, 1)
    })
  }
  if (value.sleeves !== undefined) count(`${at}.sleeves`, value.sleeves)
  for (const list of ['openSides', 'passSides', 'sharedSides'] as const) {
    if (value[list] === undefined) continue
    if (!Array.isArray(value[list])) say(`${at}.${list}`, 'lists Sides')
    else for (const name of value[list] as unknown[]) side(`${at}.${list}`, name)
  }
  if (value.bonusTrait !== undefined && !isText(value.bonusTrait)) say(`${at}.bonusTrait`, 'is an action trait')
  if (value.follower !== undefined && !context.entity.has(String(value.follower))) {
    say(`${at}.follower`, `no Entity has the Property "${String(value.follower)}"`)
  }
  if (value.again !== undefined && !context.entity.has(String(value.again))) {
    say(`${at}.again`, `no Entity has the Property "${String(value.again)}"`)
  }
  if (value.hands !== undefined) {
    if (!Array.isArray(value.hands)) say(`${at}.hands`, 'lists hand rules')
    else value.hands.forEach((rule, i) => {
      const here = `${at}.hands[${i}]`
      if (!isObject(rule) || !isText(rule.when)) return say(here, 'needs "when", a formula')
      keys(here, rule, ['when', 'fixed', 'fullTurns', 'perOpposing', 'last', 'extraTurn'])
      try {
        parseFormula(rule.when)
      } catch (error) {
        if (!(error instanceof FormulaError)) throw error
        say(`${here}.when`, error.message)
      }
      if (rule.fixed !== undefined) count(`${here}.fixed`, rule.fixed, 1)
      if (rule.perOpposing !== undefined) count(`${here}.perOpposing`, rule.perOpposing, 1)
      for (const flag of ['fullTurns', 'last'] as const) {
        if (rule[flag] !== undefined && typeof rule[flag] !== 'boolean') say(`${here}.${flag}`, 'is true or false')
      }
      const extra = rule.extraTurn
      if (extra !== undefined) {
        if (!isObject(extra) || !Object.hasOwn(context.game, String(extra.property))) say(`${here}.extraTurn`, 'is { property: <game Property>, cost }')
        else {
          keys(`${here}.extraTurn`, extra, ['property', 'cost', 'back'])
          count(`${here}.extraTurn.cost`, extra.cost, 1)
          if (extra.back !== undefined && !Object.hasOwn(context.game, String(extra.back))) say(`${here}.extraTurn.back`, 'is a game Property')
        }
      }
    })
  }
  if (value.jokers !== undefined) {
    if (!isObject(value.jokers)) say(`${at}.jokers`, 'is { onPlay, held }')
    else {
      keys(`${at}.jokers`, value.jokers, ['onPlay', 'held'])
      for (const [when, bySide] of Object.entries(value.jokers)) {
        if (!isObject(bySide)) say(`${at}.jokers.${when}`, 'names an effect for each Side')
        else for (const [name, effect] of Object.entries(bySide)) {
          side(`${at}.jokers.${when}`, name)
          if (!Object.hasOwn(context.effects, String(effect))) say(`${at}.jokers.${when}.${name}`, `no effect "${String(effect)}"`)
        }
      }
    }
  }
  if (value.combos !== undefined) checkCombos(value.combos, isObject(deck) ? deck : {}, context, say)
  if (value.surprise !== undefined) {
    if (!isObject(value.surprise)) say(`${at}.surprise`, 'gives a number of cards for each Side')
    else for (const [name, cards] of Object.entries(value.surprise)) {
      side(`${at}.surprise`, name)
      count(`${at}.surprise.${name}`, cards, 1)
    }
  }
}

function checkCombos(value: unknown, deck: Obj, context: CardsContext, say: (at: string, message: string) => void): void {
  const at = 'actionEconomy.cards.combos'
  if (!isObject(value)) return say(at, 'is { ranks, sides, suits, rank, jokers }')
  for (const key of Object.keys(value)) if (!['ranks', 'sides', 'suits', 'rank', 'jokers'].includes(key)) say(at, `unknown key "${key}"`)
  const listOf = (name: string): unknown[] => (Array.isArray(deck[name]) ? deck[name] as unknown[] : [])
  const ranks = Array.isArray(value.ranks) ? value.ranks : []
  if (!ranks.length || new Set(ranks).size !== ranks.length || !ranks.every((r) => listOf('ranks').includes(r))) {
    say(`${at}.ranks`, 'lists different ranks of the deck, lowest first')
  }
  const cell = (where: string, entry: unknown) => {
    if (!isObject(entry) || (entry.each === undefined && entry.finisher === undefined)) return say(where, 'is { each, finisher }, one or both')
    for (const [key, effect] of Object.entries(entry)) {
      if (key !== 'each' && key !== 'finisher') say(where, `unknown key "${key}"`)
      else if (!Object.hasOwn(context.effects, String(effect))) say(`${where}.${key}`, `no effect "${String(effect)}"`)
    }
  }
  if (!isObject(value.sides)) say(`${at}.sides`, 'gives the Sides that combo, each a list of formulas')
  else for (const [name, formulas] of Object.entries(value.sides)) {
    if (context.sides && !context.sides.includes(name)) say(`${at}.sides`, `no Side "${name}"`)
    if (!Array.isArray(formulas) || !formulas.length || !formulas.every(isText)) say(`${at}.sides.${name}`, 'lists formulas')
    else for (const formula of formulas as string[]) {
      try {
        parseFormula(formula)
      } catch (error) {
        if (!(error instanceof FormulaError)) throw error
        say(`${at}.sides.${name}`, error.message)
      }
    }
  }
  if (!isObject(value.suits)) say(`${at}.suits`, 'gives a cell for each rank, by suit')
  else for (const [suit, cells] of Object.entries(value.suits)) {
    if (!listOf('suits').includes(suit)) say(`${at}.suits`, `no suit "${suit}"`)
    if (!Array.isArray(cells) || cells.length !== ranks.length) say(`${at}.suits.${suit}`, 'lists one cell for each of ranks')
    else cells.forEach((entry, i) => cell(`${at}.suits.${suit}[${i}]`, entry))
  }
  if (value.rank !== undefined) {
    if (!isObject(value.rank)) say(`${at}.rank`, 'gives cells by rank')
    else for (const [rank, entry] of Object.entries(value.rank)) {
      if (!ranks.includes(rank)) say(`${at}.rank`, `"${rank}" doesn't pair`)
      cell(`${at}.rank.${rank}`, entry)
    }
  }
  if (value.jokers !== undefined) cell(`${at}.jokers`, value.jokers)
}

/**
 * A GameSet's turns.json as a whole definition, so it is checked and loaded as a version is. The file holds the version
 * keys its turn order needs; the header here stands in until a published version carries them.
 */
export function turnsDefinition(gameSet: string, file: object): Obj {
  const rules = Object.fromEntries(Object.entries(file).filter(([key]) => !key.startsWith('$')))
  return {
    gameSet, version: '0.0.0', notes: [{ text: 'The turn order.' }],
    playedFrom: ['adventure'], gm: 'required', movement: 'hex', dice: 'device', ...rules,
  }
}

/** The config, if `economy` has one shaped enough to read: for the checks that follow names through it. */
export function cardsOf(economy: unknown): Obj | undefined {
  return isObject(economy) && isObject(economy.cards) ? economy.cards : undefined
}
