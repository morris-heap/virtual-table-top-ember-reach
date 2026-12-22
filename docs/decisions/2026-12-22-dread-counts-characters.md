### 2026-12-22 — The GM's starting Dread counts characters, not players (VTTER-230)

**In short:** Core rules **v0.36**. When an adventure starts, the GM draws one chip for every two characters at the table, rounded up. A player who hasn't brought a character doesn't count.

**Decision:** Core rules **v0.36**. It amends point 1 of [Dread is real chips](2026-12-22-dread-is-chips.md), which counted
players. Everything else there stands.

1. **The draw counts characters at the table:** 1 or 2 characters give 1 chip, 3 or 4 give 2, and 5 give 3. A player with no
   character doesn't count.
2. **It is still one draw an adventure.** A character who joins later adds no chip.
3. **In the app** the GameSet says what is counted (`potRules.draw`: `of` is `characters` or `players`, `per` is how many
   each token covers), so another GameSet can count differently with no code change. If the GM starts a session before
   anyone has brought a character, the draw waits for the next session start.

**Why:** Dread pushes back against the characters who are there to fight. A player who only watches shouldn't arm the
GM. The numbers change only at a table where someone has no character: with 5 players and 4 characters, the GM draws 2 chips, not
3. With a character each, nothing changes, so the simulator's results for v0.35 still hold.

**Affects:** rules/core-rules.md (§6.8), README.md, playtest/v0.32, data/gamesets/emberreach/tokens.json, api/src/tokens.ts,
tools/importer (the tokens check), tools/combat-sim (names only), app/src/slice. The published version 0.35.0 is
unchanged: a published version is locked, and only its patch note says "players". GM guide v0.12 is unchanged.
