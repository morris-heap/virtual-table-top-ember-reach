### 2026-12-27 — Undoing the last action in a fight (VTTER-337)

**In short:** The GM takes back the last action of a fight, and everything it set off, one action at a time. No game rule changes. This
builds point 9 of the [effect rules](2026-12-03-gameset-effect-rules.md) for the live table.

**Decision:**

1. **The table goes back to exactly how it was before the action:** values, conditions, cards, whose turn it is, chips and Dread, tokens,
   doors and checks. A chip that was drawn goes back in the bag.
2. **Rolling again gives new dice.** The GM is the one undoing, and the log shows it.
3. **An action goes back whole.** One that waited for an answer, a roll or a throw is one action with what came of it, and with whatever was
   changed by hand while it waited. It never goes back to halfway.
4. **Any change to the table during a fight counts as an action,** a player's or the GM's: a value set by hand, a token moved or shown, a chip
   spent, a check. Free dice, and showing the table a roll, don't.
5. **The GM alone may undo.** A solo player owns their Game, so they may.
6. **The button names the action,** and is refused if someone has acted since. It then names the new one.
7. **At most 20 actions back,** and fewer in a very big fight, so the stored table stays inside DynamoDB's 400 KB. There is no redo.
8. **Nothing goes back past** another scene or map on the stage, a new session, someone leaving the Game, or the start of the fight. The action that ended a
   fight, and closing it, can be undone until the table changes again. Undo outside a fight isn't built.
9. **The table log says that the GM undid it and keeps the original line.** Where players couldn't read what was done, they
   read only that the last action was undone. Where only the GM could see a change, only the GM's log says so.
10. **What is kept for it never leaves the API.** The GM is sent the last action's name and number, and a player nothing.

**Why:**
- A wrong tap on an attack may change Grit, chips, cards, conditions and the turn, and each had to be put right by hand.
- Keeping what each action changed, not a copy of the table, makes 20 steps fit in the one item, and works for any GameSet.
- Replaying the log, as point 9 of the effect rules words it, would need every step of every action kept. Putting the old values back gives the same table.

**Affects:** `api/src/undo.ts`, `live.ts`, `live-store.ts`, `play.ts`, `fight.ts`, `handler.ts`, `app/src/engine/gameset/fight.ts`,
`app/src/FightTracker.tsx`, [ADR 0020](../adr/0020-fights-on-the-live-table.md).
