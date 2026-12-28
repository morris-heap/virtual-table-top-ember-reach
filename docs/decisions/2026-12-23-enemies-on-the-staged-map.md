### 2026-12-23 — Enemies added to and taken off the staged map (VTTER-305)

**In short:** The GM adds enemies to the map on the stage, takes them off, puts them back and resets them, during a Game. It is
table state: the saved map, and any other Game that uses it, never change. No game rule changes.

**Decision:**

1. **What can be added is the GameSet's:** its entity types that can fight and whose `ref` names an enemy (`pieces.names` in `map.json`),
   as any foe of the adventure or of the GameSet's bestiary. A game with no such type shows no controls.
2. **An added enemy is hidden until the GM shows it,** and then follows every rule of an enemy token. It goes to the hex the GM taps, or
   the nearest free one. Several spread out from there. Twins are numbered, and nobody's number changes as others come and go.
3. **The GM can take off any foe or NPC, never a character.** One that came with the map can be put back, hidden. One that was added is gone.
4. **Reset puts every enemy back as the map was saved,** hidden, after asking. The characters stay where they are.
5. **Adding an enemy during a fight doesn't put it in the fight,** because everyone at the table sees who is in one. The GM brings it in,
   and it draws cards from the next round, as foes that arrive later do. Its name there is the stat block's, never the author's own name for the token.
   *Amended 2026-12-27 ([VTTER-353](2026-12-27-add-to-a-fight.md)): the GM may add it as it is placed, and one that joins is shown.*
6. **A foe whose token is taken off leaves the fight,** and isn't marked as defeated. The fight is over if it was the last one. It waits for the
   end of its turn, and for the session to resume. An ally stays its character's ally, and in the fight.
7. **A player is never told** of an added, hidden or removed enemy: not in the view, the log, the last change or a refusal.
8. **At most 100 added tokens in a Game** over all its maps (`limits.addedTokens` in `data/map.json`), so the live item stays small.

**Why:**
- The GM had to edit the saved map, which every other Game shares, to make a fight harder or to drop a foe the story had dealt with.
- Joining a fight by itself would give away a hidden enemy.

**Affects:** `api/src/live.ts`, `live-pieces.ts`, `fight.ts`, `handler.ts`, `app/src/engine/pieces.ts`, `app/src/engine/gameset/fight.ts`,
`app/src/MapEnemies.tsx`, `FightTracker.tsx`, `maps/StageMap.tsx`, `data/map.json`, [ADR 0017](../adr/0017-live-shared-table.md),
[ADR 0020](../adr/0020-fights-on-the-live-table.md).
