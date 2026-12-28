// The `card-hands` turn order (VTTER-184): cards are drawn to hands, one card is one turn, and the highest goes first.
// A GameSet's `actionEconomy.cards` sets the deck, the draw, sleeves, shared hands and the rest
// (tools/importer/src/gameset/cards.ts). Every function is pure, as in battle.ts, and nothing here names any one game.
//
// A round: every hand draws (`drawHand`), then cards are played (`playable`, `playCard`, then `beginMember`, actions and
// `endMember` for each Entity on the card, then `finishCard`), then `endRound`. Two Entities holding a pair (`pairs`) may
// play both as one combined turn instead (`playCombo`). The raw state holds every hand and the
// deck, so anyone but whoever runs the table gets `cardView` instead.

import type { ComboCell, HandRule } from '../../../../tools/importer/src/gameset/cards.ts'
import { attempt, closeTurn, openTurn } from './battle.ts'
import type { Engine } from './load.ts'
import { type Ctx, RuleError, type Run } from './run.ts'
import type { Answer, BattleState, ByHand, CardPlay, CardState, Entity, Hand, Outcome, Rng, Space, Turn, TurnOrder } from './types.ts'

const JOKER = 'joker'

function config(engine: Engine) {
  if (!engine.cards) throw new RuleError('This GameSet doesn\'t play in cards')
  return engine.cards
}

function cardState(state: BattleState): CardState {
  if (!state.cards) throw new RuleError('The battle hasn\'t started')
  return state.cards
}

/** Runs `work` on a copy of the state, for the steps that ask nobody anything. */
function change(engine: Engine, state: BattleState, space: Space, rng: Rng, work: (run: Run, cards: CardState) => void): BattleState {
  if (state.over) throw new RuleError('The battle is over')
  return attempt(engine, state, space, rng, [], (run) => work(run, cardState(run.state))).state
}

function handOf(cards: CardState, key: string): Hand {
  const hand = cards.hands[key]
  if (!hand) throw new RuleError(`No hand "${key}"`)
  return hand
}

// --- Who holds a hand ---

const sideOf = (run: Run, e: Entity) => String(run.prop(e, 'side'))

/** The Entity this one follows, if it is in play. */
function leaderOf(run: Run, e: Entity): string | undefined {
  const property = run.engine.cards?.follower
  if (!property || !run.engine.tables[e.table]?.properties?.[property]) return undefined
  const leader = run.prop(e, property)
  return run.state.entities.some((other) => other.inPlay && other.id === leader && other.id !== e.id) ? String(leader) : undefined
}

/** How many more whole turns an Entity takes straight after the one it is on. */
function turnsOwed(run: Run, e: Entity): number {
  const property = run.engine.cards?.again
  return property && e.inPlay && run.engine.tables[e.table]?.properties?.[property] ? Number(run.prop(e, property)) : 0
}

/** Who is partway through turns in a row on this card. It is nobody once they are out of play. */
export const inARow = (state: BattleState, play: CardPlay): string | undefined =>
  play.again && state.entities.some((e) => e.id === play.waiting[0] && e.inPlay) ? play.waiting[0] : undefined

/** The hand's Entities still in play. */
const members = (run: Run, hand: Hand) => hand.members.filter((id) => run.entity(id).inPlay)

/** Every hand rule that holds for the hand, laid over one another. */
function ruleOf(run: Run, hand: Hand): Partial<HandRule> {
  const first = members(run, hand)[0]
  if (first === undefined) return {}
  const e = run.entity(first)
  return Object.assign({}, ...(run.engine.cards?.hands ?? []).filter((r) => run.truthy(r.when, { self: e, locals: new Map() })))
}

const isShared = (engine: Engine, hand: Hand) => config(engine).sharedSides?.includes(hand.side) ?? false

/** Whose hand an Entity is dealt into: its own, or that of those like it on a shared Side. */
function keyOf(run: Run, e: Entity): string {
  const side = sideOf(run, e)
  return config(run.engine).sharedSides?.includes(side) ? `${side}|${e.table}|${e.row}` : e.id
}

const newHand = (key: string, side: string, sleeved: string[] = []): Hand =>
  ({ key, side, members: [], cards: [], sleeved, drawn: false, played: 0, acted: [], jokers: 0, extraUsed: false })

/** One hand for each Entity, or one for identical Entities of a shared Side. Sleeves carry over from the last round. */
function dealHands(run: Run, before: Record<string, Hand>): Record<string, Hand> {
  const hands: Record<string, Hand> = {}
  for (const e of run.state.entities) {
    if (!e.inPlay || leaderOf(run, e)) continue
    const key = keyOf(run, e)
    hands[key] ??= newHand(key, sideOf(run, e), before[key]?.sleeved)
    hands[key].members.push(e.id)
  }
  // A hand that is gone leaves its sleeve to the discards.
  for (const [key, hand] of Object.entries(before)) if (!hands[key]) run.state.cards!.discard.push(...hand.sleeved)
  return hands
}

// --- The deck ---

function newDeck(engine: Engine): string[] {
  const { ranks, suits, jokers = 0 } = config(engine).deck
  return [
    ...suits.flatMap((suit) => ranks.map((rank) => `${rank}:${suit}`)),
    ...Array.from({ length: jokers }, (_, i) => `${JOKER}:${i + 1}`),
  ]
}

function shuffle(cards: string[], rng: Rng): string[] {
  const out = [...cards]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j]!, out[i]!]
  }
  return out
}

/** The top card, the discards shuffled into a new deck when it runs out; nothing once every card is in a hand. */
function takeCard(run: Run, cards: CardState): string | undefined {
  if (!cards.deck.length) {
    cards.deck = shuffle(cards.discard, run.rng)
    cards.discard = []
  }
  return cards.deck.shift()
}

export const isJoker = (card: string) => card.startsWith(`${JOKER}:`)

/** How high a card ranks: jokers above every rank. */
function rankOf(engine: Engine, card: string): number {
  const { ranks } = config(engine).deck
  return isJoker(card) ? ranks.length : ranks.indexOf(card.split(':')[0]!)
}

/** Below zero when `a` is played before `b`: hands played last after the rest, then rank, then suit. */
function compare(run: Run, a: { hand: Hand; card: string }, b: { hand: Hand; card: string }): number {
  const last = Number(ruleOf(run, a.hand).last ?? false) - Number(ruleOf(run, b.hand).last ?? false)
  if (last) return last
  const rank = rankOf(run.engine, b.card) - rankOf(run.engine, a.card)
  if (rank) return rank
  const tie = (card: string) => (isJoker(card) ? Number(card.split(':')[1]) : config(run.engine).deck.suits.indexOf(card.split(':')[1]!))
  return tie(b.card) - tie(a.card)
}

/**
 * Whether a sleeved card gets in ahead of another: a higher rank does, and at equal rank it beats a card from a hand.
 * Between two sleeved cards the suit decides.
 */
function outranks(run: Run, sleeved: { hand: Hand; card: string }, other: { hand: Hand; card: string; sleeved: boolean }): boolean {
  if (other.sleeved || ruleOf(run, sleeved.hand).last || ruleOf(run, other.hand).last) return compare(run, sleeved, other) < 0
  return rankOf(run.engine, sleeved.card) >= rankOf(run.engine, other.card)
}

// --- Rounds ---

function startRound(run: Run) {
  const cards = run.state.cards!
  cards.hands = dealHands(run, cards.hands)
  delete run.state.used?.round
  delete run.state.turn.joined
  for (const e of run.state.entities) run.emit('start-of-round', e)
  run.settle()
  run.log({ kind: 'round', round: run.state.turn.round })
}

/**
 * Begins the battle: the deck is shuffled and the hands dealt, still to draw. With a surprised Side, the first round is
 * the surprise round, numbered 0.
 */
export function startCards(engine: Engine, state: BattleState, space: Space, rng: Rng, options: { surprised?: string } = {}): BattleState {
  return attempt(engine, state, space, rng, [], (run) => {
    run.sweep()
    run.state.turn.round = options.surprised === undefined ? 1 : 0
    run.state.cards = { deck: shuffle(newDeck(engine), run.rng), discard: [], hands: {}, plays: [], surprised: options.surprised ?? null }
    startRound(run)
  }).state
}

/**
 * Entities added during a round get their place in it (VTTER-353). With `now` each holds a hand still to draw, which is drawn before
 * the next card is played, or shares the one its kind still has cards in. Without it, or where that hand is spent, they wait for
 * the next round's deal. A follower acts on its leader's cards, so it waits only while its leader does.
 */
export function dealIn(engine: Engine, state: BattleState, space: Space, ids: string[], now: boolean): BattleState {
  return change(engine, state, space, noDice, (run, cards) => {
    const waits = new Set(run.state.turn.joined)
    const [led, own] = [true, false].map((follows) => ids.filter((id) => (leaderOf(run, run.entity(id)) !== undefined) === follows)) as [string[], string[]]
    for (const id of own) {
      const e = run.entity(id)
      const key = keyOf(run, e)
      if (now && !cards.hands[key]) cards.hands[key] = newHand(key, sideOf(run, e))
      const hand = cards.hands[key]
      if (now && hand && (!hand.drawn || hand.cards.length)) hand.members = [...new Set([...hand.members, id])]
      else waits.add(id)
    }
    for (const id of led) if (waits.has(leaderOf(run, run.entity(id))!)) waits.add(id)
    if (waits.size) run.state.turn.joined = [...waits]
  })
}

/** Draws one hand for the round, its draw check rolled at once. */
export function drawHand(engine: Engine, state: BattleState, space: Space, key: string, rng: Rng): BattleState {
  return drawByHand(engine, state, space, key, rng).state
}

/**
 * Draws one hand for the round: its fixed cards, or the base and what its draw check adds, and any extra. With `byHand` it stops
 * for whoever throws the check's dice themselves (VTTER-360).
 */
export function drawByHand(engine: Engine, state: BattleState, space: Space, key: string, rng: Rng, answers: Answer[] = [], byHand?: ByHand): Outcome {
  if (state.over) throw new RuleError('The battle is over')
  return attempt(engine, state, space, rng, answers, (run) => {
    const cards = cardState(run.state)
    const { draw, surprise, jokers } = config(engine)
    const hand = handOf(cards, key)
    if (hand.drawn) throw new RuleError('That hand is drawn')
    const first = members(run, hand)[0]
    if (first === undefined) throw new RuleError('Nobody holds that hand')
    hand.drawn = true
    const rule = ruleOf(run, hand)
    const margin = () => {
      const ctx: Ctx = { self: run.entity(first), actor: run.entity(first), locals: new Map() }
      run.runSteps([{ do: 'roll', check: draw.check, as: 'draw' }], ctx)
      return run.number('draw.margin', ctx)
    }
    let count: number
    if (hand.side === cards.surprised) {
      const allowed = surprise?.[hand.side] ?? 0
      count = allowed && margin() >= 0 ? allowed : 0
    } else {
      if (rule.fixed !== undefined) count = rule.fixed
      else {
        const by = margin()
        count = draw.base + draw.gain.reduce((sum, g) => sum + (by >= g.margin ? g.cards : 0), 0)
        if (!rule.fullTurns) count = Math.min(count, draw.max)
      }
      if (rule.perOpposing !== undefined) {
        const opposing = Object.values(cards.hands).filter((h) => h.side !== hand.side).flatMap((h) => members(run, h)).length
        count += Math.ceil(opposing / rule.perOpposing)
      }
    }
    for (let i = 0; i < count; i++) {
      const card = takeCard(run, cards)
      if (card === undefined) break
      hand.cards.push(card)
      if (isJoker(card) && jokers?.held?.[hand.side]) hand.jokers++
    }
    // Which cards they are stays out of the log: the log is for everyone.
    run.log({ kind: 'draw', hand: key, count: hand.cards.length })
  }, byHand)
}

const allDrawn = (run: Run, cards: CardState) => Object.values(cards.hands).every((h) => h.drawn || !members(run, h).length)
const cardsLeft = (run: Run, cards: CardState) => Object.values(cards.hands).some((h) => h.cards.length && members(run, h).length)

// --- Playing a card ---

export interface Playable {
  hand: string
  card: string
  /** It comes from the hand's sleeve. */
  sleeved: boolean
}

function playableIn(run: Run, cards: CardState): Playable[] {
  if (run.state.over || !allDrawn(run, cards)) return []
  const held = Object.values(cards.hands).filter((h) => members(run, h).length)
  const sleeved = held.flatMap((hand) => hand.sleeved.map((card) => ({ hand, card })))
  const as = (list: { hand: Hand; card: string }[], fromSleeve: boolean) =>
    list.map(({ hand, card }) => ({ hand: hand.key, card, sleeved: fromSleeve }))
  const playing = cards.plays.at(-1)
  if (playing) {
    // An interrupt: a sleeved card of another hand that outranks the card being played.
    if (playing.card === null) return []
    // Nobody acts before turns taken in a row are over.
    if (inARow(run.state, playing) || (run.state.turn.active && turnsOwed(run, run.entity(run.state.turn.active)) > 0)) return []
    const current = { hand: handOf(cards, playing.hand), card: playing.card, sleeved: playing.sleeved }
    const own = [playing.hand, ...(playing.combo?.members.map((id) => Object.values(cards.hands).find((h) => h.members.includes(id))?.key) ?? [])]
    return as(sleeved.filter((s) => !own.includes(s.hand.key) && outranks(run, s, current)), true)
  }
  const [top] = held.flatMap((hand) => hand.cards.map((card) => ({ hand, card }))).sort((a, b) => compare(run, a, b))
  if (!top) return as(sleeved, true)
  return [...as([top], false), ...as(sleeved.filter((s) => outranks(run, s, { ...top, sleeved: false })), true)]
}

/**
 * The cards that can be played now: between cards, the highest card left in any hand and any sleeved card that gets in
 * ahead of it; during a card, any sleeved card that can interrupt it. None until every hand has drawn.
 */
export function playable(engine: Engine, state: BattleState, space: Space): Playable[] {
  const run = reader(engine, state, space)
  return playableIn(run, cardState(run.state))
}

/**
 * Plays a card, naming who acts on it. A hand of one, or one with full turns, takes all its Entities. A shared hand
 * takes any of those yet to act, and all of them on its last card. An Entity that follows one of them may join, once a
 * round. Then each takes a turn (`beginMember`, `endMember`), and `finishCard` ends the card.
 */
export function playCard(engine: Engine, state: BattleState, space: Space,
  request: { hand: string; card: string; members?: string[] }): BattleState {
  return change(engine, state, space, noDice, (run, cards) => {
    const offer = playableIn(run, cards).find((p) => p.hand === request.hand && p.card === request.card)
    if (!offer) throw new RuleError('That card can\'t be played now')
    const hand = handOf(cards, request.hand)
    const rule = ruleOf(run, hand)
    const shared = isShared(engine, hand) && !rule.fullTurns
    const own = members(run, hand)
    const due = shared ? own.filter((id) => !hand.acted.includes(id)) : own
    const chosen = request.members ?? due
    if (new Set(chosen).size !== chosen.length) throw new RuleError('Each Entity acts once on a card')
    const mains = chosen.filter((id) => due.includes(id))
    for (const id of chosen) {
      if (due.includes(id)) continue
      const e = run.state.entities.find((other) => other.id === id)
      const leader = e?.inPlay ? leaderOf(run, e) : undefined
      if (!leader || !mains.includes(leader) || hand.acted.includes(id)) throw new RuleError(`${id} can't act on this card`)
    }
    const lastCard = !offer.sleeved && hand.cards.length === 1
    if (shared ? lastCard && mains.length < due.length : mains.length < due.length) {
      throw new RuleError(shared ? 'Everyone left in this hand acts on its last card' : 'This card\'s holder acts on it')
    }

    const from = offer.sleeved ? hand.sleeved : hand.cards
    from.splice(from.indexOf(offer.card), 1)
    cards.discard.push(offer.card)
    cards.plays.push({
      hand: hand.key, card: offer.card, sleeved: offer.sleeved, waiting: chosen,
      bonus: shared && hand.played > 0 && config(engine).bonusTrait !== undefined,
      paused: { active: run.state.turn.active, uses: run.state.uses, ...(run.state.turn.only ? { only: run.state.turn.only } : {}) },
    })
    hand.played++
    run.state.turn.active = null
    run.state.uses = {}
    delete run.state.turn.only
    run.log({ kind: 'card', hand: hand.key, card: offer.card, ...(offer.sleeved ? { sleeved: true } : {}) })
  })
}

// --- Combos ---

/** What a card pairs as: its rank, or `joker`. Nothing for a card that doesn't pair. */
function pairRank(engine: Engine, card: string): string | undefined {
  const combos = config(engine).combos
  if (!combos) return undefined
  if (isJoker(card)) return combos.jokers ? JOKER : undefined
  const rank = card.split(':')[0]!
  return combos.ranks.includes(rank) ? rank : undefined
}

/** The cells a pair brings: each card's suit at the rank, then the rank's own; or the jokers'. */
function comboCells(engine: Engine, pair: [string, string]): ComboCell[] {
  const { ranks, suits, rank: byRank, jokers } = config(engine).combos!
  const rank = pairRank(engine, pair[0])!
  if (rank === JOKER) return jokers ? [jokers] : []
  const at = ranks.indexOf(rank)
  return [...pair.map((card) => suits[card.split(':')[1]!]?.[at]), byRank?.[rank]].filter((cell) => cell !== undefined)
}

export interface ComboCard {
  hand: string
  card: string
  /** Who takes the turn with this card. */
  member: string
}

/** The Entities of a hand who still have a turn to spend on one of its cards. */
function due(run: Run, hand: Hand): string[] {
  const own = members(run, hand)
  return isShared(run.engine, hand) && !ruleOf(run, hand).fullTurns ? own.filter((id) => !hand.acted.includes(id)) : own
}

const holds = (hand: Hand, card: string) => hand.cards.includes(card) || hand.sleeved.includes(card)

/** Why these two can't be a pair, or nothing when they can. It doesn't ask whether their turn has come. */
function pairProblem(run: Run, cards: CardState, a: ComboCard, b: ComboCard): string | undefined {
  const first = handOf(cards, a.hand)
  const second = handOf(cards, b.hand)
  if (a.card === b.card || !holds(first, a.card) || !holds(second, b.card)) return 'A pair is two cards held'
  const rank = pairRank(run.engine, a.card)
  if (rank === undefined || rank !== pairRank(run.engine, b.card)) return 'Those cards are no pair'
  if (a.member === b.member) return 'A pair takes two Entities'
  if (first.side !== second.side) return 'A pair is on one Side'
  if (!due(run, first).includes(a.member) || !due(run, second).includes(b.member)) return 'That card\'s hand has no such turn to take'
  if (cards.plays.some((play) => play.waiting.includes(a.member) || play.waiting.includes(b.member))) {
    return 'One of them is already taking a turn'
  }
  const both = [a.member, b.member].map((id) => run.entity(id))
  const formulas = config(run.engine).combos!.sides[first.side] ?? []
  if (!formulas.some((formula) => both.every((e) => run.truthy(formula, { self: e, locals: new Map() })))) return 'Those two can\'t combo'
  // A shared hand keeps a card for any of its Entities still to act.
  for (const hand of new Set([first, second])) {
    if (!isShared(run.engine, hand) || ruleOf(run, hand).fullTurns) continue
    const used = [a, b].filter((c) => c.hand === hand.key && hand.cards.includes(c.card)).length
    if (used && used === hand.cards.length && due(run, hand).some((id) => id !== a.member && id !== b.member)) {
      return 'Everyone left in this hand acts on its last card'
    }
  }
  return undefined
}

/** The pair's card it is played at: the one that goes first. */
function lead(run: Run, cards: CardState, a: ComboCard, b: ComboCard): ComboCard {
  return compare(run, { hand: handOf(cards, a.hand), card: a.card }, { hand: handOf(cards, b.hand), card: b.card }) <= 0 ? a : b
}

export interface Pair {
  /** The rank they share, or `joker`. */
  rank: string
  /** Each card, with who could take the turn on it beside one who could on the other. */
  cards: [PairCard, PairCard]
  /** Its turn has come, so it can be played now. */
  playable: boolean
}

export interface PairCard {
  hand: string
  card: string
  sleeved: boolean
  members: string[]
}

/** The pairs held now, as `viewer` may know them: see `cardView`. Passing a card can make one. */
export function pairs(engine: Engine, state: BattleState, space: Space, viewer: string): Pair[] {
  const run = reader(engine, state, space)
  const cards = cardState(run.state)
  if (!config(engine).combos) return []
  const open = config(engine).openSides ?? []
  const held = Object.values(cards.hands)
    .filter((h) => viewer === 'all' || viewer === h.side || open.includes(h.side))
    .flatMap((hand) => [
      ...hand.cards.map((card) => ({ hand, card, sleeved: false })),
      ...(viewer === 'all' || viewer === hand.side ? hand.sleeved.map((card) => ({ hand, card, sleeved: true })) : []),
    ])
    .filter((h) => pairRank(engine, h.card) !== undefined)
  const offers = playableIn(run, cards)
  const found: Pair[] = []
  held.forEach((x, i) => held.slice(i + 1).forEach((y) => {
    const first = new Set<string>()
    const second = new Set<string>()
    for (const m of members(run, x.hand)) for (const n of members(run, y.hand)) {
      if (pairProblem(run, cards, { hand: x.hand.key, card: x.card, member: m }, { hand: y.hand.key, card: y.card, member: n })) continue
      first.add(m)
      second.add(n)
    }
    if (!first.size) return
    const top = lead(run, cards, { hand: x.hand.key, card: x.card, member: '' }, { hand: y.hand.key, card: y.card, member: '' })
    found.push({
      rank: pairRank(engine, x.card)!,
      cards: [
        { hand: x.hand.key, card: x.card, sleeved: x.sleeved, members: [...first] },
        { hand: y.hand.key, card: y.card, sleeved: y.sleeved, members: [...second] },
      ],
      playable: offers.some((o) => o.hand === top.hand && o.card === top.card),
    })
  }))
  return found
}

/**
 * Plays a pair as one combined turn: the finisher's card first, then the partner's, with any followers of the two. The
 * higher card must be playable now; the other comes from a hand or a sleeve. Both then take their turns, in either
 * order, and each gets its combo effects as its turn begins.
 */
export function playCombo(engine: Engine, state: BattleState, space: Space,
  request: { cards: [ComboCard, ComboCard]; followers?: string[] }): BattleState {
  return change(engine, state, space, noDice, (run, cards) => {
    if (!config(engine).combos) throw new RuleError('This GameSet has no combos')
    const [finisher, partner] = request.cards
    const problem = pairProblem(run, cards, finisher, partner)
    if (problem) throw new RuleError(problem)
    const top = lead(run, cards, finisher, partner)
    const offer = playableIn(run, cards).find((p) => p.hand === top.hand && p.card === top.card)
    if (!offer) throw new RuleError('That card can\'t be played now')
    const pair: [string, string] = [finisher.member, partner.member]
    const followers = request.followers ?? []
    if (new Set(followers).size !== followers.length) throw new RuleError('Each Entity acts once on a card')
    for (const id of followers) {
      const e = run.state.entities.find((other) => other.id === id)
      const leader = e?.inPlay ? leaderOf(run, e) : undefined
      const home = Object.values(cards.hands).find((h) => leader !== undefined && h.members.includes(leader))
      if (!leader || !pair.includes(leader) || home!.acted.includes(id)) throw new RuleError(`${id} can't act on this card`)
    }

    const leading = handOf(cards, top.hand)
    const twice = finisher.hand === partner.hand
    const bonus = isShared(engine, leading) && !ruleOf(run, leading).fullTurns && (leading.played > 0 || twice)
      && config(engine).bonusTrait !== undefined
    for (const { hand: key, card } of request.cards) {
      const hand = handOf(cards, key)
      const from = hand.cards.includes(card) ? hand.cards : hand.sleeved
      from.splice(from.indexOf(card), 1)
      cards.discard.push(card)
      hand.played++
    }
    cards.plays.push({
      hand: top.hand, card: top.card, sleeved: offer.sleeved, waiting: [...pair, ...followers], bonus,
      combo: { members: pair, cards: [finisher.card, partner.card] },
      paused: { active: run.state.turn.active, uses: run.state.uses, ...(run.state.turn.only ? { only: run.state.turn.only } : {}) },
    })
    run.state.turn.active = null
    run.state.uses = {}
    delete run.state.turn.only
    run.log({ kind: 'card', hand: top.hand, card: top.card, ...(offer.sleeved ? { sleeved: true } : {}) })
    run.log({ kind: 'combo', members: pair, cards: [finisher.card, partner.card] })
  })
}

function playOf(cards: CardState): CardPlay {
  const current = cards.plays.at(-1)
  if (!current) throw new RuleError('No card is being played')
  return current
}

/** Starts the turn of an Entity on the card. A joker's effect for its Side comes first, then `start-of-turn`. */
export function beginMember(engine: Engine, state: BattleState, space: Space, entity: string, rng: Rng, answers: Answer[] = [], hand?: ByHand): Outcome {
  if (state.over) throw new RuleError('The battle is over')
  const current = playOf(cardState(state))
  const first = inARow(state, current)
  if (state.turn.active || !current.waiting.includes(entity) || (first ?? entity) !== entity) throw new RuleError(`${entity} can't start a turn now`)
  return attempt(engine, state, space, rng, answers, (run) => {
    const cards = cardState(run.state)
    const e = run.entity(entity)
    if (!e.inPlay) throw new RuleError(`${entity} is out of play`)
    // What the card gives comes with the first turn on it, not with those taken in a row after.
    const { card: played, combo } = first ? { card: null, combo: undefined } : playOf(cards)
    const at = combo?.members.indexOf(entity) ?? -1
    const card = combo && at >= 0 ? combo.cards[at]! : played
    const effect = card !== null && isJoker(card) ? config(engine).jokers?.onPlay?.[sideOf(run, e)] : undefined
    openTurn(run, entity, () => {
      if (effect) run.applyEffect(effect, { self: e, actor: e, locals: new Map() })
    })
    // After `start-of-turn`, so a condition that lasts until the Entity's next turn isn't ended at once.
    if (!combo || at < 0) return
    const partner = run.entity(combo.members[1 - at]!)
    const ctx = () => ({ self: e, actor: e, target: partner, locals: new Map() })
    const cells = comboCells(engine, combo.cards)
    for (const cell of cells) if (cell.each) run.applyEffect(cell.each, ctx())
    if (at === 0) for (const cell of cells) if (cell.finisher) run.applyEffect(cell.finisher, ctx())
  }, hand)
}

/** Ends the turn under way: a whole turn, or a bonus action. */
export function endMember(engine: Engine, state: BattleState, space: Space, rng: Rng): BattleState {
  return change(engine, state, space, rng, (run, cards) => {
    const active = run.state.turn.active
    if (!active) throw new RuleError('No turn to end')
    const current = playOf(cards)
    if (run.state.turn.only) delete run.state.turn.only
    else {
      closeTurn(run, active)
      const e = run.entity(active)
      const owed = turnsOwed(run, e)
      if (owed > 0) {
        // Its next turn is on this same card, before anyone else's (VTTER-359).
        run.write(e, config(engine).again!, owed - 1)
        current.waiting = [active, ...current.waiting.filter((id) => id !== active)]
        current.again = true
        run.state.turn.active = null
        run.state.uses = {}
        return
      }
      delete current.again
      current.waiting = current.waiting.filter((id) => id !== active)
      // A combo takes turns from two hands: each Entity's is noted in its own, a follower's in its leader's.
      const holder = leaderOf(run, run.entity(active)) ?? active
      const home = current.combo ? Object.values(cards.hands).find((hand) => hand.members.includes(holder)) : undefined
      ;(home ?? handOf(cards, current.hand)).acted.push(active)
    }
    run.state.turn.active = null
    run.state.uses = {}
  })
}

/** A shared hand's later card: one of its Entities takes a single action with the bonus trait, then `endMember`. */
export function beginBonus(engine: Engine, state: BattleState, space: Space, entity: string): BattleState {
  return change(engine, state, space, noDice, (run, cards) => {
    const current = playOf(cards)
    if (run.state.turn.active || !current.bonus || !members(run, handOf(cards, current.hand)).includes(entity)) {
      throw new RuleError(`${entity} has no bonus action now`)
    }
    current.bonus = false
    run.state.turn.active = entity
    run.state.turn.only = { trait: config(engine).bonusTrait!, spent: false }
    run.state.uses = {}
    // So a rule can give the bonus action what a turn would, without the rest of a turn's start.
    run.emit('start-of-bonus', run.entity(entity))
  })
}

/** Ends the card, once its Entities have had their turns, and resumes whatever it interrupted. */
export function finishCard(engine: Engine, state: BattleState, space: Space): BattleState {
  return change(engine, state, space, noDice, (run, cards) => {
    const current = playOf(cards)
    if (run.state.turn.active || current.waiting.some((id) => run.entity(id).inPlay)) throw new RuleError('There are turns still to take')
    cards.plays.pop()
    run.state.turn.active = current.paused.active
    run.state.uses = current.paused.uses
    if (current.paused.only) run.state.turn.only = current.paused.only
  })
}

// --- Sleeves, passing and jokers ---

/** A shared hand keeps a card to play while any of its Entities has yet to act, so none loses its turn. */
function keepNeeded(run: Run, hand: Hand) {
  if (hand.cards.length === 1 && isShared(run.engine, hand) && !ruleOf(run, hand).fullTurns
    && members(run, hand).some((id) => !hand.acted.includes(id))) throw new RuleError('This card is needed this round')
}

/** Holds a card from the hand back in its sleeve. With the sleeve full, `replace` names the card to discard for it. */
export function holdCard(engine: Engine, state: BattleState, space: Space, key: string, card: string, replace?: string): BattleState {
  return change(engine, state, space, noDice, (run, cards) => {
    const hand = handOf(cards, key)
    const at = hand.cards.indexOf(card)
    if (at < 0) throw new RuleError('That card isn\'t in the hand')
    keepNeeded(run, hand)
    const slots = config(engine).sleeves ?? 0
    if (hand.sleeved.length >= slots) {
      const old = replace === undefined ? -1 : hand.sleeved.indexOf(replace)
      if (old < 0) throw new RuleError('The sleeve is full')
      cards.discard.push(...hand.sleeved.splice(old, 1))
    }
    hand.sleeved.push(...hand.cards.splice(at, 1))
  })
}

/** Whether a Side's hands may pass cards to each other: `passSides`, or the open ones where a GameSet doesn't say. */
export const mayPass = (engine: Engine, side: string): boolean => (config(engine).passSides ?? config(engine).openSides ?? []).includes(side)

/** Gives a card not yet played to another hand on the same Side, within its limit. */
export function passCard(engine: Engine, state: BattleState, space: Space, from: string, card: string, to: string): BattleState {
  return change(engine, state, space, noDice, (run, cards) => {
    const giver = handOf(cards, from)
    const taker = handOf(cards, to)
    const { draw } = config(engine)
    if (from === to || giver.side !== taker.side || !mayPass(engine, giver.side)) throw new RuleError('Those hands can\'t pass cards')
    const at = giver.cards.indexOf(card)
    if (at < 0) throw new RuleError('That card isn\'t in the hand')
    if (!taker.drawn || !members(run, taker).length) throw new RuleError('That hand can\'t take cards yet')
    keepNeeded(run, giver)
    if (!ruleOf(run, taker).fullTurns && taker.cards.length >= draw.max) throw new RuleError('That hand is full')
    taker.cards.push(...giver.cards.splice(at, 1))
    run.log({ kind: 'passed', from, to, card })
  })
}

/** Uses a drawn joker's effect on a target, this round. */
export function useJoker(engine: Engine, state: BattleState, space: Space, key: string, target: string, rng: Rng): BattleState {
  return change(engine, state, space, rng, (run, cards) => {
    const hand = handOf(cards, key)
    const effect = config(engine).jokers?.held?.[hand.side]
    const first = members(run, hand)[0]
    if (!effect || !hand.jokers || first === undefined) throw new RuleError('That hand has no joker to use')
    const chosen = run.entity(target)
    if (!chosen.inPlay) throw new RuleError(`${target} is out of play`)
    hand.jokers--
    const self = run.entity(first)
    run.applyEffect(effect, { self, actor: self, target: chosen, locals: new Map() })
  })
}

// --- The end of a round ---

/** A hand's further turn, once the round's cards are played: paid from a game Property, once a round. */
export function extraTurn(engine: Engine, state: BattleState, space: Space, key: string): BattleState {
  return change(engine, state, space, noDice, (run, cards) => {
    const hand = handOf(cards, key)
    const extra = ruleOf(run, hand).extraTurn
    if (!extra || hand.extraUsed || !members(run, hand).length) throw new RuleError('That hand has no further turn')
    if (cards.plays.length || !allDrawn(run, cards) || cardsLeft(run, cards)) throw new RuleError('The round\'s cards come first')
    const have = Number(run.gameProp(extra.property))
    if (have < extra.cost) throw new RuleError('Not enough to pay for it')
    run.state.game[extra.property] = have - extra.cost
    // What was paid goes somewhere, such as a token back to its bag.
    if (extra.back) run.state.game[extra.back] = Number(run.gameProp(extra.back)) + extra.cost
    hand.extraUsed = true
    cards.plays.push({ hand: key, card: null, sleeved: false, waiting: members(run, hand), bonus: false, paused: { active: null, uses: {} } })
    run.log({ kind: 'card', hand: key, card: null })
  })
}

/** Whether the round's cards are all played or held back, so it may end. */
export function roundSpent(engine: Engine, state: BattleState, space: Space): boolean {
  const run = reader(engine, state, space)
  const cards = cardState(run.state)
  return !state.over && !cards.plays.length && allDrawn(run, cards) && !cardsLeft(run, cards)
}

/** The hands still to draw this round, of those with anyone in play. */
export function toDraw(engine: Engine, state: BattleState, space: Space): Hand[] {
  const run = reader(engine, state, space)
  return Object.values(cardState(run.state).hands).filter((h) => !h.drawn && members(run, h).length)
}

/** Ends the round: every card must have been played or held. Then the next round's hands are dealt, still to draw. */
export function endRound(engine: Engine, state: BattleState, space: Space, rng: Rng): BattleState {
  return change(engine, state, space, rng, (run, cards) => {
    if (cards.plays.length || !allDrawn(run, cards) || cardsLeft(run, cards)) throw new RuleError('The round isn\'t over')
    for (const e of run.state.entities) run.emit('end-of-round', e)
    run.settle()
    if (run.state.over) return
    // Cards left in the hand of someone who has left play.
    for (const hand of Object.values(cards.hands)) cards.discard.push(...hand.cards.splice(0))
    cards.surprised = null
    run.state.turn.round++
    startRound(run)
  })
}

// --- What a Side sees ---

export interface HandView {
  key: string
  side: string
  members: string[]
  drawn: boolean
  /** null is a card the viewer may know is there but not which it is: face down. */
  cards: (string | null)[]
  sleeved: (string | null)[]
}

/**
 * The hands as `viewer` may see them: a Side's name, or `all` for whoever runs the table. An open Side's hands show to
 * everyone, but for a card held back; anything else shows only to its own Side. The deck and discards never show. A card being played is public.
 */
export function cardView(engine: Engine, state: BattleState, viewer: string): { hands: HandView[]; playing: { hand: string; card: string | null; combo?: CardPlay['combo'] }[]; deck: number } {
  const cards = cardState(state)
  const open = config(engine).openSides ?? []
  return {
    hands: Object.values(cards.hands).map((h) => {
      const own = viewer === 'all' || viewer === h.side
      const face = (seen: boolean) => (card: string) => (seen ? card : null)
      return {
        key: h.key, side: h.side, members: [...h.members], drawn: h.drawn,
        cards: h.cards.map(face(own || open.includes(h.side))), sleeved: h.sleeved.map(face(own)),
      }
    }),
    playing: cards.plays.map(({ hand, card, combo }) => ({ hand, card, ...(combo ? { combo } : {}) })),
    deck: cards.deck.length,
  }
}

/**
 * The turns left in the round as `viewer` may see them, in the order they will be played: the card in play, those it
 * interrupted, then every card in a hand. A card the viewer may not see is face down in its place. A sleeved card is never
 * among them, because its place would give it away. Nothing is in order until every hand has drawn: `toDraw` says who hasn't.
 */
export function cardOrder(engine: Engine, state: BattleState, space: Space, viewer: string): TurnOrder {
  const run = reader(engine, state, space)
  const cards = cardState(run.state)
  if (state.over) return { turns: [], toDraw: [] }
  const present = (ids: string[]) => [...new Set(ids)].filter((id) => run.entity(id).inPlay)
  const held = Object.values(cards.hands).filter((h) => members(run, h).length)
  const { plays } = cards
  const turns: Turn[] = plays.map((p, i): Turn => {
    // Whose turn this card is in: the one under way, or the one the next card broke into.
    const { active, only } = i === plays.length - 1 ? run.state.turn : plays[i + 1]!.paused
    const due = present([...p.waiting, ...(active ? [active] : [])])
    return {
      who: present([...(p.combo?.members ?? handOf(cards, p.hand).members), ...due]), due, playing: true,
      ...(p.card === null ? { extra: true } : { cards: p.combo ? [...p.combo.cards] : [p.card] }),
      ...(p.bonus || only ? { bonus: true } : {}),
    }
  }).reverse()
  if (!allDrawn(run, cards)) return { turns, toDraw: held.filter((h) => !h.drawn).map((h) => members(run, h)) }

  // Who has a turn coming on a card listed before, so on a later card of a shared hand is only a bonus action.
  const placed = new Set(plays.flatMap((p) => p.waiting))
  const open = config(engine).openSides ?? []
  const followers = run.state.entities.filter((e) => e.inPlay && leaderOf(run, e) !== undefined)
  for (const { hand, card } of held.flatMap((h) => h.cards.map((c) => ({ hand: h, card: c }))).sort((a, b) => compare(run, a, b))) {
    const own = members(run, hand)
    const once = isShared(engine, hand) && !ruleOf(run, hand).fullTurns
    const mains = once ? own.filter((id) => !hand.acted.includes(id) && !placed.has(id)) : own
    const joining = followers.filter((e) => mains.includes(leaderOf(run, e)!) && !hand.acted.includes(e.id) && !placed.has(e.id)).map((e) => e.id)
    const due = [...mains, ...joining]
    for (const id of due) placed.add(id)
    turns.push({
      who: due.length ? due : own, due, cards: [viewer === 'all' || viewer === hand.side || open.includes(hand.side) ? card : null],
      ...(!due.length && config(engine).bonusTrait !== undefined ? { bonus: true } : {}),
    })
  }
  return { turns, toDraw: [] }
}

const noDice: Rng = () => { throw new RuleError('This rolls no dice') }

/** A Run that only reads. */
function reader(engine: Engine, state: BattleState, space: Space): Run {
  let found: Run | undefined
  attempt(engine, state, space, noDice, [], (run) => { found = run })
  return found!
}
