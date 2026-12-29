### 2026-12-26 — The grid stays on when you want it (VTTER-346)

**In short:** Rules unchanged. A Grid button beside the zoom buttons keeps the grid over the stage's map. It is each person's own choice.

**Decision:** Product rules for the companion app.

1. **On keeps the grid over the whole map**, whoever's turn it is and whichever map is up. **Off** is as before: the grid still appears by itself
   while you move, aim or place something. It starts off.
2. **It is each person's own**, the GM's and players' alike. It changes nobody else's screen, and each device remembers it. The map editor
   remembers its own Grid button apart from the table's.
3. **It can't give anything away.** The grid covers every hex of the map, blank or not, and is drawn from the map's size alone.
4. **The grid is the one the map's GameSet uses.** A map with no grid has no button. Choosing hexes, squares or none for a map is VTTER-327.
5. **Each line is a dark and a pale one together**, so it reads on light and dark ground. It lies over the ground and bridges, under walls, doors and tokens.
   *Amended 2026-12-29 ([VTTER-374](2026-12-29-one-turn-bar.md)):* it lies over walls and doors too, under tokens.

This adds to point 5 of [maps drawn as art](2026-11-27-maps-drawn-as-art.md): the grid is still hidden for viewing until you ask for it.

**Why:** Players want to count spaces at some moments and enjoy the art at others. Cameron asked for it on 2026-12-24 and approved the mock-up that day.

**Affects:** `app/src/useGridChoice.ts`, `app/src/maps/StageMap.tsx`, `app/src/maps/MapCanvas.tsx`, `app/src/maps/MapEditor.tsx`,
`app/src/engine/mapView.ts`, `app/src/engine/pieces.ts`, `app/src/index.css`. No API change.
