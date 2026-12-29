### 2026-12-29 — People is a button on the stage (VTTER-373)

**Decision:** Product rules for the companion app. No game rule changes.

1. **A People button on the stage**, for every member, on every screen, whatever the stage shows. It stands with the stage's other buttons at the
   top right, never among the map's own. On a small screen it is an icon alone.
2. **It opens the portraits in a window over the table**: the same three groups and close-up as before. The side panel stays on its tab, with
   whatever was typed there.
3. **There is no People tab.** The tabs are Sheet, Dice, Chat, Table, and GM for the GM alone.
4. **Escape or Close puts away one thing at a time**, the close-up and then the list, and the focus goes back to the button.
5. **Being asked to roll a check closes the portraits**, because they would hide the prompt.

Who is in the list, and what players are sent, stay as [the People tab](2026-12-27-people-tab.md) set them.

**Why:** Cameron asked on 2026-12-28 to "make the people tab to just be a button on the stage". It is one tap away, and looking at someone no longer
takes your sheet or the chat off the screen.

**Affects:** `app/src/PeopleButton.tsx`, `app/src/GamePage.tsx`, `app/src/engine/tableScreen.ts`, `app/src/index.css`. It amends point 1 of
[the People tab](2026-12-27-people-tab.md) and point 1 of [the side panel's tabs](2026-12-25-side-panel-tabs.md).
