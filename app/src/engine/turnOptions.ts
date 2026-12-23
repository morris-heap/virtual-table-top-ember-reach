// What a turn offers (VTTER-311): what whoever is acting can do to someone picked, what else they can do, and what is left
// to spend. Pure: it sorts what the API's view says is allowed, by the costs and words it sends, so it knows no game's rules.
import type { ActionView, FightView } from './gameset/fight.ts'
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

export const nameIn = (view: Pick<FightView, 'entities'>) => (id: string) => view.entities.find(e => e.id === id)?.name ?? id

const keyOf = (a: ActionView) => `${a.action} ${a.row ?? ''}`

/** The attack in hand that this action makes, when it makes one. */
const inHand = (view: Pick<FightView, 'attacks'>, a: ActionView) => view.attacks.find(l => l.entity === a.entity && l.inHand && l.strike === a.action)

function optionOf(view: Pick<FightView, 'attacks'>, a: ActionView, why?: string): Option {
  const line = inHand(view, a)
  // A note that opens with the action's own name needn't say it twice.
  const told = a.about?.startsWith(`${a.label}: `) ? a.about.slice(a.label.length + 2) : a.about
  const about = line ? `Roll ${line.hit}, deal ${line.deals}` : told && told[0]!.toUpperCase() + told.slice(1)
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
        const besides = cost?.split(', ').filter(c => c !== label).join(', ')
        return besides ? { ...o, cost: besides } : o
      }),
    })),
    anyTime: mine.filter(a => a.anyTime).map(a => optionOf(view, a)),
  }
}

/** Fighters something can be done to who have no token to tap: with no map up, everyone. */
export function unseen(view: Pick<FightView, 'active' | 'can' | 'turn' | 'tokens' | 'entities'>): string[] {
  return view.entities.filter(e => e.id !== view.turn?.entity && view.tokens?.[e.id] === undefined && against(view, e.id).length > 0).map(e => e.id)
}

/** Does skipping this end the turn: is it the last thing that can still be used? */
export const endsTurn = (view: Pick<FightView, 'turn'>, id: string) => !view.turn?.spends.some(s => s.id !== id && s.left > 0 && s.usable)

/** What the bottom of the screen is about: a turn to take, something asked of you or to set going, or nothing. */
export function stripOf(view: FightView | null | undefined): 'turn' | 'prompt' | null {
  if (!view || view.over) return null
  const { can, waiting: w } = view
  if (w && (w.kind !== 'other' || w.cancel || w.roll)) return view.turn ? 'turn' : 'prompt'
  if (view.turn) return 'turn'
  return can.begin.length || can.bonus.length || can.extra.length || can.finish || can.endRound ? 'prompt' : null
}
