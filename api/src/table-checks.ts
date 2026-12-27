// A check the GM calls for at a Game's table (VTTER-228, docs/decisions/2026-12-15-hidden-checks.md): players are asked to
// roll, and read how it came out, but never what it was for. The target they see only when the Game's setting shows it, and
// nothing but their total on a check the GM made secret (VTTER-333, 2026-12-24-roll-results.md). The dice are rolled here. What
// the check is, its degrees, what weighs on it and what tokens do to it are the GameSet's (the `table` part of its
// roller.json, its adventure.json and tokens.json), so nothing here names any one game. Pure, with an injected RNG: the
// handler says who is asking, and moves the tokens.
import adventureData from '../../data/adventure.json'
import { betResult, degreeOf, netModifierDie, roll, upgraded } from '../../app/src/engine/dice.ts'
import { rollerOf, type CheckDef, type DegreeDef, type RollerDef, type TableCheckDef, type Tone } from '../../app/src/engine/roller.ts'
import { rollNamed, rollName, weighsOn, type Stake } from '../../app/src/engine/tableCheck.ts'
import type { DieKind } from '../../app/src/engine/polyhedra.ts'
import { checkSkills, type AdventureDraft, type SceneCheck } from './adventure.ts'
import type { FreeThrow, LookName } from './free-throws.ts'
import { adventureRulesOf, type AdventureRules } from './gameset.ts'
import type { LiveValue } from './live-props.ts'
import { findSheetDefinition, sheetNumber } from './sheet-definition.ts'
import type { RollResult } from '../../app/src/engine/rollCard.ts'
import { fail, int, obj, oneOf, text, ValidationError } from './sheet.ts'
import type { RollCard } from './table-log.ts'
import type { TokenAction } from './tokens.ts'

/** A GameSet's check at the table: its roller with the `table` part, and what a check may name. */
export interface TableRules { roller: RollerDef; check: CheckDef; table: TableCheckDef; names: AdventureRules }

/** Undefined for a GameSet whose checks can't be called for in the app. */
export function tableRules(gameSet: string): TableRules | undefined {
  const roller = rollerOf(gameSet)
  const names = adventureRulesOf(gameSet)
  return roller?.table && names ? { roller, check: roller.check, table: roller.table, names } : undefined
}

// --- Reading a request ---

export interface CheckCall {
  /** What it is for. For the GM alone. */
  label: string
  /** An Attribute, or one of the sheet's other rolls by name (`rolls` in the GameSet's `table`), which takes no skill. */
  attribute: string
  /** '' for none, null for the player's own choice. */
  skill: string | null
  kind: SceneCheck['kind']
  /** The target, or who it is against, which gives one. */
  dc?: number
  against?: { list: 'npcs' | 'enemies'; id: string; attribute: string; bonus: number }
  characterIds: string[]
  ups: number
  downs: number
  /** Players see only their total: how it came out would give something away (VTTER-333). */
  secret?: true
}
export type CheckRequest =
  | { do: 'call'; call: CheckCall }
  /** A call's `n` names it from then on. */
  | { do: 'cancel'; n: number }
  | { do: 'helper'; n: number; characterId: string; helper: string | null }
  | { do: 'hinder'; n: number; characterId: string; reason: string }
  | { do: 'settle'; n: number; characterId: string; pot: boolean }
  | { do: 'help'; n: number; characterId: string }
  | { do: 'roll'; n: number; characterId: string; skill?: string; stake?: Stake }
  /** A roll nobody called for. */
  | { do: 'free'; characterId: string; attribute: string; skill: string }

/** What only the GM may ask for. */
export const GM_CHECKS: CheckRequest['do'][] = ['call', 'cancel', 'helper', 'hinder', 'settle']

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const NAME = /^[a-z0-9][a-z0-9-]{0,39}$/
/** The highest target the GM may type, and the most they may add for circumstances or a skill. */
export const MAX_TARGET = 60
export const MAX_COUNT = 5
const MAX_CHARACTERS = 20

const uuid = (v: unknown, field: string) => (typeof v === 'string' && UUID.test(v) ? v.toLowerCase() : fail(`${field} must be a UUID`)) as string
const word = (v: unknown, field: string) => (typeof v === 'string' && NAME.test(v) ? v : fail(`${field} must be a name`)) as string
const listed = (v: unknown, field: string, options: string[]) => (options.includes(v as string) ? v : fail(`${field} must be one of: ${options.filter(Boolean).join(', ')}`)) as string

/** Reads a check request, field by field. It never holds a die, a total or a result. */
export function parseCheck(raw: unknown, gameSet: string): CheckRequest {
  const rules = tableRules(gameSet) ?? (fail('This game has no checks to call for') as never)
  const { names } = rules
  const b = obj(raw, 'check')
  const about = () => ({ n: int(b.n, 'check.n', 0, Number.MAX_SAFE_INTEGER), characterId: uuid(b.characterId, 'check.characterId') })
  switch (b.do) {
    case 'call': {
      const c = obj(b.call, 'check.call')
      if (!Array.isArray(c.characterIds) || !c.characterIds.length || c.characterIds.length > MAX_CHARACTERS) fail(`check.call.characterIds must list 1 to ${MAX_CHARACTERS} characters`)
      const characterIds = [...new Set((c.characterIds as unknown[]).map(id => uuid(id, 'check.call.characterIds')))]
      const kind = oneOf(c.kind, 'check.call.kind', adventureData.checkKinds, 'single') as SceneCheck['kind']
      let against: CheckCall['against']
      if (c.against !== undefined) {
        if (kind !== 'contest' || !rules.table.contest) fail('Only a contest is against someone')
        const a = obj(c.against, 'check.call.against')
        against = {
          list: listed(a.list, 'check.call.against.list', ['npcs', 'enemies']) as 'npcs' | 'enemies', id: word(a.id, 'check.call.against.id'),
          attribute: listed(a.attribute, 'check.call.against.attribute', names.attributes), bonus: int(a.bonus, 'check.call.against.bonus', 0, MAX_COUNT, 0),
        }
      }
      const attribute = listed(c.attribute, 'check.call.attribute', [...names.attributes, ...rules.table.rolls.map(r => r.name)])
      if (rollNamed(rules.table, attribute) && c.skill !== '') fail(`${attribute} takes no skill`)
      return {
        do: 'call',
        call: {
          label: text(c.label, 'check.call.label', { max: adventureData.limits.checkLabelMax }),
          attribute,
          skill: c.skill === null ? null : listed(c.skill, 'check.call.skill', checkSkills(names)),
          kind, characterIds,
          ...(against ? { against } : { dc: int(c.dc, 'check.call.dc', 1, MAX_TARGET) }),
          ups: int(c.ups, 'check.call.ups', 0, MAX_COUNT, 0),
          downs: int(c.downs, 'check.call.downs', 0, MAX_COUNT, 0),
          ...(c.secret === undefined || c.secret === false ? {} : c.secret === true ? { secret: true as const } : fail('check.call.secret must be true or false') as never),
        },
      }
    }
    case 'cancel': return { do: b.do, n: int(b.n, 'check.n', 0, Number.MAX_SAFE_INTEGER) }
    case 'helper': return { do: b.do, ...about(), helper: b.helper === null ? null : uuid(b.helper, 'check.helper') }
    case 'hinder': return { do: b.do, ...about(), reason: text(b.reason, 'check.reason', { min: 1, max: adventureData.limits.checkLabelMax }) }
    case 'settle': return { do: b.do, ...about(), pot: typeof b.pot === 'boolean' ? b.pot : (fail('check.pot must be true or false') as never) }
    case 'help': return { do: b.do, ...about() }
    case 'roll': {
      const st = b.stake === undefined ? undefined : obj(b.stake, 'check.stake')
      const stake: Stake | undefined = st && (st.bet !== undefined ? { bet: word(st.bet, 'check.stake.bet') } : { spend: word(st.spend, 'check.stake.spend') })
      return {
        do: b.do, ...about(),
        ...(b.skill === undefined ? {} : { skill: listed(b.skill, 'check.skill', checkSkills(names)) }),
        ...(stake ? { stake } : {}),
      }
    }
    case 'free': return {
      do: b.do, characterId: uuid(b.characterId, 'check.characterId'),
      attribute: listed(b.attribute, 'check.attribute', names.attributes), skill: listed(b.skill, 'check.skill', checkSkills(names)),
    }
    default: return fail('check.do is unknown') as never
  }
}

// --- What the live table keeps ---

/** One character's part in a check. */
export interface CheckSeat {
  characterId: string
  /** Someone the GM named to help, and whether they gave it. */
  helper?: { characterId: string; gave: boolean }
  /** Why the GM made it harder with a token. */
  hindered?: string
  /** Fixed once rolled. For the GM alone. */
  result?: { total: number; natural: number; degree: string; settled?: 'pot' | 'other' }
}
/** A check as stored. Never sent as it is: see `checksView`. */
export interface CalledCheck {
  /** The change it was called with, so each has its own. */
  n: number
  label: string
  attribute: string
  skill: string | null
  kind: SceneCheck['kind']
  dc: number
  /** The name of who it is against. */
  against?: string
  ups: number
  downs: number
  secret?: true
  /** The lock it tries (VTTER-209). Never sent. */
  openable?: { mapId: string; id: string }
  seats: CheckSeat[]
}

/** The most checks waiting for a roll at once, and how many finished ones the GM still sees. */
export const MAX_WAITING = 10
export const KEPT_CHECKS = 5

const waiting = (c: CalledCheck) => c.seats.some(s => !s.result)
/** Every check still waited for, and the newest finished ones. */
const keep = (checks: CalledCheck[]) => {
  const done = checks.filter(c => !waiting(c)).slice(-KEPT_CHECKS)
  return checks.filter(c => waiting(c) || done.includes(c))
}

// --- Running one ---

export interface CheckCharacter { characterId: string; memberId: string; sheet: { name: string } }

/** The number each of the check's inputs has on this sheet. */
function inputValues(rules: TableRules, gameSet: string, sheet: object, attribute: string, skill: string): { label: string; value: number }[] {
  const def = findSheetDefinition(gameSet)
  const other = rollNamed(rules.table, attribute)
  if (other) return [{ label: other.name, value: (def && sheetNumber(def, def.derived[other.value], sheet as Record<string, unknown>)) ?? 0 }]
  return rules.table.inputs.flatMap(i => {
    const name = i.named === 'attribute' ? attribute : skill
    if (!name) return []
    const field = def?.fields.find(f => f.id === i.sheet)
    // A numbers field is kept under lowercase names, a ranks field under the names as they are.
    const values = (sheet as Record<string, unknown>)[i.sheet] as Record<string, unknown> | undefined
    const value = values?.[field?.type === 'numbers' ? name.toLowerCase() : name]
    return [{ label: name, value: typeof value === 'number' ? value : 0 }]
  })
}

const total = (rows: { count: number }[]) => rows.reduce((n, r) => n + r.count, 0)

/** The two counts on a character's roll as it stands, before anything they stake. */
function countsOf(rules: TableRules, c: CalledCheck, s: CheckSeat, values: Record<string, LiveValue>) {
  return {
    ups: c.ups + (s.helper?.gave ? rules.table.help?.ups ?? 0 : 0),
    downs: c.downs + (s.hindered === undefined ? 0 : rules.table.potSpend?.downs ?? 0) + total(weighsOn(rules.table, values, c.attribute)),
  }
}

const dieKind = (sides: number) => `d${sides}` as DieKind

interface Rolled { natural: number; total: number; dice: FreeThrow['dice']; added: { label: string; value: number }[] }

function rollDice(rules: TableRules, added: Rolled['added'], ups: number, downs: number, rng: () => number): Rolled {
  const natural = roll(rules.check.die, rng)
  const die = netModifierDie(rules.check, ups, downs)
  const extra = die ? roll(Math.abs(die), rng) : 0
  return {
    natural, added, total: natural + added.reduce((n, a) => n + a.value, 0) + Math.sign(die) * extra,
    dice: [{ kind: dieKind(rules.check.die), faces: [natural] }, ...(die ? [{ kind: dieKind(Math.abs(die)), faces: [extra], look: (die > 0 ? 'check-up' : 'check-down') as LookName }] : [])],
  }
}

/** The roll as the table log keeps it. Each member is sent `cardView` of it. */
function cardOf(rules: TableRules, who: string, what: string, r: Rolled, result?: RollResult): RollCard {
  const { modifier } = rules.check
  return {
    who, what,
    dice: r.dice.map(d => ({
      sides: Number(d.kind.slice(1)), faces: d.faces,
      ...(d.look === 'check-up' ? { name: modifier!.up.one } : d.look === 'check-down' ? { name: modifier!.down.one, minus: true as const } : {}),
    })),
    added: r.added, total: r.total,
    ...(rules.check.degrees.some(d => d.natural === r.natural) ? { natural: r.natural } : {}),
    ...(result ? { results: [result] } : {}),
  }
}

export interface CheckOutcome {
  checks: CalledCheck[]
  /** The rolls, for every stage and the log. A call makes one for each player whose dice roll by themselves (VTTER-347). */
  thrown: { throw: FreeThrow; card: RollCard }[]
  /** For the GM's log alone. */
  gmEvents: string[]
  /** What everyone may read of it. Undefined when only the GM need know that anything happened. */
  what?: string
  /** The check that was rolled, and whether the character succeeded. */
  rolled?: { check: CalledCheck; passed: boolean }
}

/** Thrown when someone else's character is rolled for. */
export class NotYourRoll extends Error {}

const numberName = (check: CheckDef, dc: number) => check.targets.find(t => t.dc === dc)?.name
const degreeBy = (check: CheckDef, id: string): DegreeDef => check.degrees.find(d => d.id === id) ?? check.degrees.at(-1)!

/** How many of a group must succeed, how many have, and whether that settles it. */
function groupOf(rules: TableRules, c: CalledCheck) {
  const { atLeast, outOf } = rules.table.group
  const rolled = c.seats.filter(s => s.result)
  const succeeded = rolled.filter(s => rules.table.succeeds.includes(s.result!.degree)).length
  const need = Math.ceil((c.seats.length * atLeast) / outOf)
  return { need, succeeded, done: rolled.length === c.seats.length, passed: succeeded >= need }
}

/** Applies a check request. Throws a ValidationError when it can't be done, and NotYourRoll for someone else's character. */
export function runCheck(req: CheckRequest, ctx: {
  gameSet: string
  /** The change this is. */
  n: number
  by: string
  gm: boolean
  checks: CalledCheck[]
  characters: CheckCharacter[]
  /** A character's live values as they stand. */
  valuesOf: (characterId: string) => Record<string, LiveValue>
  /** The Game's adventure, for a contest's foe or NPC. */
  cast: Pick<AdventureDraft, 'npcs' | 'enemies'> | null
  /** Moves tokens, or throws a ValidationError when it can't be done. A `quiet` one is in nobody's log. */
  act: (action: TokenAction, quiet?: boolean) => void
  /** Players see the number to meet, by the Game's setting as it is now (VTTER-333). */
  showTargets: boolean
  /** The members at the table whose dice roll as soon as they are asked (VTTER-347). Read by a call alone. */
  auto?: string[]
  rng: () => number
}): CheckOutcome {
  const rules = tableRules(ctx.gameSet) ?? (fail('This game has no checks to call for') as never)
  const { check, table, roller } = rules
  const here = (id: string) => ctx.characters.find(c => c.characterId === id) ?? (fail('That character is not at this table') as never)
  const mine = (id: string) => {
    const c = here(id)
    if (c.memberId !== ctx.by && !ctx.gm) throw new NotYourRoll("Only the character's player or the Game Master can roll for it")
    return c
  }
  const nameOf = (id: string) => ctx.characters.find(c => c.characterId === id)?.sheet.name ?? 'A character'
  /** A token the rules hand out by themselves: none when the cap or the bag won't have it. */
  const give = (action: TokenAction, quiet = false) => {
    try { ctx.act(action, quiet) } catch (e) { if (!(e instanceof ValidationError)) throw e }
  }
  const at = (n: number) => ctx.checks.find(c => c.n === n) ?? (fail('That check is over') as never)
  const seatOf = (n: number, id: string) => {
    const c = at(n)
    return { c, s: c.seats.find(x => x.characterId === id) ?? (fail('That character was not asked to roll') as never) }
  }
  const unrolled = (n: number, id: string) => {
    const found = seatOf(n, id)
    if (found.s.result) fail('That roll was already made')
    return found
  }
  const withSeat = (c: CalledCheck, id: string, patch: Partial<CheckSeat>) =>
    keep(ctx.checks.map(x => (x === c ? { ...c, seats: c.seats.map(s => (s.characterId === id ? { ...s, ...patch } : s)) } : x)))
  const thrown = (who: string, what: string, r: Rolled, result?: RollResult) => {
    const card = cardOf(rules, who, what, r, result)
    return { throw: { n: ctx.n, by: ctx.by, who, dice: r.dice, label: what, total: r.total, card }, card }
  }

  switch (req.do) {
    case 'call': {
      const { characterIds, against, ...call } = req.call
      characterIds.forEach(here)
      if (ctx.checks.filter(waiting).length >= MAX_WAITING) fail('Too many checks are waiting for a roll. Take one back first.')
      let { dc } = call
      let foe: string | undefined
      if (against) {
        const who = ctx.cast?.[against.list].find(x => x.id === against.id) ?? (fail("They aren't in this adventure") as never)
        foe = who.name
        dc = table.contest!.base + ((who.attributes as Record<string, number> | undefined)?.[against.attribute.toLowerCase()] ?? 0) + against.bonus
      }
      const made: CalledCheck = {
        n: ctx.n, label: call.label, attribute: call.attribute, skill: call.skill, kind: call.kind, dc: dc!, ...(foe === undefined ? {} : { against: foe }),
        ups: call.ups, downs: call.downs, ...(call.secret ? { secret: true as const } : {}), seats: characterIds.map(characterId => ({ characterId })),
      }
      const out: CheckOutcome = { checks: keep([...ctx.checks, made]), thrown: [], gmEvents: [], what: `The Game Master called for a ${check.name}` }
      // Rolled here and saved with the call, so once however many pages the player has open. A skill left to them waits for them.
      if (made.skill !== null) characterIds.forEach((characterId, i) => {
        if (!ctx.auto?.includes(here(characterId).memberId)) return
        // Nobody threw it: `by` no one, so it is never taken for the dice somebody has in the air. A share of the change's number
        // tells one from the next.
        const rolled = runCheck({ do: 'roll', n: made.n, characterId }, { ...ctx, n: ctx.n + (i + 1) / (MAX_CHARACTERS + 1), by: '', gm: true, checks: out.checks })
        out.checks = rolled.checks
        out.thrown.push(...rolled.thrown)
        out.gmEvents.push(...rolled.gmEvents)
      })
      return out
    }
    case 'cancel': {
      const c = at(req.n)
      // One that is done is only put away: nobody else saw it was there.
      if (!waiting(c)) return { checks: ctx.checks.filter(x => x !== c), thrown: [], gmEvents: [] }
      // What was rolled stays, for the GM to read.
      const rolled = c.seats.filter(s => s.result)
      return { checks: keep(ctx.checks.flatMap(x => (x !== c ? [x] : rolled.length ? [{ ...c, seats: rolled }] : []))), thrown: [], gmEvents: [], what: `The Game Master took back a ${check.name}` }
    }
    case 'helper': {
      const { c, s } = unrolled(req.n, req.characterId)
      if (!table.help) fail('This game has no help')
      if (s.helper?.gave) fail('They have already helped')
      if (req.helper === req.characterId) fail("A character can't help itself")
      if (req.helper !== null) here(req.helper)
      return { checks: withSeat(c, req.characterId, { helper: req.helper === null ? undefined : { characterId: req.helper, gave: false } }), thrown: [], gmEvents: [], what: `The Game Master changed a ${check.name}` }
    }
    case 'help': {
      const { c, s } = unrolled(req.n, req.characterId)
      const helper = s.helper ?? (fail('Nobody was asked to help') as never)
      mine(helper.characterId)
      if (helper.gave) fail('They have already helped')
      return { checks: withSeat(c, req.characterId, { helper: { ...helper, gave: true } }), thrown: [], gmEvents: [], what: `${nameOf(helper.characterId)} helps ${nameOf(req.characterId)}` }
    }
    case 'hinder': {
      const { c, s } = unrolled(req.n, req.characterId)
      const buys = table.potSpend ?? (fail('This game has no such thing to spend on') as never)
      if (s.hindered !== undefined) fail('Only once for each roll')
      ctx.act({ action: 'potSpend', id: buys.id })
      return { checks: withSeat(c, req.characterId, { hindered: req.reason }), thrown: [], gmEvents: [], what: `${nameOf(req.characterId)}: ${req.reason}` }
    }
    case 'settle': {
      const { c, s } = seatOf(req.n, req.characterId)
      const { result } = s
      const offers = result && degreeBy(check, result.degree).offers
      if (!result || !offers || result.settled) return fail('There is nothing to choose there') as never
      if (req.pot) ctx.act({ action: 'potGain', colour: offers.colour }, true)
      return {
        checks: withSeat(c, req.characterId, { result: { ...result, settled: req.pot ? 'pot' : 'other' } }),
        thrown: [],
        gmEvents: [`${nameOf(req.characterId)}: ${req.pot ? `${roller.tokens!.pot!.label} instead` : offers.or}`],
      }
    }
    case 'free': {
      const who = mine(req.characterId)
      const downs = total(weighsOn(table, ctx.valuesOf(req.characterId), req.attribute))
      const r = rollDice(rules, inputValues(rules, ctx.gameSet, who.sheet, req.attribute, req.skill), 0, downs, ctx.rng)
      return { checks: ctx.checks, thrown: [thrown(who.sheet.name, rollName(req.attribute, req.skill), r)], gmEvents: [], what: `${who.sheet.name} rolled` }
    }
    case 'roll': {
      const who = mine(req.characterId)
      const { c, s } = unrolled(req.n, req.characterId)
      const skill = c.skill ?? req.skill ?? ''
      let { ups, downs } = countsOf(rules, c, s, ctx.valuesOf(req.characterId))
      const { stake } = req
      const colour = stake && 'bet' in stake ? stake.bet : undefined
      const { bets, tokens } = roller
      const bet = colour !== undefined && bets && Object.hasOwn(bets.colours, colour) ? bets.colours[colour] : undefined
      if (colour !== undefined) {
        if (!bet || !tokens) fail("That one can't be bet")
        const held = ctx.valuesOf(req.characterId)[tokens!.prop.id] as Record<string, number> | undefined
        if ((held?.[colour] ?? 0) < 1) fail('They have none of those left')
        ups += bet!.extraUp ?? 0
      } else if (stake) {
        const buys = table.spend.find(x => x.id === (stake as { spend: string }).spend) ?? (fail('No such thing to spend on') as never)
        ctx.act({ action: 'spend', characterId: req.characterId, id: buys.id })
        ups += buys.ups
      }
      const r = rollDice(rules, inputValues(rules, ctx.gameSet, who.sheet, c.attribute, skill), ups, downs, ctx.rng)
      const rolled = degreeOf(check, r.natural, r.total, c.dc)
      let degree = rolled
      if (colour !== undefined && bet) {
        // One that is spent, not bet, goes only when it changes the result. Nobody is told that it didn't have to.
        const spent = tokens!.bet.colours[colour]?.spendOnly
        const result = spent ? 'won' : betResult(bets!, rolled)
        if (!spent || bet.upgrade?.[rolled.id]) ctx.act({ action: 'bet', characterId: req.characterId, colour, result })
        if (result !== 'lost') degree = upgraded(check, rolled, bet.upgrade)
      }
      // Taken for what was rolled, not for what a bet raised it to, as in the Test roller.
      if (rolled.gives) give({ action: 'gain', characterId: req.characterId, colour: rolled.gives })
      if (rolled.potGives) give({ action: 'potGain', colour: rolled.potGives }, true)

      const what = rollName(c.attribute, skill)
      const checks = withSeat(c, req.characterId, { result: { total: r.total, natural: r.natural, degree: degree.id } })
      const after = checks.find(x => x.n === c.n)
      const group = c.kind === 'group' && after ? groupOf(rules, after) : undefined
      return {
        checks,
        thrown: [thrown(who.sheet.name, what, r, {
          degree: degree.label, tone: degree.tone, text: degree.hint, label: c.label, target: { name: check.targetLabel, value: c.dc },
          ...(c.secret ? {} : { open: true as const, ...(ctx.showTargets ? { targetOpen: true as const } : {}) }),
        })],
        gmEvents: group?.done ? [`${c.label || what}: ${group.succeeded} of ${after!.seats.length} succeeded, so the group ${group.passed ? 'succeeds' : 'fails'}`] : [],
        what: `${who.sheet.name} rolled`,
        rolled: { check: c, passed: table.succeeds.includes(degree.id) },
      }
    }
  }
}

// --- What each member sees ---

/** A roll someone is asked for. It never says what it is for or that anyone else was asked, and how hard it is only by the Game's setting. */
export interface PromptView {
  n: number
  characterId: string
  who: string
  attribute: string
  /** '' for none, null when they pick it. */
  skill: string | null
  /** The number to meet, when the Game shows it to players and the check isn't secret (VTTER-333). */
  target?: number
  ups: number
  downs: number
  /** What their own state takes off, by live property. */
  weighs: { live: string; count: number }[]
  hindered?: string
  helper?: { who: string; gave: boolean }
}
/** Someone you were asked to help. */
export interface HelpView { n: number; characterId: string; who: string; helper: string }
/** A check as the GM sees it. */
export interface CalledView {
  n: number
  label: string
  what: string
  kind: SceneCheck['kind']
  dc: number
  /** The target's name, when it is one of the GameSet's. */
  difficulty?: string
  against?: string
  secret?: true
  seats: {
    characterId: string
    who: string
    helper?: { characterId: string; who: string; gave: boolean }
    hindered?: string
    result?: {
      total: number; natural: number; degree: string; tone: Tone; hint: string; succeeded: boolean
      /** What the GM may still choose: the pot's token, or this. */
      offers?: string
    }
  }[]
  group?: { need: number; succeeded: number; done: boolean; passed: boolean }
}
export interface ChecksView { prompts: PromptView[]; helps: HelpView[]; called?: CalledView[] }

/**
 * The checks as this member may see them, built field by field. A player gets the rolls asked of their own character and the
 * help asked of it, and nothing once it is rolled: never a label or a kind, and a target only when `showTargets`. Undefined for
 * a GameSet without checks.
 */
export function checksView(checks: CalledCheck[], me: string, gm: boolean, gameSet: string, characters: CheckCharacter[], valuesOf: (id: string) => Record<string, LiveValue>, showTargets: boolean): ChecksView | undefined {
  const rules = tableRules(gameSet)
  if (!rules) return undefined
  const { check, table } = rules
  const at = (id: string) => characters.find(c => c.characterId === id)
  const nameOf = (id: string) => at(id)?.sheet.name ?? 'A character'
  const mine = (id: string) => at(id)?.memberId === me
  const open = checks.flatMap(c => c.seats.filter(s => !s.result && at(s.characterId)).map(s => ({ c, s })))
  return {
    prompts: open.filter(({ s }) => gm || mine(s.characterId)).map(({ c, s }) => ({
      n: c.n, characterId: s.characterId, who: nameOf(s.characterId), attribute: c.attribute, skill: c.skill,
      ...(showTargets && !c.secret ? { target: c.dc } : {}),
      ...countsOf(rules, c, s, valuesOf(s.characterId)), weighs: weighsOn(table, valuesOf(s.characterId), c.attribute),
      ...(s.hindered === undefined ? {} : { hindered: s.hindered }),
      ...(s.helper ? { helper: { who: nameOf(s.helper.characterId), gave: s.helper.gave } } : {}),
    })),
    helps: open.flatMap(({ c, s }) => (s.helper && !s.helper.gave && mine(s.helper.characterId)
      ? [{ n: c.n, characterId: s.characterId, who: nameOf(s.characterId), helper: nameOf(s.helper.characterId) }] : [])),
    ...(gm ? {
      called: checks.map((c): CalledView => ({
        n: c.n, label: c.label, what: c.skill === null ? `${c.attribute} + a skill they pick` : rollName(c.attribute, c.skill), kind: c.kind, dc: c.dc,
        ...(numberName(check, c.dc) === undefined ? {} : { difficulty: numberName(check, c.dc) }),
        ...(c.against === undefined ? {} : { against: c.against }),
        ...(c.secret ? { secret: true as const } : {}),
        seats: c.seats.filter(s => s.result || at(s.characterId)).map(s => {
          const d = s.result && degreeBy(check, s.result.degree)
          return {
            characterId: s.characterId, who: nameOf(s.characterId),
            ...(s.helper ? { helper: { characterId: s.helper.characterId, who: nameOf(s.helper.characterId), gave: s.helper.gave } } : {}),
            ...(s.hindered === undefined ? {} : { hindered: s.hindered }),
            ...(s.result && d ? {
              result: {
                total: s.result.total, natural: s.result.natural, degree: d.label, tone: d.tone, hint: d.hint, succeeded: table.succeeds.includes(d.id),
                ...(d.offers && !s.result.settled ? { offers: d.offers.or } : {}),
              },
            } : {}),
          }
        }),
        ...(c.kind === 'group' ? { group: groupOf(rules, c) } : {}),
      })),
    } : {}),
  }
}
