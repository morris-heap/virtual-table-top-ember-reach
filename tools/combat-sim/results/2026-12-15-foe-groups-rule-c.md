# Foe groups: rule A against rule C (VTTER-202)

Rules v0.31 and GM guide v0.9 (the Pocketwarden at Grit 105 with *Inside Out*), Storyteller style, betting policy
`big`, the GM spends Dread, foes target at random. 1,500 fights per cell (seed 31); adventures 750 runs (seed 32).
Rerun with `npm run sim -- --variants v0.31,v0.32` (rule A, rule C). These runs came just before a fix to how the
Grubbins' *Scald Pot* picks its zone (a seeded shuffle instead of a random sort), so a rerun's Grubbin rows can
differ from these by a point or two; the conclusions don't change.

**Decided 2026-12-15:** rule C, with a Hard encounter at budget × 1.25 ([decision](../../../docs/decisions/2026-12-15-foe-groups-act-once.md)),
core rules v0.32.

- **Rule A** (core rules v0.31 §6.1): on each of a group's cards, every foe in the group takes a turn.
- **Rule C** (core rules v0.32 §6.1): a group still draws one hand. Every foe acts exactly once a round, split across the
  group's cards; with one card they all act on it. Each card after the first gives the group one bonus attack (a
  single attack by any member, at any target). Swarms and Bosses don't change. A lone foe that isn't a Boss counts as
  a group of one: one turn a round, plus a bonus attack for each extra card.

## Budget fights

Party Grit lost (a Wound counts as a full bar) · fights with a hero Down · heroes win · rounds. Targets: Easy about
15%, Standard 30%, Hard 50%. Threat is the GM guide §4 budget for 4 heroes (Easy 4, Standard 8, Hard 12).

| Budget | Fight | Threat | Party | Rule A | Rule C |
|---|---|---:|---|---|---|
| Easy | the vent: 3 Bloatmice swarms + 1 Grubbin | 4 | Tamsin's party | **12%** · Down 0% · win 100% · 1.8 rnd | **10%** · Down 0% · win 100% · 1.8 rnd |
| Easy | the vent: 3 Bloatmice swarms + 1 Grubbin | 4 | no Flamekeeper | **25%** · Down 1% · win 100% · 2.4 rnd | **20%** · Down 0% · win 100% · 2.3 rnd |
| Standard | raiders: 4 Drift + 1 Kite + Paper Admiral | 8 | Tamsin's party | **28%** · Down 1% · win 100% · 2.1 rnd | **23%** · Down 1% · win 100% · 2.1 rnd |
| Standard | raiders: 4 Drift + 1 Kite + Paper Admiral | 8 | no Flamekeeper | **42%** · Down 4% · win 100% · 2.0 rnd | **34%** · Down 2% · win 100% · 2.0 rnd |
| Standard | 8 Grubbins | 8 | Tamsin's party | **52%** · Down 8% · win 100% · 2.3 rnd | **35%** · Down 2% · win 100% · 2.3 rnd |
| Standard | 8 Grubbins | 8 | no Flamekeeper | **70%** · Down 15% · win 99% · 2.4 rnd | **50%** · Down 7% · win 100% · 2.3 rnd |
| Standard | mixed: 2 each of Grubbin, Skiphound, Sentry, Mistmimic | 8 | Tamsin's party | **54%** · Down 9% · win 100% · 3.1 rnd | **36%** · Down 3% · win 100% · 2.9 rnd |
| Standard | mixed: 2 each of Grubbin, Skiphound, Sentry, Mistmimic | 8 | no Flamekeeper | **80%** · Down 18% · win 98% · 2.9 rnd | **65%** · Down 12% · win 99% · 2.9 rnd |
| Hard | 6 Grubbins + 3 Skiphounds + Paper Admiral | 12 | Tamsin's party | **112%** · Down 28% · win 96% · 3.2 rnd | **73%** · Down 13% · win 99% · 3.1 rnd |
| Hard | 6 Grubbins + 3 Skiphounds + Paper Admiral | 12 | no Flamekeeper | **163%** · Down 45% · win 89% · 3.3 rnd | **121%** · Down 32% · win 97% · 3.2 rnd |
| Hard | raiders: 7 Drift + 2 Kite + Paper Admiral | 12 | Tamsin's party | **65%** · Down 13% · win 100% · 2.9 rnd | **44%** · Down 5% · win 100% · 2.9 rnd |
| Hard | raiders: 7 Drift + 2 Kite + Paper Admiral | 12 | no Flamekeeper | **105%** · Down 28% · win 97% · 2.9 rnd | **73%** · Down 14% · win 100% · 2.8 rnd |
| Hard | 12 Grubbins | 12 | Tamsin's party | **125%** · Down 33% · win 93% · 3.3 rnd | **68%** · Down 12% · win 100% · 3.2 rnd |
| Hard | 12 Grubbins | 12 | no Flamekeeper | **181%** · Down 53% · win 83% · 3.5 rnd | **110%** · Down 32% · win 98% · 3.5 rnd |
| Hard | mixed: 3 Grubbins, 3 Sentries, 3 Bloatmice swarms, Paper Admiral | 12 | Tamsin's party | **142%** · Down 38% · win 93% · 4.0 rnd | **91%** · Down 19% · win 99% · 3.9 rnd |
| Hard | mixed: 3 Grubbins, 3 Sentries, 3 Bloatmice swarms, Paper Admiral | 12 | no Flamekeeper | **268%** · Down 76% · win 61% · 4.5 rnd | **208%** · Down 61% · win 82% · 4.8 rnd |

## The Pocketwarden adventure

Runs finished · Grit left at the boss · heroes dead per run.

| Adventure | Party | Rule A | Rule C |
|---|---|---|---|
| The Pocketwarden (talk to the Grubbins) | Tamsin's party | **99%** · 99% Grit at boss · 0.00 dead · lost in boss 1% | **99%** · 99% Grit at boss · 0.01 dead · lost in boss 1% |
| The Pocketwarden (talk to the Grubbins) | no Flamekeeper | **96%** · 95% Grit at boss · 0.01 dead · lost in boss 4% | **96%** · 95% Grit at boss · 0.01 dead · lost in boss 4% |
| The Pocketwarden (fight the Grubbins) | Tamsin's party | **100%** · 98% Grit at boss · 0.00 dead | **99%** · 98% Grit at boss · 0.00 dead · lost in boss 1% |
| The Pocketwarden (fight the Grubbins) | no Flamekeeper | **93%** · 92% Grit at boss · 0.02 dead · lost in boss 7% | **93%** · 93% Grit at boss · 0.02 dead · lost in boss 7% |

## Foe attacks a round, by group size

Grubbins (Wits +1, one attack each), at the start of a round before any fall. Exact, from the hand odds: the group
averages 1.75 cards. Rule A: size × cards. Rule C: size + (cards − 1).

| Group size | Rule A | Rule C |
|---:|---:|---:|
| 2 | 3.50 | 2.75 |
| 4 | 7.00 | 4.75 |
| 10 | 17.50 | 10.75 |

## Rule C with a cheaper Hard budget

The same kinds of Hard fight rebuilt at **10 threat points** (budget × 1.25) instead of 12 (× 1.5), under rule C.

| Fight | Threat | Tamsin's party | No Flamekeeper |
|---|---:|---|---|
| 5 Grubbins + 2 Skiphounds + Paper Admiral | 10 | **51%** · Down 7% · win 100% | **79%** · Down 16% · win 100% |
| raiders: 5 Drift + 2 Kite + Paper Admiral | 10 | **32%** · Down 2% · win 100% | **51%** · Down 7% · win 100% |
| 10 Grubbins | 10 | **50%** · Down 6% · win 100% | **78%** · Down 17% · win 99% |
| mixed: 2 Grubbins, 2 Sentries, 3 Bloatmice swarms, Paper Admiral | 10 | **59%** · Down 8% · win 100% | **136%** · Down 40% · win 95% |

## What it shows

- **Rule C evens out big groups.** A group of 10 makes 10.75 attacks a round instead of 17.5, and a Standard fight
  costs about the same whether it's raiders, 8 Grubbins or a mix (23–36% with a Flamekeeper, against 28–54%).
- **Easy and Standard stay near target** with a Flamekeeper: Easy 10%, Standard 23–36%. Without one they run higher:
  Easy 20%, Standard 34–65%.
- **Hard is still too hard at 12 threat:** 44–91% with a Flamekeeper and 73–208% without, against 50%.
- **A Hard budget of × 1.25 (10 threat) brings it into range** for Tamsin's party (32–59%). Without a Flamekeeper it
  is 51–136%: a party with no healer simply has a harder time, under every rule.
- **The adventure doesn't move:** its fights are small (4 threat or less) and its boss is a Boss, which rule C leaves
  alone.
- The mixed fights are the outliers in every column: four foe types make four groups and four hands, so more cards in
  play.
