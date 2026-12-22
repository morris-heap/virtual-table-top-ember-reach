### 2026-12-22 — Many drawn shapes on one map layer (VTTER-269)

**Decision:** Product rules for the companion app's maps ([ADR 0016](../adr/0016-stored-map-shapes.md), amended). No game rule
changes. *Amends* [Map objects drawn from stored shapes](2026-12-15-stored-map-shapes.md), which allowed one shape per object.

1. **A layer** is one Surface, Enclosure, Route, Portal, Static Object or Entity: everything drawn or painted on it, and the
   one type, material, name, notes and set of properties they share. In the stored map, a layer is one object.
2. **The current layer** is the row picked in the Layers panel. It is marked there and named beside the tools. Each shape
   drawn joins it. Adding a layer makes that one current.
3. **Overlapping areas on a layer draw as one**, with no line between them.
4. **One shape can be picked** to move its points or delete it, leaving the rest alone.
5. **Hexes stay the rules.** A layer covers every hex, or for walls every edge, that any of its shapes covers.
6. **A layer is drawn or painted, never both.** Painting hexes on a drawn layer removes its shapes, and drawing on a painted
   layer removes its painted hexes. The editor asks first, both ways.
7. **Limit:** 256 points for all of a layer's shapes together (`shapePointsMax` in `data/map.json`; a rectangle or an ellipse
   counts 2). It was 64 for the one shape.
8. **Map format 3:** `shapes`, a list, replaces `shape`. Older maps are read as layers of one shape, and look and play as before.
   A seed still generates the same map.

**Why:** a river system or an odd-shaped room takes several strokes, and each stroke replaced the one before. 256 points is
about ten 25-point strokes, or 128 rectangles, and 3 to 6 KB, so dozens of full layers still fit the 350 KB limit on a map. A new
format version makes an app that is out of date say so, instead of dropping the shapes it can't read.

**Affects:** `data/map.json`, `app/src/engine/mapModel.ts`, `mapShape.ts`, `mapUnion.ts` (new), `mapPick.ts` (new), `mapArt.ts`,
`mapGen.ts`, `app/src/maps/` (the editor, canvas and Layers panel), `api/src/map.ts`,
[ADR 0016](../adr/0016-stored-map-shapes.md), `docs/map-model/`. VTTER-270 builds on it.
