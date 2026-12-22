### 2026-12-18 — Scenes for play, and the stage (VTTER-222)

*Amended 2026-12-22: read-aloud text is never shared with players on screen ([entry](2026-12-22-players-see-the-stage.md)). The editor offers images and slide decks too
([entry](2026-12-22-scene-images.md)).*

**In short:** Rules unchanged. A scene has read-aloud text, GM notes (never to a player), checks (Attribute, skill, a listed DC, single/group/contest, label), rewards (treasure, item, note), foes and NPCs by id, and one stage item: a map, an image, slides or nothing (editor: map or nothing until VTTER-223). An old scene's `text` reads as GM notes. A map a scene uses can't be deleted. The stage is on the live table: only the GM moves it; a scene puts up its map, or the GM picks another own map or none. Players don't learn the scene. `GET /games/:id/stage/map` gives the GM the whole map, everyone else `playerViewOfMap`.

**Decision:** Product rules for the companion app. No change to the d20 rules.

1. **A scene holds what the GM plays it from:** read-aloud text (the GM reads it out, VTTER-221),
   GM notes (never sent to a player), checks, rewards, its foes and NPCs by id (as before), and one stage item. Limits are
   in `data/adventure.json`.
2. **A scene saved with one `text` field reads it as GM notes**, never as read-aloud text, so nothing written for the GM
   alone is shown to players by the change. The API does this on every read and save, and on the built-in files; the app
   does the same for an imported file. Nothing rewrites the table in bulk.
3. **A check** is an Attribute, a skill (or none), a DC from `data/core.json` `difficulties`, a kind (single, group,
   contest) and a short label for the GM. The GM calls it in one click (VTTER-228). Its DC never leaves the GM's view.
4. **A reward** is a kind (treasure, item, note) and a line of text, GM-only until handed out (VTTER-156).
5. **One stage item per scene**, the author's pick: one map, one image, a slide deck, or nothing. Nothing requires a
   combat scene to have a map. The editor offers a map or nothing until scene images arrive (VTTER-223); the API already
   accepts the image and slide shapes. A map is one of the author's **own** maps by bare UUID, or a built-in one
   (*amended 2026-12-22, VTTER-225:* [built-in maps](2026-12-22-built-in-maps.md)).
6. **A map a scene uses can't be deleted** (409, naming the adventures). Pick another stage item there first.
7. **The stage is part of the live table** (ADR 0017): the scene the GM moved to and the map on the stage. Only the GM
   changes it. Moving to a scene puts up that scene's map, or clears the stage; the GM can put up another of their own
   maps, or none, off-script. Only the GM sees which scene is current: a player learns only whether a map is up.
8. **`GET /games/:id/stage/map`** serves that map to members through the member pointer: the whole map to the GM,
   `playerViewOfMap` to everyone else (no GM-only or Hidden objects, no NPCs or foes, no notes). This is the Game map
   route the 11-27 *Maps ship before chapters* decision held back for chapters; chapters (VTTER-75) still come later.

**Why:**
- *The Pocketwarden* is the MVP, and a table needs read-aloud text apart from the GM's secrets, checks ready to call, and
  a map that every member sees as soon as the GM moves on.
- Putting the stage on the live item gives it the change numbers, the 409 on a stale change and the nudge that the live
  table already has, and keeps one filtered REST read per audience.
- Reading old text as GM notes is the only safe default: the author wrote it for themselves.

**Affects:** data/adventure.json, api/ (adventure parser, migrate.ts, built-in.ts, live state and store, handler: the
stage change, `/games/:id/stage/map`, map delete and adventure save checks), app/ (adventure editor, scene views, Game
page stage), [ADR 0017](../adr/0017-live-shared-table.md), [ADR 0011](../adr/0011-layered-map-objects.md), CLAUDE.md.
