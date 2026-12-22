// A GameSet's token rules (VTTER-217): the bag, gaining and spending, bets, staking everything, the table's pot and the
// tokens held apart. Which tokens there are, what they are worth and what each rule is called are the GameSet's own
// (data/gamesets/<id>/tokens.json, through shipped.json, and the live property it names), so this file names none of
// them. Pure, with an injectable RNG: shared by the API and the app.
//
// Dice aren't rolled here. A bet's result is said by the person who rolled, and this moves the tokens to match.
import shipped from '../../data/gamesets/shipped.json'
import { checkTokens } from '../../tools/importer/src/gameset/tokens.ts'
import { liveDefinition, tokenCount, tokenWorth, DEFAULT_GAMESET, type LiveProp } from './live-props.ts'
import { fail } from './sheet.ts'

export type Counts = Record<string, number>
export type Rng = () => number

/** What the pot holds beyond its number: the tokens each character lost into it, and those held apart. */
export interface Pot { lost: Record<string, Counts>; apart: number }
export const emptyPot = (): Pot => ({ lost: {}, apart: 0 })

export interface MenuItem { id: string; label: string; text: string }
export interface SpendItem { id: string; cost: number; effect: string }

export interface TokensDef {
  gameSet: string
  /** The live `tokens` property these rules are about. */
  prop: LiveProp
  /** The table's `count` property the pot is. */
  pot: LiveProp
  /** How many of each colour the bag starts with. */
  bag: Counts
  sessionDraw: number
  cap: { base: number; perLevel: number; levels: { min: number; max: number } }
  gain: { colour: string; label: string }[]
  /** A token taken by itself, for each one a live property goes up by. */
  onGain?: { property: string; colour: string; label: string }[]
  spend: { label: string; items: SpendItem[] }
  bet: { label: string; spendLabel: string; results: Record<BetResult, string>; colours: Record<string, { text: string; spendOnly?: boolean }> }
  allIn: { label: string; min: number; text: string; results: Record<'won' | 'lost', string> }
  /** What the pot may stake on a foe's roll. Each costs its colour's worth; one that is only spent is never won or kept. */
  gamble: { label: string; spendLabel: string; results: Record<GambleResult, string>; colours: Record<string, { text: string; spendOnly?: boolean }> }
  menu: { label: string; items: MenuItem[] }
  villainMenu: { label: string; items: MenuItem[] }
  loot: { label: string }
  session: { label: string }
}

/**
 * Reads a GameSet's tokens.json against its live properties. Throws on anything the importer's check refuses
 * (`npm run gameset -- check` runs the same one), so a bad file fails its tests.
 */
export function readTokens(gameSet: string, file: unknown): TokensDef {
  const live = liveDefinition(gameSet)
  const problems: string[] = []
  const character = { live: { properties: live.character }, table: { properties: live.table } }
  checkTokens(file, { character }, (at, message) => problems.push(`${at}: ${message}`))
  if (problems.length) throw new Error(`${gameSet} tokens: ${problems.join('; ')}`)
  const raw = file as Omit<TokensDef, 'gameSet' | 'prop' | 'pot'> & { property: string; pot: string }
  return { ...raw, gameSet, prop: live.character.find(p => p.id === raw.property)!, pot: live.table.find(p => p.id === raw.pot)! }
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

export const BET_RESULTS = ['won', 'rode', 'lost'] as const
export type BetResult = (typeof BET_RESULTS)[number]
export const GAMBLE_RESULTS = ['kept', 'hit', 'missed'] as const
export type GambleResult = (typeof GAMBLE_RESULTS)[number]

/** What a request may ask for. It names the action and what happened at the table, never the tokens that result. */
export type TokenAction =
  | { action: 'session' }
  | { action: 'gain'; characterId: string; colour: string }
  | { action: 'spend'; characterId: string; id: string }
  | { action: 'bet'; characterId: string; colour: string; result: BetResult }
  | { action: 'allIn'; characterId: string; result: 'won' | 'lost' }
  | { action: 'menu'; characterId: string; id: string }
  | { action: 'gamble'; colour: string; result: GambleResult; characterId?: string }
  | { action: 'villain'; id: string }
  | { action: 'loot' }

/** The actions only the GM may take; the rest are the character's player's or the GM's. */
export const GM_ACTIONS: TokenAction['action'][] = ['session', 'gamble', 'villain', 'loot']

export interface TokenTable {
  /** Every character's tokens in the Game, those swapped out included. */
  held: Record<string, Counts>
  /** The characters at the table now. */
  atTable: string[]
  /** Each one's cap, null for none. */
  caps: Record<string, number | null>
  pot: number
  extra: Pot
  /** What the pot starts a session at. */
  potStart: number
}

export interface TokenOutcome {
  held: Record<string, Counts>
  pot: number
  extra: Pot
  /** A short line for the table log, without the character's name. */
  what: string
  /** The character it was about, for the log line. */
  characterId?: string
}

/** A refusal: the API answers 400 with the message. */
const no = (message: string): never => fail(message)

/** The table after one action, or a ValidationError saying why it can't be done. Nothing passed in is changed. */
export function applyTokens(def: TokensDef, req: TokenAction, t: TokenTable, rng: Rng = Math.random): TokenOutcome {
  const { prop } = def
  const apart = prop.apart?.id
  const held = { ...t.held }
  let pot = t.pot
  let extra: Pot = { lost: { ...t.extra.lost }, apart: t.extra.apart }
  const label = (colour: string) =>
    (prop.apart && colour === prop.apart.id ? prop.apart.label : prop.colours.find(c => c.id === colour)?.label ?? colour).toLowerCase()
  const room = (id: string) => (t.caps[id] ?? Infinity) - tokenCount(prop, held[id])
  const bag = () => bagLeft(def, [...Object.values(held), ...Object.values(extra.lost)])
  const toPot = (id: string, lost: Counts) => {
    pot = Math.min(def.pot.limit, pot + tokenWorth(prop, lost))
    extra.lost[id] = addCounts(extra.lost[id] ?? {}, lost)
  }
  const mine = (id: string) => (t.atTable.includes(id) && held[id] ? held[id] : no('That character is not at this table'))
  const has = (id: string, colour: string) => { if ((mine(id)[colour] ?? 0) < 1) no(`No ${label(colour)} to use`) }
  const take = (id: string, colour: string) => { held[id] = addCounts(held[id], { [colour]: 1 }, -1) }
  const done = (what: string, characterId?: string): TokenOutcome => ({ held, pot, extra, what, characterId })

  switch (req.action) {
    case 'session': {
      for (const id of t.atTable) {
        const n = Math.min(def.sessionDraw, Math.max(0, room(id)))
        held[id] = addCounts(held[id], drawFrom(def, bag(), n, rng))
      }
      pot = t.potStart
      return done(def.session.label)
    }
    case 'gain': {
      const g = def.gain.find(x => x.colour === req.colour) ?? no('No such gain')
      mine(req.characterId)
      if (room(req.characterId) < 1) no('Already at the cap')
      if (bag()[g.colour] < 1) no(`The bag has no ${label(g.colour)} left`)
      held[req.characterId] = addCounts(held[req.characterId], { [g.colour]: 1 })
      return done(g.label, req.characterId)
    }
    case 'spend': {
      const item = def.spend.items.find(x => x.id === req.id) ?? no('No such thing to spend on')
      const paid = payment(prop, mine(req.characterId), item.cost) ?? no(`Not enough to spend ${item.cost}`)
      held[req.characterId] = addCounts(held[req.characterId], paid, -1)
      return done(`${def.spend.label}: ${item.effect}`, req.characterId)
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
      return done(`${said} lost to ${def.pot.label}`, req.characterId)
    }
    case 'allIn': {
      const now = mine(req.characterId)
      if (tokenCount(prop, now) < def.allIn.min) no(`${def.allIn.label} takes at least ${def.allIn.min}`)
      const all = Object.fromEntries(prop.colours.map(c => [c.id, now[c.id] ?? 0]))
      held[req.characterId] = addCounts(now, all, -1)
      if (req.result === 'lost') toPot(req.characterId, all)
      return done(`${def.allIn.label} ${req.result}${req.result === 'lost' ? ` to ${def.pot.label}` : ''}`, req.characterId)
    }
    case 'menu': {
      const item = def.menu.items.find(x => x.id === req.id) ?? no('No such choice')
      has(req.characterId, apart!)
      take(req.characterId, apart!)
      return done(item.label, req.characterId)
    }
    case 'gamble': {
      const gamble = Object.hasOwn(def.gamble.colours, req.colour) ? def.gamble.colours[req.colour] : no('That colour can\'t be gambled')
      if (gamble.spendOnly && req.result !== 'hit') no('That one is spent, not gambled')
      const cost = tokenWorth(prop, { [req.colour]: 1 })
      if (pot < cost) no('The pot is too small')
      const said = `${def.gamble.label} (${label(req.colour)})`
      if (req.result === 'kept') return done(`${said}: kept`)
      pot -= cost
      if (gamble.spendOnly) return done(`${said}: ${def.gamble.spendLabel}`)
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
      return done(def.loot.label)
    }
  }
}

/**
 * The tokens a character's own change earns by the GameSet's `onGain`: one for each item or point a property went up by,
 * as far as the cap and the bag allow. `held` includes this character's tokens after the change. Says what was taken.
 */
export function earnedTokens(
  def: TokensDef, before: Record<string, unknown>, after: Record<string, unknown>,
  id: string, t: Pick<TokenTable, 'held' | 'caps' | 'extra'>,
): { held: Counts; taken: string[] } {
  let held = t.held
  const taken: string[] = []
  const amount = (v: unknown) => (Array.isArray(v) ? v.length : typeof v === 'number' ? v : 0)
  for (const rule of def.onGain ?? []) {
    const gain = def.gain.find(g => g.colour === rule.colour)
    for (let n = amount(after[rule.property]) - amount(before[rule.property]); n > 0; n--) {
      const full = tokenCount(def.prop, held[id]) >= (t.caps[id] ?? Infinity)
      if (full || !bagLeft(def, [...Object.values(held), ...Object.values(t.extra.lost)])[rule.colour]) break
      held = { ...held, [id]: addCounts(held[id] ?? {}, { [rule.colour]: 1 }) }
      taken.push(gain?.label ?? rule.label)
    }
  }
  return { held: held[id] ?? {}, taken }
}
