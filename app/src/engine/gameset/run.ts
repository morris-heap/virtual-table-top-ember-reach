// Running a GameSet's rules (VTTER-133): formulas, modifiers, dice, the nine steps, handlers and `changed` events, as
// docs/object-model/rule-format.md and the 2026-12-03 decision on effect rules describe them. A Run works on its own
// copy of the state, so every function that uses one stays pure. Nothing here names any one game.

import { NEXT_TURN, NOTE_HOLE } from '../../../../tools/importer/src/rules/check.ts'
import type { Formula } from '../../../../tools/importer/src/rules/formula.ts'
import { type Engine, declOf, gameDecl, type Bar, rowOf, type Handler, type Modifier, type Step } from './load.ts'
import type { Sum, SumPart } from '../rollCard.ts'
import type {
  Answer, BattleState, ByHand, ConditionState, Entity, Goes, Local, LogEntry, Question, Rng, RollRef, RowRef, RowValues, Scalar, Space, ThrownDice, Value,
} from './types.ts'

/** The most steps one request may run, handlers included (for each target, where it is aimed at many), and the most dice one roll may throw (decision 2026-12-03). */
export const MAX_STEPS = 200
export const MAX_DICE = 100

/** A `note` step's `sum`, as a rule writes it: formulas, and the names of rolls. */
interface SumStep { name: string; total: Formula; parts: { roll?: string; add?: Formula; times?: Formula; divide?: Formula; label?: string; when?: Formula }[] }

/** The answer that leaves a token where it is. */
export const STAY = 'stay'

export class RuleError extends Error {
  override name = 'RuleError'
}

/** Thrown when a step needs an answer nobody has given yet. The request is then retried with the answer. */
export class Pause {
  readonly question: Question
  constructor(question: Question) {
    this.question = question
  }
}

/** Who and what a formula reads (rule-format.md, "Who is who"). */
export interface Ctx {
  self: Entity
  target?: Entity
  actor?: Entity
  locals: Map<string, Local>
  amount?: Value
  /** Values `apply` handed an effect with `with`. */
  given?: Record<string, Value>
  /** The condition whose handler started this, for `condition.<name>`. */
  condition?: ConditionState
}

const isRow = (v: unknown): v is RowRef => typeof v === 'object' && v !== null && !Array.isArray(v) && (v as RowRef).kind === 'row'
/** An Entity stands for its id where values are compared. */
const idOf = (v: Value | Entity): Value => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Entity).id : v)
const isRoll = (v: unknown): v is RollRef => typeof v === 'object' && v !== null && !Array.isArray(v) && (v as RollRef).kind === 'roll'

/** Whether a roll is the one a throw allowed. */
export const sameDice = (a: ThrownDice | undefined, b: ThrownDice) =>
  !!a && a.sides === b.sides && a.count === b.count && a.look === b.look && a.check === b.check

export class Run {
  readonly state: BattleState
  private steps = 0
  private answerAt = 0
  /** Changes waiting to set off `changed:<name>`, once for each Entity and Property, in order. */
  private pending: { entity: string; name: string }[] = []

  readonly engine: Engine
  readonly space: Space
  readonly rng: Rng
  private readonly answers: Answer[]
  private readonly hand?: ByHand
  private throwAt = 0

  /** `reading` is for a run that only reads, so it works on the state itself: a copy for every value read is most of a view's time. */
  constructor(engine: Engine, state: BattleState, space: Space, rng: Rng, answers: Answer[] = [], hand?: ByHand, reading = false) {
    this.engine = engine
    this.space = space
    this.rng = rng
    this.answers = answers
    this.hand = hand
    this.state = reading ? state : structuredClone(state)
  }

  entity(id: string): Entity {
    const found = this.state.entities.find((e) => e.id === id)
    if (!found) throw new RuleError(`No Entity "${id}"`)
    return found
  }

  log(entry: LogEntry) {
    this.state.log.push(entry)
  }

  // --- Reading values ---

  /** A Property of an Entity: its value or its row's or its default, or a formula worked out, then its modifiers. */
  prop(e: Entity, name: string): Value {
    const decl = declOf(this.engine, e.table, name)
    let base: Value
    if (decl?.type === 'formula') base = this.evaluate(decl.value!, { self: e, locals: new Map() }) as Value
    else if (Object.hasOwn(e.values, name)) base = e.values[name]!
    else {
      const row = rowOf(this.engine, e.table, e.row)
      base = (row && Object.hasOwn(row, name) ? row[name] : decl?.default ?? null) as Value
    }
    const mods = this.modifiersOn(e, name)
    return mods.length ? this.modify(base, mods, { self: e, locals: new Map() }) : base
  }

  gameProp(name: string): Value {
    if (Object.hasOwn(this.state.game, name)) return this.state.game[name]!
    const decl = gameDecl(this.engine, name)
    if (!decl) throw new RuleError(`No game Property "${name}"`)
    return (decl.default ?? null) as Value
  }

  /** The modifiers that hold on `on` for an Entity: the GameSet's own, then its conditions'. */
  modifiersOn(e: Entity, on: string): { mod: Modifier; condition?: ConditionState }[] {
    const found: { mod: Modifier; condition?: ConditionState }[] = []
    for (const mod of this.engine.modifiers) if (mod.on === on) found.push({ mod })
    for (const condition of e.conditions) {
      for (const mod of this.engine.conditions[condition.name]?.modifiers ?? []) if (mod.on === on) found.push({ mod, condition })
    }
    return found
  }

  /** `set` first (the last applied wins), then `add`, then `at-least` and `at-most` (rule-format.md, "Order and stacking"). */
  private modify(base: Value, mods: { mod: Modifier; condition?: ConditionState }[], ctx: Ctx): Value {
    const live = mods.filter(({ mod, condition }) => mod.when === undefined || this.truthy(mod.when, { ...ctx, condition }))
    const value = (m: (typeof live)[number]) => this.number(m.mod.value, { ...ctx, condition: m.condition })
    let result = base
    for (const m of live) if (m.mod.op === 'set') result = value(m)
    for (const m of live) if (m.mod.op === 'add') result = Number(result) + value(m)
    for (const m of live) if (m.mod.op === 'at-least') result = Math.max(Number(result), value(m))
    for (const m of live) if (m.mod.op === 'at-most') result = Math.min(Number(result), value(m))
    for (const m of live) {
      if (!['set', 'add', 'at-least', 'at-most'].includes(m.mod.op)) throw new RuleError(`Not supported yet: a "${m.mod.op}" modifier on a Property`)
    }
    return result
  }

  number(value: unknown, ctx: Ctx): number {
    const n = typeof value === 'number' ? value : this.evaluate(String(value), ctx)
    if (typeof n !== 'number' || Number.isNaN(n)) throw new RuleError(`"${String(value)}" is not a number`)
    return n
  }

  truthy(value: unknown, ctx: Ctx): boolean {
    return typeof value === 'boolean' ? value : Boolean(this.evaluate(String(value), ctx))
  }

  /** Whether part of a formula holds. */
  test(part: Formula, ctx: Ctx): boolean {
    return Boolean(this.walk(part, ctx))
  }

  evaluate(source: string, ctx: Ctx): Value | Entity {
    return this.walk(this.engine.formula(source), ctx)
  }

  private walk(node: Formula, ctx: Ctx): Value | Entity {
    switch (node.kind) {
      case 'number':
      case 'boolean':
      case 'string':
        return node.value
      case 'name':
        return this.resolve(node.name, ctx)
      case 'unary': {
        const of = this.walk(node.of, ctx)
        return node.op === 'not' ? !of : -Number(of)
      }
      case 'binary': {
        if (node.op === 'and') return Boolean(this.walk(node.left, ctx)) && Boolean(this.walk(node.right, ctx))
        if (node.op === 'or') return Boolean(this.walk(node.left, ctx)) || Boolean(this.walk(node.right, ctx))
        // An Entity is compared by its id, so `actor.taunter != self` holds one against an id a value keeps.
        const a = idOf(this.walk(node.left, ctx))
        const b = idOf(this.walk(node.right, ctx))
        switch (node.op) {
          case '==': return a === b
          case '!=': return a !== b
          case '<': return Number(a) < Number(b)
          case '<=': return Number(a) <= Number(b)
          case '>': return Number(a) > Number(b)
          case '>=': return Number(a) >= Number(b)
          case '+': return Number(a) + Number(b)
          case '-': return Number(a) - Number(b)
          case '*': return Number(a) * Number(b)
          // Division by zero gives 0, so one bad number can't stop a battle (formulas.md).
          case '/': return Number(b) === 0 ? 0 : Number(a) / Number(b)
        }
        throw new RuleError(`Unknown operator "${node.op}"`)
      }
      case 'call':
        return this.call(node.fn, node.args, ctx)
    }
  }

  private call(fn: string, args: Formula[], ctx: Ctx): Value {
    const nums = () => args.map((a) => Number(this.walk(a, ctx)))
    const entityArg = (a: Formula): Entity => {
      const v = this.walk(a, ctx)
      if (typeof v !== 'object' || v === null || Array.isArray(v) || !('inPlay' in v)) throw new RuleError(`${fn} needs Entities, such as self and target`)
      return v
    }
    switch (fn) {
      case 'min': return Math.min(...nums())
      case 'max': return Math.max(...nums())
      case 'floor': return Math.floor(nums()[0]!)
      case 'ceil': return Math.ceil(nums()[0]!)
      case 'abs': return Math.abs(nums()[0]!)
      // lowest(value): the least of a value among the Entities in play on this one's Side, itself included.
      case 'lowest': {
        const side = this.prop(ctx.self, 'side')
        const on = this.state.entities.filter((e) => e.inPlay && this.prop(e, 'side') === side)
        return Math.min(...on.map((e) => Number(this.walk(args[0]!, { self: e, locals: new Map() }))))
      }
      case 'if': return this.walk(args[0]!, ctx) ? this.walk(args[1]!, ctx) as Value : this.walk(args[2]!, ctx) as Value
      case 'has': {
        const [first, second] = args
        const holder = second ? entityArg(first!) : ctx.self
        const name = (second ?? first)!
        if (name.kind !== 'name') throw new RuleError('has() names a condition')
        return holder.conditions.some((c) => c.name === name.name)
      }
      case 'distance': return this.space.distance(this.state, entityArg(args[0]!), entityArg(args[1]!))
      case 'arc': return this.space.arc(this.state, entityArg(args[0]!), entityArg(args[1]!))
      case 'sees': return this.space.sees(this.state, entityArg(args[0]!), entityArg(args[1]!))
      case 'terrain': return this.space.terrain(this.state, entityArg(args[0]!), String(this.walk(args[1]!, ctx)))
      case 'lookup': {
        const [table, row, column] = args
        // lookup(table, row, column): one cell. A column the row leaves out reads as its default.
        if (column && table!.kind === 'name' && this.engine.tables[table!.name]) {
          return this.cell(table!.name, String(this.walk(row!, ctx)), String(this.walk(column, ctx)))
        }
        break
      }
      case 'count': {
        const list = this.walk(args[0]!, ctx)
        if (!Array.isArray(list)) throw new RuleError('count() reads a list')
        if (args.length === 1) return list.length
        // count(list, value): the entries of a list of row ids that are the value.
        if (args.length === 2) {
          const value = this.walk(args[1]!, ctx)
          return list.filter((entry) => entry === value).length
        }
        // count(list, column, value): the rows of a table Property whose column holds the value.
        const column = String(this.walk(args[1]!, ctx))
        const value = this.walk(args[2]!, ctx)
        return list.filter((row) => {
          if (typeof row !== 'object') throw new RuleError('Not supported yet: counting a column of row ids')
          return row[column] === value
        }).length
      }
    }
    throw new RuleError(`Not supported yet: the function ${fn}()`)
  }

  /** A name, resolved in the schema's order (docs/object-model/schema.md, "Names"). */
  resolve(name: string, ctx: Ctx): Value | Entity {
    const [head, ...rest] = name.split('.') as [string, ...string[]]
    if (ctx.locals.has(head)) {
      const local = ctx.locals.get(head)!
      if (isRoll(local)) {
        if (!rest.length || rest[0] === 'total') return local.total
        if (rest[0] === 'natural' || rest[0] === 'margin' || rest[0] === 'again') return local[rest[0]]
        throw new RuleError(`A roll has no "${rest[0]}"`)
      }
      if (isRow(local)) return rest.length ? this.cell(local.table, local.id, rest[0]!) : local.id
      if (rest.length) throw new RuleError(`"${head}" holds a value, not a row`)
      return local
    }
    if (!rest.length && head === 'amount' && ctx.amount !== undefined) return ctx.amount
    if (!rest.length && ctx.given && Object.hasOwn(ctx.given, head)) return ctx.given[head]!
    if (head === 'condition') {
      if (!ctx.condition || !Object.hasOwn(ctx.condition.carried, rest[0] ?? '')) throw new RuleError(`No condition value "${name}"`)
      return ctx.condition.carried[rest[0]!]!
    }
    if (head === 'game') return this.gameProp(rest[0]!)
    if (head === 'self' || head === 'target' || head === 'actor') {
      const e = ctx[head]
      if (!e) throw new RuleError(`No ${head} here`)
      return rest.length ? this.path(e, rest) : e
    }
    const formulas = (this.engine.def.formulas ?? {}) as Record<string, unknown>
    if (Object.hasOwn(formulas, name)) return this.evaluate(String(formulas[name]), ctx)
    if (declOf(this.engine, ctx.self.table, head)) return this.path(ctx.self, [head, ...rest])
    if (!rest.length && gameDecl(this.engine, head)) return this.gameProp(head)
    throw new RuleError(`Nothing defines "${name}"`)
  }

  /** A Property, then at most one step through a reference to its row's column. */
  private path(e: Entity, parts: string[]): Value {
    const [first, column] = parts as [string, string | undefined]
    const value = this.prop(e, first)
    if (column === undefined) return value
    const decl = declOf(this.engine, e.table, first)
    if (decl?.type !== 'reference' || typeof value !== 'string') throw new RuleError(`"${first}.${column}" needs a reference`)
    return this.cell(decl.table!, value, column)
  }

  cell(table: string, id: string, column: string): Value {
    const row = rowOf(this.engine, table, id)
    if (!row) throw new RuleError(`No row "${id}" in ${table}`)
    if (Object.hasOwn(row, column)) return row[column] as Value
    const decl = this.engine.tables[table]?.properties?.[column]
    if (!decl) throw new RuleError(`${table} has no column "${column}"`)
    return (decl.default ?? null) as Value
  }

  // --- Writing values ---

  private clamp(table: string | null, name: string, value: Value): Value {
    const decl = table === null ? gameDecl(this.engine, name) : declOf(this.engine, table, name)
    if (decl?.type !== 'int' || typeof value !== 'number') return value
    let v = Math.trunc(value)
    if (typeof decl.min === 'number') v = Math.max(decl.min, v)
    if (typeof decl.max === 'number') v = Math.min(decl.max, v)
    return v
  }

  /** The bar that keeps a value from changing this way, if one of the Entity's conditions has one. */
  private barOn(e: Entity, name: string, from: Value, to: Value): Bar | undefined {
    const size = (v: Value) => (Array.isArray(v) ? v.length : Number(v))
    const against = size(to) < size(from) ? 'less' : size(to) > size(from) ? 'more' : undefined
    return e.conditions.flatMap((c) => this.engine.conditions[c.name]?.bars ?? []).find((g) => g.property === name && g.against === against)
  }

  /** Writes a value. `byHand` is whoever runs the table putting it right, which no bar stops. */
  write(e: Entity, name: string, value: Value, byHand = false) {
    const decl = declOf(this.engine, e.table, name)
    if (!decl) throw new RuleError(`${e.table} has no Property "${name}"`)
    if (decl.type === 'formula') throw new RuleError(`"${name}" is a formula and is never written`)
    const from = this.stored(e, name)
    const to = this.clamp(e.table, name, value)
    if (JSON.stringify(from) === JSON.stringify(to)) return
    const bar = byHand ? undefined : this.barOn(e, name, from, to)
    if (bar) {
      if (bar.note !== undefined) this.step({ do: 'note', text: bar.note }, { self: e, locals: new Map() })
      return
    }
    e.values[name] = to
    this.log({ kind: 'change', entity: e.id, property: name, from, to })
    this.changed(e.id, name)
  }

  /** The stored value, before modifiers: what `add` adds to. */
  stored(e: Entity, name: string): Value {
    if (Object.hasOwn(e.values, name)) return e.values[name]!
    const row = rowOf(this.engine, e.table, e.row)
    return (row && Object.hasOwn(row, name) ? row[name] : declOf(this.engine, e.table, name)?.default ?? null) as Value
  }

  changed(entity: string, name: string) {
    if (!this.pending.some((p) => p.entity === entity && p.name === name)) this.pending.push({ entity, name })
  }

  // --- Steps ---

  /** An action aimed at many starts its count again for each of them, so how many it catches never looks like a loop (VTTER-359). */
  nextTarget() {
    this.steps = 0
  }

  private count() {
    if (++this.steps > MAX_STEPS) throw new RuleError(`More than ${MAX_STEPS} steps in one go: a rule loops`)
  }

  private answer(question: Question): Answer {
    if (this.answerAt < this.answers.length) return this.answers[this.answerAt++]!
    throw new Pause(question)
  }

  /** The Entities a step reaches: `self` when it names none (rule-format.md, "Steps"). */
  targets(step: Step, ctx: Ctx): Entity[] {
    const target = (step.target as string | undefined) ?? 'self'
    if (target === 'self') return [ctx.self]
    if (target === 'target') {
      if (!ctx.target) throw new RuleError('This step needs a target')
      return [ctx.target]
    }
    if (target === 'actor') return ctx.actor ? [ctx.actor] : []
    // `@name` is the Entity whose id the name holds, such as whoever staked a token on this roll.
    if (target.startsWith('@')) {
      const id = this.evaluate(target.slice(1), ctx)
      return this.state.entities.filter((e) => e.inPlay && e.id === id)
    }
    if (target === 'side') {
      const side = this.prop(ctx.self, 'side')
      return this.state.entities.filter((e) => e.inPlay && this.prop(e, 'side') === side)
    }
    if (target === 'all') return this.state.entities.filter((e) => e.inPlay)
    const within = /^within (.+)$/.exec(target)
    if (within) return this.space.within(this.state, ctx.self, this.number(/^\d+$/.test(within[1]!) ? Number(within[1]) : within[1], ctx))
    throw new RuleError(`Not supported yet: the target "${target}"`)
  }

  runSteps(steps: Step[], ctx: Ctx) {
    for (const step of steps) {
      this.count()
      if (step.when !== undefined && !this.truthy(step.when, ctx)) continue
      this.step(step, ctx)
    }
  }

  private step(step: Step, ctx: Ctx) {
    switch (step.do) {
      case 'set':
      case 'add': {
        if (step.as !== undefined) {
          ctx.locals.set(String(step.as), this.valueOf(step.value, ctx))
          return
        }
        const property = String(step.property)
        if (property.startsWith('game.') || step.target === 'game') {
          const name = property.replace(/^game\./, '')
          const v = this.valueOf(step.value, ctx)
          const from = this.gameProp(name)
          const to = this.clamp(null, name, step.do === 'add' ? Number(from) + Number(v) : v)
          this.state.game[name] = to
          return
        }
        if (step.row !== undefined) {
          // A new row of a table Property, its columns worked out now.
          const row = Object.fromEntries(Object.entries(step.row as Record<string, unknown>)
            .map(([column, cell]) => [column, this.valueOf(cell, ctx) as Scalar]))
          for (const e of this.targets(step, ctx)) this.write(e, property, [...(this.stored(e, property) as RowValues[]), row])
          return
        }
        const value = this.valueOf(step.value, ctx)
        for (const e of this.targets(step, ctx)) {
          this.write(e, property, step.do === 'add' ? Number(this.stored(e, property)) + Number(value) : value)
        }
        return
      }
      case 'roll':
        return this.roll(step, ctx)
      case 'pick': {
        const from = this.number(step.from, ctx)
        const bands = step.bands as [number | null, string | null][]
        const band = bands.find(([upTo]) => upTo === null || from <= upTo)!
        if (band[1] === null) return
        this.log({ kind: 'pick', entity: ctx.self.id, outcome: band[1] })
        return this.applyEffect(band[1], { ...ctx, locals: new Map() })
      }
      case 'apply': {
        const amount = step.amount === undefined ? undefined : this.valueOf(step.amount, ctx)
        const given = step.with === undefined ? undefined : Object.fromEntries(
          Object.entries(step.with as Record<string, unknown>).map(([k, v]) => [k, this.valueOf(v, ctx)]))
        for (const e of this.targets(step, ctx)) {
          if (step.effect !== undefined) {
            this.applyEffect(String(step.effect), { self: e, target: ctx.target, actor: ctx.actor, locals: new Map(), amount, given })
          } else if (step.condition !== undefined) {
            const name = String(step.condition)
            this.addCondition(e, name, given, step.until === undefined ? undefined : String(step.until))
          } else throw new RuleError('Not supported yet: applying a feature')
        }
        return
      }
      case 'remove': {
        if (step.property !== undefined) {
          // The first row whose columns all hold the values given.
          const property = String(step.property)
          const match = Object.entries(step.row as Record<string, unknown>).map(([column, cell]) => [column, this.valueOf(cell, ctx)] as const)
          for (const e of this.targets(step, ctx)) {
            const rows = this.stored(e, property) as RowValues[]
            const at = rows.findIndex((row) => match.every(([column, value]) => row[column] === value))
            if (at >= 0) this.write(e, property, rows.filter((_, i) => i !== at))
          }
          return
        }
        if (step.condition === undefined) throw new RuleError('Not supported yet: removing a feature')
        const name = String(step.condition)
        for (const e of this.targets(step, ctx)) this.removeCondition(e, name)
        return
      }
      case 'move': {
        if (this.space.hexOf) return this.place(step, ctx)
        if (step.within !== undefined || step.jumps !== undefined || step.away !== undefined) throw new RuleError('Not supported yet: a move within a band, a jump or a push on the battle\'s own map')
        const distance = this.number(step.distance, ctx)
        for (const e of this.targets(step, ctx)) {
          const reach = this.space.reach(this.state, e, distance)
          const answer = this.answer({ kind: 'move', entity: e.id, distance, reach: Object.fromEntries(reach) })
          if (typeof answer !== 'object' || !reach.has(answer.to) || !Number.isInteger(answer.facing) || answer.facing < 0 || answer.facing > 5) {
            throw new RuleError('That move is out of reach')
          }
          this.log({ kind: 'move', entity: e.id, from: e.at, to: answer.to, facing: answer.facing })
          e.at = answer.to
          e.facing = answer.facing
        }
        return
      }
      case 'note': {
        // `{formula}` in the text shows its value (rule-format.md, "note").
        // One that is an Entity is kept as `{@id}`, for whoever reads the log to name.
        const named: Record<string, Entity | undefined> = { self: ctx.self, target: ctx.target, actor: ctx.actor }
        const text = String(step.text ?? '').replace(NOTE_HOLE, (_, hole: string) =>
          (named[hole] && !ctx.locals.has(hole) ? `{@${named[hole].id}}` : String(this.valueOf(hole, ctx))))
        // With a `degree`, it says how the roll came out (VTTER-333).
        const result = step.degree === undefined ? {} : {
          degree: String(this.valueOf(step.degree, ctx)),
          ...(step.margin === undefined ? {} : { margin: this.number(step.margin, ctx) }),
          ...(step.against === undefined ? {} : { against: this.number(step.against, ctx) }),
        }
        for (const e of this.targets(step, ctx)) this.log({ kind: 'note', entity: e.id, text, ...result, ...(step.sum === undefined ? {} : { sum: this.sum(step.sum as SumStep, ctx) }) })
        return
      }
      case 'ask': {
        const as = String(step.as)
        if (step.min !== undefined) {
          const min = this.number(step.min, ctx)
          const max = this.number(step.max, ctx)
          const answer = this.answer({ kind: 'number', entity: ctx.self.id, as, min, max })
          if (typeof answer !== 'number' || !Number.isInteger(answer) || answer < min || answer > max) {
            throw new RuleError(`${as} is a whole number from ${min} to ${max}`)
          }
          ctx.locals.set(as, answer)
        } else if (Array.isArray(step.options)) {
          // `offer` leaves an option out while its formula is false, such as a colour of token nobody holds.
          const offer = (step.offer ?? {}) as Record<string, unknown>
          const options = (step.options as string[]).filter((o) => offer[o] === undefined || this.truthy(offer[o], ctx))
          if (!options.length) throw new RuleError(`There is nothing to choose for ${as}`)
          // With `offer`, a single option left is no choice, so nobody is asked.
          const answer = step.offer !== undefined && options.length === 1 ? options[0]!
            : this.answer({ kind: 'option', entity: ctx.self.id, as, options })
          if (typeof answer !== 'string' || !options.includes(answer)) throw new RuleError(`${as} is one of ${options.join(', ')}`)
          ctx.locals.set(as, answer)
        } else throw new RuleError('Not supported yet: asking for a row')
        return
      }
    }
    throw new RuleError(`Unknown step "${step.do}"`)
  }

  /** A move where the hexes are kept outside the battle: whoever the rule serves picks one, and what keeps them moves the token. */
  private place(step: Step, ctx: Ctx) {
    const by = (ctx.actor ?? ctx.self).id
    for (const e of this.targets(step, ctx)) {
      const from = this.space.hexOf!(e.id)
      if (from === undefined) continue
      const away = step.away === undefined ? undefined : idOf(this.resolve(String(step.away), ctx)) as string
      const goes: Goes = {
        ...(step.within === undefined ? { zones: this.number(step.distance, ctx) } : { within: String(this.valueOf(step.within, ctx)) }),
        ...(step.jumps === true ? { jumps: true as const } : {}), ...(e.id === by ? {} : { thrown: true as const }), ...(away === undefined ? {} : { away }),
      }
      const to = this.answer({ kind: 'place', entity: e.id, by, goes })
      if (to === STAY || to === from) continue
      if (typeof to !== 'number' || !Number.isInteger(to) || to < 0) throw new RuleError('Pick a hex on the map')
      this.log({ kind: 'move', entity: e.id, from, to })
    }
  }

  private valueOf(value: unknown, ctx: Ctx): Value {
    if (Array.isArray(value)) return value as Value
    if (typeof value === 'number' || typeof value === 'boolean') return value
    const v = this.evaluate(String(value), ctx)
    if (typeof v === 'object' && v !== null && !Array.isArray(v)) return (v as Entity).id
    return v
  }

  addCondition(e: Entity, name: string, carried: Record<string, Value> = {}, until?: string) {
    e.conditions = e.conditions.filter((c) => c.name !== name)
    // One that lasts until the end of the holder's next turn outlasts the turn they are taking, if they are taking one.
    const ends = until === NEXT_TURN ? { until: 'end-of-turn', ...(this.onTurn(e.id) ? { passes: true as const } : {}) } : until ? { until } : {}
    e.conditions.push({ name, carried, ...ends })
    this.log({ kind: 'condition', entity: e.id, name, applied: true })
    this.changed(e.id, name)
  }

  /** Whether an Entity's turn is under way, or waits beneath a card that interrupted it. */
  private onTurn(id: string): boolean {
    return this.state.turn.active === id || (this.state.cards?.plays.some((p) => p.paused.active === id) ?? false)
  }

  removeCondition(e: Entity, name: string) {
    if (!e.conditions.some((c) => c.name === name)) return
    e.conditions = e.conditions.filter((c) => c.name !== name)
    this.log({ kind: 'condition', entity: e.id, name, applied: false })
    this.changed(e.id, name)
  }

  applyEffect(name: string, ctx: Ctx) {
    const steps = this.engine.effects[name]
    if (!steps) throw new RuleError(`No effect "${name}"`)
    this.runSteps(steps, ctx)
  }

  // --- Dice ---

  /** Stops for whoever throws these dice by hand, unless they have thrown them. */
  private waitForThrow(entity: string, by: 'gm' | undefined, dice: ThrownDice) {
    const hand = this.hand
    if (!hand || dice.count === 0 || !hand.theirs(entity, by)) return
    if (hand.only) { hand.only.push(dice); return }
    if (!sameDice(hand.thrown[this.throwAt], dice)) throw new Pause({ kind: 'throw', entity, dice })
    this.throwAt++
  }

  private die(sides: number): number {
    return Math.floor(this.rng() * sides) + 1
  }

  /** `2d6`, `d6` or `n d6`, where a name counts the dice, or a name that holds any of these. */
  private parseDice(spec: string, ctx: Ctx): { count: number; sides: number; pick: boolean } {
    const dice = /^(?:(\d+)|([A-Za-z_][\w.-]*) )?d(\d+|\{[A-Za-z_][\w.-]*\})$/
    // Or a name that holds dice, such as a column of the row an Entity refers to.
    const m = dice.exec(spec) ?? (/^[A-Za-z_][\w.-]*$/.test(spec) ? dice.exec(String(this.evaluate(spec, ctx))) : null)
    if (!m) throw new RuleError(`Not supported yet: dice "${spec}"`)
    const count = m[1] !== undefined ? Number(m[1]) : m[2] !== undefined ? this.number(m[2], ctx) : 1
    // `d{name}` reads the sides from a value, such as how many tokens are left to draw from.
    const pick = m[3]!.startsWith('{')
    const sides = pick ? this.number(m[3]!.slice(1, -1), ctx) : Number(m[3])
    return { count, sides, pick }
  }

  /** How a number adds up, for people to read (rule-format.md, "note"). What adds nothing or changes nothing is left out. */
  private sum(sum: SumStep, ctx: Ctx): Sum {
    const parts = sum.parts.flatMap((p): SumPart[] => {
      if (p.when !== undefined && !this.truthy(p.when, ctx)) return []
      const label = p.label === undefined ? {} : { label: p.label }
      if (p.roll !== undefined) {
        const r = ctx.locals.get(p.roll)
        if (!isRoll(r)) throw new RuleError(`"${p.roll}" isn't a roll`)
        const added = r.total - r.natural
        return [{ op: 'add', value: r.natural, dice: { sides: r.sides, faces: [...r.dice] }, ...label }, ...(added ? [{ op: 'add' as const, value: added }] : [])]
      }
      const op = p.add !== undefined ? 'add' : p.times !== undefined ? 'times' : 'divide'
      const value = this.number(p[op], ctx)
      return value === (op === 'add' ? 0 : 1) ? [] : [{ op, value, ...label }]
    })
    return { name: sum.name, parts, total: this.number(sum.total, ctx) }
  }

  private roll(step: Step, ctx: Ctx) {
    const check = step.check === undefined ? undefined : this.engine.checks[String(step.check)]
    if (step.check !== undefined && !check) throw new RuleError(`No DiceCheck "${String(step.check)}"`)
    const spec = String(check?.dice ?? step.dice)
    const parsed = this.parseDice(spec, ctx)
    const { sides } = parsed
    let { count } = parsed
    // `times` rolls the whole of the dice that many times over, such as one more die for each token spent.
    if (step.times !== undefined) count *= Math.max(0, this.number(step.times, ctx))

    // Modifiers on this check, and on every check with one of its traits.
    const ons = check ? [`roll:${String(step.check)}`, ...(check.traits ?? []).map((t) => `trait:${t}`)] : []
    const mods = ons.flatMap((on) => this.modifiersOn(ctx.self, on))
      .filter(({ mod, condition }) => mod.when === undefined || this.truthy(mod.when, { ...ctx, condition }))
    let add = 0
    for (const { mod, condition } of mods) {
      const c = { ...ctx, condition }
      if (mod.op === 'add') add += this.number(mod.value, c)
      else if (mod.op === 'extra-dice' && check?.type === 'dice-pool') count += this.parseDice(String(mod.value).replace(/^-/, ''), c).count * (String(mod.value).startsWith('-') ? -1 : 1)
      else throw new RuleError(`Not supported yet: a "${mod.op}" modifier on a roll`)
    }
    count = Math.max(0, count)

    const look = step.look === undefined ? undefined : String(this.evaluate(String(step.look), ctx))
    // A pick out of so many things is no die to throw.
    if (!parsed.pick) {
      this.waitForThrow(ctx.self.id, step.by === 'gm' ? 'gm' : undefined, {
        sides, count, ...(look !== undefined ? { look } : {}), ...(step.check !== undefined ? { check: String(step.check) } : {}),
      })
    }

    // A die on its highest face adds another when the step says it explodes. A one-sided die always would.
    const explodes = step.explode !== undefined && sides > 1 && this.truthy(String(step.explode), ctx)
    const dice: number[] = []
    const waves: number[] = Array.from({ length: count }, () => 0)
    let again = 0
    for (let i = 0; i < count; i++) {
      if (dice.length >= MAX_DICE) throw new RuleError(`More than ${MAX_DICE} dice in one roll`)
      const face = this.die(sides)
      dice.push(face)
      // A die showing `again` adds another die, which can do the same.
      if ((check?.again !== undefined && face >= check.again) || (explodes && face === sides)) {
        again++
        count++
        waves.push(waves[i]! + 1)
      }
    }
    const keep = check?.keep
    const natural = keep === 'highest' ? Math.max(0, ...dice) : keep === 'lowest' ? Math.min(...dice) : dice.reduce((a, b) => a + b, 0)
    const extra = (check?.add !== undefined ? this.number(check.add, ctx) : 0) + (step.add !== undefined ? this.number(step.add, ctx) : 0)
    const total = natural + extra + add
    const against = check?.against !== undefined ? this.number(check.against, ctx) : undefined
    const result: RollRef = { kind: 'roll', total, natural, margin: against === undefined ? 0 : total - against, again, dice, sides }
    this.log({
      kind: 'roll', entity: ctx.self.id, ...(step.by === 'gm' ? { by: 'gm' as const } : {}), ...(step.check !== undefined ? { check: String(step.check) } : {}), dice, add: extra + add, total,
      ...(against !== undefined ? { against, margin: total - against } : {}),
      ...(parsed.pick ? {} : { sides }), ...(look !== undefined ? { look } : {}), ...(again ? { waves } : {}),
    })
    if (step.as !== undefined) ctx.locals.set(String(step.as), result)
    if (step.into !== undefined) this.write(ctx.self, String(step.into), dice)
  }

  // --- Events ---

  /** An event on one Entity: the GameSet's handlers, then its conditions', then the conditions it ends. */
  emit(event: string, e: Entity) {
    if (!e.inPlay) return
    const run = (handler: Handler, condition?: ConditionState) => {
      const ctx: Ctx = { self: e, actor: e, locals: new Map(), condition }
      if (handler.when !== undefined && !this.truthy(handler.when, ctx)) return
      this.count()
      if (typeof handler.apply === 'string') this.applyEffect(handler.apply, ctx)
      else this.runSteps(handler.apply, ctx)
    }
    for (const handler of this.engine.handlers) if (handler.on === event) run(handler)
    for (const condition of [...e.conditions]) {
      for (const handler of this.engine.conditions[condition.name]?.handlers ?? []) {
        if (handler.on === event && e.conditions.includes(condition)) run(handler, condition)
      }
    }
    for (const condition of e.conditions.filter((c) => c.until === event)) {
      if (condition.passes) delete condition.passes
      else this.removeCondition(e, condition.name)
    }
  }

  /** Fires `changed:<name>` once for each Entity and Property that changed, until nothing more changes. */
  settle() {
    while (this.pending.length) {
      const { entity, name } = this.pending.shift()!
      const e = this.entity(entity)
      this.emit(`changed:${name}`, e)
    }
    this.sweep()
  }

  /** Entities whose table's `removedWhen` is true leave play. */
  sweep() {
    for (const e of this.state.entities) {
      const when = this.engine.tables[e.table]?.removedWhen
      if (e.inPlay && when !== undefined && this.truthy(when, { self: e, locals: new Map() })) {
        e.inPlay = false
        e.conditions = []
        this.log({ kind: 'removed', entity: e.id })
      }
    }
    const sides = new Set(this.state.entities.filter((e) => e.inPlay).map((e) => this.prop(e, 'side')))
    if (!this.state.over && sides.size < 2) {
      const winner = sides.size === 1 ? String([...sides][0]) : null
      this.state.over = { winner }
      this.log({ kind: 'over', winner })
    }
  }
}
