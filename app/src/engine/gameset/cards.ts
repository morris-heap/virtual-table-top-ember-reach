// The `card-hands` turn order (VTTER-184): cards are drawn to hands, one card is one turn, and the highest goes first.
// A GameSet's `actionEconomy.cards` sets the deck, the draw, sleeves, shared hands and the rest
// (tools/importer/src/gameset/cards.ts). Every function is pure, as in battle.ts, and nothing here names any one game.
//
// A round: every hand draws (`drawHand`), then cards are played (`playable`, `playCard`, then `beginMember`, actions and
// `endMember` for each Entity on the card, then `finishCard`), then `endRound`. The raw state holds every hand and the
// deck, so anyone but whoever runs the table gets `cardView` instead.

import type { HandRule } from '../../../../tools/importer/src/gameset/cards.ts'
import { attempt, closeTurn, openTurn } from './battle.ts'
import type { Engine } from './load.ts'
import { type Ctx, RuleError, type Run } from './run.ts'
import type { Answer, BattleState, CardPlay, CardState, Entity, Hand, Outcome, Rng, Space } from './types.ts'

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

/** One hand for each Entity, or one for identical Entities of a shared Side. Sleeves carry over from the last round. */
function dealHands(run: Run, before: Record<string, Hand>): Record<string, Hand> {
  const shared = config(run.engine).sharedSides ?? []
  const hands: Record<string, Hand> = {}
  for (const e of run.state.entities) {
    if (!e.inPlay || leaderOf(run, e)) continue
    const side = sideOf(run, e)
    const key = shared.includes(side) ? `${side}|${e.table}|${e.row}` : e.id
    hands[key] ??= { key, side, members: [], cards: [], sleeved: before[key]?.sleeved ?? [], drawn: false, played: 0, acted: [], jokers: 0, extraUsed: false }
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

/** Draws one hand for the round: its fixed cards, or the base and what its draw check adds, and any extra. */
export function drawHand(engine: Engine, state: BattleState, space: Space, key: string, rng: Rng): BattleState {
  return change(engine, state, space, rng, (run, cards) => {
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
  })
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
    const current = { hand: handOf(cards, playing.hand), card: playing.card, sleeved: playing.sleeved }
    return as(sleeved.filter((s) => s.hand.key !== playing.hand && outranks(run, s, current)), true)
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

function playOf(cards: CardState): CardPlay {
  const current = cards.plays.at(-1)
  if (!current) throw new RuleError('No card is being played')
  return current
}

/** Starts the turn of an Entity on the card. A joker's effect for its Side comes first, then `start-of-turn`. */
export function beginMember(engine: Engine, state: BattleState, space: Space, entity: string, rng: Rng, answers: Answer[] = []): Outcome {
  if (state.over) throw new RuleError('The battle is over')
  const current = playOf(cardState(state))
  if (state.turn.active || !current.waiting.includes(entity)) throw new RuleError(`${entity} can't start a turn now`)
  return attempt(engine, state, space, rng, answers, (run) => {
    const cards = cardState(run.state)
    const e = run.entity(entity)
    if (!e.inPlay) throw new RuleError(`${entity} is out of play`)
    const card = playOf(cards).card
    const effect = card !== null && isJoker(card) ? config(engine).jokers?.onPlay?.[sideOf(run, e)] : undefined
    openTurn(run, entity, () => {
      if (effect) run.applyEffect(effect, { self: e, actor: e, locals: new Map() })
    })
  })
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
      current.waiting = current.waiting.filter((id) => id !== active)
      handOf(cards, current.hand).acted.push(active)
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

/** Gives a card not yet played to another hand on the same open Side, within its limit. */
export function passCard(engine: Engine, state: BattleState, space: Space, from: string, card: string, to: string): BattleState {
  return change(engine, state, space, noDice, (run, cards) => {
    const giver = handOf(cards, from)
    const taker = handOf(cards, to)
    const { openSides, draw } = config(engine)
    if (from === to || giver.side !== taker.side || !openSides?.includes(giver.side)) throw new RuleError('Those hands can\'t pass cards')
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
    if (!extra || hand.extraUsed) throw new RuleError('That hand has no further turn')
    if (cards.plays.length || !allDrawn(run, cards) || cardsLeft(run, cards)) throw new RuleError('The round\'s cards come first')
    const have = Number(run.gameProp(extra.property))
    if (have < extra.cost) throw new RuleError('Not enough to pay for it')
    run.state.game[extra.property] = have - extra.cost
    hand.extraUsed = true
    cards.plays.push({ hand: key, card: null, sleeved: false, waiting: members(run, hand), bonus: false, paused: { active: null, uses: {} } })
    run.log({ kind: 'card', hand: key, card: null })
  })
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
 * everyone; any other hand shows only to its own Side. The deck and discards never show. A card being played is public.
 */
export function cardView(engine: Engine, state: BattleState, viewer: string): { hands: HandView[]; playing: { hand: string; card: string | null }[]; deck: number } {
  const cards = cardState(state)
  const open = config(engine).openSides ?? []
  return {
    hands: Object.values(cards.hands).map((h) => {
      const seen = viewer === 'all' || viewer === h.side || open.includes(h.side)
      const face = (card: string) => (seen ? card : null)
      return { key: h.key, side: h.side, members: [...h.members], drawn: h.drawn, cards: h.cards.map(face), sleeved: h.sleeved.map(face) }
    }),
    playing: cards.plays.map(({ hand, card }) => ({ hand, card })),
    deck: cards.deck.length,
  }
}

const noDice: Rng = () => { throw new RuleError('This rolls no dice') }

/** A Run that only reads. */
function reader(engine: Engine, state: BattleState, space: Space): Run {
  let found: Run | undefined
  attempt(engine, state, space, noDice, [], (run) => { found = run })
  return found!
}
