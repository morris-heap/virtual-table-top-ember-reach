### 2026-12-15 — The map editor's Simple mode (VTTER-120)

**Decision:** Product rules for the companion app's map editor. No change to the d20 rules, so the core rules stay at
**v0.32** and the GM guide at **v0.9**.

1. **Two modes, one map.** The editor opens in **Simple** mode. **Advanced** is the editor as it was (kinds, types, the
   layer tree, `on` stacking, covers, links, GM-only switches, shape tools), unchanged. Both edit the same stored map, so
   switching never copies or loses anything. The editor remembers the last mode on that device.
2. **Brushes come from data.** The palette is `brushes` in `data/map.json` (Floor, Wall, Door, Water, Mud, Rubble,
   Trees, Start, Exit), plus a built-in Eraser. Each brush paints one type, with that type's defaults. Simple mode never
   shows the words kind, Enclosure, Portal or Route.
3. **Tap selects, drag paints.** There is no Select, Paint or Erase switch. A tap with Start or Exit on open ground puts one
   down. With no brush in hand, a drag pans.
4. **Strokes join what they touch.** A stroke grows an object of its brush's type that it touches (inside or beside it,
   or for an edge brush, sharing a corner) on the same layer, and merges every such object into the oldest. What sat on
   or linked to a merged object moves to the one it joined. A stroke that touches none makes a new object, on the
   highest Enclosure under where it starts. **An object with a drawn shape is closed** (ADR 0016): a brush never grows
   or merges it, so a stroke beside a generated room makes a new object, and its hexes and shape never disagree.
5. **The Eraser peels one layer.** A stroke erases from the top object where it starts and stays with that object, so
   one drag never cuts through every layer. Started on a wall or door, it erases edges. An object left with nothing goes.
   Erasing from a drawn shape drops the shape, after asking, as Advanced does.
6. **Plain words first.** Tapping something shows what acts now, in the words of `plainWords` in `data/map.json` (for
   example "Difficult: costs 2 to enter", the 2 from `data/core.json` `movement`). Everything else sits behind "More".
7. **Templates to start from.** The New map form lists the generators first, then templates (`data/map-templates.json`:
   Tavern, Crypt, Forest road), then a blank map. A template comes at its own size and must pass the API's checks.
8. **Player preview**, in both modes, shows the map through `playerViewOfMap` in `api/src/map.ts`, the same function the
   API will serve players with, and edits nothing.

**Why:** Authors who aren't map experts want to paint with familiar brushes instead of learning the layered model.
Building Simple mode on the same model keeps one stored format, one set of checks, and a way up to Advanced.

**Affects:** `data/map.json` (`brushes`, `plainWords`), `data/map-templates.json`, `app/src/engine/mapBrush.ts`,
`app/src/maps/MapEditor.tsx`, `app/src/maps/SimpleTools.tsx`, `app/src/maps/MapCanvas.tsx`, `app/src/maps/Maps.tsx`,
`app/src/maps/PropertyPanel.tsx`, [map model README](../map-model/README.md).
