### 2026-12-23 — Players' tokens stay on the map (VTTER-304)

**In short:** A player's token can't enter a hex with nothing drawn on it, where the GameSet says so. The GM still moves any
token anywhere on the map.

**Decision:** Rules text unchanged. Asked for by Cameron on 2026-12-23. It keeps the decision of 2026-12-19
([tokens](2026-12-19-tokens-on-the-map.md)).

1. **`enterBlank` in the `pieces` of a GameSet's `map.json`** says whether a player's Move may enter, or pass through, a hex with
   nothing drawn on it. Emberreach: no. A GameSet that doesn't say allows it.
2. **What counts as drawn** is any object on the hex, but not an Entity, a wall on an edge, or anything GM-only or Hidden. So a
   player's page and the API agree, and a refusal can't tell of a secret room.
3. **A character starts on the first hex of a Start that a player's Move could enter,** and a party spreads only over such hexes.
   With none, the token is *not placed* until the GM places it.
4. **The GM is held only to the map's edge and one creature a hex.** A token put out of bounds leaves along a legal path, or the
   GM moves it.
5. **The API's check and the hexes the map marks are one function** (`moves`). What the player's page isn't sent, such as a hidden
   token or a GM-only wall, still stops a Move there, and the refusal doesn't say why.

**Why:** On a map with a floor and no wall round it, a player could walk off into the blank.

**Affects:** `data/gamesets/emberreach/map.json` (0.35.14), `app/src/engine/pieces.ts` and `pieceRules.ts`, `api/src/live-pieces.ts`,
`app/src/maps/StageMap.tsx`, [the schema](../object-model/schema.md). Opening doors in play is VTTER-209, and marching order is VTTER-125.
