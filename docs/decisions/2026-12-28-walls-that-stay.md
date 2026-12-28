### 2026-12-28 — Walls that stay on the map (VTTER-372)

**In short:** Core rules **v0.47**, Spark Catalogue **v0.10** (GM guide stays at v0.17). The second part of
[cones and feet](2026-12-28-cones-and-feet.md). A wall is a row of hexes that stays for a while. Two new spells raise one, *Reachglass* and *Hearthline*, and
Gnaw's *Barricade* becomes one.

**Decision:** Cameron approved the rules in points 1 to 3 on 2026-12-28. Points 4 and 5 fill in what those need.

1. **A line happens once. A wall stays,** for a number of rounds or until the scene ends. It is placed by where it starts, then the way it runs.
2. **Two spells and a Technique raise a 15 ft wall,** 3 hexes in a row:

   | Power | Cost | Starts | Does | Stays |
   |---|---|---|---|---|
   | Reachglass (Arcane) | 2 Ember | Within Near | Nobody can move through it | 3 rounds |
   | Hearthline (Divine) | 1 Ember | Within Near | Difficult terrain for foes | Until the scene ends |
   | Barricade (Gnaw, Burning) | 1 Ember | Beside you | Cover, and Difficult terrain for foes | Until the scene ends |

3. **Everyone sees every wall.** The GM can take one down early, and undo takes back the one just raised.
4. **"For 3 rounds" counts the round it is raised in,** so it is gone as the third round after that one starts. A wall that stays for rounds goes with the fight too.
5. **A wall never moves anyone.** Whoever stands in one may step out, and nobody may step into one that blocks. A wall is never refused because of who is there, since that
   would tell of a hidden foe. Without a map, one that blocks closes the way between two zones, and a Difficult one covers one zone.
6. **The app holds back movement only.** It reminds the GM and never refuses them, as with any move. Barricade's cover, and whether a shot can cross a wall, are for the table.
7. **It is the GameSet's to say.** An action's `aims` rule has the shape `strip`, a `size` in the map's measure, and `stays`: what it does (`blocks` or `slows`), to whom (`only`
   foes) and for how many `rounds`.
8. **A wall belongs to the table, never to the saved map.** It is kept with the Game's live state by map, 30 at most on one map.

**Why:** In 3 rounds a foe with Speed 2 can walk 6 hexes. Going round a 3-hex wall costs it about 2 more, so Reachglass takes roughly one Move from each foe behind it, or closes a corridor
for the whole of it. Hearthline and Barricade cost a foe that crosses 1 extra hex of its Move each time, for half the Ember, and never stop a friend.

**Affects:** `rules/core-rules.md` §5.3 and §6.3, `rules/sparks.md` (Gnaw), `rules/quickstart.md`, `playtest/v0.32/`, `README.md`, `data/creation.json`, `data/gamesets/emberreach/` (`combat.json`,
`sparks.json`, version 0.35.46), `tools/importer/`, `app/src/engine/` (`walls.ts`, `reach.ts`, `pieces.ts`, `mapRules.ts`, `aiming.ts`), `app/src/useAim.ts`, `app/src/maps/`, `api/src/walls.ts`,
[ADR 0020](../adr/0020-fights-on-the-live-table.md).
