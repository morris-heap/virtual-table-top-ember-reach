// What a turn offers (VTTER-311): what whoever is acting can do to someone picked, what else they can do, and what is left
// to spend. Pure: it sorts what the API's view says is allowed, by the costs and words it sends, so it knows no game's rules.
import type { ActionView, BlockedView, FightView } from './gameset/fight.ts'
import { against } from './aiming.ts'

export interface Option {
  key: string
  label: string
  about?: string
  cost?: string
  /** Why it can't be done from here. */
  why?: string
  action: ActionView
}

export interface OptionGroup { title: string; options: Option[] }

/** A line in the list of what something can be spent on (VTTER-354). With no action, it can't be done now, and `why` says so. */
export interface SpendOption extends Omit<Option, 'action'> {
  action?: ActionView
  /** The app only says what it does: the table applies it. */
  byTable?: true
}

export interface SpendList {
  groups: { title: string; options: SpendOption[]; /** Holds the attack in hand. */ strikes: boolean }[]
  /** What needs nothing spent, which one list of the turn carries. */
  free: Option[]
  anyTime: Option[]
  /** What it is spent on by a tap on the map, rather than from the list. */
  onMap: boolean
}

export const nameIn = (view: Pick<FightView, 'entities'>) => (id: string) => view.entities.find(e => e.id === id)?.name ?? id

const keyOf = (a: ActionView) => `${a.action} ${a.row ?? ''}`

/** The attack in hand that this action makes, when it makes one. */
const inHand = (view: Pick<FightView, 'attacks'>, a: ActionView) => view.attacks.find(l => l.entity === a.entity && l.inHand && l.strike === a.action)

/** What an action does, in a line. A note that opens with the action's own name needn't say it twice. */
function aboutOf(a: Pick<ActionView, 'label' | 'about'>): string | undefined {
  const [name, rest] = a.about?.split(/: (.*)/s) ?? []
  const told = rest && name!.replace(/ \(.*\)$/, '').toLowerCase() === a.label.toLowerCase() ? rest : a.about
  return told && told[0]!.toUpperCase() + told.slice(1)
}

/** What it costs besides what the heading over it already says. */
const besides = (cost: string | undefined, label: string) => cost?.split(', ').filter(c => c !== label).join(', ')

function optionOf(view: Pick<FightView, 'attacks'>, a: ActionView, why?: string): Option {
  const line = inHand(view, a)
  const about = line ? `Roll ${line.hit}, deal ${line.deals}` : aboutOf(a)
  return {
    key: keyOf(a), action: a, label: line?.name ? `${a.label}: ${line.name}` : `${a.label}${a.row ? ` (${a.row})` : ''}`,
    ...(about ? { about } : {}), ...(a.cost ? { cost: a.cost } : {}), ...(why === undefined ? {} : { why }),
  }
}

/** What can be done to a fighter, the attack in hand first, then the rest that reaches them, then what doesn't and why. */
export function targetOptions(view: Pick<FightView, 'active' | 'can' | 'attacks'>, target: string): Option[] {
  const rank = (o: Option) => (o.why !== undefined ? 2 : inHand(view, o.action) ? 0 : 1)
  return against(view, target).map(({ action, why }) => optionOf(view, action, why)).sort((a, b) => rank(a) - rank(b))
}

/** Can the one picked be hit with the attack in hand, so what goes beside it is worth showing? */
export const canStrike = (view: Pick<FightView, 'attacks'>, options: Option[]) => options.some(o => o.why === undefined && inHand(view, o.action))

/**
 * What whoever is acting can do that needs nobody else picked, by what it spends. An area counts: it is placed on the map.
 * `onMap` leaves out the Move, which is a tap on a hex.
 */
export function ownOptions(view: Pick<FightView, 'can' | 'attacks' | 'turn'>, onMap: boolean): { groups: OptionGroup[]; anyTime: Option[] } {
  const turn = view.turn
  if (!turn) return { groups: [], anyTime: [] }
  const mine = view.can.actions.filter(a => a.entity === turn.entity && !(onMap && a.action === turn.move))
  const alone = mine.filter(a => !a.anyTime && (a.targets === null || a.area !== undefined || a.targets.includes(turn.entity)))
  const groups = [
    ...turn.spends.map(s => ({ title: `With your ${s.label}`, label: s.label, actions: alone.filter(a => a.spends?.[0] === s.id) })),
    { title: 'Costs nothing', label: '', actions: alone.filter(a => !a.spends?.length) },
  ].filter(g => g.actions.length)
  return {
    // The heading says what the group spends, so an option there only says what it costs besides.
    groups: groups.map(({ title, label, actions }) => ({
      title,
      options: actions.map(a => {
        const { cost, ...o } = optionOf(view, a)
        const more = besides(cost, label)
        return more ? { ...o, cost: more } : o
      }),
    })),
    anyTime: mine.filter(a => a.anyTime).map(a => optionOf(view, a)),
  }
}

/** Why an action offered can't be aimed at anyone from here, if it can't. An area is placed on the map, so it always can. */
const nobody = (a: ActionView): string | undefined =>
  (a.targets === null || a.targets.length || a.area || a.unsure?.length ? undefined : a.far?.length ? 'Nobody in reach' : 'Nobody to aim it at')

/**
 * Everything one of the turn's spends can go on (VTTER-354), those that need a target included, under the GameSet's own headings, then
 * what can't be done now and why. `onMap` leaves out the Move, which is a tap on a hex.
 */
export function spendList(view: Pick<FightView, 'can' | 'attacks' | 'turn'>, id: string, onMap: boolean): SpendList {
  const { turn, can } = view
  const spend = turn?.spends.find(s => s.id === id)
  if (!turn || !spend) return { groups: [], free: [], anyTime: [], onMap: false }
  const byMap = (action: string) => onMap && action === turn.move
  const own = can.actions.filter(a => a.entity === turn.entity)
  const mine = own.filter(a => !byMap(a.action))
  const uses = (a: Pick<ActionView, 'spends'>) => a.spends?.includes(id) ?? false
  const line = (a: ActionView | BlockedView, o: Omit<Option, 'action'>): SpendOption => {
    const { cost, ...rest } = o
    const more = besides(cost, spend.label)
    return { ...rest, ...(more ? { cost: more } : {}), ...(a.byTable ? { byTable: true as const } : {}) }
  }
  const lines: { group?: string; can: boolean; option: SpendOption; strikes: boolean }[] = [
    ...mine.filter(a => !a.anyTime && uses(a)).map(a => {
      const why = nobody(a)
      return { group: a.group, can: why === undefined, strikes: inHand(view, a) !== undefined, option: { ...line(a, optionOf(view, a, why)), action: a } }
    }),
    ...(can.blocked ?? []).filter(b => b.entity === turn.entity && uses(b) && !byMap(b.action)).map((b: BlockedView) => {
      const about = aboutOf(b)
      return {
        group: b.group, can: false, strikes: false,
        option: line(b, { key: `${b.action} ${b.row ?? ''}`, label: `${b.label}${b.row ? ` (${b.row})` : ''}`, ...(about ? { about } : {}), ...(b.cost ? { cost: b.cost } : {}), why: b.why }),
      }
    }),
  ]
  const rank = (l: typeof lines[number]) => (l.strikes ? 0 : l.can ? 1 : 2)
  const groups = [...(turn.groups ?? []), undefined].flatMap(title => {
    const under = lines.filter(l => (l.group !== undefined && turn.groups?.includes(l.group) ? l.group : undefined) === title).sort((a, b) => rank(a) - rank(b))
    return under.length ? [{ title: title ?? `With ${spend.label}`, options: under.map(l => l.option), strikes: under.some(l => l.strikes) }] : []
  })
  // What needs nothing spent goes with the first thing still left, so one list has it at any time.
  const home = turn.spends.find(s => s.left > 0)?.id === id
  return {
    groups, onMap: own.some(a => byMap(a.action) && uses(a)),
    free: home ? mine.filter(a => !a.anyTime && !a.spends?.length).map(a => optionOf(view, a, nobody(a))).sort((a, b) => Number(a.why !== undefined) - Number(b.why !== undefined)) : [],
    anyTime: home ? mine.filter(a => a.anyTime).map(a => optionOf(view, a)) : [],
  }
}

/** Fighters something can be done to who have no token to tap: with no map up, everyone. */
export function unseen(view: Pick<FightView, 'active' | 'can' | 'turn' | 'tokens' | 'entities'>): string[] {
  return view.entities.filter(e => e.id !== view.turn?.entity && view.tokens?.[e.id] === undefined && against(view, e.id).length > 0).map(e => e.id)
}

/** Does skipping this end the turn: is it the last thing the turn waits for that can still be used? */
export const endsTurn = (view: Pick<FightView, 'turn'>, id: string) => !view.turn?.spends.some(s => s.id !== id && s.left > 0 && s.usable && !s.extra)

/** Whether the fight waits for something this member can answer, roll, take back, or do before a roll is made (VTTER-359). */
export const asks = ({ waiting: w, can }: Pick<FightView, 'waiting' | 'can'>): boolean =>
  w !== null && (w.kind !== 'other' || w.cancel || !!w.roll || can.actions.length > 0)

/** What the bottom of the screen is about: a turn to take, something asked of you or to set going, or nothing. */
export function stripOf(view: FightView | null | undefined): 'turn' | 'prompt' | null {
  if (!view || view.over) return null
  const { can } = view
  if (asks(view)) return view.turn ? 'turn' : 'prompt'
  if (view.turn) return 'turn'
  return can.begin.length || can.bonus.length || can.extra.length || can.finish || can.endRound ? 'prompt' : null
}
