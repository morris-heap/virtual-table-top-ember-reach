### 2026-12-25 — Your dice live on the stage (VTTER-345)

**In short:** Rules unchanged. Your dice sit in a tray at the bottom of the stage, ready at any time. The Dice tab only has their settings.

**Decision:** Product rules for the companion app.

1. **The tray is always there**, whatever is staged, in a fight or out of one, on anyone's turn and between sessions, with any tab open. Which
   dice are in it is the GameSet's (`dice` in `table.json`), and a GameSet with none has no tray.
2. **Tap a kind to add one**, and tap its count to take one out. Press Roll, or grab the dice lying above the tray and fling them. A tap on
   those dice does nothing. After a roll, what you picked is still there.
3. **Only you see what is in your tray.** Others see dice when they are thrown.
4. **The map goes on working.** Only the tray and its dice take the pointer. The stage is taken over from the moment you pick the dice up until they
   leave your hand. This amends "dice in your hand" in [dice thrown by hand](2026-12-22-dice-thrown-by-hand.md), which still holds for a roll the
   game asks for.
5. **It covers nothing you need.** A prompt, the slide controls, the token list and the zoom buttons move up for it, a whole map is fitted above it, and
   dice land above it. A roll's result stays at the top of the stage.
6. **Dice the game asks you to throw take its place**, and it comes back with what you had picked. It is put away while the GM looks at the players' view.
7. **It folds to one button**, and each device remembers that. It starts folded on a phone and in a window 900 pixels wide or less.
8. **Without 3D or motion** there is nothing to grab, and Roll shows the faces.
9. **The Dice tab** keeps throwing by hand when asked, dice rolling across the stage, sound and colors.

The API still rolls: a fling changes how dice tumble, never what they show.

**Why:** Dice were two taps away behind a tab, and holding them locked the map. Cameron asked for them on the stage on 2026-12-24 and approved the
mock-up that day.

**Affects:** `app/src/StageTray.tsx`, `app/src/StageDice.tsx`, `app/src/TableDice.tsx`, `app/src/useStageTray.ts`, `app/src/dice/stageScene.ts`,
`app/src/maps/MapCanvas.tsx`, `app/src/GamePage.tsx`, `app/src/index.css`. [ADR 0023](../adr/0023-dice-thrown-at-the-table.md) has how a throw works.
