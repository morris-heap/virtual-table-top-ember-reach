### 2026-12-22 — Players see the stage, never the scene (VTTER-221)

**Decision:** Product rules for the companion app. No change to the d20 rules.

1. **A scene's title is never shown to a player** at a GM's table, reached or not.
2. **Read-aloud text is for the GM to read out.** It isn't shown to players, and there is no button to share it. For now only
   a solo player, who has no GM, sees it on screen.
3. **Moving to a scene shows players only what is on the stage:** whatever the GM prepared for that scene, which can be a map,
   an image or slide images (VTTER-223), or nothing.
4. The API enforces it: a player's Game, live table and table log hold no scene title, id or text.

This settles what [Scenes for play, and the stage](2026-12-18-scenes-for-play.md) left to VTTER-221, which first asked for
titles and shared text to be sent to players.

**Why:** the GM tells the story, and the screen shows what the characters see. A title can give the story away, and text
on screen gets read ahead of the GM's voice.

**Affects:** api/ (tests; the player view already sent none of it), app/ (the Game page's and the scene editor's wording),
[ADR 0006](../adr/0006-games.md). VTTER-156 and VTTER-233 still mention shared read-aloud text and need to follow this.
