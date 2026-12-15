# Emberreach combat simulator

An internal design tool; nothing here ships to players. It plays level 1 fights thousands of times with the v0.30
ready-made heroes against foes from [data/bestiary.json](../../data/bestiary.json), under different rule variants,
and reports hit rates, fight length, damage taken, Wounds, Heat and Dread. It also plays whole adventures with
one party, so damage, Ember and Dread carry from scene to scene. Use it to check a balance change before a playtest.

It models core rules **v0.30**. The v0.31 cards, combos, chips, both GM styles and foe damage dice come with VTTER-202.

Needs Node 23.6 or later (it runs the TypeScript directly) and has no dependencies.

```
cd tools/combat-sim
npm test
npm run sim
npm run sim -- --party lark,odda,mako,nim --heat none --runs 5000 --out results/my-run.md
npm run sim -- --custom "glancingAttacks=false,defenseBonus=1"
npm run sim -- --dread none --adventures none --encounters boss
npm run sim -- --help
```

## Files

| File | Contains |
|---|---|
| [heroes.v0.30.json](heroes.v0.30.json) | The nine heroes from [playtest/v0.30/heroes.md](../../playtest/v0.30/heroes.md). Change both together |
| [encounters.json](encounters.json) | Fights by foe id: *The Pocketwarden*'s four fights ([GM guide §5](../../rules/gm-guide.md)) and a Standard raider fight. Adventures: *The Pocketwarden* talking the Grubbins round, and fighting them |
| [src/rules.ts](src/rules.ts) | Dice, rule variants, and the attack and dodge results (core rules §2.1, §6.4, §6.5) |
| [src/sim.ts](src/sim.ts) | One fight, turn by turn, with the GM's Dread |
| [src/adventure.ts](src/adventure.ts) | A run of scenes (Tests, fights, short rests) with the same party |
| [src/cli.ts](src/cli.ts) | The report |
| [results/](results/) | Saved reports |

## Rule variants

| Variant | Changes from v0.30 |
|---|---|
| `v0.30` | None: Glancing hits on attacks, Success at a cost on spells, half damage on near-miss dodges |
| `no-glancing` | Attacks and attack spells either hit or miss |
| `no-glancing-def2` | That, plus foe Defense and Resolve +2 |
| `no-glancing-def2-grit80` | That, plus foe Grit × 0.8 |
| `def3` | Glancing kept, foe Defense and Resolve +3 |

`--custom` changes any field of `Rules` in [src/rules.ts](src/rules.ts): `glancingAttacks`, `spellsSucceedAtCost`,
`glancingDodges`, `strongMargin`, `defenseBonus`, `resolveBonus`, `attackDcBonus`, `dodgeBonus`, `foeGritScale`.

## What it models

- Initiative (§6.1): heroes roll d20 + Wits and win ties. Each foe group rolls once, and a Boss takes one turn for
  every two heroes, 10 lower each time.
- Attacks, Strong successes, Criticals, Glancing hits, dodges with half and full damage, Plunder and Peril dice.
- Grit, Wounds with their Peril on a random Attribute, going Down, death rolls (§6.6).
- Heat: Stoked by Strong successes (dodges too), Triumphs and Wounds, capped at 6. With `--heat plunder` each hero
  Flares 1 Heat for a Plunder on every attack while there is Heat.
- Minion swarms: one attack per round, a hit drops one Minion and a Strong success drops another, Deflate.
- **Dread** (`--dread spend`, the default). The pool starts at the number of heroes and lasts the whole adventure.
  The GM gains 1 for each hero Natural 1 (attacks, dodges, death rolls and other Tests) and for each Success at a cost
  on a scene Test. The GM spends it on the foes' own Dread abilities (Scald Pot and Aflame, Dread Wail and Frightened,
  Salt Spray, Parry, Pocket a hero, Pocket It) and on a Boss's extra turn (3). In an adventure the GM keeps
  `--reserve` Dread (3) back for the last fight.
- **Adventures.** Scene Tests deal their damage (a group Test hurts everyone if fewer than half succeed), Heat empties
  each scene, a short rest recovers half your Grit and Ember, Wounds stay. After a won fight, Tamsin Mends anyone Down,
  or they're stabilized and get up. Tamsin casts *Seal the Breach* after the leak (two tries); if the leak isn't sealed,
  the Mistmimic re-forms on round 3 of the boss fight. The run stops at the first lost fight.
- Talents on the hero pages: Bulwark, Flurry, Twin Fang, Riposte, Ember Shield, Shatter and Volley on swarms, Mend
  Wounds (on a Downed ally, or one at a third of their Grit), Quarry (on the biggest foe), Opening, Sulfur, Rolling with
  It, Second Wind, Steady Aim, Deadeye. Foe traits: Fog-bodied, Pack, Commander, two attacks for Elites and the
  Pocketwarden.

## What it leaves out

Treat the results as a floor for how hard a fight is. The simulator plays a plain slugfest:

- **A simple GM.** The GM uses each foe's Dread ability once a turn when it can pay, and never buys
  reinforcements or adds a Peril to a Test. Dread abilities of foes not in these fights aren't modeled.
- **No movement or zones.** Everyone can reach everyone, so no turns go on moving, and ranged heroes are never
  caught in melee.
- **Few Boss and scene mechanics:** the Pocketwarden can pocket a hero or a shot, but nobody upends him or uses the
  heart, and there's no Lighthouse, Drift track, hail or broken rules in the leak. Climbing out of a pocket uses
  Grace or Might + 0, with no ally's help.
- **Simple tactics.** Foes attack a random standing hero. Heroes hit the foe with the least Grit (Corrin hits his
  Quarry). Shield Wall, Taunt, Mockery, Pinning Shot, Called Shot, Inspire and Sparks aren't modeled.
- **Single fights start fresh,** at full Grit and Ember. Use an adventure to see damage carry over.
