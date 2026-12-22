### 2026-12-15 — The Dungeon generator grows its dungeon from its rooms (VTTER-213)

**In short:** Rules unchanged. Boss room and antechamber at one end, entrance at the other, a trunk of Halls between, side Halls as districts, then rooms that belong with each (table), sharing a wall or down a straight hallway lined up on the middle of a side. Plan by area: small 10–14 rooms, 1 Hall, boss 11 × 8, hallways ≤ 6; medium 26–34, 3, 15 × 11, ≤ 10; large 70–90, 8–13, 21 × 16, ≤ 10. Hallways 1 wide (2 between hubs), ≥ 3 long, one door at the room served, an archway at the other end. A hex of rock between anything not joined (replaces VTTER-212's 3-hex gap). Secret rooms behind a secret door in a shared wall; no secret passages or winding tunnels. Cells behind gates.

**Decision:** Product rules for the companion app's Dungeon generator. No change to the d20 rules, so the core rules
stay at **v0.32** and the GM guide at **v0.9**. *Amends* 2026-12-15 [Map editor refinements](2026-12-15-map-editor-refinements.md)
#7 (room sizes, hallway widths, winding tunnels, secret passages, doors at both ends) and its VTTER-212 note (rooms 3
hexes apart).

1. **Grown, not scattered.** The Boss room and its antechamber stand at one end of the map's long axis and the
   entrance at the other. A trunk of Halls, with rooms between them, joins the two. More Halls branch off to the sides,
   each the middle of its own district. Then the rooms grow: each one attaches to a room already placed, on one side
   and lined up with its middle, either sharing its wall (with a door in it) or down a straight hallway. A few loops
   join rooms that face each other across a short stretch of rock. The same seed gives the same map; a seed that misses
   its targets tries again with the next numbers from the same seed, and the best try is kept.
2. **A plan for each size**, scaled by area between these for other sizes:

   |  | Small 30 × 30 | Medium 50 × 50 | Large 100 × 100 |
   | --- | --- | --- | --- |
   | Rooms (grottos and secret rooms included) | 10 to 14 | 26 to 34 | 70 to 90 |
   | Halls (hub rooms) | 1 | 3 | 8 to 13 |
   | Boss room | 11 × 8 | 15 × 11 | 21 × 16 |
   | Longest hallway | 6 | 10 | 10 |
   | Secret rooms | 1 | 2 | 4 |
   | Grottos | 0 | 1 | 1 or 2 |

3. **Rooms that belong together** (sizes in hexes, either way round): Entrance 6 × 5 (guard rooms); Hall 7 × 5 to
   9 × 7 (mess, barracks, shrine, library, guard room, cell block); Guard room 4 × 4 (armory, barracks, store);
   Barracks 6 × 4 (armory, store); Mess 7 × 5 (kitchen, store); Kitchen 5 × 4 (store); Shrine 5 × 5 (crypt, study);
   Library 6 × 5 (study, store); Cell block, a 2 × 8 aisle with 2 × 2 cells down both sides behind **gates**;
   Antechamber 6 × 4 (guard rooms, armories); Crypt 5 × 4; Store, Study and Armory 2 × 3 to 4 × 3, dead ends that
   always share a wall with the room they serve. A district repeats a kind only for guard rooms, stores and cells.
   Rooms are named for what they are ("Kitchen", "Armory 2").
4. **Hallways are straight**, 1 hex wide, or 2 between the entrance, Halls and antechamber; never 3. They are at least
   3 hexes long, mostly 3 to 6, never longer than the plan allows, and under 15% of the floor. Every hallway joins two
   rooms. Dungeons have no winding tunnels any more: the only tunnel is a grotto's.
5. **One door per hallway**, at the room it serves (where a hallway joins a Hall, the entrance or the antechamber to
   another room, that other room). Its other end is an open archway. A hallway 2 wide gets a double door. A door or
   hallway meets a wall at least a hex from the room's corners where the wall is long enough.
6. **Nothing touches what it doesn't join.** No room or hallway overlaps, crosses or runs flush along another: there is
   a hex of rock between anything not joined. Two rooms that share a wall have a door in it. That wall is a wall
   object of its own ("Wall between Kitchen and Store"), held by the room the door sits on. *Replaces* the VTTER-212
   rule that rooms stand 3 hexes apart.
7. **The Boss room** has at least twice the floor of any other room. Its only public way in is a double door from the
   antechamber, and the Exit is in it. The Exit is always reachable from the Start without a secret door.
8. **Secret rooms** share a wall with a public room and are entered by a **secret door** in it, sitting on the public
   room, so the secret room and its own walls are Hidden (at a secret door's Notice DC) and the public room's wall shows
   unbroken. There are no secret passages any more.
9. **Kept from VTTER-207:** seeded wall materials (a Boss room's never plain stone), grottos with an underground lake
   of a seeded liquid down a doorless tunnel, and plain, editable map objects. A large dungeon comes to about 360 to
   400 objects, inside the 500 in `data/map.json`.
10. **Drawn square and clean.** Rooms and hallways that are built square keep straight sides and sharp corners even
    when the floor outline they share also runs round a grotto; only the grotto and its tunnel are drawn natural. An
    archway is open across the hallway's whole mouth. A one-hex hallway down to a room's top or bottom takes the
    column that meets the door's wall square, so no stub of wall shows beside the door. A wall two rooms share stops at
    the corners of the room that holds it, and a wall turns where a hallway's side meets a room's side.

**Why:** Generated dungeons looked scattered: at most 12 rooms on any map, so a large map stretched its hallways across
the map, hallways nearly as wide as rooms ran flush along rooms they didn't serve, and the Boss room never grew. A
dungeon someone designed has rooms that belong together, short halls, and more rooms (not longer halls) when it is
bigger. The design images on VTTER-213 set the structure and proportions.

**Affects:** app/src/engine (dungeon.ts new, mapGen.ts, mapArt.ts: `shapeParts`, `onSquares`), app/src/maps/MapCanvas.tsx (wall guides), docs/map-model/inventory.md, decisions 2026-12-15 map editor refinements.
