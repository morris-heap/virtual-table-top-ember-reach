// Pure rule pieces: dice, rule variants and roll outcomes (core rules §2.1, §2.2, §6.4, §6.5).

export type Rng = () => number;

/** Seeded generator (mulberry32), so a run can be repeated exactly. */
export function makeRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const roll = (rng: Rng, sides: number): number => 1 + Math.floor(rng() * sides);

export function rollDice(rng: Rng, count: number, sides: number): number {
  let total = 0;
  for (let i = 0; i < count; i++) total += roll(rng, sides);
  return total;
}

/** Which core rules the fight follows: v0.30 (initiative, party Heat) or v0.31 (the Ember deck, chips, dice damage). */
export type Ruleset = 'v0.30' | 'v0.31';
/** Core rules §6.5: Storyteller (heroes dodge) or Dice-rolling (the GM rolls the foe's attack). v0.31 only. */
export type GmStyle = 'storyteller' | 'dice';

export interface Rules {
  name: string;
  ruleset: Ruleset;
  gmStyle: GmStyle;
  /** v0.35: Dread is chips from the bag, one chip pays for one thing, and the pot isn't a number (§6.8). */
  dreadChips: boolean;
  /**
   * v0.49 (VTTER-369): every chip is drawn blind, a colour is what you gamble or spend and never a price, a Wound
   * earns nothing, and a won gamble keeps its chip only on a natural 20, for the GM too.
   */
  blindChips: boolean;
  /** v0.49: extra Actions blue chips can buy on one turn. 0 is none. */
  blueActions: number;
  /** v0.49: one chip, gambled or spent, on each attack. Without it a hero can pour every white into one hit. */
  oneChipARoll: boolean;
  /** Not a rule: healing a Wound with a chip takes the hero's Action in a fight. */
  healTakesAction: boolean;
  /** v0.49: a white gambled on an attack also adds a weapon die on a hit, on top of exploding. */
  whiteGambleDie: boolean;
  /** v0.49: chips drawn where the rules used to say Stoke 2: the Aces of Clubs combo. */
  bigDraw: number;
  /** The bag, white/red/blue, the chips each hero draws a session, and the heroes for each chip the GM draws. */
  bagMix: string;
  sessionDraw: number;
  heroesPerDread: number;
  /**
   * v0.31: what a foe group's card buys. 'group': every foe in the group takes a turn on each card (rule A). 'one': one
   * foe per card. 'split' (rule C, proposed): every foe acts exactly once a round, split across the group's cards,
   * and each card after the first gives the group one bonus attack. Swarms and Bosses are the same under all three.
   */
  foeCardActs: 'group' | 'one' | 'split';
  /** v0.31 option: a group of two or more foes draws 1 card, like a swarm, so each foe acts once a round. */
  groupsDrawOne: boolean;
  /** v0.31: face-card combos (§6.14). */
  combos: boolean;
  /** v0.31: sleeves and interrupts (§6.1). */
  sleeves: boolean;
  /** v0.31: the foe's Ace up the sleeve steals a hero's success (§6.1). */
  aceSteal: boolean;
  /** The Pocketwarden's counters: upending him, and an ally pulling a hero out of a pocket (GM guide §3). */
  bossCounters: boolean;
  /**
   * The Pocketwarden's phase 2, *Inside Out* (GM guide v0.9 §3), at half Grit. Once a round he shows a big attack
   * face up, and it lands on his next turn; upending him takes `insideOutUpendDc`.
   */
  insideOut: boolean;
  /** The big attack's damage, as dice. The rule is 3d8 + 2. */
  insideOutDamage: string;
  insideOutUpendDc: number;
  /** The big attack lands on top of his two attacks (the rule), instead of replacing them. */
  insideOutExtra: boolean;
  /** Phase 2 starts when his Grit falls to this share of its maximum (0.5 is half). */
  insideOutAt: number;
  /** If above 0, phase 2 is a second bar instead: when his Grit runs out, he rises with this much Grit. */
  insideOutBar: number;
  /** VTTER-371: the share of damage a Boss takes until its counter is used on it. 1 is no such rule. */
  bossTough: number;
  /** How long using the counter opens a Boss up: the rest of the fight, to the end of the next round, or of its next turn. */
  bossOpenFor: 'fight' | 'round' | 'turn';
  /** What gets past the half damage before then: nothing, all in and the crew all in, or those and every critical (a red gamble included). */
  bossPierce: 'none' | 'allin' | 'crits';
  /** Clues that reveal a counter, those the party walks in with, and the DC to study a Boss (§6.2). */
  cluesNeeded: number;
  cluesAtStart: number;
  studyDc: number;
  /** Not a rule: attacks a Boss makes on each turn. 0 is what its block says. */
  bossAttacks: number;
  /** Not a rule: cards a Boss draws on top of its hand for every two heroes. 1 is the rule. */
  bossCards: number;
  /** Attacks that miss Defense by 1–3 are Glancing hits for half damage (§6.4). */
  glancingAttacks: boolean;
  /** Spells that miss by 1–3 still work, with Strain (§5.1). */
  spellsSucceedAtCost: boolean;
  /** Dodges that miss the Attack DC by 1–3 take half damage (§6.5). */
  glancingDodges: boolean;
  /** How far an attack must beat Defense to be a Strong success. */
  strongMargin: number;
  defenseBonus: number;
  resolveBonus: number;
  attackDcBonus: number;
  dodgeBonus: number;
  foeGritScale: number;
}

export const BASE: Rules = {
  name: 'v0.30',
  ruleset: 'v0.30',
  gmStyle: 'storyteller',
  dreadChips: false,
  blindChips: false,
  blueActions: 0,
  oneChipARoll: false,
  healTakesAction: false,
  whiteGambleDie: false,
  bigDraw: 1,
  bagMix: '25/15/8',
  sessionDraw: 3,
  heroesPerDread: 2,
  foeCardActs: 'group',
  groupsDrawOne: false,
  combos: false,
  sleeves: false,
  aceSteal: false,
  bossCounters: false,
  insideOut: false,
  insideOutDamage: '4d8+4',
  insideOutUpendDc: 16,
  insideOutExtra: false,
  insideOutAt: 0.5,
  insideOutBar: 0,
  bossTough: 1,
  bossOpenFor: 'fight',
  bossPierce: 'none',
  cluesNeeded: 3,
  cluesAtStart: 0,
  studyDc: 16,
  bossAttacks: 2,
  bossCards: 1,
  glancingAttacks: true,
  spellsSucceedAtCost: true,
  glancingDodges: true,
  strongMargin: 5,
  defenseBonus: 0,
  resolveBonus: 0,
  attackDcBonus: 0,
  dodgeBonus: 0,
  foeGritScale: 1,
};

/**
 * Core rules v0.32 and GM guide v0.9: the Ember deck, combos, chips, dice damage, Storyteller style, every foe acting
 * once a round with bonus attacks for a group's extra cards, the Boss counters, and the Pocketwarden's *Inside Out* (a
 * 3d8 + 2 big attack on top of his two attacks). The `ruleset` id 'v0.31' means the card rules, v0.31 and later.
 */
export const V032: Rules = {
  ...BASE, name: 'v0.32', ruleset: 'v0.31', foeCardActs: 'split', combos: true, sleeves: true, aceSteal: true,
  bossCounters: true, insideOut: true, insideOutDamage: '3d8+2', insideOutExtra: true,
};

/** Core rules v0.31's foe groups: every foe in the group takes a turn on each of its cards (rule A). */
export const V031: Rules = { ...V032, name: 'v0.31', foeCardActs: 'group' };

/** Core rules v0.35: v0.32's fights, with Dread as real chips (§6.8). */
export const V035: Rules = { ...V032, name: 'v0.35', dreadChips: true };

/** v0.49: v0.35's fights with chips drawn blind, and gambled or spent by colour (§6.7, §6.8). */
export const V049: Rules = {
  ...V035, name: 'v0.49', blindChips: true, blueActions: 1, oneChipARoll: true, whiteGambleDie: true, bigDraw: 2, sessionDraw: 2, heroesPerDread: 0.5,
};

/** v0.50: v0.49 with Tough Bosses, open for the fight once their counter is used, one attack a turn, and a 4d8 big attack (§6.12). */
export const V050: Rules = { ...V049, name: 'v0.50', bossTough: 0.5, bossPierce: 'allin', bossAttacks: 1, insideOutDamage: '4d8' };

export const VARIANTS: Record<string, Rules> = {
  'v0.50': V050,
  'v0.50-dice': { ...V050, name: 'v0.50-dice', gmStyle: 'dice' },
  'v0.49': V049,
  'v0.49-dice': { ...V049, name: 'v0.49-dice', gmStyle: 'dice' },
  'v0.35': V035,
  'v0.35-dice': { ...V035, name: 'v0.35-dice', gmStyle: 'dice' },
  'v0.32': V032,
  'v0.32-dice': { ...V032, name: 'v0.32-dice', gmStyle: 'dice' },
  'v0.32-no-combos': { ...V032, name: 'v0.32-no-combos', combos: false },
  'v0.32-no-inside-out': { ...V032, name: 'v0.32-no-inside-out', insideOut: false },
  'v0.31': V031,
  'v0.31-one-foe-per-card': { ...V032, name: 'v0.31-one-foe-per-card', foeCardActs: 'one' },
  'v0.31-groups-draw-one': { ...V031, name: 'v0.31-groups-draw-one', groupsDrawOne: true },
  'v0.30': BASE,
  'no-glancing': { ...BASE, name: 'no-glancing', glancingAttacks: false, spellsSucceedAtCost: false },
  'no-glancing-def2': {
    ...BASE, name: 'no-glancing-def2', glancingAttacks: false, spellsSucceedAtCost: false, defenseBonus: 2, resolveBonus: 2,
  },
  'no-glancing-def2-grit80': {
    ...BASE, name: 'no-glancing-def2-grit80', glancingAttacks: false, spellsSucceedAtCost: false,
    defenseBonus: 2, resolveBonus: 2, foeGritScale: 0.8,
  },
  'def3': { ...BASE, name: 'def3', defenseBonus: 3, resolveBonus: 3 },
};

/** Parse "glancingAttacks=false,defenseBonus=2" on top of a base variant. */
export function customRules(base: Rules, spec: string): Rules {
  const out: Rules = { ...base, name: spec };
  for (const part of spec.split(',').map((s) => s.trim()).filter(Boolean)) {
    const [key, raw] = part.split('=');
    if (!(key in out) || key === 'name') throw new Error(`Unknown rule "${key}"`);
    const cur = (out as unknown as Record<string, unknown>)[key];
    (out as unknown as Record<string, unknown>)[key] = typeof cur === 'boolean' ? raw === 'true' : typeof cur === 'string' ? raw : Number(raw);
  }
  return out;
}

/** Net Plunder (positive) or Peril (negative) count → the die rolled: d4, d6, d8 (§2.2). */
export function plunderRoll(rng: Rng, net: number): number {
  if (net === 0) return 0;
  const sides = [4, 6, 8][Math.min(Math.abs(net), 3) - 1];
  return Math.sign(net) * roll(rng, sides);
}

export type AttackResult = 'fumble' | 'miss' | 'glancing' | 'hit' | 'strong' | 'triumph';

/** A hero's attack or attack spell vs a foe's Defense or Resolve. */
export function attackResult(d20: number, total: number, dc: number, rules: Rules, isSpell = false): AttackResult {
  if (d20 === 1) return 'fumble';
  if (d20 === 20) return 'triumph';
  if (total >= dc + rules.strongMargin) return 'strong';
  if (total >= dc) return 'hit';
  const band = isSpell ? rules.spellsSucceedAtCost : rules.glancingAttacks;
  if (band && total >= dc - 3) return 'glancing';
  return 'miss';
}

export type DodgeResult = 'triumph' | 'strong' | 'avoid' | 'half' | 'full' | 'critical';

/** A hero's dodge vs a foe's Attack DC (§6.5). Strong and Triumph Stoke Heat (§2.1). */
export function dodgeResult(d20: number, total: number, dc: number, rules: Rules): DodgeResult {
  if (d20 === 1) return 'critical';
  if (d20 === 20) return 'triumph';
  if (total >= dc + 5) return 'strong';
  if (total >= dc) return 'avoid';
  if (rules.glancingDodges && total >= dc - 3) return 'half';
  return 'full';
}

/** Chance of each attack result with no Plunder or Peril: d20 + toHit vs dc. */
export function attackOdds(toHit: number, dc: number, rules: Rules, isSpell = false): Record<AttackResult, number> {
  const out: Record<AttackResult, number> = { fumble: 0, miss: 0, glancing: 0, hit: 0, strong: 0, triumph: 0 };
  for (let d = 1; d <= 20; d++) out[attackResult(d, d + toHit, dc, rules, isSpell)] += 0.05;
  return out;
}

export function dodgeOdds(dodge: number, dc: number, rules: Rules): Record<DodgeResult, number> {
  const out: Record<DodgeResult, number> = { triumph: 0, strong: 0, avoid: 0, half: 0, full: 0, critical: 0 };
  for (let d = 1; d <= 20; d++) out[dodgeResult(d, d + dodge, dc, rules)] += 0.05;
  return out;
}

/** Parse a bestiary damage string: "7 x2" → 7 per attack, 2 attacks; "8 sting + 4" → 12. Dice ("2d6+1") give their average, rounded down, as the flat number they came from. */
export function parseDamage(text: string): { damage: number; attacks: number } {
  const head = text.split('(')[0];
  const mult = /x\s*(\d+)/i.exec(head);
  const attacks = mult ? Number(mult[1]) : 1;
  if (/\d+d\d+/.test(head)) return { damage: Math.floor(averageDice(foeDamageDice(text))), attacks };
  const nums = head.replace(/x\s*\d+/i, '').match(/\d+/g) ?? ['0'];
  return { damage: nums.reduce((s, n) => s + Number(n), 0), attacks };
}

// ---------------------------------------------------------------------------------------------------------------
// Core rules v0.31

/** Dice to roll: n dice of a size, plus a flat bonus. */
export interface Dice { n: number; sides: number; bonus: number }

export const averageDice = (dice: Dice[]) => dice.reduce((s, d) => s + d.n * (d.sides + 1) / 2 + d.bonus, 0);

/** One die. When it explodes and rolls its highest face, roll it again and add it, and keep going (§6.4). */
export function rollDie(rng: Rng, sides: number, explode: boolean): number {
  let total = 0;
  for (let i = 0; i < 50; i++) {
    const r = roll(rng, sides);
    total += r;
    if (!explode || r !== sides) break;
  }
  return total;
}

export function rollDiceSpec(rng: Rng, dice: Dice[], explode: boolean): number {
  let total = 0;
  for (const d of dice) {
    for (let i = 0; i < d.n; i++) total += rollDie(rng, d.sides, explode);
    total += d.bonus;
  }
  return total;
}

/**
 * v0.31 hero damage (§6.4, §6.7): how many weapon dice, and what multiplies the total. A Strong success (a natural 20
 * included) adds +1 weapon die, but not to a spell (§5.1); every critical doubles; a red bet turns a hit into a critical and a critical into
 * triple damage; a Glancing hit deals half, except a spell's Success at a cost, which works in full.
 */
export function heroDamage(res: AttackResult, opts: { dice: number; isSpell?: boolean; redBet?: boolean }): { dice: number; multiplier: number } {
  const strong = res === 'strong' || res === 'triumph';
  const dice = opts.dice + (strong && !opts.isSpell ? 1 : 0);
  const critical = res === 'triumph';
  if (opts.redBet) return { dice, multiplier: critical ? 3 : 2 };
  if (critical) return { dice, multiplier: 2 };
  if (res === 'glancing' && !opts.isSpell) return { dice, multiplier: 0.5 };
  return { dice, multiplier: 1 };
}

/** The Spark die ladder (§6.4): d4, d6, d8, d10, d12, 2d6, 2d8. */
export const LADDER: { n: number; sides: number }[] = [
  { n: 1, sides: 4 }, { n: 1, sides: 6 }, { n: 1, sides: 8 }, { n: 1, sides: 10 }, { n: 1, sides: 12 }, { n: 2, sides: 6 }, { n: 2, sides: 8 },
];

/** Step a weapon die up the ladder: Kindled 0 steps, Burning 1, Ignited 2. Stops at the top. */
export function stepDie(sides: number, steps: number): { n: number; sides: number } {
  const i = LADDER.findIndex((d) => d.n === 1 && d.sides === sides);
  if (i < 0) throw new Error(`d${sides} is not on the die ladder`);
  return LADDER[Math.min(LADDER.length - 1, i + steps)];
}

/** Foe damage as dice, by the flat average (GM guide §2.2). */
export const FOE_DICE: Record<number, Dice> = {
  3: { n: 1, sides: 4, bonus: 1 }, 4: { n: 1, sides: 4, bonus: 2 }, 5: { n: 2, sides: 4, bonus: 0 },
  6: { n: 2, sides: 4, bonus: 1 }, 7: { n: 2, sides: 6, bonus: 0 }, 8: { n: 2, sides: 6, bonus: 1 },
  9: { n: 2, sides: 6, bonus: 2 }, 10: { n: 2, sides: 6, bonus: 3 }, 11: { n: 2, sides: 8, bonus: 2 },
  12: { n: 2, sides: 8, bonus: 3 }, 14: { n: 3, sides: 8, bonus: 0 }, 18: { n: 4, sides: 8, bonus: 0 },
};

/**
 * A bestiary damage string as dice, per attack. Flat numbers convert with the GM guide's table ("8 sting + 4" →
 * 2d6 + 1 and 1d4 + 2). Dice notation ("2d6+1", "3d6 + 2") is read as written, its flat numbers as bonuses.
 */
export function foeDamageDice(text: string): Dice[] {
  const head = text.split('(')[0].replace(/x\s*\d+/i, '');
  if (/\d+d\d+/.test(head)) {
    const dice: Dice[] = [];
    let bonus = 0;
    for (const term of head.split('+').map((s) => s.trim()).filter(Boolean)) {
      const m = /(\d+)d(\d+)/.exec(term);
      if (m) dice.push({ n: Number(m[1]), sides: Number(m[2]), bonus: 0 });
      else bonus += Number(term.match(/\d+/)?.[0] ?? 0);
    }
    if (dice.length) dice[0].bonus += bonus;
    return dice;
  }
  return (head.match(/\d+/g) ?? []).map((n) => {
    const d = FOE_DICE[Number(n)];
    if (!d) throw new Error(`No dice conversion for ${n} damage (GM guide §2.2)`);
    return { ...d };
  });
}

/**
 * A foe's attack, said from the hero's side so both GM styles share one vocabulary (§6.5). `foeStrong` is the foe's
 * Strong success: the hero missing the dodge by 6 or more, or the GM beating Defense by 5 or more.
 */
export interface FoeAttack { result: DodgeResult; foeStrong: boolean }

/** Storyteller style: the hero's dodge, d20 + Dodge (+ Plunder) vs Attack DC. */
export function storytellerAttack(d20: number, total: number, dc: number, rules: Rules): FoeAttack {
  const result = dodgeResult(d20, total, dc, rules);
  return { result, foeStrong: result === 'critical' || ((result === 'full' || result === 'half') && total <= dc - 6) };
}

/**
 * Dice-rolling style: the GM rolls d20 + (Attack DC − 10) vs the hero's Defense, 12 + Dodge. A Plunder on the hero's
 * dodge is a Peril on the foe's attack, so `modifier` comes off the GM's total.
 */
export function diceStyleAttack(gmD20: number, modifier: number, dc: number, dodge: number, rules: Rules): FoeAttack {
  const defense = 12 + dodge;
  if (gmD20 === 20) return { result: 'critical', foeStrong: true };
  if (gmD20 === 1) return { result: 'triumph', foeStrong: false };
  const total = gmD20 + dc - 10 - modifier;
  if (total < defense) return { result: defense - total >= 6 ? 'strong' : 'avoid', foeStrong: false };
  const margin = total - defense;
  if (rules.glancingDodges && margin <= 2) return { result: 'half', foeStrong: false };
  return { result: 'full', foeStrong: margin >= 5 };
}

/** Exact odds of a foe attack in either style, with no Plunder or Peril. */
export function foeAttackOdds(dodge: number, dc: number, rules: Rules): Record<DodgeResult | 'foeStrong', number> {
  const out: Record<DodgeResult | 'foeStrong', number> = { triumph: 0, strong: 0, avoid: 0, half: 0, full: 0, critical: 0, foeStrong: 0 };
  for (let d = 1; d <= 20; d++) {
    const a = rules.gmStyle === 'dice' ? diceStyleAttack(d, 0, dc, dodge, rules) : storytellerAttack(d, d + dodge, dc, rules);
    out[a.result] += 0.05;
    if (a.foeStrong) out.foeStrong += 0.05;
  }
  return out;
}
