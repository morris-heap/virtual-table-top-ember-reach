### 2026-12-22 — An audio property on map layers (VTTER-290)

**Decision:** Product rules for the companion app's maps. No game rule changes.

1. **`audio` is a kind of property value**, next to flag, number, text, enum and object. Any GameSet's `map.json` can declare a
   property with it. Emberreach and Fissionbreak each have one, called
   Audio, with the id `audio-file` (the guard would read a property called `audio` as a game word in shared code).
2. **The value is an `https` link** to an audio file, or blank until the author fills it in. The app and the API both refuse
   anything else, and a link with a sign-in in it.
3. **The author plays it in the map editor.** Nothing is fetched from the link until they press play.
4. **A player never receives the link.** The API takes every audio property out of the player view.
5. **It only describes.** It has no trigger, and nothing plays by itself.

**Why:** Cameron asked for a property whose type is audio and whose value is the file to play. Uploading files, and playing them
to the table, need private storage and a shared play button, which VTTER-283 plans. A file's name can give a scene away
("boss-reveal.mp3"), and a link makes each player's browser contact someone else's server, so players get nothing until the GM
can choose to play it.

**Affects:** `data/gamesets/emberreach/map.json`, `data/gamesets/fissionbreak/map.json` (published in
Emberreach 0.35.3 and Fissionbreak 0.1.2), `api/src/map.ts`,
`app/src/engine/gameSets.ts`, `app/src/engine/mapModel.ts`, `app/src/maps/PropertyPanel.tsx`, `docs/map-model/`.
