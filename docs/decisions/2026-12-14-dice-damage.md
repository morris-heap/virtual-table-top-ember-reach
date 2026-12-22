### 2026-12-14 — Damage dice, criticals and the Spark die ladder (VTTER-204)

**In short:** Damage dice explode only on a gamble. Every critical doubles damage. A Strong success adds +1 weapon die. A Spark steps the weapon die up 1 at Burning, 2 at Ignited (d4 … d12, 2d6, 2d8). Foe damage is dice by average (8 → 2d6 + 1).

**Decision:** Core rules **v0.31**, GM guide **v0.8**.

1. **The d20 stays** for Tests and attacks, against fixed targets. Heroes roll to hit a foe's Defense, and roll to dodge
   its Attack DC. There are no contested rolls. Die types and explosions are for damage only.
2. **Exploding damage.** Damage dice explode only when a chip is gambled on the attack (or a combo, Mythic chip or all in
   says so). When an exploding die rolls its highest face, roll it again and add it.
3. **Every critical doubles damage.** A natural 20 is a critical, for heroes and foes, in either GM style. This replaces
   "maximum on the weapon die, then roll it again". A natural 20 is also a Strong success, so add its +1 weapon die
   first, then double everything. *Executioner* (a critical on 19–20) still works.
4. **A Strong success** on an attack adds **+1 weapon die**, on top of the chip it earns.
5. **The Spark die ladder.** When your Spark is part of the attack, your weapon die steps up the ladder:
   d4, d6, d8, d10, d12, 2d6, 2d8.
   - Kindled: no step. Burning: 1 step. Ignited: 2 steps.
   - A versatile d8 is d8 at Kindled, d10 at Burning and d12 at Ignited. A musket's d12 steps to 2d6, then 2d8.
6. **Foe damage is dice**, converted by average, and flat bonuses stay flat. The GM guide's foes:

   | Average | Dice | Foes |
   |---|---|---|
   | 3 | 1d4 + 1 | Bloatmice |
   | 4 | 1d4 + 2 | Gale Ray's extra sting |
   | 5 | 2d4 | Grubbin, Skiphound, Mistmimic |
   | 6 | 2d4 + 1 | Unwoken Sentry |
   | 7 | 2d6 | Paper Admiral (×2) |
   | 8 | 2d6 + 1 | The Pocketwarden, the Gale Ray's sting |
   | 12 | 2d8 + 3 | Gale Ray's *Falling Sail* |

**Why:** Dice that explode when someone goes big (design pillar), and one simple rule for criticals. The math at level 1,
with a d8 + 2 weapon:

- A normal hit averages 6.5.
- The old critical averaged 8 + 4.5 + 2 = 14.5. The new one adds the Strong success die first: 2 × (6.5 + 4.5) =
  **22**.
- A Strong success adds about 1.4 damage per swing, averaged over all swings.
- Every converted foe average is within 0.5 of the old flat number.

**Affects:** rules/core-rules.md (§6.4, §6.5, §7.1), rules/gm-guide.md (§2, §2.2, §3), sheets/character-sheet.md.
Still to follow: data/bestiary.json, data/adventures/pocketwarden.json, tools/combat-sim (VTTER-202), VTTER-186,
VTTER-178, VTTER-89.
