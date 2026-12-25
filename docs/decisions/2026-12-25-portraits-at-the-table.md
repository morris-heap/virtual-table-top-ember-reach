### 2026-12-25 — Everyone at the table, as portraits (VTTER-348)

**In short:** Rules unchanged. A row of portraits along the bottom of the table screen shows who is here, the GM first.

**Decision:** Product rules for the companion app.

1. **The GM comes first and is always there**, dimmed while they are away. A solo Game has no GM, so it shows only its player.
2. **Every character whose player is here** follows, by the character's name with the player's name under it. One whose player leaves
   goes, and a player with no character has no portrait. A GM who brought a character shows as both.
3. **Who is here is the heartbeat's answer** ([ADR 0012](../adr/0012-presence.md)), so a face can come about 25 seconds late and go within two
   minutes. Someone whose tab is hidden counts as away.
4. **Every GM has the same emblem**, shipped with the app. A GM's own picture would be its own ticket.
5. **A portrait opens that character's sheet**, for anyone at the table. The GM's opens nothing. Nothing is changed from the row.
6. **Whose turn it is** is marked on their portrait. A character with no picture, or one that won't load, shows initials.
7. **It covers nothing.** It has its own room beside or above your hand, scrolls sideways when it is full, and has no limit on people. On
   a phone it makes way for an open panel or your open hand. On a phone on its side it is a column of faces to the left of the stage.
8. **It can be hidden** with Portraits in the Table tab, and each device remembers that. It starts shown.

Portraits reach only members of the Game, through the route that already sent them, and no account id goes with them.

**Why:** People at a table want to see who they are playing with. Cameron asked for it with the GM included, and chose one emblem for every GM on
2026-12-25.

**Affects:** `app/src/People.tsx`, `app/src/engine/people.ts`, `app/src/usePeopleRow.ts`, `app/src/TableScreen.tsx`, `app/src/GamePage.tsx`,
`app/src/index.css`.
