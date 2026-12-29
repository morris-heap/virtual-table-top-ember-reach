# Emberreach combat simulator

An internal design tool; nothing here ships to players. It plays level 1 fights thousands of times with the v0.30
ready-made heroes against foes from [data/bestiary.json](../../data/bestiary.json), under different rule variants,
and reports hit rates, fight length, damage taken, Wounds, cards, combos, chips and Dread. It also plays whole
adventures with one party, so damage, Ember, chips and Dread carry from scene to scene. Use it to check a balance
change before a playtest.

It models core rules **v0.50** and GM guide v0.20 (the default), and keeps **v0.49**, **v0.35**, **v0.32**, **v0.31**'s foe groups and **v0.30**
as variants to compare against. A test checks that the v0.30 path still plays exactly as it did
([test/fingerprint.ts](test/fingerprint.ts)).

Needs Node 23.6 or later (it runs the TypeScript directly) and has no dependencies. CI runs `npm test` on pull requests
that touch it, `data/bestiary.json` or `playtest/v0.32/` ([combat-sim.yml](../../.github/workflows/combat-sim.yml)).

```
cd tools/combat-sim
npm test
npm run sim
npm run sim -- --spends guard --whites spend --gambles all
npm run sim -- --party lark,odda,mako,nim --bets every --runs 5000 --out results/my-run.md
npm run sim -- --custom "gmStyle=dice,combos=false"
npm run sim -- --variants v0.32 --foes "pocketwarden.grit=120,pocketwarden.damage=2d8+3" --encounters boss
npm run sim -- --encounters boss --gambles all --awards 2 --crew early
npm run sim -- --variants v0.30 --heat none --custom "glancingAttacks=false,defenseBonus=1" --ruleset v0.30
npm run sim -- --help
```

## Files

| File | Contains |
|---|---|
| [heroes.v0.30.json](heroes.v0.30.json) | The nine heroes from [playtest/v0.32/heroes.md](../../playtest/v0.32/heroes.md). Change both together: [test/heroes.test.ts](test/heroes.test.ts) checks them |
| [encounters.json](encounters.json) | Fights by foe id, with each group's Wits: *The Pocketwarden*'s four fights ([GM guide §5](../../rules/gm-guide.md)) and a Standard raider fight. Adventures: *The Pocketwarden* talking the Grubbins round, and fighting them |
| [src/rules.ts](src/rules.ts) | Dice, rule variants, attack and dodge results, both GM styles, foe damage dice, the die ladder (core rules §2.1, §6.4, §6.5; GM guide §2.2) |
| [src/deck.ts](src/deck.ts) | The Ember deck and hand sizes (§6.1) |
| [src/chips.ts](src/chips.ts) | Chips: the bag, the cap, drawing, spending, gambling and all in (§6.7) |
| [src/sim.ts](src/sim.ts) | One fight, turn by turn, with the GM's Dread |
| [src/adventure.ts](src/adventure.ts) | A run of scenes (Tests, fights, short rests) with the same party |
| [src/cli.ts](src/cli.ts) | The report |
| [results/](results/) | Saved reports |

## Rule variants

| Variant | What it plays |
|---|---|
| `v0.50` | v0.49 with Tough Bosses that attack once a turn ([report](results/2026-12-29-sturdier-bosses.md)). One hero studies a Boss (`--study`) |
| `v0.50-dice` | The same with the Dice-rolling GM style |
| `v0.49` | v0.35 with the chips of VTTER-369: drawn blind, 2 a session, 2 for the GM for each hero, one chip a roll, gambled or spent by colour, kept only on a natural 20 ([report](results/2026-12-29-v0.49-chips.md)) |
| `v0.49-dice` | The same with the Dice-rolling GM style |
| `v0.35` | v0.32 with Dread as chips: the GM draws one for every two heroes, and one chip pays for one thing ([report](results/2026-12-22-v0.35-dread-chips.md)) |
| `v0.35-dice` | The same with the Dice-rolling GM style |
| `v0.32` | Core rules v0.32 and GM guide v0.9 (with `--gambles all`, v0.34), Storyteller style: the Ember deck, combos, sleeves, the Ace steal, chips, dice damage, every foe acting once a round with bonus attacks, the Pocketwarden's counters and *Inside Out* |
| `v0.32-dice` | The same with the Dice-rolling GM style. The odds are identical by design, and a test checks it |
| `v0.32-no-combos` | No face-card combos |
| `v0.32-no-inside-out` | The Pocketwarden without his phase 2 |
| `v0.31` | v0.32 with v0.31's foe groups: every foe in a group takes a turn on each of its cards ([report](results/2026-12-15-foe-groups-rule-c.md)) |
| `v0.31-one-foe-per-card` | A foe group's card is one foe's turn (a reading of v0.31 that was considered) |
| `v0.31-groups-draw-one` | A group of two or more foes draws 1 card, like a swarm (an option considered) |
| `v0.30` | Core rules v0.30: initiative, party Heat capped at 6, flat foe damage, Glancing hits |
| `no-glancing`, `no-glancing-def2`, `no-glancing-def2-grit80`, `def3` | v0.30 without Glancing hits, with foe Defense up, or Grit down |

`--custom` changes any field of `Rules` in [src/rules.ts](src/rules.ts), on top of `--ruleset` (v0.50 by default):
`blindChips`, `blueActions`, `oneChipARoll`, `whiteGambleDie`, `bigDraw`, `bagMix`, `sessionDraw`, `heroesPerDread`, `healTakesAction`,
`dreadChips`, `gmStyle`, `foeCardActs`, `groupsDrawOne`, `combos`, `sleeves`, `aceSteal`, `bossCounters`, `insideOut`,
`insideOutDamage`, `insideOutUpendDc`, `insideOutExtra`, `insideOutAt`, `insideOutBar`, `glancingAttacks`, `spellsSucceedAtCost`, `glancingDodges`,
`strongMargin`, `bossTough`, `bossOpenFor`, `bossPierce`, `bossAttacks`, `bossCards`, `cluesNeeded`, `cluesAtStart`, `studyDc`, `defenseBonus`, `resolveBonus`, `attackDcBonus`, `dodgeBonus`, `foeGritScale`.

`--foes` changes a bestiary foe for one run (Grit, Defense, Attack DC, Resolve, Will DC, damage as dice or a flat
number), so a rebalance can be tried before it goes into `/data`. Every variant fights today's foes. For the Pocketwarden as he was
before v0.50, add `--foes "pocketwarden.grit=105,pocketwarden.damage=2d8+2"`.

## What it models

**v0.32** (core rules §6):

- **The Ember deck** (§6.1): 52 cards and 2 Jokers, reshuffled when it runs out. Each hero draws 1 card plus 1 for a
  DC 12 Wits Test and 1 more for a Strong success (Wound Perils apply), 3 at most. One card is one turn (Action, Fast
  action, Move), highest card first, heroes and foes interleaved. Reactions and once-a-round talents (Opening,
  Bulwark) stay once a round. A Down hero draws 1 card and makes one death roll a round.
- **Foe hands:** one hand per group with the group's Wits, a swarm exactly 1 card, a Boss +1 card per two living heroes
  with no limit, and a blue Dread chip for an extra Boss turn at the end of the round. **Every foe acts once a round**: the
  group's members are split evenly across its cards, everyone still waiting acts on its last card, and each card after
  the first adds one bonus attack by the first member standing. A Boss takes a full turn on every card, and the
  Pocketwarden attacks twice on each (once since v0.50: `bossAttacks`).
- **Sleeves and interrupts:** a hero with 2+ cards sleeves a spare face card (giving up that turn) to hold it for a
  combo, and plays it the round after at its rank. "Interrupts" counts a sleeved card played just ahead of a foe's
  turn. Foes sleeve an Ace for **the Ace steal** (a hero's success against that group becomes a Success at a cost, once
  a scene). **Jokers:** a hero's gives a Plunder; a foe's puts a Peril on a random hero's next Test.
- **Combos** (§6.14): any two standing heroes holding the same J/Q/K/A or both Jokers, passing a card if one hero holds
  both. The partner attacks, then the finisher. Hearts add weapon dice to the finisher; Spades knock the target Prone,
  stop a Glancing hit (Queens up) and stun the group for one turn (Aces); Clubs give Plunders, a reroll (Queens up), a
  Stoke (Kings) and a natural 20 (Aces); Diamonds give +2 Dodge, healing (Kings) and the Wound shield (Aces); Aces
  explode every die; Jokers give both heroes an extra attack and exploding dice for the round.
- **Chips** (§6.7): personal stacks capped at 5 + level, 3 drawn from the bag at the start of a session (a single fight,
  or an adventure), Stoke takes a white or red chip, bets with *let it ride*, lost bets to Dread, all in, a blue chip
  spent to turn a miss into a hit. `--bets never | big | every` sets the heroes' policy. Beating the Boss pays out the
  pot.
- **Damage:** foe damage dice from the GM guide's table (or dice notation), exploding only on a white GM gamble; every
  critical doubles; a Strong success adds a weapon die. The GM gambles a chip on each Boss or Elite attack while it
  can keep a blue chip back for an extra Boss turn. `--gambles white | red | all` sets the colours it uses. The Spark die ladder is built and tested, but level 1 Sparks are Kindled, so
  it never steps in these fights.
- **Both GM styles** (§6.5), with matching odds, Glancing hits and foe Strong successes.
- **The Pocketwarden's counters:** the party's best athlete with Might +2 or better tries to upend him (DC 14) while a
  hero is pocketed, and the next hero shakes him. Without one, an ally pulls (Athletics DC 13). Climbing out uses
  Athletics (Might + rank) or Grace.
- **The Pocketwarden's *Inside Out*** (GM guide v0.9 §3, decided 2026-12-15). At half Grit he enters phase 2. Once a
  round he shows a big attack (3d8 + 2) at one hero, and it lands on his next turn, on top of his two attacks. Heroes
  hold their sleeved cards to interrupt it, and the Anchor steps in with Bulwark. Upending him takes DC 16. Options to
  try other versions: `insideOutDamage`, `insideOutExtra` (false: it replaces his attacks), `insideOutAt` (when phase 2
  starts), `insideOutBar` (a second bar of Grit instead), `insideOutUpendDc`.
- `--targeting focus` has foes attack the hero with the least Grit plus Wounds left.

**v0.49** changes, on top of v0.35 (§6.7, §6.8):

- **Every chip is drawn blind,** for the heroes and the GM. A Wound earns none. A session starts with 2 chips each, and the GM draws 2 for each hero.
- **Gambles:** a white adds a weapon die and explodes, a red is a critical. The chip comes back only on a natural 20 (a natural 1 against the GM's).
- **Spends** (`--spends`): whites add a weapon die (`--whites spend`) or heal a Wound, reds heal two, and blues either cancel a heavy hit and
  stand a Down hero up (`guard`) or buy an extra Action, one a turn (`attack`). One chip works on each attack.
- The report's *Heat against Dread* table says how many chips each side holds at the start of a round.

**Tough Bosses** (VTTER-371, [report](results/2026-12-29-sturdier-bosses.md)), when `bossTough` is below 1:

- **A Boss takes that share of damage** until a hero uses its counter. `bossPierce` says what gets past it before then, and `bossOpenFor` how long using the counter lasts.
- **`--study N`** has the N best heroes study it (§6.2) until the party holds 3 clues. A phase change gives one, and `cluesAtStart` is what they walked in with.
- **Using it:** the Pocketwarden is upended and shaken. The other Bosses (`--encounters queen,unraveler,sore-loser` with `--level`) take an Action and a Test.

**v0.35** adds, on top of v0.32 (§6.7, §6.8):

- **Dread is chips** from the heroes' bag: one for every two heroes to start, and `--awards N` more for the GM. A price takes
  the cheapest one chip that covers it, a gamble that very chip. Beating the Boss shares out every chip the GM holds.
- **The crew all in:** `--crew early` has every hero push in everything on the first attack on a Boss once each holds 3.

**v0.30** (kept as a variant): initiative (d20 + Wits, heroes win ties, a Boss acts every 10 lower), party Heat
capped at 6 that empties each scene (`--heat plunder` spends 1 for a Plunder on each attack), flat foe damage, the
old critical (the maximum on one die, then roll it again).

**Both:** attacks, Strong successes, Glancing hits, dodges with half and full damage, Plunder and Peril dice. Grit,
Wounds with their Peril on a random Attribute, going Down, death rolls (§6.6). Minion swarms: one attack per round, a
hit drops one Minion and a Strong success drops another, Deflate. **Dread** (`--dread spend`, the default): before v0.35 the pool
starts at the number of heroes and lasts the whole adventure; the GM gains it from hero Natural 1s, Successes at a cost
on a scene Test and (v0.31) lost bets, and spends it on the foes' Dread abilities and on a Boss's extra turn, keeping
`--reserve` (3, or from v0.35 a chip that covers it) back for an adventure's last fight. **Adventures:** scene Tests deal their damage, short rests
recover half your Grit and Ember, Tamsin Mends anyone Down after a fight, *Seal the Breach* after the leak, and the
Mistmimic re-forms on round 3 of the boss fight if the leak isn't sealed. Talents on the hero pages: Bulwark, Flurry,
Twin Fang, Riposte, Ember Shield, Shatter and Volley on swarms, Mend Wounds, Quarry, Opening, Sulfur, Rolling with It,
Second Wind, Steady Aim, Deadeye. Foe traits: Fog-bodied, Pack, Commander, two attacks for Elites and the
Pocketwarden.

## What it leaves out

Treat the results as a floor for how hard a fight is. The simulator plays a plain slugfest:

- **No movement or zones.** Everyone can reach everyone, so no turns go on moving, ranged heroes are never caught in
  melee, and Difficult terrain (including *Inside Out*'s) changes nothing.
- **A simple GM.** The GM uses each foe's Dread ability once a turn when it can pay, gambles on Boss and Elite attacks,
  and never buys reinforcements or adds a Peril to a Test. Dread abilities of foes not in these fights aren't modeled.
  Foe Ace steals and sleeves follow one fixed policy.
- **Simple heroes.** Heroes hit the foe with the least Grit (Corrin hits his Quarry), bet by a fixed policy, and
  spend chips by `--spends` alone. Nobody gambles a white on a Test, where it is two Plunders, or refills Ember with a blue. They don't pass cards except to make a combo. Shield Wall, Taunt, Mockery,
  Pinning Shot, Called Shot, Inspire, Spark Tricks, card-quality talents and Mythic chips aren't modeled. Spades riders
  are always Prone.
- **Heroes study only a tough Boss,** and only with `--study` (VTTER-371). Nobody uses the counter of any other foe.
- **Few Boss and scene mechanics:** nobody uses the heart, and there's no Oswin or redemption Test (nor *Inside Out*'s
  Plunder on it), Drift track, hail, or broken rules in the leak. No allies, no Clashes.
- **Level 1 heroes.** `--level N` grows them by core rules §9 without new talents, spells or armor, so it is an estimate.
- **Single fights start fresh,** at full Grit and Ember with a session's chip draw. Use an adventure to see damage and
  chips carry over.

Follow-up work to model these is in VTTER-205.
