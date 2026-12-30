// What the table screen shows, and where (VTTER-259): pure rules for the frame in TableScreen.tsx. A piece shows only when
// the Game's GameSet has it, which the live view says: a fight from its combat rules, a hand from its cards, tokens from
// its token rules. So this names no game's words.
import { tokensDefinition } from '../../../api/src/tokens.ts'
import type { FightView, Game, LiveView } from '../api/types.ts'
import { myLiveCharacter } from './live.ts'

/** `wide` has one panel beside the stage, always open. `side` (a phone on its side) has one drawer. `phone` slides panels over the stage. */
export type Layout = 'wide' | 'side' | 'phone'

/** The screens that aren't `wide`, as CSS media queries. A phone's keyboard changes its height, so `phone` goes by width. */
export const PHONE = '(max-width: 600px)'
export const SHORT = '(max-height: 500px)'
/** A window whose stage is too small for more than the map to start with, whatever its layout. */
export const NARROW = '(max-width: 900px)'
export const layoutOf = (phone: boolean, short: boolean): Layout => (phone ? 'phone' : short ? 'side' : 'wide')

export type PanelId = 'sheet' | 'chat' | 'dice' | 'table' | 'gm'
/** In the order of their tabs, the same on every screen (VTTER-344). */
export const PANELS: { id: PanelId; label: string }[] = [
  { id: 'sheet', label: 'Sheet' },
  { id: 'dice', label: 'Dice' },
  { id: 'chat', label: 'Chat' },
  { id: 'table', label: 'Table' },
  // Only the GM has this one (VTTER-233).
  { id: 'gm', label: 'GM' },
]

/** The tabs, one for each panel this member has: only the GM has the GM's, and a game with nothing to roll has no Dice. */
export const tabsOf = (has: Partial<Record<PanelId, unknown>>) => PANELS.filter(p => has[p.id])

/** The panel open before anyone picks one: a phone starts with the whole stage in view. */
export const firstPanel = (layout: Layout): PanelId | null => (layout === 'phone' ? null : 'sheet')

/** What goes along the bottom: your part of the fight, your character's tokens, and the pot. */
export function bottomOf(game: Pick<Game, 'members'>, live: LiveView | null): { fight: boolean; tokens: boolean; pot: boolean } {
  const def = live ? tokensDefinition(live.gameSet) : undefined
  const tokens = !!def
  return {
    fight: !!live?.fight,
    tokens: tokens && !!myLiveCharacter(game, live),
    // A pot of tokens is for everyone to see. One that is a number is the GM's own.
    pot: !!live && (live.canSetTable ? tokens : def?.pot?.type === 'tokens'),
  }
}

type Hands = Pick<FightView, 'hands' | 'can' | 'playing' | 'sides'>

/** Can this hand draw, or play a card, now? */
export const handHasMove = (view: Hands, key: string) => view.can.draw.includes(key) || view.can.play.some(p => p.hand === key)

/**
 * The hands a member may play, their own first. The GM may play anyone's, for a player who is away, so the hands of the
 * other characters come after the foes' and never come up by themselves. `own` is the character they brought.
 */
export function handsOf(view: Hands, own?: string): { mine: FightView['hands']; others: FightView['hands'] } {
  const all = view.hands.filter(h => h.mine)
  const mine = all.some(h => h.side !== view.sides[0]) ? all.filter(h => h.side !== view.sides[0] || h.key === own) : all
  return { mine, others: all.filter(h => !mine.includes(h)) }
}

/**
 * The one hand on screen: the one they picked, else one of their own with a card to draw or play, else the one whose
 * card is being played, else one with a card up its sleeve that could get in now, else their first.
 */
export function handToShow(view: Hands, picked: string | null, own?: string): FightView['hands'][number] | undefined {
  const { mine, others } = handsOf(view, own)
  const playing = view.playing.at(-1)?.hand
  return [...mine, ...others].find(h => h.key === picked) ?? mine.find(h => view.can.draw.includes(h.key) || view.can.play.some(p => p.hand === h.key && !p.sleeved))
    ?? mine.find(h => h.key === playing) ?? mine.find(h => handHasMove(view, h.key)) ?? mine[0]
}

/** Is the fight waiting for this member to do something? What they may do on anyone's turn doesn't count. */
export function yourMove(view: Pick<FightView, 'over' | 'waiting' | 'can'>): boolean {
  if (view.over) return false
  if (view.waiting) return view.waiting.kind !== 'other'
  const { can } = view
  return can.finish || can.endRound || can.endTurn || [can.draw, can.begin].some(x => x.length > 0)
    || can.play.some(p => !p.sleeved) || can.actions.some(a => !a.anyTime)
}
