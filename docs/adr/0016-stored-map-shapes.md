# ADR 0016: Map objects drawn from stored shapes, with the hex grid fitted under them

- **Status:** Accepted (2026-12-15). *Amended 2026-12-22 (VTTER-269):* an object, now called a **layer**, holds many drawn
  shapes. See [the amendment](#amendment-2026-12-22-many-shapes-on-one-layer-vtter-269).
- **Jira:** VTTER-216. Amends [ADR 0011](0011-layered-map-objects.md) (the map object model) and the decision
  [Maps drawn as art](../decisions/2026-11-27-maps-drawn-as-art.md) §2. Follows VTTER-213.

## Context

An object's only shape was its hexes (or hex edges). The canvas traced the zigzag around them and guessed an outline:
straight sides where it found rectangles (`squareOf`, `runSquares`, `shapeParts` in `app/src/engine/mapArt.ts`), smooth
curves elsewhere. Every drawing bug in VTTER-213 came from that guess: rooms drawn rounded where the shared outline also
ran round a grotto, stubs of wall at hallway mouths, a shared wall poking past the shorter room's corner. VTTER-213
patched the guess, but the generator knew each exact rectangle and threw it away. And an author couldn't draw a round
chamber, a diagonal wall or an octagonal shrine at all.

## Decision

1. **An object may store its drawing shape** beside its hexes, in hex units (a hex's circumradius is 1) rounded to
   0.01: a `rect`, an `ellipse` or a `poly` on a Surface, an Enclosure or a fill Route, or a `line` of one or more
   pieces on an edge Route (`shapes` and `shapeKinds` in `data/map.json`). It is optional, so saved maps draw and play as
   before, with no migration and no schema version bump. At most `shapePointsMax` (64) points.
2. **Hexes stay the rules layer** (ADR 0011, 1 hex = 1 zone). The app works out `at` from the shape whenever the shape
   changes (`app/src/engine/mapShape.ts`) and stores both. Movement, terrain, walls, doors, fog of war, triggers and
   `playerViewOfMap` read only `at`, unchanged.
   - An area covers each hex whose centre is inside it or on its outline.
   - A wall line blocks each hex edge whose *probe* crosses one of its pieces an odd number of times. The probe runs
     between the centres of the two hexes the edge separates (on the map's border, to where the missing centre would
     be). Once puts the hexes on opposite sides; twice, the wall only clips past a corner. For a closed piece this is
     exactly "one hex inside, one outside". A crossing at a vertex counts for one side only, the same way every time.
3. **The canvas draws a stored shape as it is**: no tracing, rounding, noise or snapping. Walls are drawn along their
   line, and a door or window on a drawn wall is laid on the line. A hand-painted wall beside a drawn room is pulled
   onto the room's outline. Objects without a shape draw exactly as before.
4. **Hexes and shape never disagree.** Painting or erasing hexes by hand drops the shape (the editor asks first). The
   editor's shape tools (Rectangle, Ellipse, Polygon, Wall line) and corner handles set the shape and `at` together.
5. **Fog of war and sight follow the hexes**, as ADR 0011 §4–5 already decides. Walls don't snap to angles that fit the
   grid; instead the editor tints the hexes and edges a selected shape covers. Doors stay on whole hex edges.
6. **The API checks the shape field by field** (a known sort, on a kind that may carry it, finite numbers inside the
   map's frame, the point limit, no other fields) and **does not work `at` out again**. It would have to port the
   geometry, and a mismatch would only spoil the author's own drawing: the rules read `at`, which the API checks as
   always. A player's view still never includes a GM-only object, and a shape reveals no more than that object's `at`.
7. **The Dungeon generator stores the rectangles it builds**: each room and straight hallway, and each of their walls as
   a line along that rectangle, broken where a hallway opens in, another room shares the side, or a grotto's tunnel
   comes in. Rectangles sit 0.3 of a row below each row line (not ¼), so no corner lies on the line between two hexes
   outside the room. Grottos, their tunnels, caves and mazes stay unshaped.

## Amendment 2026-12-22: many shapes on one layer (VTTER-269)

A layer is one object of the map. One shape each made a river system or an odd-shaped room impossible to build from
several strokes, because each stroke replaced the last. This changes §1, §3, §4 and §6 above; the rest stands.

1. **`shapes` replaces `shape`**: a list, in the order drawn, never empty. The map format goes from version 2 to **3**, and
   the app and the API read an older map's `shape` as a list of one. An app from before this change refuses a version 3 map
   ("update the app") instead of dropping the shapes it can't read.
2. **`at` is the union**: every hex, or for walls every edge, that any of the shapes covers. Each shape is worked out alone,
   so two wall lines crossing the same edge still block it.
3. **Overlapping areas are drawn as one.** `unionRings` (`app/src/engine/mapUnion.ts`) works out the one outline round them,
   holes included, when the layer changes, not on every frame. One shape alone is drawn exactly as before.
4. **`shapePointsMax` is now 256, for all of a layer's shapes together** (it was 64 for the one shape). That is 3 to 6 KB
   for a full layer; the 350 KB limit on the map still applies. The API counts the points; the editor refuses a shape that
   doesn't fit and says why.
5. **A layer is drawn or painted, never both.** Painting drops every shape and drawing drops the painted hexes. The editor
   asks first, both ways.

Considered and rejected: **keeping `shape` and adding `shapes` beside it** (two places for one thing, and an older app would
silently drop the rest); **filling each shape by itself** (it leaves outlines and hairline seams inside the layer); **a
polygon library** (the one operation needed is about 100 lines, and its test checks 300 random mixes of shapes).

## Consequences

- Generated dungeons draw with no stubs, hooks or rounding. Every walled edge is still blocked. Where a hallway's end
  hex meets a room's corner hex slantwise, the drawn walls meet, so that diagonal step is now blocked too; the hallway's
  straight opening stays. That is a change to the generator's layout, not to a game rule.
- A Large generated dungeon is about 22 KB bigger (about 85 KB of the 350 KB limit).
- A diagonal wall blocks a staircase of edges, which can sit a little either side of the drawn line. The tint shows it.
- **Fog of war (VTTER-111) must clip or drop `shapes`** as well as filter hexes: today a player receives a visible
  object's whole shapes, which cover no more than its `at`, but under fog an outline would show hexes not yet explored.
- The drawing code keeps both paths: exact shapes, and the traced guess for objects without a shape (hand-painted
  ground, caves, grottos).

## Alternatives considered

- **Replace hexes with shapes in the rules** (sight and movement on polygons). Rejected: it changes every rule that
  reads the map, fog of war included, and the scope lock keeps rules automation on the hex grid.
- **Let painted hexes override a shape** and keep both. Rejected: the drawing and the rules would disagree.
- **Snap walls to grid angles.** Rejected for now: it limits what authors can draw. The tint shows what a wall blocks.
- **Re-derive `at` in the API.** Rejected: it would mean porting the geometry for no gain in safety, as above.
