### 2026-12-23 — The Sheet and Table tabs, decluttered (VTTER-312)

**Decision**

1. **The Table tab names each one once.** One row for each character, each group of foes whose turns come together, and the pot: a
   face, a name, its live values, what is on it and, on a phone with Others on, its cards and stacks of tokens. A character's row
   opens its sheet.
2. **The rest of the Table tab folds away**, with one line that says what is in it: *This scene* (who else is here) and *Adventure
   and settings* (the adventure, the Game's settings, the bag and the last change). For the GM, who has the adventure in the GM
   panel, it is *Settings*.
3. **What happened in a fight is in the table log only**, which already had every line of it.
4. **The Sheet tab leads with what a turn needs, and the GameSet says what that is.** A `group` in the `play` layout may have
   `fold: true`: it is put away under its title and `sub`, and any condition or switch in it that applies now still shows. The app never
   decides what folds. Emberreach puts Grit, Ember and Wounds first, then attacks, Attributes, Dodge, Will and Speed, and folds the rest
   under *More*.

**Why:** Cameron found the tabs too cluttered to see their move. The Table tab named each character three times.

**Affects:** `app/src/TablePanel.tsx`, `app/src/PlaySheet.tsx`, `app/src/engine/others.ts`, `app/src/engine/sheetScreen.ts`,
`data/gamesets/emberreach/screen.json` (Emberreach 0.35.21)
