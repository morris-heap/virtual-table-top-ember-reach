// The Ember deck (core rules v0.31 §6.1): 52 cards plus 2 Jokers. Aces high, Jokers highest, suit breaks ties.

import { type Rng, roll, plunderRoll } from './rules.ts';

/** Suits from lowest to highest: the draft tie order is Spades, Hearts, Diamonds, Clubs, highest first. */
export const SUITS = ['clubs', 'diamonds', 'hearts', 'spades'] as const;
export type Suit = (typeof SUITS)[number] | 'joker';

/** 2–10, 11 Jack, 12 Queen, 13 King, 14 Ace, 15 Joker. */
export interface Card { rank: number; suit: Suit; id: number }

const JACK = 11;
export const ACE = 14;
export const JOKER = 15;
export const isFace = (c: Card) => c.rank >= JACK && c.rank <= ACE;

/** One number that orders every card: rank first, then suit. */
export const cardValue = (c: Card) => c.rank * 10 + (c.suit === 'joker' ? c.id : SUITS.indexOf(c.suit));

export const RANK_NAMES: Record<number, string> = { 11: 'Jacks', 12: 'Queens', 13: 'Kings', 14: 'Aces', 15: 'Jokers' };

export function fullDeck(): Card[] {
  const cards: Card[] = [];
  let id = 0;
  for (const suit of SUITS) for (let rank = 2; rank <= ACE; rank++) cards.push({ rank, suit, id: id++ });
  cards.push({ rank: JOKER, suit: 'joker', id: 0 }, { rank: JOKER, suit: 'joker', id: 1 });
  return cards;
}

export class Deck {
  draw: Card[] = [];
  discards: Card[] = [];
  reshuffles = 0;
  private rng: Rng;
  constructor(rng: Rng) {
    this.rng = rng;
    this.draw = shuffle(fullDeck(), rng);
  }
  /** Draw one card. When the deck runs out, shuffle the discards to make a new deck. */
  take(): Card | undefined {
    if (!this.draw.length) {
      if (!this.discards.length) return undefined;
      this.draw = shuffle(this.discards, this.rng);
      this.discards = [];
      this.reshuffles++;
    }
    return this.draw.pop();
  }
  discard(cards: Card[]) { this.discards.push(...cards); }
}

export function shuffle<T>(items: T[], rng: Rng): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const HAND_DC = 12;
export const HAND_MAX = 3;

/**
 * How many cards a hand Test draws (§6.1): 1, plus 1 on a success of the Wits Test (DC 12), plus 1 more on a Strong
 * success. A Success at a cost adds nothing. `fumble` reports a Natural 1 (the GM gains Dread for a hero's).
 */
export function handSize(rng: Rng, wits: number, perils = 0): { cards: number; fumble: boolean } {
  const d20 = roll(rng, 20);
  if (d20 === 1) return { cards: 1, fumble: true };
  if (d20 === 20) return { cards: 3, fumble: false };
  const total = d20 + wits + plunderRoll(rng, -perils);
  return { cards: 1 + (total >= HAND_DC ? 1 : 0) + (total >= HAND_DC + 5 ? 1 : 0), fumble: false };
}

/** Exact average hand with no Peril: 1 + P(success) + P(Strong success). */
export function averageHand(wits: number): number {
  let sum = 0;
  for (let d = 1; d <= 20; d++) {
    if (d === 1) sum += 1;
    else if (d === 20) sum += 3;
    else sum += 1 + (d + wits >= HAND_DC ? 1 : 0) + (d + wits >= HAND_DC + 5 ? 1 : 0);
  }
  return sum / 20;
}
