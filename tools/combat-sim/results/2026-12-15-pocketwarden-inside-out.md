# The Pocketwarden on rules v0.31, and the proposed *Inside Out* phase (VTTER-202)

Rules v0.31, Storyteller style, betting policy `big`, the GM spends Dread. 2,000 Boss fights per row (seed 21); each
adventure column is 1,000 runs of *The Pocketwarden* (talking the Grubbins round, seed 22). Both sample parties:
*Tamsin's party* is Bram, Vesh, Tally and Tamsin (with a Flamekeeper); *no Flamekeeper* is Lark, Odda, Mako and Nim.
"Party Grit lost" counts each Wound as a full bar of Grit, so a row with Downs can pass 100%.

Every row but the first two uses Grit 105 and 2d8 + 2 damage (chosen 2026-12-15). Today's block is Grit 70 and 2d6 + 1.

This report is what the decision was made from ([2026-12-15 decision](../../../docs/decisions/2026-12-15-pocketwarden-inside-out.md)).
**Chosen:** Grit 105, 2d8 + 2, and *Inside Out* with a 3d8 + 2 big attack **on top** of his attacks, at half Grit.
The simulator's default (`v0.32`) plays that; the other rows are what it was chosen against. These runs predate the
v0.32 foe-group rule, which doesn't touch a Boss. As modeled:

- At half Grit (52 of 105) he enters phase 2, at once and without using a turn. No extra Grit.
- Once a round he shows a big attack face up at one hero, then takes his turn as normal. The big attack lands on his
  next turn: **instead of** his two attacks, or **on top of** them (the "on top" rows).
- Before it lands, a hero whose sleeved card outranks the card he plays interrupts with it (heroes hold their sleeved
  cards for this in phase 2). The Anchor always steps in with Bulwark if his Reaction is free.
- Upending him takes DC 16 instead of 14.
- Not modeled, because the simulator has no zones or Oswin yet: every zone Difficult (it replaces the Lighthouse), and
  the Plunder on Oswin's redemption Test.

"Foes target" is the GM's choice of target: `random`, or `focus` on the hero with the least Grit plus Wounds left.

| Foes target | Pocketwarden | Party | Party Grit lost | Heroes win | Fights with a Down | Rounds | Reach phase 2 | Big shown | Big lands | Big damage | Anchor takes it | Interrupts on it | Downs in phase 2 | Upends | Adventure done |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| random | today (70, 2d6+1) | Tamsin's party | 33% | 100% | 3% | 1.5 | 0% | 0.00 | 0.00 | – | 0.00 | 0.00 | 0% | 0.25 | 100% |
| random | today (70, 2d6+1) | no Flamekeeper | 40% | 100% | 5% | 1.4 | 0% | 0.00 | 0.00 | – | 0.00 | 0.00 | 0% | 0.29 | 99% |
| random | 105, 2d8+2 | Tamsin's party | 63% | 100% | 7% | 1.9 | 0% | 0.00 | 0.00 | – | 0.00 | 0.00 | 0% | 0.28 | 100% |
| random | 105, 2d8+2 | no Flamekeeper | 76% | 99% | 13% | 1.8 | 0% | 0.00 | 0.00 | – | 0.00 | 0.00 | 0% | 0.38 | 95% |
| random | 105, 2d8+2, Inside Out 4d8+4 | Tamsin's party | 60% | 100% | 8% | 1.9 | 99% | 0.91 | 0.20 | 20.6 | 0.10 | 0.43 | 51% | 0.29 | 100% |
| random | 105, 2d8+2, Inside Out 4d8+4 | no Flamekeeper | 70% | 99% | 11% | 1.7 | 98% | 0.87 | 0.19 | 20.2 | 0.00 | 0.38 | 55% | 0.36 | 98% |
| random | 105, 2d8+2, Inside Out 3d8+2 | Tamsin's party | 59% | 100% | 8% | 1.9 | 99% | 0.96 | 0.20 | 14.0 | 0.11 | 0.47 | 49% | 0.29 | 100% |
| random | 105, 2d8+2, Inside Out 3d8+2 | no Flamekeeper | 70% | 100% | 10% | 1.7 | 98% | 0.89 | 0.22 | 14.3 | 0.00 | 0.39 | 56% | 0.34 | 97% |
| random | 105, 2d8+2, Inside Out 3d8+2 on top | Tamsin's party | 69% | 100% | 11% | 1.9 | 98% | 0.93 | 0.20 | 15.2 | 0.12 | 0.45 | 67% | 0.33 | 99% |
| random | 105, 2d8+2, Inside Out 3d8+2 on top | no Flamekeeper | 80% | 99% | 15% | 1.7 | 97% | 0.92 | 0.22 | 14.4 | 0.00 | 0.42 | 72% | 0.39 | 96% |
| random | 105, 2d8+2, Inside Out 4d8+4 on top | Tamsin's party | 68% | 100% | 10% | 1.9 | 98% | 0.93 | 0.18 | 19.9 | 0.12 | 0.46 | 72% | 0.28 | 100% |
| random | 105, 2d8+2, Inside Out 4d8+4 on top | no Flamekeeper | 79% | 99% | 14% | 1.7 | 97% | 0.87 | 0.20 | 20.4 | 0.00 | 0.40 | 75% | 0.36 | 96% |
| focus | today (70, 2d6+1) | Tamsin's party | 46% | 100% | 30% | 1.6 | 0% | 0.00 | 0.00 | – | 0.00 | 0.00 | 0% | 0.27 | 100% |
| focus | today (70, 2d6+1) | no Flamekeeper | 50% | 100% | 31% | 1.5 | 0% | 0.00 | 0.00 | – | 0.00 | 0.00 | 0% | 0.31 | 97% |
| focus | 105, 2d8+2 | Tamsin's party | 77% | 99% | 52% | 2.1 | 0% | 0.00 | 0.00 | – | 0.00 | 0.00 | 0% | 0.32 | 99% |
| focus | 105, 2d8+2 | no Flamekeeper | 83% | 98% | 53% | 1.9 | 0% | 0.00 | 0.00 | – | 0.00 | 0.00 | 0% | 0.38 | 89% |
| focus | 105, 2d8+2, Inside Out 4d8+4 | Tamsin's party | 75% | 100% | 49% | 2.0 | 98% | 1.00 | 0.25 | 20.7 | 0.16 | 0.50 | 45% | 0.33 | 99% |
| focus | 105, 2d8+2, Inside Out 4d8+4 | no Flamekeeper | 78% | 98% | 49% | 1.8 | 97% | 0.98 | 0.25 | 20.5 | 0.00 | 0.40 | 47% | 0.36 | 90% |
| focus | 105, 2d8+2, Inside Out 3d8+2 | Tamsin's party | 72% | 100% | 48% | 2.1 | 98% | 1.00 | 0.26 | 14.9 | 0.18 | 0.50 | 43% | 0.35 | 99% |
| focus | 105, 2d8+2, Inside Out 3d8+2 | no Flamekeeper | 78% | 98% | 49% | 1.9 | 98% | 0.98 | 0.24 | 13.7 | 0.00 | 0.40 | 46% | 0.43 | 91% |
| focus | 105, 2d8+2, Inside Out 3d8+2 on top | Tamsin's party | 85% | 99% | 53% | 2.1 | 98% | 1.01 | 0.26 | 15.0 | 0.17 | 0.48 | 51% | 0.35 | 99% |
| focus | 105, 2d8+2, Inside Out 3d8+2 on top | no Flamekeeper | 87% | 98% | 54% | 1.8 | 97% | 0.97 | 0.24 | 14.3 | 0.00 | 0.40 | 54% | 0.39 | 86% |
| focus | 105, 2d8+2, Inside Out 4d8+4 on top | Tamsin's party | 84% | 99% | 54% | 2.1 | 98% | 1.00 | 0.24 | 20.6 | 0.17 | 0.45 | 51% | 0.36 | 99% |
| focus | 105, 2d8+2, Inside Out 4d8+4 on top | no Flamekeeper | 88% | 97% | 53% | 1.9 | 97% | 1.00 | 0.23 | 21.1 | 0.00 | 0.41 | 55% | 0.41 | 87% |

## What it shows

- **Grit 105 and 2d8 + 2 reach the target** (60–80% of party Grit) against a GM who picks targets at random: 63% and
  76%. A GM who focuses the weakest hero pushes it to 77–83% and puts a hero Down in half the fights.
- **Inside Out as an exchange makes him a little easier** (60% and 70%). The big attack replaces two ordinary attacks,
  it lands only about 0.2 times a fight, because phase 2 lasts about one round, and heroes dodge it or interrupt it
  (0.4–0.5 interrupts a fight).
- **Inside Out on top of his attacks** puts him at 68–80% with a random GM, and most Downs (67–75%) come in phase 2,
  which is where the drama belongs.
- **Heroes still win 97–100% in every row.** Grit and damage move how much the fight costs, not whether the heroes win.
  Betting moves it most: with no bets he lasted 2.1 rounds instead of 1.6 (at Grit 70; the current numbers are in
  [bets-never](2026-12-15-v0.32-bets-never.md)).
- The adventure is still finished 86–100% of the time, because its earlier fights are small: the leak is 2 threat
  points and the Grubbin camp is 4 (Easy by the GM guide's §4 budget; it was called Hard until 2026-12-15).

## A longer phase 2?

Chosen version: the big attack is 3d8 + 2, on top of his two attacks. Asked: does phase 2 last 2–3 rounds, so the
shown attack comes more than once, if it starts at 60% Grit, or if it is a second bar of 25 Grit with phase 1's Grit
lowered to stay in the 60–80% target? 1,500 fights per row, foes target at random, same seeds as above.

| Foes target | Pocketwarden | Party | Party Grit lost | Heroes win | Fights with a Down | Rounds | Reach phase 2 | Phase 2 rounds | Big shown | Big lands | Interrupts on it | Downs in phase 2 | Adventure done |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| random | 105, phase 2 at half (52) | Tamsin's party | 69% | 100% | 12% | 1.9 | 98% | 1.5 | 0.92 | 0.20 | 0.46 | 68% | 99% |
| random | 105, phase 2 at half (52) | no Flamekeeper | 82% | 99% | 15% | 1.7 | 97% | 1.5 | 0.91 | 0.22 | 0.42 | 70% | 96% |
| random | 105, phase 2 at 60% (63) | Tamsin's party | 72% | 100% | 11% | 1.9 | 99% | 1.6 | 1.11 | 0.26 | 0.59 | 85% | 99% |
| random | 105, phase 2 at 60% (63) | no Flamekeeper | 82% | 99% | 16% | 1.7 | 99% | 1.6 | 1.05 | 0.28 | 0.51 | 80% | 96% |
| random | 55 + a 25-Grit second bar | Tamsin's party | 63% | 100% | 9% | 1.8 | 100% | 1.4 | 0.80 | 0.14 | 0.36 | 64% | 100% |
| random | 55 + a 25-Grit second bar | no Flamekeeper | 72% | 99% | 12% | 1.6 | 100% | 1.4 | 0.77 | 0.17 | 0.31 | 63% | 96% |
| random | 65 + a 25-Grit second bar | Tamsin's party | 67% | 100% | 10% | 1.9 | 100% | 1.4 | 0.82 | 0.16 | 0.36 | 65% | 99% |
| random | 65 + a 25-Grit second bar | no Flamekeeper | 80% | 99% | 16% | 1.8 | 100% | 1.4 | 0.78 | 0.16 | 0.31 | 57% | 95% |
| random | 75 + a 25-Grit second bar | Tamsin's party | 73% | 99% | 11% | 2.0 | 100% | 1.4 | 0.84 | 0.16 | 0.34 | 56% | 99% |
| random | 75 + a 25-Grit second bar | no Flamekeeper | 86% | 98% | 16% | 1.9 | 99% | 1.4 | 0.75 | 0.15 | 0.29 | 48% | 96% |
| random | 80 + a 25-Grit second bar | Tamsin's party | 71% | 99% | 10% | 2.1 | 100% | 1.4 | 0.78 | 0.14 | 0.34 | 52% | 99% |
| random | 80 + a 25-Grit second bar | no Flamekeeper | 87% | 99% | 18% | 1.9 | 99% | 1.4 | 0.78 | 0.16 | 0.30 | 60% | 95% |

**Neither lengthens phase 2:** it lasts 1.4–1.6 rounds in every row. The whole fight is about 2 rounds, because
a level 1 party on v0.31 deals about 50 damage a round (1.8 cards each, a Strong success die, doubled criticals and red
bets). A 25-Grit bar is gone in under a round. Starting at 60% shows the big attack a little more often (1.05–1.11 a
fight against 0.91) but not twice. A 2–3 round phase 2 needs a longer fight overall: more Grit with less damage per
round, or less hero damage. That is left as an open question; the chosen version ships as above (phase 2 at half).
