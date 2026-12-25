### 2026-12-21 — The table screen (VTTER-259)

**Amended 2026-12-25 (VTTER-344):** the sheet is no longer always docked with the chat and dice under it. A computer shows one panel at a time at
full height, with its tabs at the top right, and the turn bar ends where they begin
([one side panel](2026-12-25-side-panel-tabs.md)). The tabs' order is now Sheet, Dice, Chat, Table, GM on every screen.

**Decision**

- A Game is played on one screen that never scrolls as a page. The **stage** fills the middle, and takes a map, an image or a
  slide deck in the same space, or a placeholder.
- **Computer:** the turn bar across the top, the character sheet always docked on the right with the chat and dice under it,
  and the sleeve, chips and hand along the bottom.
- **Phone, upright:** the stage takes the screen, with a thin turn bar and the hand peeking up. Four tabs, **Sheet, Chat, Dice
  and Table**, each slide a half-height panel over the stage, one at a time. **On its side**, it is a small computer with a
  narrow drawer.
- The turn bar, hand and sleeve show only in a fight. Every piece shows only when the Game's GameSet has it, and one it lacks
  leaves no gap.
- The screen follows the live table by itself and keeps an open panel open.
- Members, invites, visibility and Delete Game are in a **Game settings** view, off the table.

**Why:** the Game page was one long scroll of panels, so nobody could see the map and their own character together, and it
barely worked on a phone. Cameron approved the computer and phone mockups on 2026-12-21.

**Affects:** `app/src/TableScreen.tsx`, `app/src/engine/tableScreen.ts`, `app/src/GamePage.tsx`, `app/src/FightTracker.tsx`,
`app/src/LiveTable.tsx`. VTTER-260 to 268 and 233 fill in the pieces.
