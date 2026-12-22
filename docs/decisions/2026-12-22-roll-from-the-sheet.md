### 2026-12-22 — Rolling an attack from the sheet (VTTER-89)

**Decision** (the first two are the user's, 2026-12-21)

1. **On the sheet page, a roll is practice.** Each weapon attack has a Roll button. It rolls against a target number the
   player types, with Plunder, Peril and a chip bet to add. It changes nothing: no Grit, no Ember, no chips, no saved log.
   Dice that count are rolled in a Game's fight, by the API.
2. **The sheet's numbers win.** When the To hit or damage written on the sheet differs from what the rules give, the sheet's
   is rolled, and the player sees a warning with both. A line the app can't read is rolled as the rules give, with a
   warning. Nothing is blocked.
3. **A character fights with every weapon attack on its sheet.** Each becomes a weapon of its own when the fight starts, the
   first one in hand. The player changes weapon with a tap. The core rules give
   that no cost, so the app takes none. A sheet edited later counts from the next fight.
4. **The whole table sees how an attack came out:** its degree and its damage. Never the target number, the margin or the
   foe's Grit, which stay the GM's.
5. **The GM can put a foe's Grit right**, from 0 to its maximum, even after the fight ended because of it. The foe comes back
   and the fight goes on.
6. **Fixed to match core rules §6.4:** on a Glancing hit, on-hit effects (poison, Opening, Searing Faith) add no damage.
   The app added them before.

Which columns are read, which weapon each line starts from and what a practice roll offers are data, in `combat.json`
(`characters.attacks`, `correct`, `practice`), so another GameSet brings its own. Sparks from the sheet wait for VTTER-186.

**Why:** Players had to work out each attack by hand and copy it into the fight, and a fight knew only one weapon per
character. The sheet is the player's own, so the app follows it and says where the rules differ, as the rest of the
sheet does ("warns and never blocks").

**Affects:** [ADR 0020](../adr/0020-fights-on-the-live-table.md), `data/gamesets/emberreach/combat.json` and `screen.json`,
Emberreach **0.35.1**, `app/src/engine/gameset/attacks.ts` and `practice.ts`, the sheet page and the fight tracker. No rule
changes: the core rules stay at v0.35.
