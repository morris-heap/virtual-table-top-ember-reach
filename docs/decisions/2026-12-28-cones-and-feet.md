### 2026-12-28 — Cones, and distances in feet (VTTER-372)

**In short:** Core rules **v0.46**, Spark Catalogue **v0.9** (GM guide stays at v0.17). An area can be a cone. On a map one hex is 5 ft. A new
Arcane spell, *Cinderfan*. Walls that last are [the second part](2026-12-28-walls-that-stay.md).

**Decision:** Cameron approved the rules in points 1 to 5 on 2026-12-28.

1. **One hex is 5 feet.** Reach is 5 ft, Near 10, Far 20 and Extreme 35. On a square grid one 5 ft square counts the same as a hex, in place of
   "1 zone is about 6 squares". Zones without a map are unchanged.
2. **Lines and cones start at whoever uses them,** who only picks the direction. They never hit their user.
3. **A cone is 60 degrees wide:** 2 hexes, then 3, then 4, so 5 hexes out to Near. Without a map, a cone out to Near covers one Near zone.
4. **Splinters and the Blunderbuss are cones out to Near.** Splinters was a line to Near, and the Blunderbuss hit one Near zone.
5. **Cinderfan** (Arcane, 2 Ember): 3d6 fire damage to each foe in a cone out to Near, vs Defense.
6. **Sizes are kept in the GameSet's own measure,** never in hexes: `pieces.measure` in `map.json` says the unit and how much of it one hex is, and range
   bands and a circle's `size` are written in it. We mean to move off hexes in time, so a shape must make sense on any grid or none.
7. **An area is seen before it is placed.** Choosing a power shows its exact hexes at once. The shape follows the mouse, or a finger that drags it, until a
   tap sets it down, and it can still be moved. Nothing is spent until Go. The API still works out who is caught.
8. **A Blunderbuss has its own Action, Scattershot,** beside Attack, which still aims at one foe.

**Why:** Chewed shrapnel, a scattergun and a fan of cinders spread as they fly. For a caster who adds +5 against Defense 13, a spell takes effect on 80% of
rolls:

| Spell | Ember | Damage on a hit | Expected for each foe | Covers |
|---|---|---|---|---|
| Shatter | 1 | 7 | 5.6 | 7 hexes, out to Far |
| Cinderfan | 2 | 10.5 | 8.4 | 5 hexes, from you to Near |
| Reach Lance | 3 | 13.5 | 10.8 | 4 hexes in a line, out to Far |

Splinters goes from 2 hexes to 5 and still costs 4 of its 4 points, because a cone out to Near is priced as a zone, which is 7 hexes. The Blunderbuss goes from 7 hexes to 5.

**Affects:** `rules/core-rules.md` §5.1, §5.3, §6.3 and §7.1, `rules/sparks.md`, `rules/quickstart.md`, `playtest/v0.32/`, `README.md`, `data/creation.json`,
`data/gamesets/emberreach/` (`map.json`, `combat.json`, `equipment.json`, `sparks.json`, version 0.35.45), `tools/importer/`, `app/src/engine/reach.ts`, `pieceRules.ts` and
`aiming.ts`, `app/src/useAim.ts`, `app/src/maps/`, `api/src/fight.ts`, [ADR 0020](../adr/0020-fights-on-the-live-table.md).
