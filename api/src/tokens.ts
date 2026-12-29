// A GameSet's token rules (VTTER-217): the bag, gaining and spending, bets, staking everything, the table's pot and the
// tokens held apart. Which tokens there are, what they are worth and what each rule is called are the GameSet's own
// (data/gamesets/<id>/tokens.json, through shipped.json, and the live property it names), so this file names none of
// them. Pure, with an injectable RNG: shared by the API and the app.
//
// Dice aren't rolled here. In a fight and on a check the dice settle a bet; anywhere else the Game Master says how it went, and this
// moves the tokens to match. A player only ever takes a use from the menu (VTTER-374, token-menu.ts).
import shipped from '../../data/gamesets/shipped.json'
import { checkTokens } from '../../tools/importer/src/gameset/tokens.ts'
import { emptyTokens, liveDefinition, tokenCount, tokenWorth, DEFAULT_GAMESET, type LiveDefinition, type LiveProp } from './live-props.ts'
import { fail } from './sheet.ts'

export type Counts = Record<string, number>
export type Rng = () => number

/**
 * What is kept beside the pot's own value: the tokens each character lost into a pot that is a number, those held apart,
 * and what can be done only once an adventure and has been (VTTER-281). A pot of tokens holds its own.
 */
export interface Pot { lost: Record<string, Counts>; apart: number; used?: Once[] }
export const emptyPot = (): Pot => ({ lost: {}, apart: 0 })

/** What happens once an adventure: the pot's draw, and everyone staking everything together. */
export const ONCE = ['draw', 'crewAllIn'] as const
export type Once = (typeof ONCE)[number]

/**
 * How a use is taken (VTTER-374): the fight action that does it, why it can't be used away from a fight, or that away from one the
 * token is taken and the table applies it. One with only a `hint` is offered by itself, when it matters.
 */
export interface Usage { action?: string; hint?: string; away?: string; byTable?: boolean }
export interface MenuItem extends Usage { id: string; label: string; text: string }
/** What a character may spend on: for tokens worth `cost` together, or for one of `colour` or a dearer one. */
export interface SpendItem extends Usage { id: string; cost?: number; colour?: string; effect: string }
/** A way to take tokens: one of a colour, or, with no colour, `count` (1 if left out) drawn at random from the bag. */
export interface Gain { id?: string; colour?: string; count?: number; label: string }
/** What a request and the roller name a gain by. */
export const gainId = (g: Gain): string => g.id ?? g.colour!
/** Something a pot of tokens pays for with one token of this colour, or of one worth more. */
export interface PotSpend { id: string; colour: string; label: string }

export interface TokensDef {
  gameSet: string
  /** The live `tokens` property these rules are about. */
  prop: LiveProp
  /** The table's property the pot is: a `count`, or `tokens` of these colours. None: what is lost goes back to the bag. */
  pot?: LiveProp
  potRules?: {
    /** One token for every `per` of these at the table, rounded up, or `each` tokens for every one of them. */
    draw?: { of: 'characters' | 'players'; per?: number; each?: number; label: string }
    gain?: Gain[]
    spend?: { label: string; items: PotSpend[] }
  }
  award?: { label: string; potLabel: string }
  crewAllIn?: Usage & { label: string; min: number; text: string; results: Record<'won' | 'lost', string> }
  /** How many of each colour the bag starts with. */
  bag: Counts
  sessionDraw: number
  cap: { base: number; perLevel: number; levels: { min: number; max: number } }
  gain: Gain[]
  /** What the tokens every character holds together are called, shown beside the pot. */
  total?: { label: string }
  /** A token taken by itself, for each one a live property goes up by. */
  onGain?: { property: string; colour: string; label: string }[]
  spend: { label: string; heading?: string; items: SpendItem[] }
  bet: {
    label: string; heading?: string; spendLabel: string; results: Record<BetResult, string>
    /** Why none can be made away from a fight, and what is said of a colour that is never bet. */
    none?: string; away?: string
    colours: Record<string, { text: string; spendOnly?: boolean; action?: string; also?: { action: string; label: string }[] }>
  }
  allIn: Usage & { label: string; min: number; text: string; results: Record<'won' | 'lost', string> }
  /** What the pot may stake on a foe's roll. Each costs its colour's worth; one that is only spent is never won or kept. */
  gamble?: { label: string; spendLabel: string; results: Record<GambleResult, string>; colours: Record<string, { text: string; spendOnly?: boolean }> }
  menu: { label: string; heading?: string; items: MenuItem[] }
  villainMenu: { label: string; items: MenuItem[] }
  loot?: { label: string }
  session: { label: string }
}

/**
 * Reads a GameSet's tokens.json against its live properties. Throws on anything the importer's check refuses
 * (`npm run gameset -- check` runs the same one), so a bad file fails its tests.
 */
export function readTokens(gameSet: string, file: unknown, live: LiveDefinition = liveDefinition(gameSet)): TokensDef {
  const problems: string[] = []
  const character = { live: { properties: live.character }, table: { properties: live.table } }
  checkTokens(file, { character }, (at, message) => problems.push(`${at}: ${message}`))
  if (problems.length) throw new Error(`${gameSet} tokens: ${problems.join('; ')}`)
  const raw = file as Omit<TokensDef, 'gameSet' | 'prop' | 'pot'> & { property: string; pot?: string }
  return { ...raw, gameSet, prop: live.character.find(p => p.id === raw.property)!, pot: live.table.find(p => p.id === raw.pot) }
}

const DEFINITIONS = new Map<string, TokensDef>(
  Object.entries(shipped.gameSets as Record<string, { tokens?: unknown }>)
    .filter(([, g]) => g.tokens)
    .map(([id, g]) => [id, readTokens(id, g.tokens)]),
)

/** A GameSet's token rules, or undefined if it has none. */
export const tokensDefinition = (gameSet: string = DEFAULT_GAMESET): TokensDef | undefined => DEFINITIONS.get(gameSet)

/** Adds a GameSet's token rules for a test, and returns the way to take them out again. */
export function registerTokensDefinition(def: TokensDef): () => void {
  DEFINITIONS.set(def.gameSet, def)
  return () => { DEFINITIONS.delete(def.gameSet) }
}

/** What is left in the bag once the tokens in hands and in the pot are out of it. */
export function bagLeft(def: TokensDef, out: Counts[]): Counts {
  return Object.fromEntries(def.prop.colours.map(c => [
    c.id, Math.max(0, (def.bag[c.id] ?? 0) - out.reduce((n, o) => n + (o[c.id] ?? 0), 0)),
  ]))
}

/** The tokens a pot holds out of the bag, whichever kind of pot it is. */
export const potHolds = (pot: number | Counts, extra: Pot): Counts[] => [...(typeof pot === 'number' ? [] : [pot]), ...Object.values(extra.lost)]

/**
 * A pot saved as a number, read as tokens (VTTER-281): the most valuable first, as far as the number and the bag go. The
 * same number and hands always give the same tokens, because a read doesn't save them.
 */
export function potFromNumber(def: TokensDef, worth: number, held: Counts[]): Counts {
  const left = bagLeft(def, held)
  const pot = emptyTokens(def.pot!)
  for (const c of [...def.prop.colours].sort((a, b) => b.worth - a.worth)) {
    const n = Math.min(left[c.id], Math.floor(worth / c.worth))
    pot[c.id] = n
    worth -= n * c.worth
  }
  return pot
}

/** The tokens a member's own change to the pot may leave in it, or why not: no more of a colour than the bag has. */
export function checkPot(def: TokensDef, pot: Counts, held: Counts[]): string | null {
  const left = bagLeft(def, held)
  const short = def.prop.colours.find(c => (pot[c.id] ?? 0) > left[c.id])
  return short ? `The bag has only ${left[short.id]} ${short.label.toLowerCase()} for ${def.pot!.label}` : null
}

/** Draws up to `n` tokens from the bag, each colour as likely as its share of what is left. */
export function drawFrom(def: TokensDef, bag: Counts, n: number, rng: Rng = Math.random): Counts {
  const left = { ...bag }
  const drawn: Counts = {}
  for (let i = 0; i < n; i++) {
    const total = def.prop.colours.reduce((sum, c) => sum + (left[c.id] ?? 0), 0)
    if (total === 0) break
    let at = Math.floor(rng() * total)
    const c = def.prop.colours.find(x => (at -= left[x.id] ?? 0) < 0)!
    left[c.id] -= 1
    drawn[c.id] = (drawn[c.id] ?? 0) + 1
  }
  return drawn
}

export const addCounts = (a: Counts, b: Counts, sign: 1 | -1 = 1): Counts => {
  const out = { ...a }
  for (const [k, n] of Object.entries(b)) out[k] = (out[k] ?? 0) + sign * n
  return out
}

/**
 * The tokens to hand over for a cost: worth at least it, with as little over as can be (none is given back), and then as
 * few tokens as can be. Null when the ones held aren't worth enough.
 */
export function payment(prop: LiveProp, held: Counts, cost: number): Counts | null {
  const found: { paid: Counts; worth: number; count: number }[] = []
  const walk = (i: number, paid: Counts, worth: number, count: number) => {
    if (worth >= cost) { found.push({ paid, worth, count }); return }
    const c = prop.colours[i]
    if (!c) return
    const most = Math.min(held[c.id] ?? 0, Math.ceil((cost - worth) / c.worth))
    for (let n = 0; n <= most; n++) walk(i + 1, n ? { ...paid, [c.id]: n } : paid, worth + n * c.worth, count + n)
  }
  walk(0, {}, 0, 0)
  found.sort((a, b) => a.worth - b.worth || a.count - b.count)
  return found[0]?.paid ?? null
}

/** The one token that pays this colour's price: the cheapest held worth at least that. Two never add up. */
export function potPays(prop: LiveProp, pot: Counts, colour: string): string | undefined {
  const price = prop.colours.find(c => c.id === colour)!.worth
  return prop.colours.filter(c => c.worth >= price && (pot[c.id] ?? 0) > 0).sort((a, b) => a.worth - b.worth)[0]?.id
}

/** The tokens a character hands over for something, or null when they can't pay for it. */
export function spendPays(prop: LiveProp, held: Counts, item: SpendItem): Counts | null {
  if (item.colour === undefined) return payment(prop, held, item.cost!)
  const paid = potPays(prop, held, item.colour)
  return paid === undefined ? null : { [paid]: 1 }
}

/** What something costs, in words: the colour's name, or how much worth. */
export const priceOf = (def: Pick<TokensDef, 'prop'>, item: SpendItem): string =>
  (item.colour === undefined ? String(item.cost) : def.prop.colours.find(c => c.id === item.colour)!.label)

/** How many tokens the pot draws for this many at the table. */
export const potDraws = (draw: { per?: number; each?: number }, counted: number): number => (draw.each ? counted * draw.each : Math.ceil(counted / draw.per!))

export const BET_RESULTS = ['won', 'rode', 'lost'] as const
export type BetResult = (typeof BET_RESULTS)[number]
export const GAMBLE_RESULTS = ['kept', 'hit', 'missed'] as const
export type GambleResult = (typeof GAMBLE_RESULTS)[number]

/** What a request may ask for. It names the action and what happened at the table, never the tokens that result. */
export type TokenAction =
  | { action: 'session' }
  | { action: 'gain'; characterId: string; id: string }
  | { action: 'spend'; characterId: string; id: string }
  | { action: 'bet'; characterId: string; colour: string; result: BetResult }
  | { action: 'allIn'; characterId: string; result: 'won' | 'lost' }
  | { action: 'menu'; characterId: string; id: string }
  | { action: 'gamble'; colour: string; result: GambleResult; characterId?: string }
  | { action: 'villain'; id: string }
  | { action: 'loot' }
  | { action: 'award'; characterId?: string }
  | { action: 'potGain'; id: string }
  | { action: 'potSpend'; id: string }
  | { action: 'crewAllIn'; characterId: string; result: 'won' | 'lost' }

/** A use taken from a token's own menu (VTTER-374): the one thing a player may ask of their tokens. The dice decide the rest. */
export interface TokenUse { action: 'use'; characterId: string; from: 'spend' | 'menu'; id: string; /** What it asks, answered in order, such as which of two things it heals. */ answers?: string[] }

export interface TokenTable {
  /** Every character's tokens in the Game, those swapped out included. */
  held: Record<string, Counts>
  /** The characters at the table now. */
  atTable: string[]
  /** Each one's cap, null for none. */
  caps: Record<string, number | null>
  /** The pot's value: a number, or its tokens. */
  pot: number | Counts
  extra: Pot
  /** What a pot that is a number starts a session at. */
  potStart: number
  /** How many players the Game has, everyone but its GM. */
  players: number
}

export interface TokenOutcome {
  held: Record<string, Counts>
  pot: number | Counts
  extra: Pot
  /** A short line for the table log, without the character's name. */
  what: string
  /** The character it was about, for the log line. */
  characterId?: string
  /** What the pot drew as the session started, if it did. */
  drew?: string
}

/** A refusal: the API answers 400 with the message. */
const no = (message: string): never => fail(message)

/** The table after one action, or a ValidationError saying why it can't be done. Nothing passed in is changed. */
export function applyTokens(def: TokensDef, req: TokenAction, t: TokenTable, rng: Rng = Math.random): TokenOutcome {
  const { prop } = def
  const apart = prop.apart?.id
  const held = { ...t.held }
  let pot = t.pot
  let extra: Pot = { ...t.extra, lost: { ...t.extra.lost } }
  const label = (colour: string) =>
    (prop.apart && colour === prop.apart.id ? prop.apart.label : prop.colours.find(c => c.id === colour)?.label ?? colour).toLowerCase()
  const room = (id: string) => (t.caps[id] ?? Infinity) - tokenCount(prop, held[id])
  const bag = () => bagLeft(def, [...Object.values(held), ...potHolds(pot, extra)])
  const into = def.pot ? ` to ${def.pot.label}` : ''
  const toPot = (id: string, lost: Counts) => {
    if (!def.pot) return
    if (typeof pot !== 'number') { pot = addCounts(pot, lost); return }
    pot = Math.min(def.pot.limit, pot + tokenWorth(prop, lost))
    extra.lost[id] = addCounts(extra.lost[id] ?? {}, lost)
  }
  /** The pot's tokens, or a refusal where the pot is a number or there is none. */
  const potTokens = (): Counts => (typeof pot === 'number' ? no('This game has no such pot') : pot)
  const used = (what: Once) => extra.used?.includes(what) ?? false
  const use = (what: Once) => { extra = { ...extra, used: [...(extra.used ?? []), what] } }
  const list = (tokens: Counts) => prop.colours.flatMap(c => (tokens[c.id] ? [`${tokens[c.id]} ${label(c.id)}`] : [])).join(', ')
  const mine = (id: string) => (t.atTable.includes(id) && held[id] ? held[id] : no('That character is not at this table'))
  const has = (id: string, colour: string) => { if ((mine(id)[colour] ?? 0) < 1) no(`No ${label(colour)} to use`) }
  const take = (id: string, colour: string) => { held[id] = addCounts(held[id], { [colour]: 1 }, -1) }
  const done = (what: string, characterId?: string): TokenOutcome => ({ held, pot, extra, what, characterId })

  switch (req.action) {
    case 'session': {
      let drew = ''
      // The pot draws first, once an adventure, from the same bag.
      const draw = def.potRules?.draw
      const counted = draw?.of === 'players' ? t.players : t.atTable.length
      // With nobody to count yet, the draw waits for the next session start.
      if (draw && counted > 0 && typeof pot !== 'number' && !used('draw')) {
        const drawn = drawFrom(def, bag(), potDraws(draw, counted), rng)
        pot = addCounts(pot, drawn)
        use('draw')
        drew = `${draw.label}: ${list(drawn) || 'none left'}`
      }
      for (const id of t.atTable) {
        const n = Math.min(def.sessionDraw, Math.max(0, room(id)))
        held[id] = addCounts(held[id], drawFrom(def, bag(), n, rng))
      }
      if (typeof pot === 'number') pot = t.potStart
      return { ...done(`${def.session.label}${drew && `. ${drew}`}`), ...(drew ? { drew } : {}) }
    }
    case 'gain': {
      const g = def.gain.find(x => gainId(x) === req.id) ?? no('No such gain')
      mine(req.characterId)
      if (room(req.characterId) < 1) no('Already at the cap')
      if (g.colour === undefined) {
        const drawn = drawFrom(def, bag(), Math.min(g.count ?? 1, room(req.characterId)), rng)
        if (!list(drawn)) no('The bag is empty')
        held[req.characterId] = addCounts(held[req.characterId], drawn)
        return done(`${g.label}: ${list(drawn)}`, req.characterId)
      }
      if (bag()[g.colour] < 1) no(`The bag has no ${label(g.colour)} left`)
      held[req.characterId] = addCounts(held[req.characterId], { [g.colour]: 1 })
      return done(g.label, req.characterId)
    }
    case 'spend': {
      const item = def.spend.items.find(x => x.id === req.id) ?? no('No such thing to spend on')
      const paid = spendPays(prop, mine(req.characterId), item)
        ?? no(item.colour === undefined ? `Not enough to spend ${item.cost}` : `No ${label(item.colour)} or better to spend`)
      held[req.characterId] = addCounts(held[req.characterId], paid, -1)
      return done(`${def.spend.label}${item.colour === undefined ? '' : ` (${list(paid)})`}: ${item.effect}`, req.characterId)
    }
    case 'bet': {
      // Own keys only: the colour comes from the request.
      const bet = Object.hasOwn(def.bet.colours, req.colour) ? def.bet.colours[req.colour] : no('That colour can\'t be bet')
      if (bet.spendOnly && req.result !== 'won') no('That one is spent, not bet')
      has(req.characterId, req.colour)
      const said = `${def.bet.label} (${label(req.colour)})`
      if (req.result === 'rode') return done(`${said} won, and kept`, req.characterId)
      take(req.characterId, req.colour)
      if (req.result === 'won') return done(bet.spendOnly ? `${said} spent` : `${said} won`, req.characterId)
      if (req.colour === apart) extra = { ...extra, apart: extra.apart + 1 }
      else toPot(req.characterId, { [req.colour]: 1 })
      return done(`${said} lost${into}`, req.characterId)
    }
    case 'allIn': {
      const now = mine(req.characterId)
      if (tokenCount(prop, now) < def.allIn.min) no(`${def.allIn.label} takes at least ${def.allIn.min}`)
      const all = Object.fromEntries(prop.colours.map(c => [c.id, now[c.id] ?? 0]))
      held[req.characterId] = addCounts(now, all, -1)
      if (req.result === 'lost') toPot(req.characterId, all)
      return done(`${def.allIn.label} ${req.result}${req.result === 'lost' ? into : ''}`, req.characterId)
    }
    case 'crewAllIn': {
      const crew = def.crewAllIn ?? no('This game has no such move')
      mine(req.characterId)
      if (used('crewAllIn')) no(`${crew.label} was already used this adventure`)
      if (t.atTable.some(id => tokenCount(prop, held[id] ?? {}) < crew.min)) no(`${crew.label} takes at least ${crew.min} from everyone`)
      use('crewAllIn')
      let staked: Counts = {}
      for (const id of t.atTable) {
        const all = Object.fromEntries(prop.colours.map(c => [c.id, held[id][c.id] ?? 0]))
        held[id] = addCounts(held[id], all, -1)
        staked = addCounts(staked, all)
        if (req.result === 'lost') toPot(id, all)
      }
      return done(`${crew.label} (${tokenCount(prop, staked)}): ${crew.results[req.result]}${req.result === 'lost' ? into : ''}`, req.characterId)
    }
    case 'award': {
      const award = def.award ?? no('This game has no awards')
      const id = req.characterId
      if (id === undefined) potTokens()
      else {
        mine(id)
        if (room(id) < 1) no('Already at the cap')
      }
      const drawn = drawFrom(def, bag(), 1, rng)
      if (!list(drawn)) no('The bag is empty')
      if (id === undefined) pot = addCounts(potTokens(), drawn)
      else held[id] = addCounts(held[id], drawn)
      return done(`${id === undefined ? award.potLabel : award.label}: ${list(drawn)}`, id)
    }
    case 'potGain': {
      const g = def.potRules?.gain?.find(x => gainId(x) === req.id) ?? no('No such gain')
      const now = potTokens()
      if (g.colour === undefined) {
        const drawn = drawFrom(def, bag(), g.count ?? 1, rng)
        if (!list(drawn)) no('The bag is empty')
        pot = addCounts(now, drawn)
        return done(`${g.label}: ${list(drawn)}`)
      }
      // With none of that colour left, the nearest in worth there is, the cheaper of two as near.
      const left = bag()
      const worth = prop.colours.find(c => c.id === g.colour)!.worth
      const colour = prop.colours.filter(c => left[c.id] > 0)
        .sort((a, b) => Math.abs(a.worth - worth) - Math.abs(b.worth - worth) || a.worth - b.worth)[0]?.id ?? no('The bag is empty')
      pot = addCounts(now, { [colour]: 1 })
      return done(`${g.label}: 1 ${label(colour)}`)
    }
    case 'potSpend': {
      const item = def.potRules?.spend?.items.find(x => x.id === req.id) ?? no('No such thing to spend on')
      const now = potTokens()
      const paid = potPays(prop, now, item.colour) ?? no(`${def.pot!.label} has no ${label(item.colour)} or better`)
      pot = addCounts(now, { [paid]: 1 }, -1)
      return done(`${def.potRules!.spend!.label} (${label(paid)}): ${item.label}`)
    }
    case 'menu': {
      const item = def.menu.items.find(x => x.id === req.id) ?? no('No such choice')
      has(req.characterId, apart!)
      take(req.characterId, apart!)
      return done(item.label, req.characterId)
    }
    case 'gamble': {
      const rules = def.gamble ?? no('This game has no gambles')
      const gamble = Object.hasOwn(rules.colours, req.colour) ? rules.colours[req.colour] : no('That colour can\'t be gambled')
      if (gamble.spendOnly && req.result !== 'hit') no('That one is spent, not gambled')
      // A pot of tokens gambles that very token; a number pays its worth.
      const cost = tokenWorth(prop, { [req.colour]: 1 })
      if (typeof pot === 'number' ? pot < cost : (pot[req.colour] ?? 0) < 1) no(typeof pot === 'number' ? 'The pot is too small' : `${def.pot!.label} has no ${label(req.colour)}`)
      const said = `${rules.label} (${label(req.colour)})`
      if (req.result === 'kept') return done(`${said}: kept`)
      pot = typeof pot === 'number' ? pot - cost : addCounts(pot, { [req.colour]: 1 }, -1)
      if (gamble.spendOnly) return done(`${said}: ${rules.spendLabel}`)
      if (req.result === 'hit' || req.characterId === undefined) return done(`${said}: back to the bag`)
      mine(req.characterId)
      if (room(req.characterId) < 1) no('Already at the cap: pick someone below it, or the bag')
      held[req.characterId] = addCounts(held[req.characterId], { [req.colour]: 1 })
      return done(`${said}: won by the target`, req.characterId)
    }
    case 'villain': {
      const item = def.villainMenu.items.find(x => x.id === req.id) ?? no('No such choice')
      if (extra.apart < 1) no('None was lost to the pot')
      extra = { ...extra, apart: extra.apart - 1 }
      return done(`${def.villainMenu.label}: ${item.label}`)
    }
    case 'loot': {
      const loot = def.loot ?? no('There is no pot to win')
      if (typeof pot !== 'number') {
        // Every token in the pot, the most valuable first, one each in turn while anyone has room; the rest to the bag.
        const share = [...prop.colours].sort((a, b) => b.worth - a.worth).flatMap(c => Array.from({ length: (pot as Counts)[c.id] ?? 0 }, () => c.id))
        for (let given = true; given && share.length;) {
          given = false
          for (const id of t.atTable) {
            if (!share.length || room(id) < 1) continue
            held[id] = addCounts(held[id], { [share.shift()!]: 1 })
            given = true
          }
        }
        pot = emptyTokens(def.pot!)
        return done(loot.label)
      }
      // Each loser first, then whoever else has room; anything over goes back to the bag.
      const give = (id: string, tokens: Counts): Counts => {
        const left = { ...tokens }
        for (const c of prop.colours) {
          const n = Math.max(0, Math.min(left[c.id] ?? 0, room(id)))
          held[id] = addCounts(held[id], { [c.id]: n })
          left[c.id] = (left[c.id] ?? 0) - n
        }
        return left
      }
      const over = Object.entries(extra.lost).map(([id, lost]) => (t.atTable.includes(id) ? give(id, lost) : lost))
      extra = { ...extra, lost: {} }
      for (let rest of over) for (const id of t.atTable) rest = give(id, rest)
      return done(loot.label)
    }
  }
}

/**
 * The tokens a character's own change earns by the GameSet's `onGain`: one for each item or point a property went up by,
 * as far as the cap and the bag allow. `held` includes this character's tokens after the change. Says what was taken.
 */
export function earnedTokens(
  def: TokensDef, before: Record<string, unknown>, after: Record<string, unknown>,
  id: string, t: Pick<TokenTable, 'held' | 'caps' | 'extra' | 'pot'>,
): { held: Counts; taken: string[] } {
  let held = t.held
  const taken: string[] = []
  const amount = (v: unknown) => (Array.isArray(v) ? v.length : typeof v === 'number' ? v : 0)
  for (const rule of def.onGain ?? []) {
    const gain = def.gain.find(g => g.colour === rule.colour)
    for (let n = amount(after[rule.property]) - amount(before[rule.property]); n > 0; n--) {
      const full = tokenCount(def.prop, held[id]) >= (t.caps[id] ?? Infinity)
      if (full || !bagLeft(def, [...Object.values(held), ...potHolds(t.pot, t.extra)])[rule.colour]) break
      held = { ...held, [id]: addCounts(held[id] ?? {}, { [rule.colour]: 1 }) }
      taken.push(gain?.label ?? rule.label)
    }
  }
  return { held: held[id] ?? {}, taken }
}
