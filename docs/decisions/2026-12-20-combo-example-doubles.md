### 2026-12-20 — The §6.14 combo example doubles its critical (VTTER-218)

**In short:** Rules stay **v0.33**. Critical doubling applies to combos: §6.14's Aces Hearts + Clubs finisher hit (d8 + 2) averages about 66, not 35, over half of the Pocketwarden's Grit.

**Decision:** The rules stay **v0.33**; no mechanic changes.

1. **Critical damage doubling applies to combos.** An Aces Clubs card counts the finisher's roll as a natural 20, so §6.4
   doubles that hit.
2. **The worked example in §6.14 is corrected.** At level 1 with a d8 + 2 weapon, an Aces Hearts and Clubs finisher's hit
   averages about **66**, not 35: 6d8 (1 weapon die, 4 from Hearts, 1 for the Strong success), each exploding and so
   averaging 4.5 × 8 / 7 ≈ 5.14, is 30.9, plus 2 is 32.9, doubled is 65.7. That is over half of the Pocketwarden's 105
   Grit. The partner's hit comes on top.

**Why:** The old figure left out the doubling that §6.4 and the combat simulator already apply. Whether an Aces combo is
too strong is a playtest question (VTTER-13).

**Affects:** rules/core-rules.md (§6.14), tools/combat-sim/test/combos.test.ts.
