### 2026-12-23 — Running an adventure scene by scene (VTTER-156)

**In short:** The GM goes to any scene, or improvises one, and nothing refuses it. Ending a scene ends what lasted it and moves the scene tracks once. Players only ever see the stage.

**Decision:** Product rules for the companion app. No change to the d20 rules.

1. **The written order is prep, not a track.** The GM's panel offers the next scene, the one an improvised scene left, and every
   other. No move is refused, and none is forced.
2. **An improvised scene lives in the Game, never in the adventure.** It has a title, read-aloud text and GM notes, and clears the
   stage. The GM can reword it, go back to it, and put a map of their own up in it. A Game keeps at most 10
   (`limits.maxImprovisedScenes`), and they go when the adventure ends.
3. **Ending a scene is its own step.** It ends a fight left in it, takes away what the GameSet says lasts a scene (`sceneEnd` in its
   `adventure.json`) and lets the GM offer a rest. Moving on does it too, unless the GM unticks that. Moving scene without ending
   it leaves everything as it was, fight included.
4. **A scene track moves once for each scene**, written or improvised, however often the GM ends or returns to it. How far is
   `sceneEnd` on the adventure's own counter.
5. **Emberreach clears Hidden at a scene's end and nothing else.** The rules don't say that other conditions end. The GM is reminded of
   a swallowed mineral, Veil, Ward of Flame and a Quarry mark, which the app doesn't track. Chips stay with each character.
6. **A fight's foes** come from the scene in one step, or from the adventure's foes and the GameSet's ready-made ones.
7. **The last written scene offers the adventure's end**, and the GM can end it from any scene.
8. **Players are told only that the stage changed or that the scene ended.** A scene's title, text, notes and id, and that it was
   improvised, are the GM's alone ([players see the stage](2026-12-22-players-see-the-stage.md)).

**Why:**
- Players go where the author never thought of. A GM who has to fight the app to follow them stops using it.
- A counter that moved twice for one scene would punish the GM for looking back.

**Affects:** `api/src/scenes.ts`, `app/src/engine/sceneRun.ts`, `app/src/ScenePanel.tsx`, `data/adventure.json` (limit),
`data/gamesets/emberreach/adventure.json` (0.35.11), `data/adventures/pocketwarden.json`,
[ADR 0017](../adr/0017-live-shared-table.md), VTTER-156. No rules text.
