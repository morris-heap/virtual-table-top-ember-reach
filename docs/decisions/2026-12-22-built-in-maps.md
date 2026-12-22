### 2026-12-22 — Built-in maps (VTTER-225)

**Decision:** Product rules for the companion app's maps. No game rule changes.

1. **A built-in map is a file in `data/maps/`**, named for its id, for one GameSet. It holds to the same rules and limits as a
   saved map: a test fails unless the file is exactly what `parseMap` makes of it. A new one needs no code.
2. **They are listed once, by the API.** `GET /maps` sends their names and sizes beside the author's own maps, and they never
   count against anyone's `limits.mapsPerUser`.
3. **Any scene of the same GameSet may link one**, in a built-in adventure or an author's own.
4. **On the stage it goes up only with a scene that uses it.** The GM can take it down and put it back during that scene, but
   can't put up one from elsewhere off-script, as they can with their own maps. Players get it through `playerViewOfMap` only.
5. **No route sends a whole built-in map to look at.** A Game's GM gets the one on their stage. Anyone may **copy** one into their
   own maps, secrets included, and the copy counts against the cap.
6. **A renamed map keeps its old id** in its file's `formerIds`. Saved adventures and Games under way read as today's id, tokens
   included.
7. **Its name is not a secret.** Anyone signed in can list it, and players see it under the stage, so keep twists out of it.

**Why:** A built-in adventure needs maps that ship with it. A map gives away as much as a scene's text, so it is served like one:
never bundled into the app, and never whole to a player. Copying is a clear step that suits a GM who wants to change the map, and
it needs no second, read-only map screen.

**Affects:** `data/maps/`, `data/gamesets/built-in-maps.json` (generated), `data/adventure.json` (`mapSources`),
`tools/gameset-guard/shipped.mjs`, `api/src/built-in-map.ts` and the routes that list, save and stage maps, the Maps page, the
adventure editor and the stage picker, `app/scripts/check-bundle.mjs`.
