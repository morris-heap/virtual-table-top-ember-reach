### 2026-12-25 — One side panel, with its tabs at the top right (VTTER-344)

**In short:** Rules unchanged. Beside the stage there is one panel at full height, and tabs at the top right of the table pick which.

**Decision:** Product rules for the companion app.

1. **One panel at a time**, on every screen, in this order: **Sheet, Dice, Chat, Table, GM**. Only the GM has the GM tab. The sheet is a tab like the
   others, so it and the chat are no longer on screen together.
2. **Computer:** the tabs are at the top right, level with the turn bar, and the panel has all the height under them. One is always open, the
   sheet at first. In a window 900 pixels wide or less the turn bar goes over both, or the turns would have no room.
3. **Phone:** upright, the tabs stay along the bottom and nothing is open at first. On its side, the drawer keeps them at its top.
4. **Opening someone's sheet**, from the party, the turn bar or Others, goes to the Sheet tab.
5. **A dot on Chat** says a message came in while another tab was open.
6. **Switching loses nothing:** what you had typed and how far you had scrolled are there when you come back.
7. **The tabs are the app's own**, the same in every game. What is in a panel is the GameSet's, and a game with nothing to roll has no Dice tab.

*Amended 2026-12-27 ([VTTER-350](2026-12-27-people-tab.md)): a People tab stands between Table and GM. Taken out again 2026-12-29
([VTTER-373](2026-12-29-people-button.md)): People is a button on the stage.*

**Why:** The side bar was split in two, so the sheet and the panel under it were both too short and both scrolled. Cameron asked for tabs to click
through on 2026-12-24 and approved the mock-up that day.

**Affects:** `app/src/TableScreen.tsx`, `app/src/engine/tableScreen.ts`, `app/src/GamePage.tsx`, `app/src/TurnBar.tsx`, `app/src/index.css`. It amends
[the table screen](2026-12-21-table-screen.md).
