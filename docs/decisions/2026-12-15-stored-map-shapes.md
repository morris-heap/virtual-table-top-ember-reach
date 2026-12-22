### 2026-12-15 — Map objects are drawn from stored shapes, with the hex grid fitted under them (VTTER-216)

**In short:** Rules unchanged. An object may store its drawn shape (rect, ellipse, polygon on a Surface, Enclosure or fill Route; a wall line on a wall or fence), drawn exactly. `at` stays the rules layer, worked out from the shape: hexes whose centres are inside; edges a wall's line crosses an odd number of times between the two hex centres. Fog and sight follow hexes. Painting hexes drops the shape after a warning. No angle snapping; doors on whole edges. The Dungeon generator stores its rooms', hallways' and walls' shapes. ≤ 64 points per shape. [ADR 0016](../adr/0016-stored-map-shapes.md).

**Amended 2026-12-22 (VTTER-269):** a layer holds many drawn shapes, with one limit of 256 points for all of them
([decision](2026-12-22-many-shapes-per-layer.md)). That replaces §1's one shape per object and the limit in §6.

**Decision:** Product rules for the companion app's maps ([ADR 0016](../adr/0016-stored-map-shapes.md)). No change to
the d20 rules, so the core rules and GM guide keep their versions. *Amends* [Maps drawn as art](2026-11-27-maps-drawn-as-art.md)
§2 (each object traced from its hexes) for objects with a stored shape.

1. **A drawn shape:** an object may store the shape it is drawn as: a rectangle, an ellipse (or circle) or a polygon on
   a Surface, an Enclosure or a fill Route, and a wall line (one or more pieces) on a wall or fence. It is drawn exactly,
   at any zoom. Objects without one draw as before.
2. **Hexes stay the rules.** The hexes under an area are those whose centres are inside it; a wall line blocks the hex
   edges it crosses (an odd number of times between the two hex centres). Movement, walls, doors, fog of war and
   triggers read the hexes, as always. Fog and sight follow the hexes, not the drawing.
3. **The editor** has four shape tools for the selected object: Rectangle (drag), Ellipse (drag, Shift for a circle),
   Polygon (tap the corners, close on the first or double-click) and Wall line (tap the points, double-click or Enter to
   end, tap the first point to close). Select shows handles to drag. The hexes or edges a selected shape covers are
   tinted. Painting or erasing hexes on a shaped object asks first, then drops the shape.
4. **Walls at odd angles don't snap**: the tint shows the staircase of edges they block. **Doors stay on whole hex
   edges**, drawn on the wall line.
5. **The Dungeon generator** stores each room's and straight hallway's rectangle, and each of their walls as a line along
   it. A slantwise step where a hallway's end meets a room's corner, open in the hexes before, is now blocked where the
   drawn walls meet; the hallway's straight opening stays. Grottos, tunnels, caves and mazes keep their natural look.
6. **Limits:** at most 64 points per shape (`shapePointsMax` in `data/map.json`). The API checks every shape field by
   field.

**Why:** every VTTER-213 drawing bug came from guessing an outline from hexes, and authors couldn't draw round, angled or
L-shaped rooms at all. Keeping the hexes as the rules layer leaves every rule, fog of war and the player's view
unchanged. Answers to the ticket's questions: rectangles, circles and ellipses, polygons and straight wall lines first;
painting hexes drops the shape after a warning; no angle snapping; fog follows the hexes; doors on whole edges.

**Affects:** `data/map.json`, `app/src/engine/mapModel.ts`, `mapShape.ts` (new), `mapArt.ts`, `mapGen.ts`,
`app/src/maps/MapCanvas.tsx`, `MapEditor.tsx`, `api/src/map.ts`, [ADR 0016](../adr/0016-stored-map-shapes.md),
`docs/map-model/` (data model, paper test (e), inventory).
