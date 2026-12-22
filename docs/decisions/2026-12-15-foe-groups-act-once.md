### 2026-12-15 — Every foe acts once a round, and a cheaper Hard budget (VTTER-202)

**In short:** Core rules **v0.32**, GM guide v0.9. A group of identical foes still draws one hand (all identical foes are one group), but every foe acts exactly once a round, split across the group's cards; each card after the first adds one bonus attack by any member. Swarms and Bosses unchanged; a lone foe is a group of one. A Hard encounter costs budget × 1.25 (was × 1.5).

**Decision:** Core rules **v0.32**, GM guide **v0.9**. This amends the foe half of
[the Ember deck](2026-12-14-ember-deck-turns.md) (#6).

1. **Foe groups** (core rules §6.1):
   - A group of identical foes still draws **one hand**, with the group's Wits Test (DC 12: 1 card, +1 on a success,
     +1 more on a Strong success, 3 at most).
   - All identical foes in an encounter are **one group**. The GM can't split them to draw more hands.
   - **Every foe in the group acts exactly once a round**, however many cards the group holds. No foe ever loses its
     turn.
   - The GM splits the members across the group's cards. With one card, they all act on it.
   - **Each card after the first** gives the group **one bonus attack**: a single attack, not a full turn, by any
     member against any target, the GM's choice.
   - Each foe picks its own target and moves on its own.
   - **Minion swarms don't change:** 1 card and one attack a round. **Bosses don't change:** the Boss hand rule stays.
   - A lone foe that isn't a Boss is a group of one: one turn a round, plus a bonus attack for each extra card.
2. **A Hard encounter** costs **budget × 1.25** (GM guide §4; was × 1.5).

**Why:** Read as written, every foe in a group took a whole turn on each of the group's cards, so a big group's
attacks multiplied: 10 Grubbins made 17.5 attacks a round. Fights built to the §4 budget cost wildly different amounts
depending on which foes were in them. The combat simulator
([report](../../tools/combat-sim/results/2026-12-15-foe-groups-rule-c.md)), level 1, 1,500 fights per cell, party Grit
lost (a Wound counts as a full bar), with a Flamekeeper / without one:

| Budget | Target | Every foe acts on every card | This rule |
|---|---:|---:|---:|
| Easy (4 threat) | ~15% | 12% / 25% | 10% / 20% |
| Standard (8) | ~30% | 28–54% / 42–80% | 23–36% / 34–65% |
| Hard (12, × 1.5) | ~50% | 65–142% / 105–268% | 44–91% / 73–208% |
| **Hard (10, × 1.25)** | ~50% | – | **32–59% / 51–136%** |

- Grubbins (Wits +1, 1.75 cards): a group of 2 makes 2.75 attacks a round (was 3.5), 4 make 4.75 (was 7), 10 make
  10.75 (was 17.5). The extra cards still matter, but they add one attack each, not a whole group's turn.
- A Standard fight now costs about the same whether it's raiders, 8 Grubbins or a mix of four foe types.
- A party with no healer still runs well above target. That's the party, not the foes, and it holds under every rule
  tried.
- *The Pocketwarden* adventure doesn't move (93–100% finished): its fights are 4 threat or less, and its Boss keeps the
  Boss hand.

**Affects:** rules/core-rules.md (v0.32: §6.1, Open questions), rules/gm-guide.md (v0.9: §2.1, §4), README.md,
docs/decisions.md, tools/combat-sim/ (rule C is the default; rule A stays a variant). Still to follow: data/ and the app
(they follow v0.9), VTTER-157 (foe turns in a Game), VTTER-36 (the combat tracker).
