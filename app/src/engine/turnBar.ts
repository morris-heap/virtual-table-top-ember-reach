// The turn bar (VTTER-262): what each turn in the round is called, whose it is and which tokens on the map it lights. Pure.
// The order and the links to the map are the API's (`order` and `tokens` in the fight view), never worked out here, and every
// word of a game comes from its GameSet, so any turn order draws the same bar.
import type { FightView, LiveView } from '../api/types.ts'
import { faceOf } from './cardFace.ts'
import { characterColour, initials, TONES } from './pieces.ts'

export type BarTurn = FightView['order']['turns'][number] & {
  /** The same turn keeps its key as the ones before it are played. */
  key: string
  /** How many turns until it: 0 is under way. */
  away: number
}

/** The turns with how far off each is. Between two cards nobody is acting, so the first is one away. */
export function barTurns(order: FightView['order']): BarTurn[] {
  const ahead = order.turns[0]?.playing ? 0 : 1
  // Counted from the end, so playing the first of someone's cards doesn't rename the rest.
  const seen = new Map<string, number>()
  return order.turns.map((t, i) => ({ t, away: i + ahead })).reverse().map(({ t, away }) => {
    const who = `${t.who.join(' ')}${t.playing ? ' playing' : ''}`
    const n = seen.get(who) ?? 0
    seen.set(who, n + 1)
    return { ...t, away, key: `${who} ${n}` }
  }).reverse()
}

/** When a turn comes, in words. */
export const whenText = (t: Pick<BarTurn, 'away' | 'playing'>) =>
  t.away === 0 ? 'now' : `${t.playing ? 'interrupted, ' : ''}${t.away === 1 ? 'next' : `${t.away} turns away`}`

/** What it is played on, in words, or nothing where turns aren't cards. */
export function playedOn(t: BarTurn, labels: FightView['labels']): string {
  if (t.extra) return labels.extraTurn
  const cards = (t.cards ?? []).map(c => (c === null ? 'a face-down card' : faceOf(labels, c).name))
  return cards.length > 1 ? `combo of ${cards.join(' and ')}` : cards.join('')
}

/** Whose turn it is, in words. */
export const whoText = (t: Pick<BarTurn, 'who' | 'oneOf'>, name: (id: string) => string) =>
  `${t.oneOf ? 'One of ' : ''}${t.who.map(name).join(', ')}`

/** Who is acting: whoever's turn is under way, or everyone the card in play still waits for. */
export const actingNow = (view: Pick<FightView, 'active' | 'order'>): string[] => {
  const [now] = view.order.turns
  return view.active ? [view.active] : now?.playing ? now.due : []
}

/** Whom a turn points at on the map: those still to act on it, or everyone on a card that is only a bonus action. */
export const pointedAt = (t: Pick<BarTurn, 'who' | 'due'>) => (t.due.length ? t.due : t.who)

/** The tokens of these fighters, for those this member may see. */
export const tokensOfFighters = (view: Pick<FightView, 'tokens'>, ids: string[]) => ids.flatMap(id => view.tokens?.[id] ?? [])

/** Is this one of the foes still in the fight? */
export const isFoe = (view: Pick<FightView, 'entities' | 'sides'>, id: string) => view.entities.some(e => e.id === id && e.inPlay && e.side !== view.sides[0])

export interface Fighter {
  id: string
  name: string
  label: string
  colour: string
  /** A square, as anyone but a character is on the map. */
  square: boolean
  /** What its token is called, where that isn't the fighter's own name. */
  onMap?: string
}

/** How a fighter looks: as its token does, or as it would with no map up. */
export function fighterLook(view: FightView, live: Pick<LiveView, 'characters' | 'pieces'>, id: string): Fighter {
  const entity = view.entities.find(e => e.id === id)
  const name = entity?.name ?? id
  const piece = live.pieces?.find(p => p.id === view.tokens?.[id])
  const seat = live.characters.findIndex(c => c.characterId === id)
  const tone = piece?.tone ?? (entity && entity.side !== view.sides[0] ? 'hostile' : 'other')
  return {
    id, name, label: initials(piece?.name ?? name), square: seat < 0,
    colour: seat >= 0 ? characterColour(seat) : TONES[tone] ?? TONES.other,
    ...(piece && seat < 0 && piece.name !== name ? { onMap: piece.name } : {}),
  }
}
