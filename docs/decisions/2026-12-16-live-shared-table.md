### 2026-12-16 — The live shared table (VTTER-87)

**In short:** Rules unchanged. Every member sees the same live state within a second: Dread, and per hero Grit, Ember, Wounds, death roll failures, Down, stable, Supply die and chips by colour. A WebSocket only nudges ("the Game changed"); each page reads its own view over REST, so no state goes over the socket. A single-use ticket opens it. Every change is numbered; a stale one is refused. Owner or GM per hero, GM only for Dread. Chips held to the cap, 2 Mythic chips across the table; Dread starts at the number of players (`chips`, `dread` in `data/core.json`). Deck, scene, foe Grit, conditions and write-back come later. [ADR 0017](../adr/0017-live-shared-table.md).

**Decision:** Product rules for the companion app. No change to the d20 rules: the core rules stay at **v0.32**. Builds
[ADR 0017](../adr/0017-live-shared-table.md) on the [hero live state decision](2026-12-06-hero-live-state.md).

1. **Every member of a Game sees the same live state, and sees it change within a second.** It holds the GM's Dread and,
   for each hero at the table, current Grit, Ember, Wounds, death roll failures, Down, stable, the Supply die and chips
   by colour (white, red, blue, Mythic).
2. **Transport:** a WebSocket that only says "the Game changed", and each page reads its own view over REST. No game state
   travels over the socket. A page opens its socket with a single-use ticket that only a member can get.
3. **Every change is numbered.** A change made from an older number is refused, and the page shows the table as it is now.
4. **Who may change what** is as decided on 2026-12-06: a hero's owner or the GM, for that hero; only the GM for Dread.
   Players see the Dread pot, as they do on paper.
5. **Chips** are held to the chip cap (5 + level, Mythic chips outside it), and only 2 Mythic chips exist across the table
   (core rules §6.7). **Dread** starts at the number of players (§6.8). These numbers are now in `data/core.json`
   (`chips`, `dread`) beside the v0.9 `heat` pool, which the app still uses until VTTER-170.
6. **Not in this step:** the Ember deck, the current scene, foe Grit, conditions, the write-back at the end of an adventure
   (VTTER-230), and changes made by the rules engine. Until the table log exists (VTTER-88), each change keeps who made it
   and what it was.

**Why:**
- A table can't play from separate pages. VTTER-88, VTTER-36, VTTER-156, VTTER-157, VTTER-230, VTTER-233 and VTTER-234
  all need shared state first.
- Polling every second would use half the API's throttle for one five-person table and still miss the one-second target.
- Keeping state off the socket keeps what each member may see in one place, the REST read, where hidden state (foe
  sleeves, blind checks) is filtered as it arrives.

**Affects:** docs/adr/0017-live-shared-table.md (new), docs/adr/0003, 0006 and 0012 (pointers), data/core.json, data/game.json,
api/ (live routes, stores, WebSocket function), infra/lib/api-stack.ts, app/ (the Game page's table), CLAUDE.md.
