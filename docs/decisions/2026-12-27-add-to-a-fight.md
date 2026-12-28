### 2026-12-27 — Adding to a fight under way (VTTER-353)

**Decision:** Product rules for the companion app. No game rule changes.

1. **Add is at the end of the turn bar,** for the GM alone, while a fight is under way. Between sessions, and once the fight is over, there is none.
2. **It adds anyone who isn't in the fight:** enemies tapped on the map or picked from a list, characters whose players came late, allies, and
   any number of the adventure's foes and the bestiary's. Everyone picked joins in one step, and one Undo takes them all back.
3. **When a newcomer first acts is the GameSet's** (`arrivals` in `combat.json`): from the next round, which is also what applies when it says nothing,
   or in this one. Emberreach's is the next round. The turn being taken never changes, and nobody joins while the fight waits for a roll or an answer.
4. **Until then they are at the end of the turn bar,** marked as joining next round, for everyone at the table.
5. **An enemy added is shown to the players,** in the same change, as when a fight starts. One that is GM only on the map can't be added.
6. **Counted foes join without a token,** or the GM taps where they go. Placing an enemy from the GM panel still leaves it out of the fight, unless
   *Add to the fight* is ticked there. An enemy's own token on the map offers it too.
7. **A character joins with their live values,** and their allies come with them.
8. **Nobody is in a fight twice,** and the limit of 40 foes counts everyone the change would bring.
9. **The GM can take a foe out of the fight.** Its token stays where it is and isn't marked as defeated. Taking out the last foe ends the fight, so
   the app asks first. Characters and allies can't be taken out.
10. **Players are told only that someone joined or left.** Who else could be added is never sent to them.

**Why:** Cameron asked on 2026-12-25 to be able to add combatants on the fly. It took the GM tab, the Fight panel and a list to bring in a foe that was
already on the map, more for one that wasn't, and a character who came late couldn't join at all.

**Affects:** `arrivals` in `data/gamesets/emberreach/combat.json` and the importer's check, `app/src/engine/gameset/` (`fight.ts`, `order.ts`, `cards.ts`,
`battle.ts`), `api/src/fight.ts` and `handler.ts`, `app/src/useAddFighters.ts`, `AddFighters.tsx`, `useFighterPick.ts`, `TurnBar.tsx`, `MapEnemies.tsx`, `FightTracker.tsx`,
`maps/StageMap.tsx`, [ADR 0020](../adr/0020-fights-on-the-live-table.md). It amends point 5 of
[enemies on the staged map](2026-12-23-enemies-on-the-staged-map.md) and builds on [starting a fight](2026-12-27-start-combat.md).
