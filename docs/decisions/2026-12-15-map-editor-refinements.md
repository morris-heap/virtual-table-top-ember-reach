### 2026-12-15 — Map editor refinements: shut doors, locks, magic portals, Wildlife and more (VTTER-207)

**In short:** Rules unchanged. A shut door blocks movement (amends 11-27 ×2). Locks: Attribute + skill + DC, default Grace + Sleight DC 12. Magic portals in linked pairs. Hazards on any Static Object, an Interact trigger, a name and a damage type the rules name. Patrol Routes linked from Entities. Dungeon generator: doors (secret doors only into Hidden secret rooms), a Boss room, walls layered on each room with a seeded material, tunnels and grottos with underground lakes. Variants are looks only and follow the material (a stone altar: marble; a wooden table: oak; a Liquid lake: lava), Wildlife its Animal list. Ocean, Sea, Lake, Pond, Water and Puddle are Liquid, with their depth on the type. Double doors onto wide hallways. Static sizes set the footprint; height is shown only. Wildlife: an Entity with no stats, never in combat, in the player view unless GM-only or Hidden.

**Decision:** Product rules for the companion app's maps. No change to the d20 rules, so the core rules stay at
**v0.32** and the GM guide at **v0.9**. What happens in play (opening, unlocking, travel, patrols, spotting and firing
traps) comes with the live table, triggers, fog of war and tokens (VTTER-87, 110, 111, 112); this decides what the
author sets up.

1. **A shut door blocks movement.** A Portal that opens (Door, Secret door, Trap door, Gate, Portcullis) can't be
   crossed while shut, and can be once open; its `whenOpen` data already says so. *Amends* 2026-11-27 *Traps and open
   state* #5 and *Maps before chapters* ("you still go through a Portal that opens either way"). The editor's
   reachability check still counts a door you could open as a way through, so a dungeon of shut doors isn't
   unreachable. The `open` property is labelled **Open**: the state when the map starts.
2. **Locked.** Anything that opens can carry `locked`: an Attribute, a skill and a DC. Default **Grace + Sleight vs
   DC 12**, the core rules' "pick a common lock". A level 1 hero with Grace +2 and Sleight 1 rolls d20 + 3: 55%
   success (25% Strong), 15% success at a cost, 30% failure.
3. **Magic portals** come in linked pairs: each links to exactly one other magic portal, and stepping in brings you out
   at its partner. Reachability treats a pair as connected.
4. **Traps on any Static Object.** `hazard` may go on any Static Object; the `touch` trigger is shown as **Interact**:
   it fires when someone uses or opens the object.
5. **A hazard has a name and a damage type**, one the rules already name: plain, fire, lightning or poison. New damage
   types are a rule change.
6. **Patrols.** A **Patrol** Route (GM-only by default, `patrol` loop or there-and-back) is one chain or one loop of
   hexes. An Entity patrols it by linking to it.
7. *(Amended 2026-12-15, VTTER-213, [dungeon layout](2026-12-15-dungeon-layout.md): the dungeon is grown from its
   rooms with a plan for each map size; hallways are straight, 1 or 2 wide, with one door and an open archway; rooms
   share walls or stand a hex of rock apart; secret rooms sit behind a secret door in a shared wall; no winding tunnels
   or secret passages. Its layout rules below are replaced; doors, walls, materials and grottos are kept.)*
   **The Dungeon generator** (was "Rooms and corridors") puts a door where each hallway leaves a room (one door, at
   the far end, for a hallway of one or two hexes), never two doors of a room side by side (a route arriving beside
   one uses it, within two hexes, wherever the hallways join), and keeps passages out of rooms they don't join. Only
   **secret rooms** have secret doors: one or two small rooms, each reached by a one-hex secret passage with a secret door
   where it leaves a public room (clear of other hallways) and a plain door into the secret room; the room and passage
   are Hidden at a secret door's Notice DC. A secret room a public passage runs through becomes a plain room. Rooms are 4–7 hexes wide and 4–6
   tall; the last is the **Boss room**, 10 × 8 where it fits and always the biggest, with the Exit at its far side.
   Hallways are mostly 2–3 hexes wide (one in five is 1). Where a hallway
   2 or more wide meets a room, the door is a **double door** across two edges that meet end to end; a secret door is
   always one leaf. *(Amended 2026-12-15, VTTER-208, [door look](2026-12-15-door-look.md): a double door covers the
   four edges of the wall beside two room hexes.)* Each passage takes whichever way runs alongside floor already dug the least, so passages rarely
   run side by side. *(VTTER-212: a passage is dug from the room it reaches and stops at the first floor already
   joined up, so it meets another passage once, as a junction, never through or along it; each passage is one piece of
   floor; rooms and grottos stand 3 hexes apart, so no hallway or tunnel is shorter than 3 hexes; and a secret passage
   never runs beside public floor.)* It is layered as the author would build
   it: each room and passage holds **its own walls**, and each door sits on its room, linked to that room's walls.
   Each room's walls are made of a seeded material (mostly stone; sometimes rock, ice, flesh, bone, iron or wood; a
   Boss room's always flesh, bone, iron or ice). About one hallway in four winds as a rock **tunnel**, 1–2 hexes wide, and on a map of
   400 hexes or more, one or two **grottos** (natural caverns, no doors) hold an **underground lake** with a shore
   round it, reached by a side tunnel. A lake's liquid is seeded: water about half the time, otherwise any liquid
   (lava, blood, mercury…), named after it. The layers show what each passage connects ("Connects Room 1 ↔ Room 2"),
   where a Magic portal leads and what an Entity patrols.
8. **Variants are looks only, and follow the material, not the type.** What an object is made of says which variants
   it offers (`variants` on a material in `data/materials.json`): stone, rock and rubble give the rocks (Igneous
   intrusive and extrusive, Sedimentary, Metamorphic), so a stone altar can be marble; wood and foliage give the trees
   (Broadleaf & shade, Evergreens & conifers, Fruit & nut, Flowering, tropical & distinct), so a wooden table can be oak.
   **Liquid** is a material: Ocean, Sea, Lake, Pond, Water and the new **Puddle** are made of it, and carry their own
   depth (Deep water 16 for Sea and Ocean, 12 for the others, none for a Puddle), so they move as before. Liquid, Water,
   Sea water and Shallow water give the liquids (Liquid elements, Pure compounds, Solutions, Emulsions, suspensions &
   colloids, Liquid metals & alloys, Molten rock): a lake of lava, a river of blood. A lava or acid variant is looks
   only: to make it harm, add Aflame or a Hazard.
   An Entity has no material, so Wildlife's Animal list belongs to its type. Changing the material drops a variant that
   no longer fits. A variant never changes a rule and is not a material.
9. **Size and height.** A Static Object has a size (Small, Medium: 1 hex; Large 7, Huge 19, Giant 37) that sets its
   footprint, drawn as one object. `height` (feet) is shown only, until fog of war uses it for sight.
10. **Wildlife** is a third Entity type beside NPC and Foe, with an Animal variant and no stats. It never joins combat.
    It is in a player's map view unless GM-only or Hidden; NPCs and Foes still are not. *Amends* *Maps before
    chapters*, which dropped every Entity. With fog of war, Wildlife is filtered by sight like everything else.

**Why:**
- The author wants doors that matter: shut means you can't pass, and a lock is a Test.
- Animals are scenery, not foes: showing a deer leaks nothing a player shouldn't know.
- Variants and sizes are about how the map looks. A variant hangs off a material (marble is a kind of stone, so an
  altar's material decides it), but it is not a material id, so no GameSet version has to keep it for ever.

**Affects:** data/map.json, data/materials.json (`variants`), data/gamesets/emberreach/map.json, app/src/engine (mapRules, mapModel, mapGen, mapArt),
app/src/maps, api/src/map.ts (parseMap, playerViewOfMap), docs/map-model (properties, data-model, inventory, README).
