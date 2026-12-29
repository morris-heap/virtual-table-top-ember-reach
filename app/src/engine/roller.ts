// What a GameSet says about its check (VTTER-251): data/gamesets/<id>/roller.json, through data/gamesets/shipped.json.
// This checks the file when it loads and names no game's words; dice.ts rolls it and Roller.tsx draws it. Pure.
import shipped from '../../../data/gamesets/shipped.json'
import { gainId, tokensDefinition, type TokensDef } from '../../../api/src/tokens.ts'
import { isObject } from '../../../api/src/sheet-definition.ts'
import { TONES, type Tone } from './tones.ts'

export { TONES, type Tone }

export interface InputDef { id: string; label: string; min: number; max: number; start: number }
export interface Target { name: string; dc: number }
export interface DegreeDef {
  id: string
  label: string
  hint: string
  tone: Tone
  /** Fits only this face on the die. */
  natural?: number
  /** Fits when the total is at least this much over the target. */
  beatBy?: number
  /** Fits when the total is at most this much under the target. */
  missBy?: number
  /** What you gain for it, if anything: one of the token rules' `gain`, by its id or colour. */
  gives?: string
  /** What the table's pot gains for it, if anything: one of `potRules.gain`. */
  potGives?: string
  /** What the pot may gain for it if the GM likes (written `gain`, or `colour`), and what they do otherwise. */
  offers?: { gain: string; or: string }
}
/** One of the two counts that cancel: what it is called, and how its die looks on the stage. */
export interface ModifierName { one: string; many: string; look?: { name: string; body: string; number: string } }
export interface CheckDef {
  name: string
  summary: string
  die: number
  inputs: InputDef[]
  /** Two counts that cancel one for one, and the dice the net count picks from. */
  modifier?: { up: ModifierName; down: ModifierName; dice: number[] }
  targetLabel: string
  targetsLabel: string
  targets: Target[]
  /** The target the roller starts on. */
  start: Target
  degrees: DegreeDef[]
}
/** What a bet does on this check, by colour. */
export interface BetsDef {
  /** The degrees that win a bet, and those whose winner keeps what they bet. */
  wins: string[]
  rides: string[]
  colours: Record<string, { extraUp?: number; upgrade?: Record<string, string> }>
}
/** How the check is called for and rolled at a Game's table (VTTER-228). */
export interface TableCheckDef {
  /** Which part of the call each of the check's inputs is, and the sheet field that holds its number. */
  inputs: { id: string; named: 'attribute' | 'skill'; sheet: string }[]
  /**
   * The sheet's other rolls the GM may call for by name (VTTER-347): `value` is the one of the sheet's `derived` numbers added
   * to the die, in place of every input, and `attribute` the one whose `downs` weigh on it.
   */
  rolls: { name: string; value: string; attribute?: string }[]
  /** The degrees that count as a success. */
  succeeds: string[]
  /** Live properties that weigh on a roll: a list by its items named for the Attribute, a count whole, for one Attribute. */
  downs: { live: string; attribute?: string }[]
  help?: { ups: number }
  /** Out of every `outOf` who roll, at least this many must succeed. */
  group: { atLeast: number; outOf: number }
  contest?: { base: number }
  /** What a player may buy with tokens before rolling, by its id in the token rules. */
  spend: { id: string; ups: number }[]
  /** What the GM may buy with the pot, once for each roll. */
  potSpend?: { id: string; downs: number }
}
export interface RollerDef { gameSet: string; check: CheckDef; tokens?: TokensDef; bets?: BetsDef; table?: TableCheckDef; tray: string }

/**
 * Reads a GameSet's roller. Throws on anything the roller couldn't roll or draw, so a bad file fails its tests. `held` is
 * the GameSet's tokens, null for none: left out, the shipped ones.
 */
export function readRoller(gameSet: string, file: unknown, held: TokensDef | null = tokensDefinition(gameSet) ?? null): RollerDef {
  const tokens = held ?? undefined
  const bad = (message: string): never => { throw new Error(`${gameSet} roller: ${message}`) }
  const object = (v: unknown, what: string): Record<string, unknown> => (isObject(v) ? v : bad(`${what} must be an object`))
  const text = (v: unknown, what: string): string => (typeof v === 'string' && v ? v : bad(`${what} must be text`))
  const whole = (v: unknown, what: string, min = -Infinity): number =>
    (Number.isInteger(v) && (v as number) >= min ? (v as number) : bad(`${what} must be a whole number${min > -Infinity ? ` from ${min}` : ''}`))
  const list = (v: unknown, what: string, min = 1): unknown[] => (Array.isArray(v) && v.length >= min ? v : bad(`${what} must be a list`))
  const maybe = (v: unknown, what: string, min?: number) => (v === undefined ? undefined : whole(v, what, min))

  const raw = object(file, 'the file')
  const c = object(raw.check, 'check')
  const die = whole(c.die, 'check.die', 2)

  const inputs = list(c.inputs, 'check.inputs', 0).map((v, n): InputDef => {
    const i = object(v, `input ${n}`)
    const input = {
      id: text(i.id, `input ${n} id`),
      label: text(i.label, `input ${n} label`),
      min: whole(i.min, `input ${n} min`),
      max: whole(i.max, `input ${n} max`),
      start: whole(i.start, `input ${n} start`),
    }
    return input.min <= input.start && input.start <= input.max ? input : bad(`input ${input.id} starts outside its range`)
  })
  if (new Set(inputs.map(i => i.id)).size !== inputs.length) bad('two inputs share an id')

  const names = (v: unknown, what: string) => {
    const o = object(v, what)
    const l = o.look === undefined ? undefined : object(o.look, `${what}.look`)
    const look = l && { name: text(l.name, `${what}.look.name`), body: text(l.body, `${what}.look.body`), number: text(l.number, `${what}.look.number`) }
    return { one: text(o.one, `${what}.one`), many: text(o.many, `${what}.many`), ...(look ? { look } : {}) }
  }
  const m = c.modifier === undefined ? undefined : object(c.modifier, 'check.modifier')
  const modifier = m && {
    up: names(m.up, 'modifier.up'),
    down: names(m.down, 'modifier.down'),
    dice: list(m.dice, 'modifier.dice').map(d => whole(d, 'a modifier die', 2)),
  }

  const targets = list(c.targets, 'check.targets').map((v): Target => {
    const t = object(v, 'a target')
    return { name: text(t.name, 'a target name'), dc: whole(t.dc, 'a target number') }
  })
  const start = targets.find(t => t.name === c.startTarget) ?? bad(`startTarget ${String(c.startTarget)} isn't one of its targets`)

  /** Something the table's pot can gain. */
  const potGain = (v: unknown, what: string): string =>
    (tokens?.pot?.type === 'tokens' && tokens.potRules?.gain?.some(g => gainId(g) === v) ? v as string : bad(`${what}: the pot gains no ${String(v)}`))
  const degrees = list(c.degrees, 'check.degrees').map((v): DegreeDef => {
    const d = object(v, 'a degree')
    const id = text(d.id, 'a degree id')
    const natural = maybe(d.natural, `${id}.natural`, 1)
    if (natural !== undefined && natural > die) bad(`${id}.natural isn't a face of a d${die}`)
    return {
      id,
      label: text(d.label, `${id}.label`),
      hint: text(d.hint, `${id}.hint`),
      tone: TONES.find(t => t === d.tone) ?? bad(`${id}.tone must be one of: ${TONES.join(', ')}`),
      natural,
      beatBy: maybe(d.beatBy, `${id}.beatBy`, 0),
      missBy: maybe(d.missBy, `${id}.missBy`, 0),
      gives: d.gives === undefined ? undefined
        : tokens?.gain.some(g => gainId(g) === d.gives) ? d.gives as string : bad(`${id}.gives a token nobody can gain`),
      ...(d.potGives === undefined ? {} : { potGives: potGain(d.potGives, `${id}.potGives`) }),
      ...(d.offers === undefined ? {} : {
        offers: { gain: potGain(object(d.offers, `${id}.offers`).gain ?? object(d.offers, `${id}.offers`).colour, `${id}.offers`), or: text(object(d.offers, `${id}.offers`).or, `${id}.offers.or`) },
      }),
    }
  })
  const fitsAll = (d: DegreeDef) => d.natural === undefined && d.beatBy === undefined && d.missBy === undefined
  if (degrees.findIndex(fitsAll) !== degrees.length - 1) bad('the last degree, and only the last, must fit every roll')

  let bets: BetsDef | undefined
  if (raw.bets !== undefined) {
    if (!tokens) bad("bets need tokens, and it doesn't have any")
    const b = object(raw.bets, 'bets')
    const degree = (v: unknown, what: string) => (degrees.some(d => d.id === v) ? v as string : bad(`${what}: no degree ${String(v)}`))
    bets = {
      wins: list(b.wins, 'bets.wins').map(v => degree(v, 'bets.wins')),
      rides: list(b.rides, 'bets.rides', 0).map(v => degree(v, 'bets.rides')),
      colours: Object.fromEntries(Object.entries(object(b.colours, 'bets.colours')).map(([colour, v]) => {
        if (!tokens!.bet.colours[colour]) bad(`bets.colours: ${colour} can't be bet`)
        const c = object(v, `bets.${colour}`)
        const upgrade = c.upgrade === undefined ? undefined : Object.fromEntries(
          Object.entries(object(c.upgrade, `bets.${colour}.upgrade`)).map(([from, to]) => [degree(from, colour), degree(to, colour)]))
        return [colour, { extraUp: maybe(c.extraUp, `bets.${colour}.extraUp`, 1), upgrade }]
      })),
    }
  }

  let table: TableCheckDef | undefined
  if (raw.table !== undefined) {
    const t = object(raw.table, 'table')
    const allowed = ['inputs', 'rolls', 'succeeds', 'downs', 'help', 'group', 'contest', 'spend', 'potSpend']
    for (const key of Object.keys(t)) if (!allowed.includes(key)) bad(`table: unknown key "${key}"`)
    const named = list(t.inputs, 'table.inputs', 0).map((v, n) => {
      const i = object(v, `table.inputs ${n}`)
      if (!inputs.some(x => x.id === i.id)) bad(`table.inputs: the check has no input ${String(i.id)}`)
      if (i.named !== 'attribute' && i.named !== 'skill') bad(`table.inputs ${String(i.id)}: named is attribute or skill`)
      return { id: i.id as string, named: i.named as 'attribute' | 'skill', sheet: text(i.sheet, `table.inputs ${String(i.id)} sheet`) }
    })
    for (const i of inputs) if (named.filter(x => x.id === i.id).length !== 1) bad(`table.inputs must say once where ${i.id} comes from`)
    const rolls = list(t.rolls ?? [], 'table.rolls', 0).map((v, n) => {
      const r = object(v, `table.rolls ${n}`)
      const name = text(r.name, `table.rolls ${n} name`)
      return { name, value: text(r.value, `table.rolls ${name} value`), ...(r.attribute === undefined ? {} : { attribute: text(r.attribute, `table.rolls ${name} attribute`) }) }
    })
    if (new Set(rolls.map(r => r.name)).size !== rolls.length) bad('table.rolls: two rolls share a name')
    const downs = list(t.downs ?? [], 'table.downs', 0).map((v, n) => {
      const d = object(v, `table.downs ${n}`)
      return { live: text(d.live, `table.downs ${n} live`), ...(d.attribute === undefined ? {} : { attribute: text(d.attribute, `table.downs ${n} attribute`) }) }
    })
    if (!modifier && (downs.length || t.help !== undefined || t.potSpend !== undefined)) bad('table: the check has no modifier to change')
    const group = object(t.group, 'table.group')
    const share = { atLeast: whole(group.atLeast, 'table.group.atLeast', 1), outOf: whole(group.outOf, 'table.group.outOf', 1) }
    if (share.atLeast > share.outOf) bad('table.group asks for more than everyone')
    const buys = object(t.potSpend ?? {}, 'table.potSpend')
    if (t.potSpend !== undefined && !(tokens?.pot?.type === 'tokens' && tokens.potRules?.spend?.items.some(i => i.id === buys.id))) bad(`table.potSpend: the pot can't buy ${String(buys.id)}`)
    table = {
      inputs: named,
      rolls,
      succeeds: list(t.succeeds, 'table.succeeds').map(v => (degrees.some(d => d.id === v) ? v as string : bad(`table.succeeds: no degree ${String(v)}`))),
      downs,
      ...(t.help === undefined ? {} : { help: { ups: whole(object(t.help, 'table.help').ups, 'table.help.ups', 1) } }),
      group: share,
      ...(t.contest === undefined ? {} : { contest: { base: whole(object(t.contest, 'table.contest').base, 'table.contest.base') } }),
      spend: list(t.spend ?? [], 'table.spend', 0).map((v, n) => {
        const s = object(v, `table.spend ${n}`)
        if (!tokens?.spend.items.some(i => i.id === s.id)) bad(`table.spend: tokens can't buy ${String(s.id)}`)
        return { id: s.id as string, ups: whole(s.ups, `table.spend ${n} ups`, 1) }
      }),
      ...(t.potSpend === undefined ? {} : { potSpend: { id: buys.id as string, downs: whole(buys.downs, 'table.potSpend.downs', 1) } }),
    }
  }
  return {
    gameSet,
    tokens,
    bets,
    table,
    tray: text(raw.tray, 'tray'),
    check: {
      name: text(c.name, 'check.name'),
      summary: text(c.summary, 'check.summary'),
      die, inputs, modifier,
      targetLabel: text(c.targetLabel, 'check.targetLabel'),
      targetsLabel: text(c.targetsLabel, 'check.targetsLabel'),
      targets, start, degrees,
    },
  }
}

const ROLLERS = new Map<string, RollerDef>(
  Object.entries(shipped.gameSets as Record<string, { roller?: unknown }>)
    .filter(([, g]) => g.roller)
    .map(([id, g]) => [id, readRoller(id, g.roller)]),
)

/** Every shipped GameSet with a roller. */
export const rollers = (): RollerDef[] => [...ROLLERS.values()]
export const rollerOf = (gameSet: string): RollerDef | undefined => ROLLERS.get(gameSet)

/** Adds a GameSet's roller for a test, and returns the way to take it out again. */
export function registerRoller(def: RollerDef): () => void {
  ROLLERS.set(def.gameSet, def)
  return () => { ROLLERS.delete(def.gameSet) }
}
