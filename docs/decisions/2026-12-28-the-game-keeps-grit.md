### 2026-12-28 — What only a Game changes (VTTER-358)

**Decision:** Product rules for the companion app. No game rule or number changes. This adds to
[a hero's live state](2026-12-06-hero-live-state.md), which already gives each Game its own Grit and Ember.

1. **A GameSet names the fields its Games keep:** `kept` on a whole-number field in its `sheet.json`, with the maximum or the number it stands at. Emberreach's are
   Grit and Ember, at their maximums, and failed death rolls, at 0. A GameSet that names none has a sheet that works as before.
2. **Nobody changes one on the character sheet.** It has no box and no button, and a GameSet that gives it one is refused when it loads.
3. **Away from a Game it reads as that maximum or number,** worked out from the sheet each time. The API sets it, whatever a request sends or an older save holds,
   so nothing has to be filled in when a character is made, and it can't go stale.
4. **In a Game it is the live value,** which starts there and carries over between sessions. The character's player and the GM may still set it
   at the table, where the log shows it. *Amended 2026-12-29 ([VTTER-374](2026-12-29-one-turn-bar.md)):* not its player, where
   the GameSet locks it to the rules and the GM, as Emberreach does.
5. **The creation guide has no Numbers step** in Emberreach: there is nothing left to do in it.

**Why:** Cameron asked on 2026-12-28. Making a character needed a button press for numbers the app already knew, and boxes for them on the sheet looked like a
way to heal between sessions, though a Game never read them. The cost is that the sheet can't track Grit for a table that plays outside the app.

**Added the same day:** failed death rolls, which Cameron asked to go the same way. Their box is off the sheet. The row of marks stays, because the full sheet opened at the table fills it with the live count.

**Affects:** `api/src/sheet-definition.ts`, `api/src/sheet.ts`, `app/src/engine/sheetScreen.ts`, `app/src/characters/SheetEditor.tsx`,
`data/gamesets/emberreach/sheet.json` and `screen.json`.
