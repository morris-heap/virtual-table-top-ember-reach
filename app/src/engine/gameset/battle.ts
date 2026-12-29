// A battle run from a GameSet (VTTER-133): setting it up, the `alternate-entities` turn order, what an Entity may do
// now, and taking an action. The `card-hands` turn order is in cards.ts and shares the rest. Every function is pure: it takes a state and an injected RNG and returns a new state, or a
// question to answer first, with the state unchanged. Nothing here names any one game.

import { type Formula, namesIn } from '../../../../tools/importer/src/rules/formula.ts'
import { type ActionDef, type Engine, gameDecl, rowOf } from './load.ts'
import { type Ctx, Pause, Run, RuleError } from './run.ts'
import type { ActionRequest, Answer, BattleState, ByHand, Entity, Local, Outcome, Rng, Space, Value } from './types.ts'

/** Records every draw of an RNG, replaying `replay` first, so a request paused for an answer reruns exactly. */
export function tape(base: Rng, replay: number[] = []): { rng: Rng; draws: number[] } {
  const draws: number[] = []
  let at = 0
  return { rng: () => { const v = at < replay.length ? replay[at++]! : base(); draws.push(v); return v }, draws }
}

export interface Placement {
  id: string
  table: string
  row: string
  side: string
  at: number
  facing: number
}

/** A battle before its first round: Entities placed, nothing rolled. */
export function newBattle(engine: Engine, placements: Placement[], sides: string[], used: BattleState['used'] = {}): BattleState {
  for (const p of placements) {
    if (engine.tables[p.table]?.object !== 'entity' || !rowOf(engine, p.table, p.row)) throw new RuleError(`No ${p.table} "${p.row}"`)
    if (!sides.includes(p.side)) throw new RuleError(`No Side "${p.side}"`)
  }
  return {
    entities: placements.map((p) => ({
      id: p.id, table: p.table, row: p.row, values: { side: p.side }, conditions: [], at: p.at, facing: p.facing, inPlay: true,
    })),
    game: {},
    turn: { round: 0, sides, side: null, active: null, acted: [] },
    uses: {},
    used: structuredClone(used),
    log: [],
    over: null,
  }
}

/** Runs `work` on a copy of the state. A question pauses it, and the state is left as it was. */
export function attempt(engine: Engine, state: BattleState, space: Space, rng: Rng, answers: Answer[], work: (run: Run) => void, hand?: ByHand): Outcome {
  const recorded = tape(rng)
  const run = new Run(engine, state, space, recorded.rng, answers, hand)
  try {
    work(run)
    run.settle()
  } catch (error) {
    if (error instanceof Pause) return { state, pending: error.question, draws: recorded.draws, log: run.state.log.slice(state.log.length) }
    throw error
  }
  return { state: run.state }
}

const sideOf = (run: Run, e: Entity) => String(run.prop(e, 'side'))

/** Starts a round: `start-of-round` for every Entity in play, and the Side that goes first. */
function startRound(run: Run) {
  const s = run.state
  s.turn.round++
  s.turn.acted = []
  delete s.turn.joined
  for (const e of s.entities) run.emit('start-of-round', e)
  run.settle()
  let candidates = s.turn.sides.filter((side) => s.entities.some((e) => e.inPlay && sideOf(run, e) === side))
  const lowest = run.engine.firstSide?.lowest
  if (lowest) {
    const total = (side: string) => s.entities.filter((e) => e.inPlay && sideOf(run, e) === side)
      .reduce((sum, e) => sum + Number(run.prop(e, lowest)), 0)
    const least = Math.min(...candidates.map(total))
    candidates = candidates.filter((side) => total(side) === least)
  }
  // A tie is rolled off: each tied Side rolls a d6, and the highest goes first. After 100 ties, seat order decides.
  for (let tries = 0; candidates.length > 1 && tries < 100; tries++) {
    const rolls = candidates.map((side) => ({ side, roll: Math.floor(run.rng() * 6) + 1 }))
    const best = Math.max(...rolls.map((r) => r.roll))
    candidates = rolls.filter((r) => r.roll === best).map((r) => r.side)
  }
  s.turn.side = candidates[0] ?? null
  s.turn.active = null
  if (s.turn.side) run.log({ kind: 'round', round: s.turn.round, first: s.turn.side })
}

/** Begins the battle with its first round. */
export function startBattle(engine: Engine, state: BattleState, space: Space, rng: Rng): BattleState {
  if (engine.cards) throw new RuleError('A card battle starts with startCards')
  return attempt(engine, state, space, rng, [], (run) => {
    run.sweep()
    startRound(run)
  }).state
}

/** The Entities of the Side whose turn it is that haven't acted this round. */
export function ready(state: BattleState): Entity[] {
  if (state.over || state.turn.active) return []
  return state.entities.filter((e) => e.inPlay && e.values.side === state.turn.side && !state.turn.acted.includes(e.id))
}

/** Starts an Entity's turn: `start-of-turn`, whose handlers may ask its player questions. */
export function beginTurn(engine: Engine, state: BattleState, space: Space, entity: string, rng: Rng, answers: Answer[] = []): Outcome {
  if (!ready(state).some((e) => e.id === entity)) throw new RuleError(`${entity} can't start a turn now`)
  return attempt(engine, state, space, rng, answers, (run) => openTurn(run, entity))
}

/** The turn's start, for either turn order. `first` runs before the `start-of-turn` handlers. */
export function openTurn(run: Run, entity: string, first?: () => void) {
  run.state.turn.active = entity
  run.state.uses = {}
  run.log({ kind: 'turn', entity })
  first?.()
  run.emit('start-of-turn', run.entity(entity))
}

/** The turn's end, for either turn order: `end-of-turn`, and the pool emptied if it empties then. */
export function closeTurn(run: Run, entity: string) {
  const e = run.entity(entity)
  run.emit('end-of-turn', e)
  const pool = run.engine.pool
  if (pool && pool.clears === 'end-of-turn' && e.inPlay) run.write(e, pool.property, [])
  run.settle()
}

/**
 * Ends the active Entity's turn: `end-of-turn`, the pool emptied if it empties then, and the next Side's turn. When every
 * Entity in play has acted, the round ends: `end-of-round` for each, then a new round.
 */
export function endTurn(engine: Engine, state: BattleState, space: Space, rng: Rng): BattleState {
  const active = state.turn.active
  if (!active) throw new RuleError('No turn to end')
  if (engine.cards) throw new RuleError('A card turn ends with endMember')
  return attempt(engine, state, space, rng, [], (run) => {
    const s = run.state
    closeTurn(run, active)
    s.turn.acted.push(active)
    s.turn.active = null
    s.uses = {}
    advance(run)
  }).state
}

/** The next Side, in seat order, with an Entity left to act; or the end of the round. */
function advance(run: Run) {
  const s = run.state
  if (s.over) return
  const left = (side: string) => s.entities.some((e) => e.inPlay && sideOf(run, e) === side && !s.turn.acted.includes(e.id))
  const from = s.turn.sides.indexOf(s.turn.side ?? '')
  for (let k = 1; k <= s.turn.sides.length; k++) {
    const side = s.turn.sides[(from + k) % s.turn.sides.length]!
    if (left(side)) {
      s.turn.side = side
      return
    }
  }
  for (const e of s.entities) run.emit('end-of-round', e)
  run.settle()
  if (!s.over) startRound(run)
}

/** Entities left to act this round, by Side. */
function leftBySide(state: BattleState): Map<string, number> {
  const left = new Map<string, number>()
  for (const e of state.entities) {
    if (e.inPlay && !state.turn.acted.includes(e.id)) left.set(String(e.values.side), (left.get(String(e.values.side)) ?? 0) + 1)
  }
  return left
}

/** A Side may pass when another Side has more Entities left to act than it does. */
export function canPass(state: BattleState): boolean {
  if (state.over || state.turn.active || !state.turn.side) return false
  const left = leftBySide(state)
  const mine = left.get(state.turn.side) ?? 0
  return [...left].some(([side, n]) => side !== state.turn.side && n > mine)
}

export function pass(engine: Engine, state: BattleState, space: Space, rng: Rng): BattleState {
  if (!canPass(state)) throw new RuleError('This Side can\'t pass')
  return attempt(engine, state, space, rng, [], (run) => {
    run.log({ kind: 'pass', side: run.state.turn.side! })
    const s = run.state
    const from = s.turn.sides.indexOf(s.turn.side!)
    const left = leftBySide(s)
    for (let k = 1; k < s.turn.sides.length; k++) {
      const side = s.turn.sides[(from + k) % s.turn.sides.length]!
      if ((left.get(side) ?? 0) > 0) {
        s.turn.side = side
        return
      }
    }
  }).state
}

/**
 * Whoever runs the table sets or clears a condition by hand, for what no rule can tell, such as a weakness in play.
 * `changed:` handlers run as they would for a rule.
 */
export function setCondition(engine: Engine, state: BattleState, space: Space, entity: string, condition: string, on: boolean,
  rng: Rng, answers: Answer[] = []): Outcome {
  if (!Object.hasOwn(engine.conditions, condition)) throw new RuleError(`No condition "${condition}"`)
  return attempt(engine, state, space, rng, answers, (run) => {
    const e = run.entity(entity)
    if (!e.inPlay) throw new RuleError(`${entity} is out of play`)
    if (!on) run.removeCondition(e, condition)
    else if (!e.conditions.some((c) => c.name === condition)) run.addCondition(e, condition)
  })
}

/**
 * Whoever runs the table sets a Property by hand, an Entity's or (with no Entity) the game's, such as a setting chosen
 * before a battle. `changed:` handlers run as they would for a rule.
 */
export function setValue(engine: Engine, state: BattleState, space: Space, entity: string | null, property: string, value: Value,
  rng: Rng, answers: Answer[] = []): Outcome {
  return attempt(engine, state, space, rng, answers, (run) => {
    if (entity !== null) return run.write(run.entity(entity), property, value, true)
    const decl = gameDecl(engine, property)
    if (!decl) throw new RuleError(`No game Property "${property}"`)
    if (decl.options && !decl.options.includes(String(value))) throw new RuleError(`${property} is one of ${decl.options.join(', ')}`)
    run.state.game[property] = value
  })
}

/**
 * Whoever runs the table puts an Entity's value right by hand, in play or out of it. An Entity taken out of play by
 * mistake comes back when what removed it is no longer true, and so does a battle that ended with it.
 */
export function correctValue(engine: Engine, state: BattleState, space: Space, entity: string, property: string, value: Value,
  rng: Rng, answers: Answer[] = []): Outcome {
  return attempt(engine, state, space, rng, answers, (run) => {
    const e = run.entity(entity)
    run.write(e, property, value, true)
    const when = engine.tables[e.table]?.removedWhen
    if (e.inPlay || (when !== undefined && run.truthy(when, { self: e, locals: new Map() }))) return
    e.inPlay = true
    run.log({ kind: 'returned', entity: e.id })
    run.state.over = null
  })
}

// --- Actions ---

/** One way to take an action now: for which row of an `each`, who it may target, and which dice of the pool can pay. */
export interface Offer {
  action: string
  row?: string
  /** Entities it may be aimed at, or null when it takes no target. */
  targets: string[] | null
  /** Indices of the pool's dice that can pay, or null when it costs no die. */
  dice: number[] | null
}

const readsTarget = (action: ActionDef) => action.many !== undefined
  // A step's `target` key is where it lands, not a reason to ask for one: only what names the target does.
  || [action.when ?? '', JSON.stringify(action.steps ?? []).replaceAll('"target":', '')].some((text) => /\btarget\b/.test(text))

/** Whether an action may be aimed at this one at all: anyone else in play, and whoever takes it where the action says so. */
const mayAim = (action: ActionDef, t: Entity, by: string) => t.inPlay && (action.self === true || t.id !== by)

function context(run: Run, action: ActionDef, self: Entity, row?: string): Ctx {
  const locals = new Map<string, Local>()
  if (action.each) {
    const table = run.engine.tables[self.table]?.properties?.[action.each.in]?.table
    if (!table || row === undefined) throw new RuleError(`${action.each.in} has no rows here`)
    locals.set(action.each.as, { kind: 'row', table, id: row })
  }
  return { self, actor: self, locals }
}

const limitKey = (entity: string, action: string, row?: string) => `${entity}|${action}|${row ?? ''}`

/** The limits counted here. A battle is one scene at most, and a session outlasts it: hand its count to the next battle. */
const LONG_LIMITS = ['round', 'battle', 'scene', 'session']

/** Whoever runs the table ends a scene or a session: what was limited per that may be used again. */
export function endLimit(state: BattleState, per: string): BattleState {
  const used = { ...state.used }
  delete used[per]
  return { ...state, used }
}

/** The amounts an action takes from the Entity's Properties: each cost that is a number or a formula. */
function amounts(run: Run, action: ActionDef, ctx: Ctx): [string, number][] {
  return Object.entries(action.cost?.pay ?? {}).flatMap(([property, amount]) =>
    (typeof amount === 'object' ? [] : [[property, run.number(amount, ctx)] as [string, number]]))
}

/** The pool dice an action can pay with, or null if it pays with none. */
function payable(run: Run, action: ActionDef, ctx: Ctx): number[] | null {
  const pool = run.engine.pool
  const pay = action.cost?.pay as Record<string, unknown> | undefined
  const entries = Object.entries(pay ?? {}).filter(([, amount]) => typeof amount === 'object') as [string, { atLeast?: unknown }][]
  if (!entries.length) return null
  if (entries.length !== 1 || !pool || entries[0]![0] !== pool.property || entries[0]![1]?.atLeast === undefined) {
    throw new RuleError('Not supported yet: a cost other than amounts and one die of the pool')
  }
  const least = run.number(entries[0]![1].atLeast, ctx)
  const dice = run.prop(ctx.self, pool.property) as number[]
  return dice.flatMap((face, index) => (face >= least ? [index] : []))
}

function offersIn(run: Run, entity: string): Offer[] {
  const s = run.state
  const self = run.entity(entity)
  if (s.over || !self.inPlay) return []
  const offers: Offer[] = []
  const mine = s.turn.active === entity
  const only = s.turn.only
  for (const [name, action] of Object.entries(run.engine.actions)) {
    // An `any-time` action is offered on anyone's turn, and a turn's restrictions don't touch it.
    if (action.timing !== 'any-time') {
      if (!mine || (action.timing !== undefined && action.timing !== 'own-turn')) continue
      if (only && (only.spent || !action.traits?.includes(only.trait))) continue
    }
    const rows = action.each ? (run.prop(self, action.each.in) as string[] | null) ?? [] : [undefined]
    for (const row of rows) {
      const ctx = context(run, action, self, row)
      if (action.limit) {
        const { per } = action.limit
        if (per !== 'turn' && !LONG_LIMITS.includes(per)) throw new RuleError(`Not supported yet: a limit per ${per}`)
        const counted = per === 'turn' ? s.uses : s.used?.[per]
        if ((counted?.[limitKey(entity, name, row)] ?? 0) >= run.number(action.limit.count, ctx)) continue
      }
      // What can't be paid in full isn't offered. Paying anyway (`overdraw`) isn't built.
      if (amounts(run, action, ctx).some(([property, amount]) => Number(run.stored(self, property)) < amount)) continue
      const dice = payable(run, action, ctx)
      if (dice && !dice.length) continue
      let targets: string[] | null = null
      if (readsTarget(action)) {
        targets = s.entities.filter((t) => mayAim(action, t, entity) &&
          (action.when === undefined || run.truthy(action.when, { ...ctx, target: t }))).map((t) => t.id)
        if (!targets.length) continue
      } else if (action.when !== undefined && !run.truthy(action.when, ctx)) continue
      offers.push({ action: name, ...(row !== undefined ? { row } : {}), targets, dice })
    }
  }
  return offers
}

/** A run that only reads: it never changes the state, so it needs no copy of it, and it rolls nothing. */
const reader = (engine: Engine, state: BattleState, space: Space, why: string) =>
  new Run(engine, state, space, () => { throw new RuleError(why) }, [], undefined, true)

/** What an action takes from an Entity's Properties now, for showing it before it is taken. */
export function costs(engine: Engine, state: BattleState, space: Space, entity: string, offer: Pick<Offer, 'action' | 'row'>): [string, number][] {
  const run = reader(engine, state, space, 'Reading rolls no dice')
  const action = engine.actions[offer.action]!
  return amounts(run, action, context(run, action, run.entity(entity), offer.row)).filter(([, amount]) => amount > 0)
}

/** What the active Entity can do now. */
export function offers(engine: Engine, state: BattleState, space: Space, entity: string): Offer[] {
  return offersIn(reader(engine, state, space, 'Offers roll no dice'), entity)
}

// --- What can't be done now (VTTER-354) ---

/** An action nobody can take now, though it is theirs to take, and everything that stands in its way. */
export interface Refusal {
  action: string
  row?: string
  /** The reasons in `known` that hold it back, those about whoever acts first. */
  why: string[]
  /** What it takes more of than there is. */
  short: { property: string; needs: number; has: number }[]
  /** It was taken as often as it may be per this. */
  used?: string
}

/** The parts of a formula that must all hold. */
const partsOf = (f: Formula): Formula[] => (f.kind === 'binary' && f.op === 'and' ? [...partsOf(f.left), ...partsOf(f.right)] : [f])
const partKey = (f: Formula) => JSON.stringify(f)

/** Which of `tests` fail, or null as soon as one does that isn't told: what comes after it may ask for what this Entity doesn't have. */
function failing(run: Run, tests: Formula[], ctx: Ctx, told: ReadonlyMap<string, string>): string[] | null {
  const held: string[] = []
  for (const f of tests) {
    if (run.test(f, ctx)) continue
    const key = partKey(f)
    if (!told.has(key)) return null
    held.push(key)
  }
  return held
}

/**
 * The own-turn actions the active Entity can't take now. `known` are the tests worth telling, by formula, each with what to say
 * when it fails. An action held back by any other test is left out: it isn't theirs, or what it asks isn't theirs to know.
 */
export function refusals(engine: Engine, state: BattleState, space: Space, entity: string, known: readonly { when: string; why: string }[]): Refusal[] {
  // A turn held to one kind of action has nothing else to offer, whatever would allow it.
  if (state.turn.active !== entity || state.turn.only) return []
  return refused(engine, state, space, entity, known, (action) => action.timing === undefined || action.timing === 'own-turn')
}

/** Why an Entity can't take these actions now, whatever their timing and whoever's turn it is (VTTER-374). One it can take, or that isn't its own, is left out. */
export function refusalsOf(engine: Engine, state: BattleState, space: Space, entity: string, known: readonly { when: string; why: string }[], names: readonly string[]): Refusal[] {
  return refused(engine, state, space, entity, known, (_, name) => names.includes(name))
}

function refused(engine: Engine, state: BattleState, space: Space, entity: string, known: readonly { when: string; why: string }[],
  asked: (action: Engine['actions'][string], name: string) => boolean): Refusal[] {
  const run = reader(engine, state, space, 'Offers roll no dice')
  const s = run.state
  const self = run.entity(entity)
  if (s.over || !self.inPlay) return []
  const told = new Map(known.map(({ when, why }) => [partKey(engine.formula(when)), why]))
  const offered = new Set(offersIn(run, entity).map((o) => limitKey(entity, o.action, o.row)))
  const out: Refusal[] = []
  for (const [name, action] of Object.entries(engine.actions)) {
    if (!asked(action, name)) continue
    const parts = action.when === undefined ? [] : partsOf(engine.formula(action.when))
    const aimed = readsTarget(action)
    const ofTarget = (f: Formula) => aimed && namesIn(f).names.some((n) => n.split('.')[0] === 'target')
    for (const row of action.each ? (run.prop(self, action.each.in) as string[] | null) ?? [] : [undefined]) {
      if (offered.has(limitKey(entity, name, row))) continue
      const ctx = context(run, action, self, row)
      const held = failing(run, parts.filter((f) => !ofTarget(f)), ctx, told)
      if (!held) continue
      if (aimed) {
        const tests = parts.filter(ofTarget)
        const nearest = s.entities.filter((t) => mayAim(action, t, entity)).map((t) => failing(run, tests, { ...ctx, target: t }, told))
          .filter((keys) => keys !== null).sort((a, b) => a.length - b.length)[0]
        if (!nearest) continue
        held.push(...nearest)
      }
      const short = amounts(run, action, ctx).map(([property, needs]) => ({ property, needs, has: Number(run.stored(self, property)) })).filter((x) => x.has < x.needs)
      const { limit } = action
      const counted = limit && (limit.per === 'turn' ? s.uses : s.used?.[limit.per])
      const used = limit && (counted?.[limitKey(entity, name, row)] ?? 0) >= run.number(limit.count, ctx)
      const why = [...new Set(held.map((k) => told.get(k)!))]
      // Without a reason there is nothing to tell.
      if (!why.length && !short.length && !used) continue
      out.push({ action: name, ...(row !== undefined ? { row } : {}), why, short, ...(used ? { used: limit.per } : {}) })
    }
  }
  return out
}

/** Takes an action: checks it is offered, pays its cost, counts its limit, and runs it. */
export function act(engine: Engine, state: BattleState, space: Space, request: ActionRequest, rng: Rng, answers: Answer[] = [], hand?: ByHand): Outcome {
  return attempt(engine, state, space, rng, answers, (run) => {
    const offer = offersIn(run, request.entity).find((o) => o.action === request.action && o.row === request.row)
    if (!offer) throw new RuleError(`${request.action} isn't possible now`)
    const action = engine.actions[request.action]!
    const aimed = action.many ? request.targets ?? [] : [request.target ?? '']
    if (offer.targets && (!aimed.length || new Set(aimed).size !== aimed.length || aimed.some((t) => !offer.targets!.includes(t)))) {
      throw new RuleError('That target is out of reach')
    }
    if (offer.dice && !offer.dice.includes(request.die ?? -1)) throw new RuleError('That die can\'t pay for it')
    if (run.state.turn.only && action.timing !== 'any-time') run.state.turn.only.spent = true
    const self = run.entity(request.entity)
    run.log({
      kind: 'action', entity: self.id, action: request.action,
      ...(request.row !== undefined ? { row: request.row } : {}), ...(request.target !== undefined ? { target: request.target } : {}),
      ...(offer.dice ? { die: (run.prop(self, engine.pool!.property) as number[])[request.die!] } : {}),
    })
    for (const [property, amount] of amounts(run, action, context(run, action, self, request.row))) {
      run.write(self, property, Number(run.stored(self, property)) - amount)
    }
    if (offer.dice) {
      const pool = [...(run.prop(self, engine.pool!.property) as number[])]
      pool.splice(request.die!, 1)
      run.write(self, engine.pool!.property, pool)
    }
    if (action.limit) {
      const key = limitKey(self.id, request.action, request.row)
      const { per } = action.limit
      const counted = per === 'turn' ? run.state.uses : ((run.state.used ??= {})[per] ??= {})
      counted[key] = (counted[key] ?? 0) + 1
    }
    const fresh = () => context(run, action, self, request.row)
    const perform = (ctx: Ctx) => (action.effect ? run.applyEffect(action.effect, ctx) : run.runSteps(action.steps ?? [], ctx))
    if (action.many?.before) run.applyEffect(action.many.before, fresh())
    for (const id of offer.targets ? aimed : [undefined]) {
      if (action.many) run.nextTarget()
      const ctx = fresh()
      if (id !== undefined) ctx.target = run.entity(id)
      perform(ctx)
    }
    if (action.many) run.nextTarget()
    if (action.many?.then) run.applyEffect(action.many.then, { ...fresh(), amount: aimed.length })
  }, hand)
}

/** A Property of an Entity as the rules see it now, its modifiers included. */
export function read(engine: Engine, state: BattleState, space: Space, entity: string, name: string): Value {
  const run = reader(engine, state, space, 'Reading rolls no dice')
  const value = run.prop(run.entity(entity), name)
  // A list is the state's own, so whoever asked gets a copy.
  return typeof value === 'object' && value !== null ? structuredClone(value) : value
}

/** What a formula gives for an Entity now, such as the number a sheet's own is held against. */
export function reckon(engine: Engine, state: BattleState, space: Space, entity: string, formula: string): Value {
  const run = reader(engine, state, space, 'Reading rolls no dice')
  return run.evaluate(formula, { self: run.entity(entity), locals: new Map() }) as Value
}

/** Replays a paused request: the draws it made before its question, then fresh ones. */
export const resume = (rng: Rng, draws: number[]): Rng => tape(rng, draws).rng
