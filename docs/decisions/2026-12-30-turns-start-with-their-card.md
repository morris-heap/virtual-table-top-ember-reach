### 2026-12-30 — A turn starts with its card (VTTER-376)

**In short:** Playing a card starts the turn it gives. There is no Start button, unless someone has to pick who goes first.

**Decision:** Product rules for the companion app.

1. **The turn starts in the same step as the card is played,** for a player's character and for a foe. One undo takes back both.
2. **It starts by itself too when it comes up later on that card:** the last of a pair or a group once the others have gone, and each of
   several turns in a row.
3. **With several still to act on one card, someone picks who goes first,** because the rules leave that to the table: a pair, a character with an
   ally (*before or after them*), or a foe group. That choice keeps its buttons.
4. **A bonus action is still taken or passed by hand.**
5. **A card up a sleeve can interrupt a turn that has started,** as core rules §6.1 say. The app used to offer that only before the turn began.
6. **Dice a turn starts with,** such as a death roll, wait on the stage for a player who throws their own. For anyone else they are rolled at once. A
   turn that has started can't be called off.
7. **It is the GameSet's** (`byItself.turns` in `combat.json`). One that doesn't say it starts turns by hand.

**Why:** Cameron, playing as a player: "It still makes me push a button to start my turn. As soon as I play my initiative card it should start my turn."

**Affects:** `app/src/engine/gameset/fight.ts` (`runOn`), `app/src/engine/tableScreen.ts`, `app/src/useAim.ts`, `api/src/fight.ts` and `handler.ts`, the importer's checks,
`data/gamesets/emberreach/combat.json` (GameSet 0.35.51), [ADR 0020](../adr/0020-fights-on-the-live-table.md). It adds to
[combat runs itself](2026-12-28-combat-runs-itself.md) and [one bar for a turn](2026-12-29-one-turn-bar.md).
