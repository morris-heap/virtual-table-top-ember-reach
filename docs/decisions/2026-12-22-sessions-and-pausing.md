### 2026-12-22 — Sessions, and a table locked while paused (VTTER-230)

**In short:** Starting an adventure begins its first session. Between sessions everything is kept, players look, chat and throw dice but change nothing, and a fight waits. Only the GM starts, pauses, resumes, ends and picks the next adventure.

**Decision:** Product rules for the companion app. No change to the d20 rules. This builds
[A Game moves on to the next adventure](2026-12-15-game-moves-on.md).

1. **An adventure is not started, running, paused or finished.** A session runs from a start or a resume to a pause, or to the
   end of the adventure.
2. **Start adventure** shows who is coming and with which character. It warns about an empty table, a player with no character
   and a large party, and **never blocks**. Each character then starts from its sheet, the first scene opens and session 1 begins.
3. **What a session deals is the GameSet's** (`tokens.json`). In Emberreach the GM draws Dread first, once an adventure, one chip
   for every two characters rounded up. Then each character below their cap draws. Starting a session is the only way to deal it.
4. **While paused, the table is locked for players.** They still see it, chat and throw dice freely. The GM may still correct
   the table, but nobody acts in a fight until the session resumes.
5. **Before the start and after the end**, the GM may only set up: the scene, what is shown, and the tokens on the map.
6. **Ending the adventure** writes the characters back ([live state](2026-12-06-hero-live-state.md)). The GM then picks the next
   adventure, and what follows in their Sagas is offered first. Once started, a Game changes adventure in no other way.
7. **A player who leaves may rejoin.** Their character then starts from its sheet, as results were written back when they left.
8. **A Game remembers its newest 50 adventures.** That bounds the stored item and is not a game rule. A table saved before this
   with characters on it counts as in session 1.

**Why:**
- A group plays over several evenings. Nobody should come back to a table that changed while they were away.
- Dealing with the session start means nobody draws twice, or forgets to.

**Affects:** `api/src/play.ts`, `api/src/handler.ts`, `app/src/AdventurePlay.tsx`,
[ADR 0006](../adr/0006-games.md), [ADR 0017](../adr/0017-live-shared-table.md), VTTER-230. No rules text.
