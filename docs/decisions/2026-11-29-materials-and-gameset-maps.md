### 2026-11-29 — Materials, and maps that belong to a GameSet (VTTER-127)

**In short:** A map is made for one GameSet and takes its properties from it. Enclosures, Routes, Portals and Static Objects have a picked material (default from the type); a Surface's follows its type, Entities have none; the app ships looks, the GameSet says what it does. Later wins: material, type, object. The top ground hides materials under it (a road over ice isn't icy); fire and steam don't.

**Decision:** Product rules for the companion app's maps. No change to the d20 rules, so the rules stay at **v0.4**.

1. **A map is made for one GameSet**, chosen when it is made and never changed. It isn't tied to one Game: many Games
   can play it. Maps made before this are Emberreach's.
2. **A map's properties come from its GameSet** (`data/gamesets/<id>/map.json`). The app reads what a property does
   (costs more to enter, can't be entered, blocks an edge, hides the object) from its definition, never its name.
3. **The author picks a material** for Enclosures, Routes, Portals and Static Objects, next to the type, and each of
   their types has a default. **A Surface's material is fixed by its type** (a Mud Surface is mud) and isn't shown.
   **Entities have none.**
4. **The cartography app ships the materials' looks** (`data/materials.json`). **The GameSet says what each does**,
   and may add its own materials.
5. **What a material gives depends on its use:** `ground` (Surfaces, fill Routes, hex Portals), `barrier` (edge Routes
   and edge Portals), `thing` (Static Objects) and `all`. Enclosures get `all` only.
6. **Later wins:** material, then type, then the object's own value.
7. **The top ground hides the materials under it.** A road over ice isn't icy. A property from a type, the object or
   weather still applies. On one layer a bridge or ford beats the rest, then the later object. An Entity standing on
   lower ground (a swimmer) meets that ground. **Fire and steam are airy:** they hide nothing and are never hidden.
   Something made of **None** hides nothing.
8. **Icy** is a new map property that makes a hex Difficult, so a road laid over ice can still be icy.
9. **A material may only give a property its GameSet marks for materials.** Never Hidden, Hazard, Use or Starts open.
10. **Reactions** (fire melting ice) have a reserved place on a material. None exist, and none run. "Fire melts ice"
    would be a new Emberreach rule.
11. Custom materials made by authors are VTTER-142, and each GameSet's own object types are VTTER-141.
12. **Generated maps draw walls and passages as Routes.** A maze is Path Routes with edge-Route walls on them: one way
    between any two cells, and its corners can be cut. **A cave or a dungeon is chambers joined by passages:** one
    Enclosure that covers no hexes holds Tunnel Routes (each with its ends, linked to the two chambers it joins), the
    chambers (Caverns or Rooms) and the walls. No floor Surface lies underneath; a Surface is only for ground that
    differs. Nothing is painted where there is only rock, and the outer ring of hexes stays empty.
    Walls are drawn along the smoothed outline of the floor, a Route's included, and a Route with walls along it is
    drawn as an area.
13. **Start and Exit are Portals** on a hex, drawn as tokens. Older maps' Start and Exit become Portals when read.
14. **Rooms are drawn square.** A Room, Bedroom, Hall, Common room, Bathhouse or Kitchen painted as a rectangle of columns
    and rows is drawn with straight sides. **Hallways** (a new Route type) are drawn as straight runs along rows and
    columns, and generated dungeons use them, turning once between rooms. Caves keep winding Tunnels. Only the drawing
    changes: walls still block on their hex edges.

**What changes on existing maps:** maps already generated keep their solid rock. A road or other solid ground
laid over sand, mud, rubble, snow, ice or water no longer takes that ground's effect. Rules resolve as before otherwise.

**Why:**
- Ice in one game isn't ice in another, so what a substance does is the game's data.
- A road laid over ground replaces it underfoot. The map stores only the material's name, so the item limit is unaffected.
- Fire over mud still burns and the mud is still Difficult, as paper test (b) says.

**Affects:** data/map.json (schema 2, default materials, Hallway type, Start and Exit as Portals, properties moved out), data/materials.json and
data/gamesets/emberreach/map.json (new), app/, api/, docs/map-model/, docs/object-model/README.md, docs/adr/0011 and
0014, CLAUDE.md, the whiteboard. Replaces the 2026-11-27 plan that material is appearance only, and amends the art
decision: a picked material changes an object's texture and color.
