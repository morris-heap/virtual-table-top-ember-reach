### 2026-12-19 — Chips in the app: results by hand, carried on the record (VTTER-217)

**In short:** Rules unchanged. Until the app rolls in a Game, bets, All in and Dread gambles are marked by hand and the API moves the chips. Chips carry over in the record's `carried`, set only by the write-back. The GM starts a session (draws, Dread = players). Lost chips stay out of the bag until looted. A Success at a cost wins a bet; red raises only a Success or Strong success. The Test roller's party Heat pool is replaced by your chips.

**Decision:** Product rules for the companion app. No change to the d20 rules.

1. **Results are entered by hand** until the app rolls in a Game (VTTER-89, VTTER-228) and rolls damage (VTTER-219). A bet
   is marked won, won and kept, or lost; All in hit or miss; a Dread gamble by what the foe's attack did. The API moves the
   chips. What explodes or becomes a critical is played at the table.
   *Amended 2026-12-29 ([VTTER-374](2026-12-29-one-turn-bar.md)):* no player enters a result. The dice of a fight or a check decide it.
2. **Chips carry over on the character record** under `carried`, which only the end-of-adventure write-back sets (as
   changes, held to the cap). A sheet save can't set it.
3. **A session starts when the GM says so:** each character below the cap draws, and Dread goes to the number of players.
4. **Chips lost to the pot stay out of the bag** until the villain is beaten or the adventure ends. Loot goes back to who
   lost it first, then to anyone below their cap.
5. **A Success at a cost wins a bet.** A red chip raises only a Success or a Strong success, as the §6.7 table says.
6. The Test roller keeps one character's chips on the device. The v0.9 shared Heat pool is gone from the app.

**Why:** The chips are the part players handle every turn, and they can be tracked before the dice are automated.

**Affects:** `data/gamesets/<id>/tokens.json` (every chip number, word and colour; `data/core.json` no longer holds them), api/src/tokens.ts, the live table, the
Test roller, [ADR 0017](../adr/0017-live-shared-table.md). No rules text.
