### 2026-12-19 — Tokens on the stage map (VTTER-112)

**In short:** Rules unchanged. Characters and fighting Entities are tokens; positions are live table state per map. The GM moves anything; a player their own character, within Speed. Foes and NPCs are hidden from players until the GM shows them (never a GM-only or Hidden one), then carry their real name. Colour and initials tell tokens apart. Range bands and marks are the GameSet's (`map.json` `pieces`).

**Decision.** Rules unchanged. During a Game the stage map shows a token for each character at the table and for each
map Entity that can fight. Positions are live table state, kept per map, never written to the map, and cleared when the
adventure ends.

- A character starts on the map's Start; with none, the GM places it. A foe or NPC starts on its authored hex.
- The GM moves any token to any hex. A player moves only their own character, one Move at a time within Speed, along
  the cheapest legal path (core §6.3). The app has no turns yet, so it does not count Moves.
- Foes and NPCs are **hidden from players until the GM shows them**. A GM-only or Hidden one can't be shown. A shown one
  has its real name (the object's, else the adventure's, else the type's). Twins are numbered across the map (GM-only and Hidden ones aside), so
  the GM and players say the same number, and "Rat 2" can show that there is a Rat 1.
- Tokens are told apart by an automatic colour and initials; yours is ringed. Past eight characters colours repeat.
- Range bands and the marks a token can carry (the counter toggle, the Clash Ring link) come from the map's GameSet
  (`map.json` `pieces`). The marks' rules come with VTTER-176 and VTTER-193. Only hex movement is built; Fissionbreak
  has no tokens yet.

**Why.** Position matters in play, and a map that showed every foe at once would give away ambushes.

**Affects.** `data/gamesets/emberreach/map.json`, `app/src/engine/pieces.ts` and `pieceRules.ts`,
`api/src/live-pieces.ts`, the live table (ADR 0017), the stage map.
