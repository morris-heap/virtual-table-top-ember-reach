### 2026-12-24 — Switch games from the name at the top left (VTTER-343)

**In short:** Rules unchanged. The name at the top left opens a list of games. The one picked decides what Home, Characters, Adventures, Maps and
the Library show, and its colours. Nothing shows until a second game is ready to be picked.

**Decision:** Product rules for the companion app.

1. **A GameSet offers itself.** Its `about.json` holds the short line under its name (`tagline`), its `icon`, its colours (`look`) and
   `offered`, set once the game can be played. No code names a game. With one game offered the name is plain text that leads Home, as before.
2. **Picking changes what is shown, and nothing else.** No character, adventure, Saga, Mythos, map or Game is changed or hidden for good. Something made
   in a game that isn't offered shows in every game, or nothing would lead to it.
3. **What belongs to a game opens in that game**, whatever is picked: a Game's table, an adventure, a Saga, a Mythos, a map or a book, by a link too.
   Opening one doesn't change the pick. At a Game's table the name only leads Home.
4. **Home still shows what is waiting in another game**: a Game being played now, and one you were added to and have brought no character to yet.
5. **Friends, their chats and your profile are the same in every game.** So are the caps, which count everything you have.
6. **The pick is on the account** (`gameSet` on the profile), so it is the same on every device. The API takes only a GameSet it ships, and sends the
   pick to its owner alone. A copy on the device lets the next visit open on it at once.

**Why:** Each game has its own books, characters and worlds, and mixing them on one list would bury the one being played. Cameron asked for the Library to
show one game's books at a time and approved the mock-ups for this on 2026-12-23.

**Affects:** app/ (`GameSwitcher.tsx`, `GameProvider.tsx`, `engine/gameChoice.ts` and every list), api/ (`PUT /profile`, `GET /mythos?shelf=1`),
`data/gamesets/<id>/about.json`, the importer's check of it, [ADR 0005](../adr/0005-profile-and-adventures.md). It amends
[the Library](2026-12-24-library.md): `/library` is now the picked game's.

**Before a second RPG is offered:** a saved character names no GameSet, so characters can be made only for the default one. The other games say so.
Public Games (`/games`) still lists every game's, each with its game's name.
