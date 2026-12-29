// One fight, played out turn by turn (core rules §6). Party state (Grit, Ember, Wounds, chips) and the GM's Dread pool
// can carry from one fight to the next (adventure.ts).
//
// Two rulesets share the turn code:
// - v0.30: initiative (d20 + Wits, a Boss acts every 10 lower), party Heat capped at 6, flat foe damage.
// - v0.31: the Ember deck (one card is one turn), face-card combos, sleeves, chips as Heat with bets, foe damage dice,
//   and the two GM styles.
// The v0.30 path must keep drawing the same random numbers: test/fingerprint.ts checks it.

import {
  type Rng, type Rules, type AttackResult, type DodgeResult, type Dice, roll, rollDice, plunderRoll, attackResult,
  dodgeResult, parseDamage, foeDamageDice, rollDie, rollDiceSpec, storytellerAttack, diceStyleAttack, heroDamage, stepDie,
} from './rules.ts';
import { type Card, Deck, cardValue, handSize, isFace, shuffle, ACE, JOKER, HAND_MAX } from './deck.ts';
import {
  type Chip, type ChipTally, Bag, newChipTally, sessionDraw, stoke as stokeChip, settleBet, removeChip, canTake,
  drawBlind, parseMix, ALL_IN_MIN, CREW_ALL_IN_MIN, HEROES_PER_DREAD_CHIP,
} from './chips.ts';

export type Attr = 'might' | 'grace' | 'wits' | 'lore' | 'spirit' | 'presence';
export const ATTRS: Attr[] = ['might', 'grace', 'wits', 'lore', 'spirit', 'presence'];

export interface HeroData {
  id: string; name: string; calling: string;
  grit: number; woundSlots: number; dodge: number; ember: number;
  attrs: Record<Attr, number>;
  attack: { name: string; toHit: number; attr: Attr; dice: number; die: number; bonus: number; ranged: boolean; magic: boolean; spell?: boolean };
  features: string[];
  /** 1 unless grown by atLevel, which adds gritPerLevel for each level. */
  level?: number; gritPerLevel?: number;
  /** Only the skill ranks the scene Tests and Study read. */
  skills?: Record<string, number>;
}

export interface BeastData {
  id: string; name: string; tier: string; defense: number; grit: number; attackDc: number;
  damage: string; resolve: number | null; willDc: number | null; traits: string[]; tags: string[];
}

/** VTTER-371: how heroes use a Boss's counter when it is one Action and a Test (the Pocketwarden's is his own). */
export interface CounterTest { dc: number; attr: Attr; skill?: string }
export interface EncounterFoe { id: string; count: number; swarm?: number; wits?: number; counter?: CounterTest }

export interface Hero {
  d: HeroData; grit: number; wounds: number; perils: Record<Attr, number>; ember: number;
  down: boolean; dead: boolean; deathFails: number; reaction: boolean; init: number;
  sulfur: boolean; secondWindUsed: boolean; openingUsed: boolean; deadeye: boolean;
  pocketed: boolean; aflame: boolean; frightened: boolean; nextTestPeril: number;
  // v0.31
  level: number; chips: Chip[]; hand: Card[]; sleeve: Card | null; sleeveAge: number;
  dodgeBuff: number; explodeAll: boolean; jokerPlunder: number; deathRolled: boolean;
  /** The Attribute each Wound fell on, so healing one takes its Peril off. */
  woundAt: Attr[];
}

interface Foe {
  b: BeastData; key: string; grit: number; minions: number; startMinions: number; swarm: boolean;
  damage: number; dice: Dice[]; attacks: number; boss: boolean; quarry: boolean;
  prone: boolean; pocketBlocked: boolean;
  /** VTTER-371: clues found, whether its counter is open now, and the round or turns that ends. */
  clues: number; open: boolean; openUntil: number; counter?: CounterTest;
  /** Proposed Inside Out: phase 2 reached, the hero a shown big attack is aimed at, and the round it was last shown. */
  phase2: boolean; telegraph: Hero | null; shownRound: number;
  /** Rule C: the round this foe last took its turn. */
  actedRound: number;
}

/** v0.31: a group of identical foes holds one hand (§6.1). */
interface Group {
  key: string; wits: number; hand: Card[]; sleeve: Card | null; aceUsed: boolean; stunned: number; next: number;
  /** Rule C: cards dealt this round, and how many of them it has played. */
  cards: number; played: number;
}

/** The GM's Dread pool (§6.8). It lasts the whole session. In v0.31 the chip bag sits beside it. */
export interface Dread {
  pool: number; gained: number; spent: Record<string, number>; bag: Bag; lostChips: Chip[];
  /** v0.35: the GM's chips. `pool` is then what they are worth. */
  chips?: Chip[];
  /** The crew goes all in together once an adventure (§6.7). */
  crewUsed?: boolean;
  /** VTTER-369: the GM draws blind too, with this. */
  blind?: Rng;
}

/** The GM takes a chip into the pot: as chips in v0.35, as its worth before. */
export function takeDread(dread: Dread, c: Chip) {
  dread.pool += c;
  dread.chips?.push(c);
}

/** v0.35: the GM gives up one chip of this colour. */
function dropDread(dread: Dread, c: Chip): boolean {
  const i = dread.chips!.indexOf(c);
  if (i < 0) return false;
  dread.chips!.splice(i, 1);
  dread.pool -= c;
  return true;
}

/** v0.35: the cheapest one chip that covers a cost. Two never add up, and there is no change. */
export const chipFor = (dread: Dread, cost: number): Chip | undefined => [...dread.chips!].sort().find((c) => c >= cost);

/** v0.31 counters for the open questions (VTTER-202). */
export interface CardTally {
  rounds: number; heroHands: number; heroCards: number; foeHands: number; foeCards: number;
  bossRounds: number; bossTurns: number; bossAttacks: number; bossExtraTurns: number;
  foeAttacks: number; foeCrits: number; downs: number; downsByCrit: number; bigHits: number;
  sleeved: number; interrupts: number; pairRounds: number; combos: number; combosByRank: Record<string, number>;
  comboSuits: Record<string, number>; aceStuns: number; aceShieldSaves: number; aceSteals: number; gmJokers: number;
  upends: number; shakes: number; pulls: number; pockets: number; reshuffles: number;
  chipsAtEnd: number; heroesAtEnd: number;
  /** Proposed Inside Out. */
  phase2s: number; bigShown: number; bigLanded: number; bigDamage: number; bigInterrupts: number; bigBulwarked: number;
  downsInPhase2: number;
  /** Rounds spent in phase 2, counting the round it began. */
  phase2Rounds: number;
  /** Rule C: bonus attacks from a group's extra cards. */
  bonusAttacks: number;
  /** VTTER-371: Study Actions, fights where the counter was found and used, the rounds those came in, and damage a tough Boss shrugged off. */
  studies: number; found: number; foundRounds: number; opened: number; openedRounds: number; shrugged: number;
}

const newCardTally = (): CardTally => ({
  rounds: 0, heroHands: 0, heroCards: 0, foeHands: 0, foeCards: 0, bossRounds: 0, bossTurns: 0, bossAttacks: 0,
  bossExtraTurns: 0, foeAttacks: 0, foeCrits: 0, downs: 0, downsByCrit: 0, bigHits: 0, sleeved: 0, interrupts: 0,
  pairRounds: 0, combos: 0, combosByRank: {}, comboSuits: {}, aceStuns: 0, aceShieldSaves: 0, aceSteals: 0, gmJokers: 0,
  upends: 0, shakes: 0, pulls: 0, pockets: 0, reshuffles: 0, chipsAtEnd: 0, heroesAtEnd: 0,
  phase2s: 0, bigShown: 0, bigLanded: 0, bigDamage: 0, bigInterrupts: 0, bigBulwarked: 0, downsInPhase2: 0,
  phase2Rounds: 0, bonusAttacks: 0,
  studies: 0, found: 0, foundRounds: 0, opened: 0, openedRounds: 0, shrugged: 0,
});

export interface Tally {
  attacks: Record<AttackResult, number>;
  dodges: Record<string, number>;
  heroAttacksByHero: Record<string, Record<AttackResult, number>>;
  heatStoked: number; heatWasted: number; heatSpent: number;
  wounds: number; downs: number; deaths: number; heals: number; gritLost: number; gritMax: number;
  dreadGained: number; dreadSpent: Record<string, number>;
  chips: ChipTally; cards: CardTally;
}

export interface FightResult { win: boolean; rounds: number; tally: Tally; reinforced: boolean }

const emptyAttacks = (): Record<AttackResult, number> => ({ fumble: 0, miss: 0, glancing: 0, hit: 0, strong: 0, triumph: 0 });

export function newTally(): Tally {
  return {
    attacks: emptyAttacks(), dodges: { triumph: 0, strong: 0, avoid: 0, half: 0, full: 0, critical: 0 },
    heroAttacksByHero: {}, heatStoked: 0, heatWasted: 0, heatSpent: 0, wounds: 0, downs: 0, deaths: 0, heals: 0,
    gritLost: 0, gritMax: 0, dreadGained: 0, dreadSpent: {}, chips: newChipTally(), cards: newCardTally(),
  };
}

export const HERO_LEVEL = 1;

/**
 * A level 1 hero grown to a higher level by core rules §9, so a higher-level Boss can be tried (VTTER-371): Grit growth,
 * +1 to the attack's Attribute at 3, 6 and 9 (max +5), a weapon rank a level (3, or 4 from level 7), Proficiency at 5, and
 * the Spark die ladder at 4 and 8 for weapons. New talents, spells and armor aren't added, so it is a floor.
 */
export function atLevel(d: HeroData, level: number): HeroData {
  if (level <= 1) return d;
  const a = d.attack;
  const up = Math.min(5, d.attrs[a.attr] + Math.floor(level / 3)) - d.attrs[a.attr];
  const prof = level >= 5 ? 1 : 0;
  const rank = a.toHit - d.attrs[a.attr];
  const ranks = Math.min(level >= 7 ? 4 : 3, rank + level - 1) - rank;
  const step = a.spell ? { n: 1, sides: a.die } : stepDie(a.die, level >= 8 ? 2 : level >= 4 ? 1 : 0);
  return {
    ...d, level, grit: d.grit + (d.gritPerLevel ?? 0) * (level - 1), attrs: { ...d.attrs, [a.attr]: d.attrs[a.attr] + up },
    attack: { ...a, toHit: a.toHit + up + prof + ranks, dice: a.dice * step.n, die: step.sides, bonus: a.spell ? a.bonus : a.bonus + up },
  };
}

export function newParty(data: HeroData[]): Hero[] {
  return data.map((d) => ({
    d, grit: d.grit, wounds: 0, perils: Object.fromEntries(ATTRS.map((a) => [a, 0])) as Record<Attr, number>,
    ember: d.ember, down: false, dead: false, deathFails: 0, reaction: true, init: 0,
    sulfur: false, secondWindUsed: false, openingUsed: false, deadeye: false,
    pocketed: false, aflame: false, frightened: false, nextTestPeril: 0,
    level: d.level ?? HERO_LEVEL, chips: [], hand: [], sleeve: null, sleeveAge: 0, dodgeBuff: 0, explodeAll: false,
    jokerPlunder: 0, deathRolled: false, woundAt: [],
  }));
}

/** A Wound healed by a chip, with its Peril. */
export function healWounds(h: Hero, count: number) {
  for (let i = 0; i < count && h.wounds > 0; i++) {
    h.wounds--;
    const a = h.woundAt.pop();
    if (a) h.perils[a]--;
  }
}

export const newDread = (players: number): Dread => ({ pool: players, gained: 0, spent: {}, bag: new Bag(), lostChips: [] });

/** v0.35: the GM draws a chip for every two heroes as an adventure starts, and one for each award (§6.8). */
export function newDreadChips(heroes: number, rng: Rng, awards = 0, per = HEROES_PER_DREAD_CHIP, mix?: string): Dread {
  const dread: Dread = { ...newDread(heroes), pool: 0, chips: [], crewUsed: false };
  if (mix) dread.bag = new Bag(parseMix(mix));
  for (let i = 0; i < Math.ceil(heroes / per) + awards; i++) {
    const c = dread.bag.drawRandom(rng);
    if (c !== undefined) takeDread(dread, c);
  }
  return dread;
}

/** The pot a session or an adventure starts with, under these rules. */
export const startDread = (players: number, rules: Rules, rng: Rng, opts: FightOptions): Dread =>
  (rules.dreadChips ? newDreadChips(players, rng, opts.gmAwards, rules.heroesPerDread, rules.bagMix) : newDread(players));

/** v0.31: at the start of a session each hero below the cap draws 3 chips from the bag (§6.7). */
export function startSession(heroes: Hero[], dread: Dread, rng: Rng, tally: Tally, count?: number) {
  for (const h of heroes) if (!h.dead) sessionDraw(h, dread.bag, rng, tally.chips, count);
}

/** A Natural 1 on any hero Test gives the GM 1 Dread (§6.8). */
export function fumbleDread(dread: Dread, tally: Tally) {
  if (dread.chips) {
    const c = dread.blind ? dread.bag.drawRandom(dread.blind) : dread.bag.take(1);
    if (c === undefined) return;
    takeDread(dread, c);
  } else dread.pool++;
  dread.gained++; tally.dreadGained++;
}

const MAX_ROUNDS = 40;
const HEAT_CAP = 6;

export type BetPolicy = 'never' | 'big' | 'every';
export type GamblePolicy = 'white' | 'red' | 'all';

export interface FightOptions {
  heatPolicy: 'plunder' | 'none';
  dreadPolicy: 'spend' | 'none';
  /** Dread the GM keeps back for a later Boss; only Boss fights spend below it. */
  dreadReserve: number;
  /** v0.31: how heroes bet chips (§6.7). never: no bets. big: red on a Boss or an Elite, or on a hit that could drop a foe; white on a Boss; blue to turn a missed attack on a Boss into a hit; all in on a Boss below half Grit with 4+ chips. every: white on every attack. */
  bets?: BetPolicy;
  /** v0.34: what the GM gambles on a Boss's or an Elite's attack (§6.8). white: white chips. red: red, or white when the pot can't pay for red. all: as red, and a blue chip to turn a miss into a hit. */
  gambles?: GamblePolicy;
  /** v0.35: random chips the GM awards themselves in an adventure, on top of the draw (§6.8). */
  gmAwards?: number;
  /**
   * What heroes spend chips on besides gambles (default none, as the older reports ran). guard: blues are kept to stand
   * someone up, cancel a heavy hit or save a miss. attack: blues buy extra Actions first. Both add a weapon die to hits on
   * a Boss with a white, and under VTTER-369 heal Wounds and Grit.
   */
  spends?: 'none' | 'guard' | 'attack';
  /** Whether a white on a Boss is gambled before the roll (default) or kept to spend on a hit. */
  whites?: 'gamble' | 'spend';
  /** v0.35: whether the crew goes all in together, on a Boss, as soon as every hero holds enough (§6.7). */
  crewAllIn?: 'never' | 'early';
  /** Foes attack a random standing hero, or focus the one with the least Grit plus Wounds left. */
  targeting?: 'random' | 'focus';
  /** VTTER-371: how many heroes, the best at it first, spend their Actions studying a tough Boss until they know its counter. */
  study?: number;
}
export const DEFAULT_OPTIONS: FightOptions = { heatPolicy: 'plunder', dreadPolicy: 'none', dreadReserve: 0 };

export interface Reinforcement { round: number; foe: EncounterFoe }

/** A fight with a fresh party, its own Dread pool, and (v0.31) a session's chip draw. */
export function runFight(
  heroData: HeroData[], foeSpec: EncounterFoe[], bestiary: Map<string, BeastData>, rules: Rules, rng: Rng,
  opts: FightOptions = DEFAULT_OPTIONS, tally: Tally = newTally(),
): FightResult {
  const party = newParty(heroData);
  const dread = startDread(heroData.length, rules, rng, opts);
  if (rules.ruleset === 'v0.31') startSession(party, dread, rng, tally, rules.sessionDraw);
  return fight(party, foeSpec, bestiary, rules, rng, opts, dread, tally);
}

export function fight(
  heroes: Hero[], foeSpec: EncounterFoe[], bestiary: Map<string, BeastData>, rules: Rules, rng: Rng,
  opts: FightOptions, dread: Dread, tally: Tally = newTally(), reinforcements: Reinforcement[] = [],
): FightResult {
  const v31 = rules.ruleset === 'v0.31';
  const bets: BetPolicy = opts.bets ?? 'big';
  const ct = tally.cards;
  const spends = opts.spends ?? 'none';
  const blind = rules.blindChips;
  if (blind) dread.blind = rng;
  /** Spend one chip: the cheapest of this colour or better, none kept back. */
  const spendChip = (h: Hero, c: Chip, what: string, exact = false): boolean => {
    const pick = [...h.chips].sort().find((x) => (exact ? x === c : x >= c));
    if (pick === undefined) return false;
    removeChip(h, pick);
    dread.bag.put(pick);
    tally.chips.spent[what] = (tally.chips.spent[what] ?? 0) + 1;
    return true;
  };
  const has = (h: Hero, f: string) => h.d.features.includes(f);
  const spendDread = (what: string, cost: number, isBoss: boolean) => {
    if (opts.dreadPolicy !== 'spend') return false;
    const floor = isBoss ? 0 : opts.dreadReserve;
    if (dread.chips) {
      // One chip pays, and what is left must still be worth what the GM keeps back.
      const c = chipFor(dread, cost);
      if (c === undefined || dread.pool - c < floor) return false;
      dropDread(dread, c);
      dread.bag.put(c);
    } else {
      if (dread.pool - cost < floor) return false;
      dread.pool -= cost;
    }
    dread.spent[what] = (dread.spent[what] ?? 0) + cost;
    tally.dreadSpent[what] = (tally.dreadSpent[what] ?? 0) + cost;
    return true;
  };

  const foes: Foe[] = [];
  type Slot = { init: number; hero?: Hero; group?: string };
  const order: Slot[] = [];
  const groups = new Map<string, Group>();
  const placeGroup = (spec: EncounterFoe) => {
    const b = bestiary.get(spec.id);
    if (!b) throw new Error(`No foe "${spec.id}" in the bestiary`);
    const swarm = b.tier === 'minion';
    const boss = b.tier === 'boss';
    const { damage, attacks } = parseDamage(b.damage);
    const dice = v31 ? foeDamageDice(b.damage) : [];
    for (let i = 0; i < spec.count; i++) {
      const minions = swarm ? (spec.swarm ?? 5) : 1;
      foes.push({
        b, key: spec.id, grit: swarm ? minions : Math.max(1, Math.round(b.grit * rules.foeGritScale)),
        minions, startMinions: minions, swarm, damage, dice, attacks: boss ? rules.bossAttacks : attacks, boss, quarry: false,
        prone: false, pocketBlocked: false, clues: rules.cluesAtStart, open: false, openUntil: 0, counter: spec.counter, phase2: false, telegraph: null, shownRound: 0, actedRound: 0,
      });
    }
    if (v31) {
      if (!groups.has(spec.id)) groups.set(spec.id, { key: spec.id, wits: spec.wits ?? 0, hand: [], sleeve: null, aceUsed: false, stunned: 0, next: 0, cards: 0, played: 0 });
      return;
    }
    // Initiative (§6.1, v0.30): one roll per group; a Boss acts again every 10 lower.
    const init = roll(rng, 20) + (spec.wits ?? 0);
    const turns = boss ? Math.ceil(heroes.filter((h) => !h.dead).length / 2) : 1;
    for (let t = 0; t < turns; t++) order.push({ init: init - 10 * t, group: spec.id });
  };
  for (const spec of foeSpec) placeGroup(spec);

  const start = new Map(heroes.map((h) => [h, { grit: h.grit, wounds: h.wounds, dead: h.dead }]));
  for (const h of heroes) {
    if (h.dead) continue;
    h.pocketed = false; h.aflame = false; h.frightened = false; h.nextTestPeril = 0; h.sulfur = false; h.deadeye = false;
    if (v31) { h.hand = []; h.sleeve = null; h.sleeveAge = 0; continue; }
    h.init = roll(rng, 20) + h.d.attrs.wits;
    order.push({ init: h.init, hero: h });
  }
  const sortOrder = () => order.sort((a, b) => b.init - a.init || (a.hero ? -1 : 0) - (b.hero ? -1 : 0));
  sortOrder();

  // Corrin marks the biggest foe as Quarry (heroes.md tip).
  if (heroes.some((h) => has(h, 'quarry') && !h.dead)) {
    const big = [...foes].sort((a, b) => b.grit - a.grit)[0];
    if (big) big.quarry = true;
  }

  let heat = 0; // v0.30: Heat empties at the end of each scene (§6.7), so every fight starts at 0.
  const stoke = (h: Hero, amount: 1 | 2 = 1) => {
    tally.heatStoked += amount;
    if (blind) { drawBlind(h, dread.bag, amount === 2 ? rules.bigDraw : 1, rng, tally.chips); return; }
    if (v31) {
      const full = !canTake(h);
      stokeChip(h, dread.bag, amount, tally.chips);
      if (full) tally.heatWasted += amount;
      return;
    }
    if (heat >= HEAT_CAP) tally.heatWasted++;
    else heat++;
  };

  const alive = () => foes.filter((f) => f.grit > 0);
  const standing = () => heroes.filter((h) => !h.down && !h.dead);
  const targetable = () => standing().filter((h) => !h.pocketed);
  const over = () => alive().length === 0 || standing().length === 0;
  const isBossFight = foes.some((f) => f.boss);
  let woundShield = false; // v0.31 Aces Diamonds: no hero takes a Wound until the next round
  let phase2Round = 0; // the round Inside Out began, if it did

  /** Perils on a hero's Test: Wounds on that Attribute, Frightened, and a one-off Peril (Salt Spray, the GM's Joker). */
  function perilsFor(h: Hero, a: Attr) {
    let n = h.perils[a];
    if (h.frightened && foes.some((f) => f.key === 'mistmimic' && f.grit > 0)) n++;
    if (h.nextTestPeril > 0) { n++; h.nextTestPeril--; }
    return n;
  }

  function addWound(h: Hero, crit = false) {
    h.wounds++;
    tally.wounds++;
    if (!blind) stoke(h);
    const where = ATTRS[roll(rng, 6) - 1];
    h.perils[where]++;
    h.woundAt.push(where);
    if (h.wounds >= h.d.woundSlots && !h.down) {
      h.down = true;
      h.deathFails = 0;
      h.aflame = false;
      tally.downs++;
      if (v31) {
        ct.downs++;
        if (crit) ct.downsByCrit++;
        if (foes.some((f) => f.phase2 && f.grit > 0)) ct.downsInPhase2++;
      }
    }
  }

  function damageHero(h: Hero, dmg: number, crit = false) {
    if (dmg <= 0 || h.dead) return;
    if (v31 && woundShield && !h.down) {
      if (h.grit === 0 || h.grit - dmg < 0) { h.grit = 0; ct.aceShieldSaves++; return; }
    }
    if (h.down || h.grit === 0) { addWound(h, crit); return; }
    h.grit -= dmg;
    if (h.grit < 0) { h.grit = 0; addWound(h, crit); }
  }

  function heal(h: Hero, amount: number) {
    h.grit = Math.min(h.d.grit, h.grit + amount);
    if (h.down && !h.dead && h.grit > 0) { h.down = false; h.deathFails = 0; }
    tally.heals++;
  }

  /** VTTER-371: a Boss that takes less until its counter is used. */
  const tough = (f: Foe) => f.boss && rules.bossTough < 1 && !f.open;
  const known = (f: Foe) => f.clues >= rules.cluesNeeded;
  let everOpened = false;
  function addClues(f: Foe, n: number) {
    const before = known(f);
    f.clues += n;
    if (!before && known(f)) { ct.found++; ct.foundRounds += round; }
  }
  function openUp(f: Foe) {
    f.open = true;
    f.openUntil = round + 1;
    if (!everOpened) { everOpened = true; ct.opened++; ct.openedRounds += round; }
  }
  const studyBonus = (h: Hero) => {
    const s = h.d.skills ?? {};
    return Math.max(h.d.attrs.wits + Math.max(s.notice ?? 0, s.insight ?? 0), h.d.attrs.spirit + (s.insight ?? 0));
  };
  /** Study (§6.2): an Action and a Test. True if the hero spent their Action on it. */
  function studyBoss(h: Hero): boolean {
    if (!opts.study) return false;
    const f = alive().find((x) => tough(x) && !known(x));
    if (!f) return false;
    const best = targetable().sort((a, b) => studyBonus(b) - studyBonus(a)).slice(0, opts.study);
    if (!best.includes(h)) return false;
    ct.studies++;
    const attr: Attr = h.d.attrs.spirit > h.d.attrs.wits ? 'spirit' : 'wits';
    const d20 = roll(rng, 20);
    if (d20 === 1) { fumbleDread(dread, tally); return true; }
    const total = d20 + studyBonus(h) + plunderRoll(rng, -perilsFor(h, attr));
    const strong = d20 === 20 || total >= rules.studyDc + 5;
    if (strong) stoke(h);
    if (strong || total >= rules.studyDc - 3) addClues(f, strong ? 2 : 1);
    return true;
  }

  function damageFoe(f: Foe, dmg: number, extraMinion: boolean, magic: boolean, pierces = false) {
    if (f.swarm) {
      if (dmg >= 1) f.minions--;
      if (extraMinion) f.minions--;
      f.minions = Math.max(0, f.minions);
      f.grit = f.minions;
      return;
    }
    if (f.key === 'mistmimic' && !magic) dmg = Math.floor(dmg / 2); // Fog-bodied
    if (tough(f) && !pierces) { const full = dmg; dmg = Math.floor(dmg * rules.bossTough); ct.shrugged += full - dmg; }
    f.grit = Math.max(0, f.grit - dmg);
    // Proposed Inside Out: at a share of his Grit (half by default), at once and without using a turn (GM guide §2.1
    // phase change). With a second bar, he rises with fresh Grit when the first runs out; extra damage is lost.
    if (rules.insideOut && f.key === 'pocketwarden' && !f.phase2) {
      const enter = rules.insideOutBar > 0
        ? f.grit === 0
        : f.grit > 0 && f.grit <= Math.floor(f.b.grit * rules.foeGritScale * rules.insideOutAt);
      if (enter) {
        f.phase2 = true; ct.phase2s++; phase2Round = round;
        if (rules.bossTough < 1) addClues(f, 1); // a free clue the first time it changes phase (§6.2)
        if (rules.insideOutBar > 0) f.grit = rules.insideOutBar;
      }
    }
  }

  function pickTarget(h: Hero): Foe | undefined {
    const live = alive();
    if (has(h, 'quarry')) { const q = live.find((f) => f.quarry); if (q) return q; }
    return live.sort((a, b) => a.grit - b.grit)[0];
  }

  /** Which hero a foe attacks. */
  function foeTarget(targets: Hero[]): Hero {
    if (opts.targeting === 'focus') {
      return [...targets].sort((a, b) => (a.grit + a.d.woundSlots - a.wounds) - (b.grit + b.d.woundSlots - b.wounds))[0];
    }
    return targets[Math.floor(rng() * targets.length)];
  }

  let lastFoeStrong = false;
  /** A hero dodge vs a DC (attacks and Dread abilities). In v0.31 the GM style decides who rolls (§6.5). */
  function dodge(h: Hero, dc: number, plunders = 0): DodgeResult {
    let bonus = h.d.dodge + rules.dodgeBonus;
    if (has(h, 'emberShield') && h.reaction && h.ember >= 1) { h.reaction = false; h.ember--; bonus += 3; }
    if (!v31) {
      const d20 = roll(rng, 20);
      if (d20 === 1) fumbleDread(dread, tally);
      const res = dodgeResult(d20, d20 + bonus + plunderRoll(rng, plunders - perilsFor(h, 'grace')), dc + rules.attackDcBonus, rules);
      tally.dodges[res]++;
      if (res === 'strong' || res === 'triumph') stoke(h);
      return res;
    }
    bonus += h.dodgeBuff;
    const net = plunders - perilsFor(h, 'grace');
    const d20 = roll(rng, 20);
    const a = rules.gmStyle === 'dice'
      ? diceStyleAttack(d20, plunderRoll(rng, net), dc + rules.attackDcBonus, bonus, rules)
      : storytellerAttack(d20, d20 + bonus + plunderRoll(rng, net), dc + rules.attackDcBonus, rules);
    // The GM's natural 20 is the hero's natural 1: the GM gains the same Dread in either style.
    if (a.result === 'critical') fumbleDread(dread, tally);
    tally.dodges[a.result]++;
    if (a.result === 'strong' || a.result === 'triumph') stoke(h);
    lastFoeStrong = a.foeStrong;
    return a.result;
  }

  /** A Test that isn't an attack or a dodge (Will, climbing out of a pocket). Returns true on success, Success at a cost included. */
  function test(h: Hero, bonus: number, attr: Attr, dc: number) {
    const d20 = roll(rng, 20);
    if (d20 === 1) { fumbleDread(dread, tally); return false; }
    if (d20 === 20) { stoke(h); return true; }
    const total = d20 + bonus + plunderRoll(rng, -perilsFor(h, attr));
    if (total >= dc + 5) stoke(h);
    return total >= dc - 3;
  }

  const groupOf = (f: Foe) => groups.get(f.key);
  const avgHit = (h: Hero) => h.d.attack.dice * (h.d.attack.die + 1) / 2 + h.d.attack.bonus;

  /** v0.31 combo effects on one attack (§6.14). */
  interface AttackCtx {
    plunders?: number; explode?: boolean; extraDice?: number; noGlancing?: boolean; reroll?: boolean; natural20?: boolean;
  }

  /** v0.31: which chip, if any, the hero bets on this attack. */
  function chooseBet(h: Hero, target: Foe): { chip?: Chip; allIn?: boolean } {
    if (bets === 'never' || !h.chips.length) return {};
    if (bets === 'every') return h.chips.includes(1) ? { chip: 1 } : {};
    const big = target.boss || target.b.tier === 'elite';
    if (target.boss && target.grit < target.b.grit / 2 && h.chips.length >= Math.max(4, ALL_IN_MIN)) return { allIn: true };
    if (h.chips.includes(2) && (big || (!target.swarm && target.grit > avgHit(h) && target.grit <= 2 * avgHit(h)))) return { chip: 2 };
    if (target.boss && h.chips.includes(1) && opts.whites !== 'spend') return { chip: 1 };
    return {};
  }

  function heroAttack(h: Hero, target: Foe, allowFlurry: boolean, ctx: AttackCtx = {}) {
    if (v31) { heroAttack31(h, target, allowFlurry, ctx); return; }
    const a = h.d.attack;
    let plunders = 0;
    if (opts.heatPolicy === 'plunder' && heat > 0) { heat--; tally.heatSpent++; plunders++; }
    if (has(h, 'steadyAim')) plunders++;
    if (has(h, 'quarry') && target.quarry) plunders++;
    const net = plunders - perilsFor(h, a.attr);
    const d20 = roll(rng, 20);
    const total = d20 + a.toHit + plunderRoll(rng, net);
    const isSpell = !!a.spell;
    const dc = isSpell && target.b.resolve != null ? target.b.resolve + rules.resolveBonus : target.b.defense + rules.defenseBonus;
    let res = attackResult(d20, total, dc, rules, isSpell);
    if (h.deadeye && d20 === 19 && res !== 'fumble') res = 'triumph'; // Deadeye crits on 19–20
    if (res === 'fumble') fumbleDread(dread, tally);
    tally.attacks[res]++;
    (tally.heroAttacksByHero[h.d.id] ??= emptyAttacks())[res]++;
    if (res === 'fumble' || res === 'miss') { h.deadeye = false; return; }

    const dice = a.dice + (h.deadeye ? 1 : 0);
    h.deadeye = false;
    const one = () => (has(h, 'twinFang') ? Math.max(roll(rng, a.die), roll(rng, a.die)) : roll(rng, a.die));
    let dmg = a.bonus;
    // A Critical takes the maximum on one weapon die, then rolls that die again and adds it (v0.30 §6.4).
    for (let i = 0; i < dice; i++) dmg += i === 0 && res === 'triumph' ? a.die + one() : one();
    const clean = res !== 'glancing' || isSpell;
    if (clean) {
      if (h.sulfur) dmg += roll(rng, 4);
      if (has(h, 'opening') && !h.openingUsed && heroes.some((o) => o !== h && !o.down && !o.dead && !o.pocketed && !o.d.attack.ranged)) {
        dmg += rollDice(rng, 2, 6);
        h.openingUsed = true;
      }
    }
    if (res === 'glancing' && !isSpell) dmg = Math.floor(dmg / 2);
    // A spell's Success at a cost works in full; its Strain is 1 Grit per Ember, and Ember Bolt and Radiant Lash cost 0.

    // Dread: the Paper Admiral Parries a hit, the Pocketwarden pockets an arrow or spell.
    if (target.key === 'paper-admiral' && dmg >= 6 && spendDread('Parry', 2, false)) dmg = 0;
    if (target.key === 'pocketwarden' && (a.ranged || isSpell) && dmg >= 8 && spendDread('Pocket It', 2, true)) dmg = 0;

    damageFoe(target, dmg, (res === 'strong' || res === 'triumph') && dmg > 0, a.magic);
    if (res === 'strong' || res === 'triumph') {
      stoke(h);
      if (allowFlurry && has(h, 'flurry')) {
        const next = target.grit > 0 ? target : pickTarget(h);
        if (next) heroAttack(h, next, false);
      }
    }
  }

  /** A v0.31 attack: Strong success +1 weapon die, every critical doubles, bets, combos (§6.4, §6.7, §6.14). */
  function heroAttack31(h: Hero, target: Foe, allowFlurry: boolean, ctx: AttackCtx) {
    const a = h.d.attack;
    const isSpell = !!a.spell;
    let plunders = ctx.plunders ?? 0;
    if (has(h, 'steadyAim')) plunders++;
    if (has(h, 'quarry') && target.quarry) plunders++;
    if (h.jokerPlunder > 0) { plunders++; h.jokerPlunder = 0; }
    if (target.prone) plunders += a.ranged || isSpell ? -1 : 1; // Prone (§6.9)
    // The crew all in: once an adventure, every hero pushes in every chip on this one attack (§6.7).
    const living = heroes.filter((o) => !o.dead);
    const crew = opts.crewAllIn === 'early' && dread.crewUsed === false && target.boss && living.every((o) => o.chips.length >= CREW_ALL_IN_MIN);
    const bet = crew ? { allIn: true } as { chip?: Chip; allIn?: boolean } : chooseBet(h, target);
    const allInChips = crew ? living.flatMap((o) => o.chips) : bet.allIn ? [...h.chips] : [];
    if (crew) {
      dread.crewUsed = true;
      for (const o of living) o.chips = [];
      tally.chips.crewAllIns++; tally.chips.crewChips += allInChips.length;
    } else if (bet.allIn) { h.chips = []; tally.chips.allIns++; }
    const dc = isSpell && target.b.resolve != null ? target.b.resolve + rules.resolveBonus : target.b.defense + rules.defenseBonus;
    const rollOnce = () => {
      const d20 = ctx.natural20 ? 20 : roll(rng, 20);
      const total = d20 + a.toHit + plunderRoll(rng, plunders - perilsFor(h, a.attr));
      let r = attackResult(d20, total, dc, rules, isSpell);
      if (h.deadeye && d20 === 19 && r !== 'fumble') r = 'triumph'; // Deadeye crits on 19–20
      return r;
    };
    let res = rollOnce();
    if (ctx.reroll && (res === 'miss' || res === 'fumble' || res === 'glancing')) res = rollOnce();
    if (ctx.noGlancing && res === 'glancing') res = 'hit';
    // The Ace up the sleeve: once a scene, the foe turns a hero's success into a Success at a cost (§6.1).
    const g = groupOf(target);
    if (rules.aceSteal && g && g.sleeve?.rank === ACE && !g.aceUsed && (res === 'strong' || res === 'triumph' || res === 'hit')) {
      res = 'glancing'; g.aceUsed = true; g.sleeve = null; ct.aceSteals++;
    }
    // Spend a blue chip to turn a missed attack on a Boss into a hit.
    if ((res === 'miss' || res === 'fumble') && !(blind && rules.oneChipARoll && bet.chip) && bets === 'big' && target.boss && !bet.allIn && bet.chip !== 3 && removeChip(h, 3)) {
      if (res === 'fumble') fumbleDread(dread, tally);
      dread.bag.put(3); tally.chips.blueSpent++; tally.heatSpent += 3;
      res = 'hit';
    }
    if (res === 'fumble') fumbleDread(dread, tally);
    tally.attacks[res]++;
    (tally.heroAttacksByHero[h.d.id] ??= emptyAttacks())[res]++;
    const strong = res === 'strong' || res === 'triumph';
    const missed = res === 'fumble' || res === 'miss';
    if (bet.chip) {
      tally.heatSpent += bet.chip;
      const toDread = settleBet(h, dread.bag, bet.chip, !missed, blind ? res === 'triumph' : strong, tally.chips);
      if (toDread) { takeDread(dread, bet.chip); dread.gained += toDread; tally.dreadGained += toDread; dread.lostChips.push(bet.chip); }
    }
    if (bet.allIn) {
      tally.heatSpent += allInChips.reduce((s, c) => s + c, 0);
      if (missed) {
        const worth = allInChips.reduce((s, c) => s + c, 0);
        for (const c of allInChips) takeDread(dread, c);
        dread.gained += worth; tally.dreadGained += worth; tally.chips.dreadFromBets += worth;
        dread.lostChips.push(...allInChips);
      } else { if (crew) tally.chips.crewAllInsWon++; else tally.chips.allInsWon++; for (const c of allInChips) dread.bag.put(c); }
    }
    if (missed) { h.deadeye = false; return; }

    const explode = bet.chip === 1 || !!ctx.explode || h.explodeAll;
    const shape = heroDamage(res, { dice: a.dice + (h.deadeye ? 1 : 0) + (ctx.extraDice ?? 0), isSpell, redBet: bet.chip === 2 });
    let dice = shape.dice + (blind && rules.whiteGambleDie && bet.chip === 1 ? 1 : 0);
    // Spend a white for a weapon die on a hit: one, or every white in hand when nothing limits it.
    if (spends !== 'none' && target.boss && !bet.allIn && !(rules.oneChipARoll && bet.chip)) {
      while (spendChip(h, 1, 'weapon die', true)) { dice++; if (rules.oneChipARoll || !blind) break; }
    }
    h.deadeye = false;
    const one = () => (has(h, 'twinFang') ? Math.max(rollDie(rng, a.die, explode), rollDie(rng, a.die, explode)) : rollDie(rng, a.die, explode));
    let dmg = a.bonus;
    for (let i = 0; i < dice; i++) dmg += one();
    const clean = res !== 'glancing' || isSpell || bet.chip === 2;
    if (clean) {
      if (h.sulfur) dmg += rollDie(rng, 4, explode);
      if (has(h, 'opening') && !h.openingUsed && heroes.some((o) => o !== h && !o.down && !o.dead && !o.pocketed && !o.d.attack.ranged)) {
        dmg += rollDie(rng, 6, explode) + rollDie(rng, 6, explode);
        h.openingUsed = true;
      }
    }
    dmg = Math.floor(dmg * shape.multiplier);
    // All in: +1 exploding weapon die per chip, never doubled.
    for (const _ of allInChips) dmg += rollDie(rng, a.die, true);

    if (target.key === 'paper-admiral' && dmg >= 6 && spendDread('Parry', 2, false)) dmg = 0;
    // A foe's ability can't cancel a crew all in.
    if (!crew && target.key === 'pocketwarden' && !target.pocketBlocked && (a.ranged || isSpell) && dmg >= 8 && spendDread('Pocket It', 2, true)) dmg = 0;

    const pierces = (rules.bossPierce !== 'none' && allInChips.length > 0) || (rules.bossPierce === 'crits' && (res === 'triumph' || shape.multiplier >= 2));
    damageFoe(target, dmg, strong && dmg > 0, a.magic, pierces);
    if (strong) {
      stoke(h);
      if (allowFlurry && has(h, 'flurry')) {
        const next = target.grit > 0 ? target : pickTarget(h);
        if (next) heroAttack31(h, next, false, {});
      }
    }
  }

  function areaAttack(h: Hero, target: Foe, bonusToHit: number, isSpell: boolean) {
    // Shatter / Volley vs a swarm: one roll; on a hit every Minion there drops (Grit 1 each).
    const d20 = roll(rng, 20);
    const total = d20 + bonusToHit + plunderRoll(rng, -perilsFor(h, h.d.attack.attr));
    const res = attackResult(d20, total, target.b.defense + rules.defenseBonus, rules, isSpell);
    if (res === 'fumble') fumbleDread(dread, tally);
    tally.attacks[res]++;
    (tally.heroAttacksByHero[h.d.id] ??= emptyAttacks())[res]++;
    if (res === 'fumble' || res === 'miss') return;
    if (res === 'glancing' && !isSpell) { damageFoe(target, 1, false, false); return; }
    target.minions = 0;
    target.grit = 0;
    if (res === 'strong' || res === 'triumph') stoke(h);
  }

  const athletics = (h: Hero) => h.d.attrs.might + (h.d.skills?.athletics ?? 0);

  /** The Pocketwarden's counters (GM guide §3): pull a pocketed ally out, or upend him and shake them loose. */
  function bossCounter(h: Hero): boolean {
    if (!rules.bossCounters) return false;
    const other = alive().find((f) => f.counter && tough(f) && known(f));
    if (other) {
      const c = other.counter!;
      const bonus = (o: Hero) => o.d.attrs[c.attr] + (c.skill ? o.d.skills?.[c.skill] ?? 0 : 0);
      if (targetable().sort((a, b) => bonus(b) - bonus(a))[0] !== h) return false;
      if (test(h, bonus(h), c.attr, c.dc)) openUp(other);
      return true;
    }
    const pw = alive().find((f) => f.key === 'pocketwarden');
    const inPocket = heroes.filter((o) => o.pocketed && !o.dead);
    // VTTER-371: a hero who knows the counter uses it to open him up, and only then to free someone.
    const toOpen = !!pw && tough(pw) && known(pw);
    if (!pw || (!inPocket.length && !toOpen)) return false;
    if (pw.prone) {
      // Shake him: an Action, no Test. Everything falls out, and he can't pocket until the end of his next turn.
      for (const o of inPocket) o.pocketed = false;
      pw.pocketBlocked = true;
      if (tough(pw)) { openUp(pw); addClues(pw, 1); }
      ct.shakes++;
      return true;
    }
    // Only the party's best athlete tries.
    const best = targetable().sort((a, b) => athletics(b) - athletics(a))[0];
    if (best !== h) return false;
    if (h.d.attrs.might >= 2 && (rules.bossTough === 1 || known(pw))) {
      const dc = pw.phase2 ? rules.insideOutUpendDc : 14;
      if (test(h, athletics(h), 'might', dc)) { pw.prone = true; ct.upends++; }
      return true;
    }
    // An ally in Reach can pull instead (Athletics DC 13).
    if (!inPocket.length) return false;
    if (test(h, athletics(h), 'might', 13)) { inPocket[0].pocketed = false; ct.pulls++; }
    return true;
  }

  /** VTTER-369: chips a hero spends on staying up as their turn starts. True if it cost the Action. */
  function chipCare(h: Hero): boolean {
    if (!blind || spends === 'none') return false;
    const fallen = heroes.find((o) => o.down && !o.dead);
    if (fallen && spendChip(h, 3, 'stand someone up', true)) {
      healWounds(fallen, 1);
      fallen.down = false; fallen.deathFails = 0; fallen.grit = Math.max(fallen.grit, Math.floor(fallen.d.grit / 2));
    }
    if (h.wounds > 0 && h.wounds >= h.d.woundSlots - 1) {
      const two = h.wounds >= 2 && spendChip(h, 2, 'heal 2 Wounds', true);
      if (two || spendChip(h, 1, 'heal 1 Wound', true)) {
        healWounds(h, two ? 2 : 1);
        if (rules.healTakesAction) return true;
      }
    }
    if (h.grit <= h.d.grit / 3 && spendChip(h, 2, 'recover Grit', true)) h.grit = Math.min(h.d.grit, h.grit + roll(rng, 8) + h.level);
    return false;
  }

  function heroTurn(h: Hero) {
    const upBefore = !h.dead && !h.down && !h.pocketed;
    heroAction(h);
    if (spends !== 'attack' || !upBefore) return;
    // Blue chips buy extra Actions on a Boss.
    for (let i = 0; i < (blind ? rules.blueActions : 99) && !over() && !h.down && !h.dead && !h.pocketed; i++) {
      const target = pickTarget(h);
      if (!target?.boss || !spendChip(h, 3, 'extra Action', true)) return;
      heroAttack(h, target, false);
    }
  }

  function heroAction(h: Hero) {
    if (h.dead) return;
    if (h.down) {
      // v0.31: a Down hero makes one death roll a round, however many cards they hold.
      if (v31) { if (h.deathRolled) return; h.deathRolled = true; }
      // Death roll (§6.6): d20 + Spirit, Spirit Wounds give a Peril. 10+ holds on; three failures and the hero dies.
      const d20 = roll(rng, 20);
      if (d20 === 1) fumbleDread(dread, tally);
      if (d20 === 20) { heal(h, 1); return; }
      if (d20 + h.d.attrs.spirit + plunderRoll(rng, -h.perils.spirit) < 10) {
        h.deathFails++;
        if (h.deathFails >= 3) { h.dead = true; tally.deaths++; }
      }
      return;
    }
    if (h.aflame) {
      damageHero(h, roll(rng, 6)); // Aflame: 1d6 at the start of your turn (§6.9)
      if (h.down || h.dead) return;
    }
    if (h.pocketed) {
      // Inside a pocket: climb out with an Athletics or Grace Test, DC 13.
      const bonus = rules.bossCounters ? Math.max(h.d.attrs.grace, athletics(h)) : Math.max(h.d.attrs.grace, h.d.attrs.might);
      if (test(h, bonus, 'grace', 13)) h.pocketed = false;
      return;
    }
    if (chipCare(h)) return;
    if (h.aflame && h.grit <= 10) { h.aflame = false; return; } // spend the Action putting it out
    if (has(h, 'sulfur') && !h.sulfur && h.ember >= 1) { h.ember--; h.sulfur = true; }
    if (has(h, 'secondWind') && !h.secondWindUsed && h.grit <= h.d.grit / 2 && h.ember >= 1) {
      h.ember--; h.secondWindUsed = true; heal(h, roll(rng, 6) + h.d.attrs.might);
    }
    if (has(h, 'deadeye') && h.ember >= 2) { h.ember -= 2; h.deadeye = true; }

    if (has(h, 'mendWounds') && h.ember >= 1) {
      const downed = heroes.find((o) => o.down && !o.dead);
      const low = heroes.filter((o) => !o.down && !o.dead && o.grit <= o.d.grit / 3).sort((x, y) => x.grit - y.grit)[0];
      const who = downed ?? low;
      if (who) { h.ember--; heal(who, rollDice(rng, 2, 6) + h.d.attrs.spirit); return; }
    }
    if (bossCounter(h)) return;
    if (studyBoss(h)) return;

    const target = pickTarget(h);
    if (!target) return;
    if (target.swarm && target.minions > 1 && h.ember >= 1) {
      if (has(h, 'shatter')) { h.ember--; areaAttack(h, target, h.d.attack.toHit, true); return; }
      if (has(h, 'volley')) { h.ember--; areaAttack(h, target, h.d.attack.toHit, false); return; }
    }
    heroAttack(h, target, true);
  }

  /** `big`: Inside Out's shown attack, aimed at `target`, with its own dice. The Anchor always steps in on it. */
  function foeAttack(f: Foe, big?: { target: Hero; dice: Dice[] }) {
    const targets = targetable();
    if (!targets.length) return;
    let h = big && targets.includes(big.target) ? big.target : foeTarget(targets);
    let plunders = 0;
    // Bulwark: the Anchor takes the hit for a less armored ally, and dodges with a Plunder.
    const anchor = targets.find((o) => o !== h && o.reaction && has(o, 'bulwark'));
    if (anchor && (big || anchor.d.dodge > h.d.dodge)) {
      anchor.reaction = false; h = anchor; plunders++;
      if (big) ct.bigBulwarked++;
    }
    let flat = 0;
    if (f.swarm && f.b.traits.some((t) => /lowers the swarm's damage by 1/.test(t))) flat -= f.startMinions - f.minions;
    if (f.key === 'skiphound' && foes.some((o) => o !== f && o.key === 'skiphound' && o.grit > 0)) flat += 2;
    if (f.b.tags.includes('raider') && foes.some((o) => o.key === 'paper-admiral' && o.grit > 0 && o !== f)) flat += 1;

    if (!v31) {
      let dmg = f.damage + flat;
      const res = dodge(h, f.b.attackDc, plunders);
      if (res === 'strong' || res === 'triumph') {
        if (has(h, 'riposte')) damageFoe(f, roll(rng, h.d.attack.die), false, false);
        return;
      }
      if (res === 'avoid') return;
      if (res === 'half') dmg = Math.floor(dmg / 2);
      if (has(h, 'rollingWithIt') && h.reaction && dmg > 0) { h.reaction = false; dmg = Math.max(0, dmg - h.d.attrs.might); }
      damageHero(h, dmg);
      return;
    }

    // The GM gambles a chip on a Boss's or an Elite's attack, keeping 3 Dread back for a Boss's extra turn (§6.8). With
    // Dread as chips it must be that very chip, and only a blue buys the turn, so white and red are free to gamble.
    ct.foeAttacks++;
    if (f.boss) ct.bossAttacks++;
    const keep = isBossFight ? 3 : 0;
    const gambles = opts.gambles ?? 'white';
    const canGamble = f.boss || f.b.tier === 'elite';
    const pays = (c: Chip, what: string) => (dread.chips
      ? canGamble && dread.chips.includes(c) && spendDread(what, c, f.boss)
      : canGamble && dread.pool - c >= keep && spendDread(what, c, f.boss));
    // A gambled chip is on the table until the attack is settled, but spending it put it back in the bag.
    const back = (c: Chip) => (dread.chips ? dread.bag.takeOnly(c) : true);
    let gamble: Chip | 0 = 0;
    if (gambles !== 'white' && pays(2, 'Red gamble')) gamble = 2;
    else if (pays(1, 'Gamble')) gamble = 1;
    if (gamble) tally.chips.gmGambles++;
    let res = dodge(h, f.b.attackDc, plunders);
    const pressed = gambles === 'all' && (res === 'avoid' || res === 'strong' || res === 'triumph') && pays(3, 'Blue chip');
    if (pressed) res = 'full';
    const lose = () => {
      if (!gamble) return;
      // A missed gamble: the targeted hero wins the chip, else a teammate below the cap, else the bag.
      tally.chips.gmGamblesToHero++;
      const who = canTake(h) ? h : heroes.find((o) => !o.dead && canTake(o));
      if (dread.chips) { if (who && back(gamble)) who.chips.push(gamble); return; }
      if (who) who.chips.push(gamble); else dread.bag.put(gamble);
    };
    if (res === 'strong' || res === 'triumph') {
      if (has(h, 'riposte')) damageFoe(f, roll(rng, h.d.attack.die), false, false);
      lose();
      return;
    }
    if (res === 'avoid') { lose(); return; }
    const critical = res === 'critical';
    let dmg = rollDiceSpec(rng, big ? big.dice : f.dice, gamble === 1) + flat;
    if (critical) ct.foeCrits++;
    const red = gamble === 2 && res !== 'half';
    dmg *= critical ? (red ? 3 : 2) : (red ? 2 : 1);
    if (res === 'half') dmg = Math.floor(dmg / 2);
    if (has(h, 'rollingWithIt') && h.reaction && dmg > 0) { h.reaction = false; dmg = Math.max(0, dmg - h.d.attrs.might); }
    if (gamble) {
      // A Strong success or natural 20 keeps the chip; any other hit sends it back to the bag.
      if (!pressed && ((lastFoeStrong && !blind) || critical)) { if (back(gamble)) takeDread(dread, gamble); tally.chips.gmGamblesKept++; } else if (!dread.chips) dread.bag.put(gamble);
    }
    if (dmg >= h.d.grit / 2) ct.bigHits++;
    if (big && dmg > 0) { ct.bigLanded++; ct.bigDamage += dmg; }
    // VTTER-369: a blue turns the foe's hit into a miss, on you or a teammate, and that settles the attack.
    if (blind && spends === 'guard' && dmg > h.grit && (h.wounds + 1 >= h.d.woundSlots || dmg >= h.d.grit / 2)) {
      const saver = [h, ...heroes].find((o) => !o.down && !o.dead && o.chips.includes(3));
      if (saver && spendChip(saver, 3, 'cancel a hit', true)) return;
    }
    damageHero(h, dmg, critical);
  }

  /** A foe's Dread ability, once on its turn, if the GM pays (gm-guide §3). */
  function foeDread(f: Foe) {
    const pick = () => { const t = targetable(); return t[Math.floor(rng() * t.length)]; };
    switch (f.key) {
      case 'grubbin': { // Scald Pot: every hero in a zone (two of them, here) dodges vs DC 12 or is Aflame
        if (!targetable().length || !spendDread('Scald Pot', 1, false)) return;
        // A seeded shuffle, never sort() with a random comparator: how often sort calls it varies between Node
        // versions, which made seeded runs differ between machines.
        const zone = shuffle(targetable(), rng).slice(0, 2);
        for (const h of zone) { const r = dodge(h, 12); if (r === 'half' || r === 'full' || r === 'critical') h.aflame = true; }
        return;
      }
      case 'mistmimic': { // Dread Wail: every hero rolls Will vs DC 12 or is Frightened
        if (heroes.every((h) => h.frightened || h.down || h.dead) || !spendDread('Dread Wail', 1, false)) return;
        for (const h of targetable()) {
          const d20 = roll(rng, 20);
          if (d20 === 1) fumbleDread(dread, tally);
          if (d20 !== 20 && d20 + h.d.attrs.spirit + plunderRoll(rng, -h.perils.spirit) < (f.b.willDc ?? 12)) h.frightened = true;
        }
        return;
      }
      case 'drift-raider': { // Salt Spray: dodge vs DC 12 or a Peril on the next Test
        const h = pick();
        if (!h || !spendDread('Salt Spray', 1, false)) return;
        const r = dodge(h, 12);
        if (r === 'half' || r === 'full' || r === 'critical') h.nextTestPeril++;
        return;
      }
      case 'pocketwarden': { // Pocket a hero: dodge vs DC 13 or go in. One at a time.
        if (f.pocketBlocked || heroes.some((h) => h.pocketed) || targetable().length < 2) return;
        const h = pick();
        if (!h || !spendDread('Pocket a hero', 2, true)) return;
        const r = dodge(h, 13);
        if (r === 'half' || r === 'full' || r === 'critical') { h.pocketed = true; if (v31) ct.pockets++; }
        return;
      }
    }
  }

  function foeTurn(group: string, card?: Card) {
    if (v31) { foeTurn31(group, card); return; }
    for (const f of foes.filter((x) => x.key === group && x.grit > 0)) {
      if (over()) return;
      foeDread(f);
      for (let i = 0; i < f.attacks; i++) { if (!over()) foeAttack(f); }
    }
  }

  const bigDice = rules.insideOut ? foeDamageDice(rules.insideOutDamage) : [];

  /**
   * Rule C (proposed): every foe in the group acts exactly once a round. The GM splits the members evenly across the
   * group's cards, and on its last card everyone still waiting acts. Each card after the first adds one bonus attack
   * by any member (here the first one standing), at a target picked like any other.
   */
  function splitTurn(g: Group, acting: Foe[]) {
    const i = g.played++;
    const k = Math.max(1, g.cards);
    const waiting = acting.filter((f) => f.actedRound !== round);
    const n = i >= k - 1 ? waiting.length : Math.ceil(waiting.length / (k - i));
    for (const f of waiting.slice(0, n)) {
      if (over()) return;
      f.actedRound = round;
      f.prone = false;
      foeDread(f);
      for (let a = 0; a < f.attacks; a++) { if (!over()) foeAttack(f); }
    }
    if (i >= 1 && !over()) {
      const who = acting.find((f) => f.grit > 0);
      if (who) { ct.bonusAttacks++; foeAttack(who); }
    }
  }

  /** v0.31: one card is a turn for the whole group, or for one foe of it (`foeCardActs`). */
  function foeTurn31(group: string, card?: Card) {
    const g = groups.get(group)!;
    let acting = foes.filter((x) => x.key === group && x.grit > 0);
    if (!acting.length) return;
    if (rules.foeCardActs === 'split' && card && !acting[0].swarm && !acting[0].boss) { splitTurn(g, acting); return; }
    if (rules.foeCardActs === 'one') { acting = [acting[g.next % acting.length]]; g.next++; }
    for (const f of acting) {
      if (over()) return;
      if (f.boss) ct.bossTurns++;
      f.prone = false; // standing up takes the Move
      if (f.phase2 && insideOutTurn(f, card)) { endBossTurn(f); continue; }
      foeDread(f);
      for (let i = 0; i < f.attacks; i++) { if (!over()) foeAttack(f); }
      if (f.boss) endBossTurn(f);
    }
  }

  /** What using its counter bought lasts to the end of a Boss's next turn (GM guide §2.3). */
  function endBossTurn(f: Foe) {
    f.pocketBlocked = false;
    if (rules.bossOpenFor === 'turn') f.open = false;
  }

  /**
   * Proposed Inside Out (phase 2). Once a round he shows a big attack face up at one hero, then takes his turn as
   * normal. On his next turn it lands instead of his two attacks. Before it lands, a hero whose sleeved card outranks
   * the card he plays interrupts with it. Returns true when this turn was the big attack.
   */
  function insideOutTurn(f: Foe, card?: Card): boolean {
    if (f.telegraph) {
      for (const h of heroes) {
        if (!h.sleeve || h.down || h.dead || h.pocketed) continue;
        if (card && cardValue(h.sleeve) <= cardValue(card)) continue;
        deck!.discard([h.sleeve]); h.sleeve = null; h.sleeveAge = 0;
        ct.interrupts++; ct.bigInterrupts++;
        heroTurn(h);
        if (over() || f.grit <= 0) { f.telegraph = null; return true; }
      }
      const t = targetable();
      const target = f.telegraph && t.includes(f.telegraph) ? f.telegraph : t[Math.floor(rng() * t.length)];
      f.telegraph = null;
      if (target) foeAttack(f, { target, dice: bigDice });
      return !rules.insideOutExtra;
    }
    if (f.shownRound !== round) {
      const t = targetable();
      if (t.length) { f.telegraph = foeTarget(t); f.shownRound = round; ct.bigShown++; }
    }
    return false;
  }

  // ------------------------------------------------------------------------------------------------------------
  // v0.31 rounds: deal, sleeve, combos, then play every card highest first.

  const deck = v31 ? new Deck(rng) : undefined;
  type CardSlot =
    | { kind: 'hero'; card: Card; hero: Hero; sleeved: boolean }
    | { kind: 'foe'; card: Card; group: string; sleeved: boolean }
    | { kind: 'combo'; card: Card; finisher: Hero; partner: Hero; cards: [Card, Card] };

  const take = (n: number) => { const out: Card[] = []; for (let i = 0; i < n; i++) { const c = deck!.take(); if (c) out.push(c); } return out; };

  function deal() {
    for (const h of heroes) {
      h.hand = [];
      h.deathRolled = false; h.dodgeBuff = 0; h.explodeAll = false; h.jokerPlunder = 0;
      if (h.dead) continue;
      if (h.down) { h.hand = take(1); continue; }
      const { cards, fumble } = handSize(rng, h.d.attrs.wits, perilsFor(h, 'wits'));
      if (fumble) fumbleDread(dread, tally);
      h.hand = take(Math.min(HAND_MAX, cards));
      ct.heroHands++; ct.heroCards += h.hand.length;
    }
    const living = heroes.filter((h) => !h.dead).length;
    for (const g of groups.values()) {
      g.hand = [];
      const members = foes.filter((f) => f.key === g.key && f.grit > 0);
      if (!members.length) continue;
      let n = 1;
      const drawsOne = members[0].swarm || (rules.groupsDrawOne && members.length > 1 && !members[0].boss);
      if (!drawsOne) n = Math.min(HAND_MAX, handSize(rng, g.wits).cards); // the app rolls it: no Dread either way
      if (members[0].boss) n += rules.bossCards * Math.ceil(living / 2); // a Boss ignores the 3-card limit
      g.hand = take(n);
      g.played = 0;
      ct.foeHands++; ct.foeCards += g.hand.length;
      if (members[0].boss) ct.bossRounds++;
      // The GM's Joker throws a Peril at one hero's Test this round.
      for (const c of g.hand) {
        if (c.rank === JOKER) { const t = targetable(); if (t.length) { t[Math.floor(rng() * t.length)].nextTestPeril++; ct.gmJokers++; } }
      }
      // Sleeve an Ace for the steal, if the group has another card to play.
      if (rules.aceSteal && !g.sleeve && !g.aceUsed && g.hand.length >= 2) {
        const ace = g.hand.find((c) => c.rank === ACE);
        if (ace) { g.sleeve = ace; g.hand = g.hand.filter((c) => c !== ace); ct.sleeved++; }
      }
      g.cards = g.hand.length; // the cards it will play this round (a sleeved Ace isn't one)
    }
  }

  /** Pairs of J/Q/K/A (or two Jokers) held by two standing heroes, passing cards between them if needed (§6.14). */
  function findCombos(): CardSlot[] {
    if (!rules.combos) return [];
    const able = heroes.filter((h) => !h.down && !h.dead && !h.pocketed);
    const used = new Set<Hero>();
    const combos: CardSlot[] = [];
    const held = (h: Hero) => [...h.hand, ...(h.sleeve ? [h.sleeve] : [])];
    let anyPair = false;
    for (const rank of [JOKER, ACE, 13, 12, 11]) {
      const pool: { h: Hero; c: Card }[] = [];
      for (const h of able) for (const c of held(h)) if (c.rank === rank) pool.push({ h, c });
      if (pool.length >= 2) anyPair = true;
      while (pool.length >= 2) {
        const free = pool.filter((p) => !used.has(p.h));
        if (!free.length) break;
        const first = free[0];
        // The second card: another hero's if there is one, else the same hero's, passed to a free teammate.
        let second = free.find((p) => p.h !== first.h);
        let partner: Hero | undefined = second?.h;
        if (!second) {
          second = pool.find((p) => p !== first && p.h === first.h);
          partner = able.find((o) => o !== first.h && !used.has(o));
        }
        if (!second || !partner) break;
        for (const p of [first, second]) {
          p.h.hand = p.h.hand.filter((c) => c !== p.c);
          if (p.h.sleeve === p.c) { p.h.sleeve = null; p.h.sleeveAge = 0; }
          pool.splice(pool.indexOf(p), 1);
        }
        const [a, b] = avgHit(first.h) >= avgHit(partner) ? [first.h, partner] : [partner, first.h];
        used.add(a); used.add(b);
        const top = cardValue(first.c) > cardValue(second.c) ? first.c : second.c;
        combos.push({ kind: 'combo', card: top, finisher: a, partner: b, cards: [first.c, second.c] });
      }
    }
    if (anyPair) ct.pairRounds++;
    return combos;
  }

  /** Heroes with a spare face card sleeve it, giving up that turn, to hold it for a combo or an interrupt (§6.1). */
  function sleeveCards() {
    if (!rules.sleeves) return;
    for (const h of heroes) {
      if (h.down || h.dead || h.sleeve || h.hand.length < 2) continue;
      const face = h.hand.filter((c) => isFace(c)).sort((a, b) => cardValue(b) - cardValue(a))[0];
      if (!face) continue;
      h.sleeve = face; h.sleeveAge = 0; h.hand = h.hand.filter((c) => c !== face);
      ct.sleeved++;
    }
  }

  function playCombo(s: Extract<CardSlot, { kind: 'combo' }>) {
    const { finisher: fin, partner } = s;
    const ok = (h: Hero) => !h.down && !h.dead && !h.pocketed;
    if (!ok(fin) || !ok(partner)) {
      // The combo falls apart: whoever can still act takes a plain turn.
      for (const h of [fin, partner]) if (ok(h)) heroTurn(h);
      return;
    }
    const rank = s.card.rank;
    const key = rank === JOKER ? 'Jokers' : ({ 11: 'Jacks', 12: 'Queens', 13: 'Kings', 14: 'Aces' } as Record<number, string>)[rank];
    ct.combos++;
    ct.combosByRank[key] = (ct.combosByRank[key] ?? 0) + 1;
    const target = pickTarget(fin);
    if (!target) return;
    if (rank === JOKER) {
      // Pure chaos: both heroes take an extra Action, and every die they roll explodes to the end of the round.
      fin.explodeAll = true; partner.explodeAll = true;
      for (const h of [partner, partner, fin, fin]) { const t = pickTarget(h); if (t && !over()) heroAttack(h, t, false); }
      return;
    }
    const level = rank - 10; // Jacks 1 … Aces 4
    const suits = s.cards.map((c) => c.suit);
    for (const suit of suits) ct.comboSuits[suit] = (ct.comboSuits[suit] ?? 0) + 1;
    const hasSuit = (x: string) => suits.includes(x as Card['suit']);
    const explode = rank === ACE;
    const ctx: AttackCtx = { explode };
    if (hasSuit('clubs')) { ctx.plunders = 1; if (level >= 2) ctx.reroll = true; }
    if (hasSuit('diamonds')) {
      const buffed = level === 1 ? [fin, partner] : heroes.filter((h) => !h.dead);
      for (const h of buffed) h.dodgeBuff = 2;
      if (level >= 3) for (const h of heroes.filter((x) => !x.dead && !x.down)) heal(h, roll(rng, 6));
      if (level === 4) woundShield = true;
    }
    // The partner sets it up, then the finisher lands it.
    heroAttack(partner, target, false, { plunders: ctx.plunders, explode, reroll: ctx.reroll });
    const finCtx: AttackCtx = { ...ctx };
    if (hasSuit('hearts')) finCtx.extraDice = level;
    if (hasSuit('spades') && level >= 2) finCtx.noGlancing = true;
    if (hasSuit('clubs') && level === 4) finCtx.natural20 = true;
    const t2 = target.grit > 0 ? target : pickTarget(fin);
    if (t2 && !over()) heroAttack(fin, t2, false, finCtx);
    if (hasSuit('clubs') && level >= 3) stoke(fin, level === 4 ? 2 : 1);
    if (hasSuit('spades') && t2 && t2.grit > 0) {
      t2.prone = true; // a rider: Prone
      if (level === 4) { const g = groupOf(t2); if (g) { g.stunned++; ct.aceStuns++; } }
    }
  }

  function round31() {
    deal();
    const combos = findCombos();
    sleeveCards();
    const slots: CardSlot[] = [...combos];
    for (const h of heroes) {
      for (const c of h.hand) slots.push({ kind: 'hero', card: c, hero: h, sleeved: false });
      // A card sleeved in an earlier round is played this round, as an interrupt at its rank. Against Inside Out,
      // heroes hold it for the shown attack instead.
      const holdForBig = foes.some((f) => f.phase2 && f.grit > 0);
      if (h.sleeve && h.sleeveAge >= 1 && !h.down && !h.dead && !holdForBig) {
        slots.push({ kind: 'hero', card: h.sleeve, hero: h, sleeved: true });
        h.sleeve = null; h.sleeveAge = 0;
      }
    }
    for (const g of groups.values()) for (const c of g.hand) slots.push({ kind: 'foe', card: c, group: g.key, sleeved: false });
    slots.sort((a, b) => cardValue(b.card) - cardValue(a.card));
    slots.forEach((s, i) => {
      if (s.kind === 'hero' && s.sleeved && slots[i + 1]?.kind === 'foe') ct.interrupts++;
    });
    for (const s of slots) {
      if (over()) break;
      if (s.kind === 'combo') { playCombo(s); continue; }
      if (s.kind === 'hero') {
        if (s.card.rank === JOKER) s.hero.jokerPlunder = 1;
        heroTurn(s.hero);
        continue;
      }
      const g = groups.get(s.group)!;
      if (g.stunned > 0) { g.stunned--; continue; }
      foeTurn(s.group, s.card);
    }
    // Unplayed cards go to the discards; sleeved ones stay.
    const played = slots.flatMap((s) => (s.kind === 'combo' ? s.cards : [s.card]));
    deck!.discard(played);
    for (const h of heroes) { h.hand = []; if (h.sleeve) h.sleeveAge++; }
    woundShield = false;
  }

  let round = 0;
  let reinforced = false;
  while (!over() && round < MAX_ROUNDS) {
    round++;
    for (const r of reinforcements) {
      if (r.round === round) { placeGroup(r.foe); sortOrder(); reinforced = true; }
    }
    for (const h of heroes) { h.reaction = true; h.openingUsed = false; }
    if (dread.chips) {
      const held = heroes.reduce((n, h) => n + (h.dead ? 0 : h.chips.length), 0);
      const c = tally.chips;
      c.looks++; c.heatSum += held; c.dreadSum += dread.chips.length;
      if (dread.chips.length > held) c.dreadAhead++;
      if (Math.abs(dread.chips.length - held) <= 2) c.close++;
    }
    if (v31) round31();
    else {
      for (const slot of [...order]) {
        if (over()) break;
        if (slot.hero) heroTurn(slot.hero);
        else foeTurn(slot.group!);
      }
    }
    // 3 Dread: a Boss takes one extra turn at the end of the round (§6.8).
    const boss = alive().find((f) => f.boss);
    if (boss && rules.bossOpenFor === 'round' && round >= boss.openUntil) boss.open = false;
    if (boss && !over() && spendDread('Boss extra turn', 3, true)) { if (v31) ct.bossExtraTurns++; foeTurn(boss.key); }
  }

  // Damage taken, counting a Wound as a full Grit bar, so near-misses show even when nobody is Wounded.
  for (const h of heroes) {
    const s0 = start.get(h)!;
    if (s0.dead) continue;
    tally.gritMax += h.d.grit;
    tally.gritLost += Math.max(0, s0.grit - h.grit) + (h.wounds - s0.wounds) * h.d.grit;
  }
  for (const h of heroes) h.pocketed = false;
  const win = alive().length === 0;
  if (v31) {
    ct.rounds += round;
    ct.reshuffles += deck!.reshuffles;
    if (phase2Round) ct.phase2Rounds += round - phase2Round + 1;
    // Beating the villain wins the pot: the chips lost into it come back as loot, up to each hero's cap (§6.8).
    if (win && isBossFight) {
      // v0.35: every chip the GM holds is loot.
      for (const c of dread.chips ?? dread.lostChips) {
        const who = heroes.find((h) => !h.dead && canTake(h));
        if (who) who.chips.push(c); else dread.bag.put(c);
      }
      dread.lostChips = [];
      if (dread.chips) { dread.chips = []; dread.pool = 0; }
    }
    for (const h of heroes) {
      if (h.dead) continue;
      if (h.sleeve) { deck!.discard([h.sleeve]); h.sleeve = null; }
      ct.chipsAtEnd += h.chips.length; ct.heroesAtEnd++;
    }
  }
  return { win, rounds: round, tally, reinforced };
}
