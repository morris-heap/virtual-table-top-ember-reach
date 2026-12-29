// Chips are Heat (core rules v0.31 §6.7): each hero's own stack, the chip bag, bets and all in.
// A chip is its worth: 1 white, 2 red, 3 blue. Mythic chips are a GM award for roleplay, so they aren't modeled.

import { type Rng } from './rules.ts';

export type Chip = 1 | 2 | 3;
export const CHIP_NAMES: Record<Chip, string> = { 1: 'white', 2: 'red', 3: 'blue' };

/** The draft bag: 25 white, 15 red, 8 blue. */
export const BAG_MIX: Record<Chip, number> = { 1: 25, 2: 15, 3: 8 };
export const SESSION_DRAW = 3;
export const ALL_IN_MIN = 3;
/** v0.35: the GM draws one chip for every two heroes (players before v0.36), rounded up, as an adventure starts (§6.8). */
export const HEROES_PER_DREAD_CHIP = 2;
/** v0.35: each hero needs this many for a crew all in (§6.7). */
export const CREW_ALL_IN_MIN = 3;

/** A bag from "25/15/8": white, red, blue. */
export function parseMix(text: string): Record<Chip, number> {
  const [w, r, b] = text.split('/').map(Number);
  return { 1: w, 2: r, 3: b };
}

/** You hold at most 5 + your level chips. */
export const chipCap = (level: number) => 5 + level;

export class Bag {
  counts: Record<Chip, number>;
  constructor(mix: Record<Chip, number> = BAG_MIX) { this.counts = { ...mix }; }
  get size() { return this.counts[1] + this.counts[2] + this.counts[3]; }
  /** A random chip, or none if the bag is empty. */
  drawRandom(rng: Rng): Chip | undefined {
    let n = Math.floor(rng() * this.size);
    for (const c of [1, 2, 3] as Chip[]) {
      if (n < this.counts[c]) { this.counts[c]--; return c; }
      n -= this.counts[c];
    }
    return undefined;
  }
  /** A chip of one colour, falling back to the nearest colour there is. */
  take(c: Chip): Chip | undefined {
    for (const x of [c, 1, 2, 3] as Chip[]) if (this.counts[x] > 0) { this.counts[x]--; return x; }
    return undefined;
  }
  /** A chip of exactly this colour, if there is one. */
  takeOnly(c: Chip): boolean {
    if (this.counts[c] < 1) return false;
    this.counts[c]--;
    return true;
  }
  put(c: Chip) { this.counts[c]++; }
}

/** Counters the report reads. */
export interface ChipTally {
  stoked: number; wasted: number; drawn: number;
  bets: number; betsWon: number; betsLost: number; betsLetRide: number;
  /** Chips a hero's stack lost to bets: a lost bet, or a won one that goes back to the bag. */
  chipsLostToBets: number;
  dreadFromBets: number; allIns: number; allInsWon: number; blueSpent: number;
  gmGambles: number; gmGamblesKept: number; gmGamblesToHero: number;
  crewAllIns: number; crewAllInsWon: number; crewChips: number;
  /** What chips were spent on, by effect. */
  spent: Record<string, number>;
  /** Heat against Dread, counted in chips at the start of each round. */
  heatSum: number; dreadSum: number; looks: number; dreadAhead: number; close: number;
}

export const newChipTally = (): ChipTally => ({
  stoked: 0, wasted: 0, drawn: 0, bets: 0, betsWon: 0, betsLost: 0, betsLetRide: 0, chipsLostToBets: 0,
  dreadFromBets: 0, allIns: 0, allInsWon: 0, blueSpent: 0, gmGambles: 0, gmGamblesKept: 0, gmGamblesToHero: 0,
  crewAllIns: 0, crewAllInsWon: 0, crewChips: 0, spent: {}, heatSum: 0, dreadSum: 0, looks: 0, dreadAhead: 0, close: 0,
});

/** A hero's stack. */
export interface Stack { chips: Chip[]; level: number }

export const canTake = (s: Stack) => s.chips.length < chipCap(s.level);

/** At the start of a session a hero below the cap draws 3, stopping at the cap. */
export function sessionDraw(s: Stack, bag: Bag, rng: Rng, t: ChipTally, count = SESSION_DRAW) {
  for (let i = 0; i < count && canTake(s); i++) {
    const c = bag.drawRandom(rng);
    if (c === undefined) return;
    s.chips.push(c);
    t.drawn++;
  }
}

/** Stoke 1 takes a white chip, Stoke 2 a red one. At the cap the Heat is wasted. */
export function stoke(s: Stack, bag: Bag, amount: 1 | 2, t: ChipTally) {
  t.stoked += amount;
  if (!canTake(s)) { t.wasted += amount; return; }
  const c = bag.take(amount);
  if (c !== undefined) s.chips.push(c);
}

/** VTTER-369: chips drawn blind. At the cap a draw is wasted. */
export function drawBlind(s: Stack, bag: Bag, count: number, rng: Rng, t: ChipTally) {
  for (let i = 0; i < count; i++) {
    t.stoked++;
    if (!canTake(s)) { t.wasted++; continue; }
    const c = bag.drawRandom(rng);
    if (c !== undefined) s.chips.push(c);
  }
}

/** Take one chip of a colour out of the stack. */
export function removeChip(s: Stack, c: Chip): boolean {
  const i = s.chips.indexOf(c);
  if (i < 0) return false;
  s.chips.splice(i, 1);
  return true;
}

/**
 * Flare: pay with chips worth at least the cost, and get no change. Picks the cheapest way to pay.
 * Returns false, paying nothing, if the stack can't cover it.
 */
export function flare(s: Stack, bag: Bag, cost: number): boolean {
  const sorted = [...s.chips].sort((a, b) => a - b);
  // One chip big enough, smallest first.
  const one = sorted.find((c) => c >= cost);
  let pay: Chip[] | undefined = one !== undefined ? [one] : undefined;
  if (!pay) {
    // Otherwise the biggest chips until the cost is covered.
    const big = [...sorted].reverse();
    const picked: Chip[] = [];
    let sum = 0;
    for (const c of big) { if (sum >= cost) break; picked.push(c); sum += c; }
    if (sum >= cost) pay = picked;
  }
  if (!pay) return false;
  for (const c of pay) { removeChip(s, c); bag.put(c); }
  return true;
}

/**
 * Settle a bet (§6.7). A won bet's chip goes back to the bag unless the roll was a Strong success or a natural 20: then
 * you let it ride and keep it. A lost bet's chip goes to the GM's pot as Dread equal to its worth. Returns the Dread.
 */
export function settleBet(s: Stack, bag: Bag, chip: Chip, won: boolean, strong: boolean, t: ChipTally): number {
  t.bets++;
  if (won && strong) { t.betsWon++; t.betsLetRide++; return 0; }
  removeChip(s, chip);
  t.chipsLostToBets++;
  if (won) { t.betsWon++; bag.put(chip); return 0; }
  t.betsLost++;
  t.dreadFromBets += chip;
  return chip;
}
