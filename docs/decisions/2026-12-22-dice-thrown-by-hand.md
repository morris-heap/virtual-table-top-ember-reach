### 2026-12-22 — Free throws, and dice thrown by hand (VTTER-266, VTTER-301)

**Decision:** Product rules for the companion app. No change to any game's rules. They build on
[shared dice](2026-12-22-shared-dice.md).

1. **Any member may throw dice freely** at any time, in a fight or out of one. A free throw applies no rule and changes no
   value. It lands on every member's stage and is written in the table log as a free roll, with its dice and their total.
2. **Which dice there are is the GameSet's**, in its `table` section. A GameSet with none has no tray.
3. **The GM's free throw is the GM's alone** until they show the table, like the GM's other dice. It is in the GM's own log at once,
   marked as only theirs, and in everyone's when shown (amended 2026-12-22, VTTER-303). A solo
   Game has nobody to keep it from.
4. **Dice can be thrown by hand:** grab them on the stage with a mouse or a finger and fling them. They leave the hand the way it
   was moving, as hard as it was moving.
5. **A fling changes how dice tumble, never what they show.** The API rolls at the moment they leave the hand, and they land on
   that. Nobody can know a result before the throw, or throw again for a better one.
6. **By hand in a fight** is each person's choice, kept on their device and off to begin with. With it on, a roll of theirs
   waits for them to throw. Dice that belong together go together, and damage waits until the hit is known. Once any of them has been
   thrown, what they were for can't be cancelled.
7. **Nobody holds up the table:** the GM can roll for someone who is away. A Roll button beside the dice does the same as a fling, for
   anyone who can't or won't fling, and where dice can't be drawn in 3D.

**Amended 2026-12-25 (VTTER-345):** free dice live in a tray on the stage, not on the Dice tab ([your dice on the stage](2026-12-25-dice-on-the-stage.md)).

**Why:** Cameron asked for both: dice that live at the table, and picking them up and throwing them in whatever direction, as
in the Dice tray. The tray reads its result from the resting dice, which only one device can see and could cheat, so at a shared
table the feel is the tray's and the result is the API's.

**Affects:** `app/src/TableDice.tsx`, `app/src/StageDice.tsx`, `app/src/dice/`, `app/src/engine/gameset/` (`byHand`, `throw`),
`api/src/free-throws.ts`, `api/src/handler.ts`, `data/gamesets/<id>/table.json`, the importer's checks, Emberreach **0.35.6** and
Fissionbreak **0.1.3**. [ADR 0023](../adr/0023-dice-thrown-at-the-table.md) has how it works. Checks the GM calls for (VTTER-228)
should use the same throw.
