### 2026-12-23 — Defeated fighters on the map (VTTER-306)

**In short:** Core rules **v0.37**. A defeated foe or a dead hero doesn't fill its hex. In the app, a fighter that is out of play is
marked on its own token, and the GM starts a fight from the enemies standing on the map.

**Decision:** The rule in point 1 was approved by Cameron on 2026-12-23. It adds to
[one creature per hex](2026-12-20-one-creature-per-hex.md).

1. **On a hex map, a foe at 0 Grit or a dead hero doesn't fill its hex.** Anyone can pass through it or stop there. A Down hero
   still fills theirs.
2. **Who is out is the GameSet's** (`removedWhen`), and so are the mark and its word: the flag in `map.json` `pieces.marks` that says
   `out` (Emberreach: *Defeated*). `pieces.occupancy.out` says what such a token does to its hex: `fills`, `pass` or `free`.
3. **The fight sets the mark and clears it** when a corrected value brings the fighter back. By hand, the GM sets it on any token that
   isn't in a fight. It stays after the fight, and the token stays where it fell.
4. **A fight started with a map up offers the enemies on it, ticked,** and each becomes one fighter joined to its own token for the
   whole fight. One that is GM-only or Hidden, marked as out already, or an ally starts unticked. Foes not on the map are added by number.
5. **A player is never sent a mark on, or a link to, a token the GM hasn't shown.** The fight's own list still names everyone in it.
6. **An ally who leaves a fight isn't defeated,** so their token isn't marked.
7. **Colour is never the only sign:** the token is greyed and crossed, and the list of tokens says it in words and reads it out.

**Why:**
- The map showed no difference between a foe standing and one beaten.
- A body that fills its hex could wall off a corridor. No dice odds change.
- A guessed join could mark the wrong one of three identical foes.

**Affects:** `rules/core-rules.md` §6.3, `playtest/v0.32/`, `README.md`, `data/gamesets/emberreach/map.json` (0.35.15),
`app/src/engine/pieceRules.ts`, `pieces.ts` and `fightStart.ts`, `app/src/FightTracker.tsx`, `app/src/maps/`, `api/src/fight-tokens.ts`,
`fight.ts` and `live-pieces.ts`, [ADR 0020](../adr/0020-fights-on-the-live-table.md), [the schema](../object-model/schema.md).
VTTER-240 aims at a token through the same join.
