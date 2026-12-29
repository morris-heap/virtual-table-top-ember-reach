### 2026-12-29 — Chips drawn blind and used by colour, and Heat against Dread (VTTER-369)

**In short:** Core rules **v0.49**, GM guide **v0.19**. Every chip is drawn from the bag without looking. You **gamble** a chip or **spend** it, and its colour says
what you get. **Heat** is how many chips the players hold together, set beside the GM's **Dread**.

**Decision:** Cameron approved the ticket's table and all 15 answers on 2026-12-28.

*The words*

1. A **chip** is what you draw, hold, gamble and spend. **Heat** is the number of chips all the players hold, whatever their colours. **Dread** is the GM's chips. *Stoke* and *Flare* are gone, and no chip is worth points of Heat.

*Drawing*

2. Every earned chip is drawn blind, the GM's too. The bag stays 25 white, 15 red and 8 blue, and the cap 5 + level.
3. Each player draws **2** at the start of a session. The GM draws **2 for each hero**, once an adventure.
4. You draw 1 for a Strong success, a Triumph, your Oath, an award, and in a Clash; 2 on a Clubs combo of Aces. **Never for a Wound.** The GM draws 1 for a Fumble, for a Success at a cost when they pick it, and for a *Scar*.

*Using them*

5. The crew puts **one chip on each roll**, gambled or spent. All in and the crew all in are the exceptions.
6. **Spend,** for no Action. A higher colour can pay for a lower one, with no change, and lower ones never add up.

| Chip | Buys one of |
|---|---|
| White | Heal 1 Wound · a Plunder before a Test · one more weapon die on a hit · a foe's remaining Grit · a steady Wayflame lantern |
| Red | Heal 2 Wounds · an extra Move · a Success at a cost or a Glancing hit made clean · 1d8 + level Grit |
| Blue | A miss of yours becomes a hit, or a foe's hit on you or a friend a miss · a Down friend stands with half their Grit and 1 Wound healed · an extra Action, once a turn · all your Ember back |

7. **Gamble** a white or a red, before the roll. A blue is only spent.

| Chip | On an attack | On any other Test |
|---|---|---|
| White | A hit adds a weapon die, and the damage dice explode | Two Plunders |
| Red | A hit is a critical, and a critical deals triple | A Success goes up one degree, and so does a Strong success |

8. A won gamble puts the chip back in the bag, and a **natural 20** gives it back to you. A Success at a cost wins. A lost one becomes Dread.
9. The GM's gamble works the same way. They keep the chip only on a natural 20 (a natural 1 on the hero's dodge). If the attack misses, or a blue cancels it, the target wins the chip.
10. A blue cancels any hit, a critical included, even one the GM made with a blue of their own. That settles the attack.
11. Ignited Feats cost **3 chips** of any colour. In a Clash the villain spends a white for the Peril or +1d6, a red for the Move and a blue for the Action.
12. *Unbreakable* is now **Made whole**: a Mythic chip heals every Wound, fills your Grit and stands you up.
13. No chip reveals a weakness (decided with [VTTER-370](2026-12-28-earning-a-counter.md)).

**In the app:** Heat and Dread are side by side, for everyone at the table. Nobody asks for a colour: the API draws it. A blue for a teammate is set aside before their dodge
(*Guard a teammate*), and costs nothing if it isn't needed. So is a white for a weapon die. A Game in progress keeps its chips. A price by colour, a random gain and
the shared total are the GameSet's (`tokens.json`), and one that gives named colours or prices by worth still works.

**Why:** Buying things by worth made every chip a coin of 1, 2 or 3, and the players' Heat dwarfed the GM's Dread, so nobody had a reason to fear a lost bet. 4,000
fights with the Pocketwarden a row, four level 1 heroes ([report](../../tools/combat-sim/results/2026-12-29-v0.49-chips.md)). The first number is a party
that keeps its blues to cancel hits, the second one that spends them on Actions:

| Rules | Rounds | Party Grit lost | Wounds | Heat and Dread as a round starts | Rounds within 2 chips |
|---|---|---|---|---|---|
| Before | 1.5 / 1.4 | 49% / 45% | 1.0 / 0.9 | 12.0 and 1.6 | 1% |
| **Now** | 1.9 / 1.8 | 50% / 89% | 1.0 / 2.5 | 8.6 and 4.5 | 54% / 58% |

**Worked example:** Bram swings at Defense 14 with +5 and d8 + 3. With no chip he deals 7.2 on average, with a white spent on a die 10.5, with a white gambled 11.7
and with a red gambled 15.0. A gamble gives the GM the chip 1 time in 4.

**Not modelled:** two Plunders for a white on a Test that isn't an attack, and blues spent on Ember.

**Replaces:** the worth of a chip, bets, Flares and *let it ride* in [Chips are Heat](2026-12-14-chips-are-heat.md); the chip for a Wound
(VTTER-185); one Dread chip for every two characters ([VTTER-230](2026-12-22-dread-counts-characters.md)), though it still counts characters;
the GM keeping a gambled chip on any critical ([VTTER-280](2026-12-22-gm-gambles-by-colour.md)).

**Affects:** `rules/core-rules.md` §1, §2, §5, §6 and §10, `rules/quickstart.md`, `rules/gm-guide.md`, `sheets/character-sheet.md`, `playtest/v0.32/`, `README.md`,
`data/gamesets/emberreach/` (version 0.35.48), `tools/importer/`, `tools/combat-sim/`, `api/src/tokens.ts`, the live table and the Test roller in `app/`,
[ADR 0017](../adr/0017-live-shared-table.md).
