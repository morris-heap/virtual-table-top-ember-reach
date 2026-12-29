# Sturdier Bosses (VTTER-371)

Half damage until a Boss's counter is used, against more Grit alone, on core rules v0.49's chips. 2,500 fights a row (1,500
where it says so), seed 1, Storyteller style, the GM gambling every colour, foes picking targets at random.

**The parties,** at level 1: *with* is Bram, Vesh, Tally and Tamsin the Flamekeeper. *Without* is Lark, Odda, Mako and Nim, who have no healer.
Every pair of numbers below is with / without. "Party Grit lost" counts each Wound as a full bar, so it can pass 100%.

```
npm run sim -- --encounters boss --adventures none --gambles all --whites spend --spends guard --runs 2500 --variants v0.50
```

Add `--party lark,odda,mako,nim` for the party without a Flamekeeper, `--spends attack` for players who never block, and
`--custom "cluesAtStart=1"` (or `3`) for clues earned before the fight. One hero, the best at it, studies until the counter is known. Then the best athlete
upends him and the next hero shakes him.

## The versions compared

His normal attack is 3d8 and his big attack 4d8, except where the row says otherwise.

| Version | Rounds | Party Grit lost | Fights with a Down | Win |
|---|---:|---:|---:|---:|
| Before: Grit 105, two attacks of 2d8 + 2 | 1.9 / 1.7 | 50% / 56% | 4% / 8% | 100% |
| Grit alone: 400, one attack | 5.3 / 4.7 | 63% / 85% | 4% / 12% | 100% / 99% |
| **Half damage until countered, all ins get past it: Grit 220, one attack** | **5.1 / 4.7** | **58% / 83%** | **4% / 12%** | **100%** |
| Half damage, and criticals get past it too: Grit 280, one attack | 5.0 / 4.7 | 58% / 85% | 3% / 12% | 100% |
| That, with two attacks of 2d4 + 1 | 4.7 / 4.5 | 68% / 97% | 5% / 18% | 100% / 98% |
| That, and he is open only to the end of his next turn | 5.8 / 5.3 | 64% / 96% | 5% / 16% | 100% / 98% |

- **Half damage does the work of almost twice the Grit.** 220 lasts about as long as 400 without it.
- **One attack a turn lets each hit stay big.** Two small ones cost the party more, because each of them can land.
- **A second Boss turn is not much time.** He takes 3 or 4 turns a round, so "to the end of his next turn" is about two hero Actions.

## Does studying him pay off?

Rounds, 1,500 fights a row, with no clues to start.

| What gets past the half damage | Nobody studies | One hero studies | Two heroes study |
|---|---:|---:|---:|
| Nothing (Grit 210) | 5.6 / 4.8 | 5.2 / 4.7 | 4.8 / 4.4 |
| **All in and the crew all in** (Grit 230) | 5.6 / 5.0 | 5.2 / 4.9 | 5.0 / 4.5 |
| Those and every critical (Grit 280) | 5.0 / 4.4 | 5.0 / 4.7 | 5.0 / 4.5 |

A red gamble makes a hit a critical, so if criticals get past it the party can pay its way round the counter, and studying is wasted Actions.

## Clues before the fight, and players who don't block

Grit 220, the chosen version.

| Clues to start | Blues kept to cancel hits: rounds | Party Grit lost | Blues spent on Actions: rounds | Party Grit lost | Win |
|---|---:|---:|---:|---:|---:|
| 0 | 5.1 / 4.7 | 58% / 83% | 5.2 / 4.8 | 116% / 140% | 97% or more |
| 1 | 4.7 / 4.4 | 54% / 78% | 4.9 / 4.3 | 112% / 130% | 99% or more |
| 3 (the Grubbins' guides) | 3.9 / 3.5 | 51% / 62% | 3.9 / 3.4 | 97% / 109% | 99% or more |
| Never found | 5.3 / 4.8 | 61% / 85% | – | – | 99% or more |

Phase 2 lasts 2.6 / 2.4 rounds, against 1.5 before.

## Party size

55 Grit for each hero against a fixed 220, 1,500 fights a row.

| Party | 55 for each hero | Fixed at 220 |
|---|---:|---:|
| 3 (with a Flamekeeper) | 5.1 rounds, 78% | 6.1 rounds, 88% |
| 5 (with) | 4.9 rounds, 50% | 4.1 rounds, 44% |
| 5 (without) | 4.2 rounds, 67% | 3.6 rounds, 59% |

## Higher levels

`--level N` grows the same heroes by core rules §9: Grit, Attribute, weapon rank, Proficiency and Spark die, with no new talents, spells or armor. The Bosses'
own phases and Dread abilities aren't played. So these are **estimates**, 800 fights a row, blues kept to cancel hits.

| Boss, at 320 Grit (80 a hero), one attack a turn | Level | Rounds | Party Grit lost |
|---|---:|---:|---:|
| Queen of the Upside Lake, 3d8 + 2 | 3 | 5.3 / 5.1 | 58% / 76% |
| Queen of the Upside Lake, 3d8 + 2 | 5 | 4.7 / 4.5 | 49% / 63% |
| The Unraveler, 3d8 + 3 | 9 | 5.1 / 4.8 | 74% / 88% |
| The Sore Loser, 3d8 + 4 (without *Rematch*) | 9 | 5.2 / 4.7 | 76% / 84% |

## What it leaves out

Movement, *Inside Out*'s Difficult terrain, the heart's 10 radiant damage, Oswin's redemption Test, allies and Clashes. A table that uses the heart or
redeems Hollis ends the fight sooner.
