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

export interface Rules {
  name: string;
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

export const VARIANTS: Record<string, Rules> = {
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
    (out as unknown as Record<string, unknown>)[key] = typeof cur === 'boolean' ? raw === 'true' : Number(raw);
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

/** Parse a bestiary damage string: "7 x2" → 7 per attack, 2 attacks; "8 sting + 4" → 12. */
export function parseDamage(text: string): { damage: number; attacks: number } {
  const head = text.split('(')[0];
  const mult = /x\s*(\d+)/i.exec(head);
  const nums = head.replace(/x\s*\d+/i, '').match(/\d+/g) ?? ['0'];
  return { damage: nums.reduce((s, n) => s + Number(n), 0), attacks: mult ? Number(mult[1]) : 1 };
}
