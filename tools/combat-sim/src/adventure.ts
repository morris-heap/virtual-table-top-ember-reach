// A run of scenes with the same party: Grit, Ember and Wounds carry over, and the GM's Dread pool lasts the whole
// session (§6.7, §6.8, §8.2). In v0.30 Heat empties each scene; in v0.31 each hero's chips carry over.

import { type Rng, type Rules, roll, rollDice, plunderRoll } from './rules.ts';
import { removeChip } from './chips.ts';
import {
  type Attr, type BeastData, type EncounterFoe, type Hero, type HeroData, type Tally, type FightOptions, type Dread,
  fight, newParty, startDread, newTally, fumbleDread, startSession, healWounds,
} from './sim.ts';

export type Scene =
  | { kind: 'test'; name: string; attr: Attr; skill?: string; dc: number; group?: boolean; damage: string; plunderFeature?: string }
  | { kind: 'fight'; encounter: string; seal?: boolean; reforms?: { id: string; round: number } }
  | { kind: 'rest'; type: 'short' };

export interface Adventure { id: string; name: string; scenes: Scene[] }

export interface AdventureResult {
  complete: boolean;
  /** Index of the scene the party lost, or -1. */
  lostAt: number;
  deaths: number;
  sealed: boolean | null;
  reformed: boolean;
  bossRounds: number;
  /** Party state when the last fight began. */
  atLastFight: { gritPct: number; wounds: number; dread: number; ember: number } | null;
  tally: Tally;
  dread: Dread;
}

const parseDice = (s: string) => { const m = /(\d+)d(\d+)/.exec(s); return m ? [Number(m[1]), Number(m[2])] : [0, 0]; };

/** A Test outside combat. Success at a cost succeeds and gives the GM 1 Dread instead of a Complication (§2.1). */
function sceneTest(h: Hero, scene: Extract<Scene, { kind: 'test' }>, rng: Rng, dread: Dread, tally: Tally) {
  const d20 = roll(rng, 20);
  if (d20 === 1) { fumbleDread(dread, tally); return false; }
  if (d20 === 20) return true;
  const skill = scene.skill ? h.d.skills?.[scene.skill] ?? 0 : 0;
  const plunders = scene.plunderFeature && h.d.features.includes(scene.plunderFeature) ? 1 : 0;
  const total = d20 + h.d.attrs[scene.attr] + skill + plunderRoll(rng, plunders - h.perils[scene.attr]);
  if (total >= scene.dc) return true;
  if (total >= scene.dc - 3) { fumbleDread(dread, tally); return true; }
  return false;
}

function hurt(h: Hero, dmg: number, tally: Tally) {
  if (dmg <= 0 || h.dead) return; // a Wound here takes no Attribute, as before
  if (h.grit === 0) { h.wounds++; tally.wounds++; } else h.grit -= dmg;
  if (h.grit < 0) { h.grit = 0; h.wounds++; tally.wounds++; }
  if (h.wounds >= h.d.woundSlots) h.down = true;
}

export function runAdventure(
  heroData: HeroData[], adv: Adventure, encounters: Map<string, EncounterFoe[]>, bestiary: Map<string, BeastData>,
  rules: Rules, rng: Rng, opts: FightOptions, tally: Tally = newTally(),
): AdventureResult {
  const party = newParty(heroData);
  const dread = startDread(heroData.length, rules, rng, opts);
  // v0.31: chips carry from scene to scene, so the party draws once, at the start of the session (§6.7).
  if (rules.ruleset === 'v0.31') startSession(party, dread, rng, tally, rules.sessionDraw);
  const lastFight = adv.scenes.map((s) => s.kind).lastIndexOf('fight');
  let sealed: boolean | null = null;
  let reformed = false;
  let bossRounds = 0;
  let atLastFight: AdventureResult['atLastFight'] = null;

  for (let i = 0; i < adv.scenes.length; i++) {
    const scene = adv.scenes[i];
    const living = party.filter((h) => !h.dead);

    if (scene.kind === 'test') {
      const [n, sides] = parseDice(scene.damage);
      const ok = living.map((h) => sceneTest(h, scene, rng, dread, tally));
      if (scene.group) {
        // Group Test (§2.4): fewer than half succeed and everyone takes the damage.
        if (ok.filter(Boolean).length * 2 < living.length) for (const h of living) hurt(h, rollDice(rng, n, sides), tally);
      } else {
        living.forEach((h, j) => { if (!ok[j]) hurt(h, rollDice(rng, n, sides), tally); });
      }
      continue;
    }

    if (scene.kind === 'rest') {
      // Short rest (§8.2): recover half your max Grit and half your max Ember (round up). Wounds stay.
      for (const h of living) {
        h.grit = Math.min(h.d.grit, h.grit + Math.ceil(h.d.grit / 2));
        h.ember = Math.min(h.d.ember, h.ember + Math.ceil(h.d.ember / 2));
      }
      continue;
    }

    const foes = encounters.get(scene.encounter);
    if (!foes) throw new Error(`No encounter "${scene.encounter}"`);
    const reinforcements = scene.reforms && sealed === false ? [{ round: scene.reforms.round, foe: { id: scene.reforms.id, count: 1 } }] : [];
    if (i === lastFight) {
      const max = living.reduce((s, h) => s + h.d.grit, 0) || 1;
      atLastFight = {
        gritPct: living.reduce((s, h) => s + h.grit, 0) / max,
        wounds: living.reduce((s, h) => s + h.wounds, 0),
        dread: dread.pool,
        ember: living.reduce((s, h) => s + h.ember, 0),
      };
    }
    // The GM keeps 3 Dread back for the last fight, and spends freely in it.
    const fightOpts = { ...opts, dreadReserve: i === lastFight ? 0 : opts.dreadReserve };
    const res = fight(party, foes, bestiary, rules, rng, fightOpts, dread, tally, reinforcements);
    if (res.reinforced) reformed = true;
    if (i === lastFight) bossRounds = res.rounds;
    if (!res.win) {
      return { complete: false, lostAt: i, deaths: party.filter((h) => h.dead).length, sealed, reformed, bossRounds, atLastFight, tally, dread };
    }

    // After the fight: Mend a Downed hero if you can, else stabilize them; they get up at the end of the battle (§6.6).
    const healer = party.find((h) => !h.dead && !h.down && h.d.features.includes('mendWounds'));
    for (const h of party.filter((x) => x.down && !x.dead)) {
      if (healer && healer.ember >= 1) { healer.ember--; h.grit = Math.min(h.d.grit, rollDice(rng, 2, 6) + healer.d.attrs.spirit); }
      else h.grit = Math.max(h.grit, 1);
      h.down = false; h.deathFails = 0;
    }

    // VTTER-369: between scenes, whites heal Wounds.
    if (rules.blindChips && (opts.spends ?? 'none') !== 'none') {
      for (const h of party) {
        while (!h.dead && h.wounds > 0 && removeChip(h, 1)) {
          dread.bag.put(1); healWounds(h, 1);
          tally.chips.spent['heal 1 Wound'] = (tally.chips.spent['heal 1 Wound'] ?? 0) + 1;
        }
      }
    }

    // A dispersed Reach Leak re-forms unless a Flamekeeper casts Seal the Breach (2 Ember, DC 14) this scene.
    if (scene.seal) {
      sealed = false;
      const keeper = party.find((h) => !h.dead && h.d.features.includes('sealBreach'));
      for (let tries = 0; keeper && !sealed && tries < 2 && keeper.ember >= 2; tries++) {
        keeper.ember -= 2;
        const d20 = roll(rng, 20);
        if (d20 === 1) { fumbleDread(dread, tally); continue; }
        const total = d20 + keeper.d.attack.toHit + plunderRoll(rng, -keeper.perils.spirit);
        if (d20 === 20 || total >= 14) sealed = true;
        else if (total >= 11) { sealed = true; hurt(keeper, 2, tally); } // Success at a cost: Strain, 1 Grit per Ember
      }
    }
  }
  const deaths = party.filter((h) => h.dead).length;
  return { complete: true, lostAt: -1, deaths, sealed, reformed, bossRounds, atLastFight, tally, dread };
}
