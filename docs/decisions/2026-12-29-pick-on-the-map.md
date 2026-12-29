### 2026-12-29 — Who an action is aimed at is picked on the map (VTTER-375)

**In short:** With a map up, choosing an action asks you to tap a token. No list of the fighters on the map shows.

**Decision:** Cameron asked for point 1 on 2026-12-29. The rest is how the app does it.

1. **You tap a token in range.** Those the action can't reach are marked, and a tap on one says why.
2. **The map comes close** on whoever acts and those who can be tapped, and goes back when the pick is over.
3. **A fighter with no token on the map** is named under *Not on the map*, folded away. It is open only when nobody on the map can be tapped. For
   a player this includes a foe whose token isn't shown to them, which reads the same as having none.
4. **With no map up,** everyone is listed as before.
5. **On a small screen** the bar along the bottom says what to tap, in the place of what is left to spend, and the GM's stage buttons and the dice tray
   leave the map until the pick is over. The cards, the chips and End turn stay.
6. **An attack written by hand is known by its weapon's name,** by the longest example in the GameSet that fits, run together or at the end of a
   word: a longsword is a sword, and a sword is no longer taken for a short sword.

**What doesn't change:** who is in range is the API's answer, and an attack whose range the app can't tell may still be aimed at anyone
([VTTER-240](2026-12-23-attacks-keep-their-range.md)).

**Why:** One fighter with no token brought back the whole list, which on a phone left no map to tap.

**Affects:** `app/src/useAim.ts`, `TurnStrip.tsx`, `FightTracker.tsx`, `GamePage.tsx`, `maps/StageMap.tsx`, `engine/gameset/attacks.ts`, `app/CLAUDE.md`.
