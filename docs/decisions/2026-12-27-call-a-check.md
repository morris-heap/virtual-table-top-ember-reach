### 2026-12-27 — A check called with one button, and dice that roll for you (VTTER-347)

**Decision:** Product rules for the companion app.

1. **The GM's button:** *Call a check* is on the GM's stage, whichever panel is open, in a fight and out of one. It opens a short form over the
   stage: what to roll, the DC, and who rolls, with everyone picked. The rest is under *More*. The Checks part of the GM panel has the same form.
2. **Asking again takes two presses.** The form starts from the last check called since that browser tab was opened, but never as a secret one.
3. **Who has rolled** shows in the same place after a call, and on the portraits, for the GM alone. A player still never learns that anyone else was asked.
4. **Each player chooses, on the Dice tab,** what happens when they are asked to roll: *Roll for me*, *Ask me first* (how it starts) or *I throw
   my own*. It is for checks. Rolls in a fight stay as they were.
5. **Roll for me** is kept with the player's place in the Game, so it holds on all their devices. The API rolls with the GM's call, in the same
   change, so a roll is made once. It bets and spends nothing and waits for no help, and the setting says so.
6. **It asks instead** when the skill is the player's to pick, or when the player doesn't have the Game open. The GM can roll for them.
7. **Nobody is told** how someone else rolls, the GM included. An automatic roll tells the table what a roll made by hand would, and no more.
8. **The sheet's own rolls,** such as Emberreach's Dodge and Will, can be called for by name if the GameSet lists them (`rolls` in the `table` part of its
   `roller.json`). Each uses the sheet's number, takes no skill, and is weighed on by its Attribute's Wounds.
9. **A GameSet with no checks** at the table has neither the button nor the choice.

**Why:** Calling a check meant opening the GM panel and finding the form there, and every player then had to press Roll. The ticket left three points
to planning (what *Roll for me* gives up, where it is kept, and the sheet's other rolls), and this takes its suggestions.

**Affects:** `api/src/table-checks.ts`, `api/src/handler.ts`, `api/src/live.ts`, `api/src/live-store.ts` (`autoRoll`), `app/src/CallCheck.tsx`, `app/src/CallForm.tsx`,
`app/src/TableDice.tsx`, `app/src/People.tsx`, `data/gamesets/emberreach/roller.json` (GameSet 0.35.34). No game rule changed. It builds on
[players roll checks blind](2026-12-15-hidden-checks.md) and [roll results in words](2026-12-24-roll-results.md).
