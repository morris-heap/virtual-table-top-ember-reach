// Quick ways to settle something without dice (VTTER-300): a coin, rock paper scissors, straws, a deck of
// cards, a roulette wheel and a spinner. They belong to no GameSet and apply no rule. Pure, with an injectable RNG.
import { faceOf, type CardLabels } from './cardFace.ts'
import { roll, type Rng } from './dice.ts'

const pick = <T>(from: readonly T[], rng: Rng): T => from[roll(from.length, rng) - 1]!

/** A new list in a random order, every order as likely as any other. */
export function shuffled<T>(list: readonly T[], rng: Rng = Math.random): T[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = roll(i + 1, rng) - 1
    ;[out[i], out[j]] = [out[j]!, out[i]!]
  }
  return out
}

// --- Coin ---

export const COIN_SIDES = ['heads', 'tails'] as const
export type CoinSide = (typeof COIN_SIDES)[number]
export const tossCoin = (rng: Rng = Math.random): CoinSide => pick(COIN_SIDES, rng)

// --- Rock paper scissors ---

export const HANDS = ['rock', 'paper', 'scissors'] as const
export type HandSign = (typeof HANDS)[number]
export type Outcome = 'win' | 'lose' | 'draw'

/** What each hand beats, and how. */
export const BEATS: Record<HandSign, { hand: HandSign; how: string }> = {
  rock: { hand: 'scissors', how: 'Rock blunts scissors' },
  paper: { hand: 'rock', how: 'Paper wraps rock' },
  scissors: { hand: 'paper', how: 'Scissors cut paper' },
}

export const throwHand = (rng: Rng = Math.random): HandSign => pick(HANDS, rng)

/** How it goes for `mine`. */
export function judge(mine: HandSign, theirs: HandSign): Outcome {
  if (mine === theirs) return 'draw'
  return BEATS[mine].hand === theirs ? 'win' : 'lose'
}

// --- Straws or lots ---

export const MIN_PEOPLE = 2
export const MAX_PEOPLE = 20

/** True for each person who drew short: `short` of them, at least one and never everybody. */
export function drawStraws(people: number, short: number, rng: Rng = Math.random): boolean[] {
  const count = Math.max(1, Math.min(short, people - 1))
  return shuffled(Array.from({ length: people }, (_, i) => i < count), rng)
}

// --- Your own list, one thing per line ---

export const MAX_OWN = 200
export const MAX_NAME = 40

/** The lines of a typed list, blank ones left out. A line written twice counts twice. */
export const readList = (text: string, max = MAX_OWN): string[] =>
  text.split('\n').map(line => line.trim().slice(0, MAX_NAME)).filter(Boolean).slice(0, max)

// --- A deck of cards ---

/** How a plain deck is said and drawn, in the form a GameSet gives for its own deck. */
export const PLAIN_DECK: CardLabels = {
  suits: { clubs: '♣', diamonds: '♦', hearts: '♥', spades: '♠' },
  joker: 'Joker',
  cards: {
    name: '{rank} of {suit}',
    ranks: { J: 'Jack', Q: 'Queen', K: 'King', A: 'Ace' },
    suits: {
      clubs: { name: 'Clubs', ink: '#1d2330' },
      diamonds: { name: 'Diamonds', ink: '#b3261e' },
      hearts: { name: 'Hearts', ink: '#b3261e' },
      spades: { name: 'Spades', ink: '#1d2330' },
    },
  },
}
const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A']

export const DECK_KINDS = ['52', '54', 'own'] as const
export type DeckKind = (typeof DECK_KINDS)[number]

export interface QuickCard {
  /** Different for every card in the deck, two of the same name included. */
  id: string
  name: string
  /** One of your own cards: it has a name, and no rank or suit. */
  own: boolean
}

/** A shuffled deck: 52 cards, 54 with both jokers, or your own. */
export function newDeck(kind: DeckKind, own: readonly string[] = [], rng: Rng = Math.random): QuickCard[] {
  if (kind === 'own') return shuffled(own.map((name, i) => ({ id: `own:${i}`, name, own: true })), rng)
  const ids = Object.keys(PLAIN_DECK.suits).flatMap(suit => RANKS.map(rank => `${rank}:${suit}`))
  if (kind === '54') ids.push('joker:1', 'joker:2')
  return shuffled(ids.map(id => ({ id, name: faceOf(PLAIN_DECK, id).name, own: false })), rng)
}

/** Takes cards off the top. They stay out of the deck, and a short deck gives what it has left. */
export const drawCards = <T>(deck: readonly T[], count: number) => ({ drawn: deck.slice(0, count), deck: deck.slice(count) })

// --- A roulette wheel, and a spinner with your own slots ---

export const WHEEL_KINDS = ['single', 'double'] as const
export type WheelKind = (typeof WHEEL_KINDS)[number]
export type Ink = 'red' | 'black' | 'green'
export interface Pocket { label: string; ink?: Ink }

export const MIN_SLOTS = 2
export const MAX_SLOTS = 40

// The numbers clockwise, in the order they are printed on a real wheel with one zero and with two.
const SINGLE = '0 32 15 19 4 21 2 25 17 34 6 27 13 36 11 30 8 23 10 5 24 16 33 1 20 14 31 9 22 18 29 7 28 12 35 3 26'
const DOUBLE = '0 28 9 26 30 11 7 20 32 17 5 22 34 15 3 24 36 13 1 00 27 10 25 29 12 8 19 31 18 6 21 33 16 4 23 35 14 2'

const RED = new Set('1 3 5 7 9 12 14 16 18 19 21 23 25 27 30 32 34 36'.split(' '))
const inkOf = (n: string): Ink => (Number(n) === 0 ? 'green' : RED.has(n) ? 'red' : 'black')

export const wheelOf = (kind: WheelKind): Pocket[] =>
  (kind === 'single' ? SINGLE : DOUBLE).split(' ').map(label => ({ label, ink: inkOf(label) }))

/** Which pocket the wheel stops on. */
export const spinWheel = (pockets: number, rng: Rng = Math.random): number => roll(pockets, rng) - 1

/** How far the wheel is turned, in degrees, to stop with `pocket` at the top: on from `from`, by `turns` turns or a little more. */
export function turnTo(from: number, pocket: number, pockets: number, turns = 4): number {
  const rest = (((-pocket * 360) / pockets - from) % 360 + 360) % 360
  return from + turns * 360 + rest
}
