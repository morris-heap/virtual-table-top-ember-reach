// What a GameSet says about its check (VTTER-251): data/gamesets/<id>/roller.json, through data/gamesets/shipped.json.
// This checks the file when it loads and names no game's words; dice.ts rolls it and Roller.tsx draws it. Pure.
import shipped from '../../../data/gamesets/shipped.json'
import { tokensDefinition, type TokensDef } from '../../../api/src/tokens.ts'
import { isObject } from '../../../api/src/sheet-definition.ts'

/** How a result is coloured. The styles ship with the app (index.css); a GameSet picks one for each degree. */
export const TONES = ['triumph', 'strong', 'success', 'cost', 'failure', 'fumble'] as const
export type Tone = (typeof TONES)[number]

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
  /** The colour of the token you take for it, if any. */
  gives?: string
}
export interface CheckDef {
  name: string
  summary: string
  die: number
  inputs: InputDef[]
  /** Two counts that cancel one for one, and the dice the net count picks from. */
  modifier?: { up: { one: string; many: string }; down: { one: string; many: string }; dice: number[] }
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
export interface RollerDef { gameSet: string; check: CheckDef; tokens?: TokensDef; bets?: BetsDef; tray: string }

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
    return { one: text(o.one, `${what}.one`), many: text(o.many, `${what}.many`) }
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
        : tokens?.prop.colours.some(c => c.id === d.gives) ? d.gives as string : bad(`${id}.gives a token it doesn't have`),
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
  return {
    gameSet,
    tokens,
    bets,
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
