### 2026-12-20 — One creature per hex (VTTER-258)

**In short:** Core rules **v0.33**. On a hex map one creature fits a hex: never end a Move in a taken one; pass through allies, not foes. Reach is an adjacent hex, Near 2 hexes, Far 3–4, Extreme 5–7. A zone effect covers a hex and the six around it. Without a map, zones are unchanged.

**Decision.** Core rules **v0.33**. On a hex map:

1. Only one creature fits in a hex. A Move never ends in a taken one, and passes through an ally's hex but not a foe's.
2. **Reach** is an adjacent hex, **Near** 2 hexes (one in between), **Far** 3–4, **Extreme** 5–7.
3. An effect on a zone covers a hex and the six around it; "your zone" is you and everyone in Reach. For Speed, pushes,
   throws and teleports, a zone is a hex.
4. Play without a map keeps zones and their distances as they were.

In the app this binds the GM too. Characters who start on one Start hex spread to the nearest free hexes. A token a
player can't see still holds its hex, and the refusal doesn't say why.

**Why.** Tokens in one hex can't be told apart or tapped. With a creature per hex, Reach has to be the next hex, and the
other bands move out one so each keeps its size. No dice odds change; ranged attacks and Speed against distance do:
a Speed 2 character now needs one Move to close from Near to Reach, as before from Near to the same zone.

**Affects.** `rules/core-rules.md` §6.3 and §4.9, `playtest/v0.32/`, `data/gamesets/emberreach/map.json` (`pieces`),
`app/src/engine/pieces.ts`, `pieceRules.ts`, `mapRules.ts`, `api/src/live-pieces.ts`, the stage map.
