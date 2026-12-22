### 2026-12-14 — Two GM styles with identical odds (VTTER-204)

**In short:** Storyteller (heroes dodge, the GM rolls nothing) or Dice-rolling (d20 + Attack DC − 10 vs 12 + Dodge, a Glancing hit by 0–2), per Game, identical odds. A foe crits 5% either way: its natural 20, or the hero's natural 1 on a dodge.

**Decision:** Core rules **v0.31**, GM guide **v0.8**. This amends v0.1 #4 (players roll all dice,
[entry](2026-11-19-v0-1-foundation.md)): the Storyteller style keeps it, and the Dice-rolling style is an option.
It also amends v0.2 #7 ([entry](2026-11-21-v0-2-open-questions.md)): in the Dice-rolling style only, a hero has a
**Defense** of 12 + Dodge (12 + Will against mental attacks).

1. **The GM picks a style for each Game.**
   - **Storyteller** (the rules so far): heroes roll to dodge against a foe's Attack DC, and the GM rolls nothing.
   - **Dice-rolling GM:** the GM rolls **d20 + (Attack DC − 10)** against the hero's **Defense, 12 + Dodge**.
2. **Stat blocks keep only the Attack DC.** The GM's attack bonus is worked out from it.
3. **Glancing hits match.** In Dice-rolling style, a foe that meets the hero's Defense or beats it by 1–2 lands a Glancing
   hit (half damage). It must beat it by 3 or more for full damage. Will attacks work the same way: d20 + (Will DC − 10)
   against 12 + Will.
4. **A foe crits 5% of the time in either style.** In Dice-rolling style it is the foe's natural 20. In Storyteller style
   it is the hero's natural 1 on the dodge. Either way the critical doubles the damage.
5. **A foe's Strong success mirrors too.** In Dice-rolling style it is the GM beating the hero's Defense by 5 or more.
   In Storyteller style it is the hero missing the dodge by 6 or more. That is the same mirroring as the Glancing hit,
   so anything keyed to a foe's Strong success (such as *let it ride* on a Dread gamble) works in both styles.
6. **Every rule is worded to work in both styles**: "turn a foe's hit into a miss", not "turn a failed dodge into a
   success".

**Why:** Some GMs want to roll dice. Mirroring the roll keeps the numbers the same, so a Game can change style without a
rebalance. Read the GM's d20 as 21 minus the hero's d20:

- The hero dodges in Storyteller style when d20 + Dodge ≥ DC, a chance of (21 − DC + Dodge) / 20.
- The foe hits in Dice-rolling style when d20 + DC − 10 ≥ 12 + Dodge, a chance of (DC − Dodge − 1) / 20.
- The two add up to exactly 1.
- A hero who misses the DC by 1–3 is the GM beating Defense by 0–2, so a Success at a cost on a dodge is a Glancing hit.
- A hero who misses the DC by 6 or more is the GM beating Defense by 5 or more: the foe's Strong success.

**Affects:** rules/core-rules.md (§2.5, §6.5), rules/gm-guide.md (§1, §2), README.md and CLAUDE.md pillars,
docs/decisions.md. Still to follow: VTTER-157 (foe turns in a Game), VTTER-135 (server dice), the simulator (VTTER-202).
