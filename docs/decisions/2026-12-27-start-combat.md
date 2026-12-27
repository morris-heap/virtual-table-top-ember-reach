### 2026-12-27 — Starting a fight with one button (VTTER-352)

**Decision:** Product rules for the companion app. No game rule changes.

1. **Start combat is on the GM's stage,** whichever panel is open, while no fight is under way. A GameSet with no fights has no button, and
   between sessions there is none.
2. **In a scene with enemies, one press starts the fight** with them and every character. Those standing on the map join as their tokens. Any
   the scene lists that aren't on it join without one.
3. **The enemies it starts with are shown to the players,** in the same change, so Undo hides them again. An enemy that is GM only on the map
   can't be shown: it stays out until the GM brings it in. One that is already out, or on the characters' side, doesn't join by itself.
4. **With nobody in the scene, or once it has ended, the GM picks.** Tapping an enemy's token on the map picks it, and tapping it again lets it go.
   A list has the same pick, and with no map to tap it counts out the adventure's foes and the bestiary's. Those picked are shown too.
5. **It asks first** when the map has more of an enemy than the scene lists (none of that kind is picked), or when the GameSet has a setup choice
   that the Game's settings don't answer.
6. **Choose who,** beside the button, opens the pick with the scene's enemies already in it.
7. **Players see nothing while the GM picks.** Nothing is sent until the fight starts, and one left out is never sent to them.
8. **The Scene panel has no start button any more.** The Fight panel's form stays, folded, for anything else. It doesn't show anyone's token.

**Why:** Cameron asked on 2026-12-25 for a single button, and decided then that hidden enemies of the scene are shown and join. The ticket left three
points to planning (showing those picked by tapping, *Choose who*, and more tokens than the scene lists), and this takes its suggestions.

**Affects:** `api/src/fight.ts` (`show` on `start`), `app/src/useStartCombat.ts`, `app/src/StartCombat.tsx`, `app/src/FightFields.tsx`,
`app/src/engine/fightStart.ts`, `app/src/FightTracker.tsx`, `app/src/ScenePanel.tsx`, [ADR 0020](../adr/0020-fights-on-the-live-table.md). It builds on
[defeated fighters on the map](2026-12-23-defeated-on-the-map.md) and [enemies on the staged map](2026-12-23-enemies-on-the-staged-map.md).
