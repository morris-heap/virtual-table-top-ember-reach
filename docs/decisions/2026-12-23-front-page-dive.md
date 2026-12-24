### 2026-12-23 — The front page scrolls through a scene (VTTER-321)

**Decision:** Product rules for the companion app. No game rule changes.

1. **The page a visitor sees scrolls through a 3D scene**, from the sky, down a whirlpool, to a card table on the sea bed.
   Cameron approved it as the front page "for now".
2. **Its words, pictures and choice of scene are the GameSet's** (`landing.dive` in `about.json`). The scenes ship with the app,
   as map textures do. A GameSet with no `dive` gets the plain landing page.
3. **The words never wait for the scene.** The page is ordinary text over a still picture, and reads the same with no 3D, with
   data saving on, or while the scene loads. Someone who asked for less motion gets still pictures.
4. **Sound is off until asked for**, and nothing of it is downloaded before then. The motion can be paused.
5. **The scene has a budget** ([sea dive](../art/sea-dive/README.md#the-budget)). Measure after every addition.
6. **No pictures from The Pocketwarden on the front page** for now.

**Why:** the old page told a story the lore had replaced and showed nothing of the game.

**Affects:** `data/gamesets/emberreach/about.json`, `app/src/front/`, `app/src/Landing.tsx`, `app/src/engine/about.ts`,
`app/public/landing/`, the importer's section check.
