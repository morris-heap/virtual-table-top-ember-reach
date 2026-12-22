// How a playing card is said and drawn, and how a hand of them is held (VTTER-263). A card is `rank:suit`, or a joker, and
// null is one that is face down. Its words, marks and inks come from the GameSet (combat.json `labels`), so any deck
// is drawn with no change here.
import type { FightView } from '../api/types.ts'

export type CardLabels = Pick<FightView['labels'], 'suits' | 'joker' | 'cards'>

export interface Face {
  rank: string
  mark: string
  /** What a screen reader says. */
  name: string
  /** The suit's colour, where the GameSet gives one. */
  ink?: string
  joker: boolean
  /** Where a number card's marks sit, as shares of the middle of the card; empty for any other card. */
  pips: [x: number, y: number][]
}

const L = 0, M = 0.5, R = 1
/** The marks of the cards one to ten, laid out as they are on a printed deck. */
const PIPS: [number, number][][] = [
  [[M, 0.5]],
  [[M, 0], [M, 1]],
  [[M, 0], [M, 0.5], [M, 1]],
  [[L, 0], [R, 0], [L, 1], [R, 1]],
  [[L, 0], [R, 0], [M, 0.5], [L, 1], [R, 1]],
  [[L, 0], [R, 0], [L, 0.5], [R, 0.5], [L, 1], [R, 1]],
  [[L, 0], [R, 0], [M, 0.25], [L, 0.5], [R, 0.5], [L, 1], [R, 1]],
  [[L, 0], [R, 0], [M, 0.25], [L, 0.5], [R, 0.5], [M, 0.75], [L, 1], [R, 1]],
  [[L, 0], [R, 0], [L, 1 / 3], [R, 1 / 3], [M, 0.5], [L, 2 / 3], [R, 2 / 3], [L, 1], [R, 1]],
  [[L, 0], [R, 0], [M, 1 / 6], [L, 1 / 3], [R, 1 / 3], [L, 2 / 3], [R, 2 / 3], [M, 5 / 6], [L, 1], [R, 1]],
]

export function faceOf(labels: CardLabels, card: string): Face {
  const [rank = '', suit = ''] = card.split(':')
  if (rank === 'joker') return { rank: '★', mark: '', name: labels.joker, joker: true, pips: [] }
  const mark = labels.suits[suit] ?? suit
  const said = labels.cards
  const name = said
    ? said.name.replace(/\{(rank|suit)\}/g, (_, part) => (part === 'rank' ? said.ranks?.[rank] ?? rank : said.suits[suit]?.name ?? suit))
    : `${rank}${mark}`
  return { rank, mark, name, ink: said?.suits[suit]?.ink, joker: false, pips: /^\d+$/.test(rank) ? PIPS[Number(rank) - 1] ?? [] : [] }
}

/** A card in a few characters, for a line of text. */
export function shortCard(labels: CardLabels, card: string | null): string {
  if (card === null) return 'a face-down card'
  const { rank, mark, joker, name } = faceOf(labels, card)
  return joker ? name : `${rank}${mark}`
}

/** How the card at `at` of `count` sits in a fan: its turn in degrees, and how far it drops, in pixels. */
export function fanned(at: number, count: number): { turn: number; drop: number } {
  const step = count > 1 ? Math.min(8, 30 / (count - 1)) : 0
  const turn = (at - (count - 1) / 2) * step
  return { turn, drop: Math.round(turn * turn * 0.12 * 10) / 10 }
}
