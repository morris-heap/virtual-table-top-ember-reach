### 2026-12-22 — Shared dice on the stage (VTTER-234)

**Decision:** Product rules for the companion app. No change to any game's rules.

1. **The result comes first.** A roll in a Game is decided once, where it is rolled, and kept with the fight. Each member's
   screen then plays dice that land on exactly those faces, over whatever is on the stage. How the dice tumble differs from
   screen to screen; what they show never does.
2. **The API rolls.** The ticket allowed the rolling player's device for now, but a fight has rolled in the API since VTTER-36
   ([ADR 0020](../adr/0020-fights-on-the-live-table.md)), so nothing is trusted to a page.
3. **Who sees dice.** Everyone sees a player's roll. A foe's roll, or one the rules have the GM make, goes to the GM alone. The
   GM can **show the table** those dice, which then land on every screen with their total. A target number or a margin is never
   sent, shown or not. *Amended 2026-12-24 ([roll results](2026-12-24-roll-results.md)):* the target is sent when the Game's setting
   was on as it was rolled.
4. **A die that is rolled again** lands first, then the next one is thrown.
5. **Dice that stand out**, such as Emberreach's Plunder (green) and Peril (red), are named and coloured by the GameSet:
   `look` on a roll step, and `labels.dice` in `combat.json`.
6. **At most 20 physical dice** in one throw, as in the tray. The rest show as numbers with the others.
7. **The animation can be turned off** on each device, in the Dice panel. The faces then show at once. A device set to reduce
   motion starts with it off, and so does one that can't draw in 3D.
8. **The dice tray is unchanged**: there the result is still read from the resting dice.

**Why:** A table feels like one when everybody watches the same dice fall. Reading a result off one device's physics can't
be shared, and a number decided first can come from the API with no change to what people see.

**Affects:** `app/src/StageDice.tsx`, `app/src/dice/`, `app/src/engine/sharedDice.ts`, `app/src/engine/gameset/` (the roll's log
entry and `rolls` in the fight view), `api/src/fight.ts` (`share`), `data/gamesets/emberreach/combat.json` and Emberreach
**0.35.5**, the rule format and the importer's checks. Still to come: checks the GM calls for (VTTER-228), which use the same
dice. Dice thrown from the tray at the table came with [free throws](2026-12-22-dice-thrown-by-hand.md) (VTTER-266).
