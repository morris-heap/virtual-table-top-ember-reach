### 2026-12-19 — Each GameSet has its own map types; Fissionbreak's first ones (VTTER-141)

**In short:** Emberreach's rules unchanged; Fissionbreak **v0.2 draft** (§11). Map types, properties, Entity types, materials and generators live in `data/gamesets/<id>/map.json`; a type only one game has is refused on another's map. Code knows effect kinds only, `modifier` (changes another Property) included. A type is retired, never removed. An object of an unknown type never reaches a player. A map goes on the stage only in its own GameSet. The guard reads the ids (`idsFrom`, `commonIn`). Fissionbreak: buildings are solid (Impassable, block sight), a River is crossed by a Bridge or a difficult Ford, no generators yet, Vehicles have no numbers yet.

**Decision:** Approved by Cameron. Emberreach's rules don't change (core rules stay at **v0.32**). Fissionbreak's rules
go to **v0.2 draft**, with a new §11 *Map types*.

**Every GameSet**

1. **A map's types, properties, Entity types, materials and generators are its GameSet's**, in
   `data/gamesets/<id>/map.json`. `data/map.json` keeps only what every map has: the six kinds, sizes, limits, shapes and
   the shared variant looks. A type only one game has is refused on another's map. Where both have a Road, each has its
   own row, with its own properties.
2. **The code knows general effect kinds, never a property.** New: `stops-sight`, and `modifier`, which changes another
   Property of whoever is there (`modifiers: [{ on, op, value }]`, the rule format's own words). A new effect kind goes in
   the app and the importer's schema. A modifier is worked out and shown on the map; live play applies it later.
3. **An Entity type says whether it fights** (`combat: false` if it never does) and what it points at (`ref`). Players
   never receive one that can fight, as before.
4. **What a player gets fails closed.** An object whose type its GameSet doesn't have stays out of the player's view,
   with everything on it, because whether it is Hidden can't be read.
5. **A type is retired, never removed** (`retired: true`): no longer offered, while saved maps that use it open and save.
6. **A generator is one of the app's layouts** (`maze`, `chambers`, `rooms`) built with the GameSet's types, names and
   materials; the Dungeon's room plan is Emberreach's data. Every seed still gives the same Emberreach map.
7. **A map goes on the stage only in a Game, and in a scene only of an adventure, of its own GameSet.**
8. **The GameSet guard reads these ids too** (`idsFrom` in `glossary.json`). They count as a whole quoted string or after a
   dot. `common` skips the ids that are the app's own words everywhere; `commonIn` skips one only in the files named.

**Fissionbreak**

9. **Buildings are solid:** a Factory, Refinery, Depot, Pump house or Power plant is `impassable` and blocks sight. A
   weapon that doesn't need to see its target can fire over one.
10. **A River is `impassable`**, crossed by a Bridge, or by a Ford, which is `difficult`.
11. The rest of the list is in [rules/fissionbreak.md §11](../../rules/fissionbreak.md#11-map-types). It uses only
    properties the rules already had. Entities are the Frame and the Vehicle; a Vehicle's numbers are an open question.
12. It offers no generators yet. The published 0.1.0 version file is locked and unchanged.

**Why:**
- One shared list made every map an Emberreach map, against the GameSets-not-code rule.
- Solid buildings need no new number and give the Slag mortar, which doesn't need to see, a clear job. Enterable ones
  with cover would have taken 20 points off every hit chance inside (a Rivet gun against a Cadmium: 60% to 40%).
- If a Frame could wade a River, the two bridges in *Hold the Spillway* would hardly matter.

**Affects:** `data/map.json`, `data/gamesets/*/map.json` and `glossary.json`, `data/fissionbreak.json`,
`rules/fissionbreak.md`, the map code in `api/src` and `app/src`, `tools/importer/src/gameset/`, `tools/gameset-guard/`,
`docs/map-model/`, `docs/object-model/schema.md`, `docs/adr/0011-layered-map-objects.md`, `CLAUDE.md`.
