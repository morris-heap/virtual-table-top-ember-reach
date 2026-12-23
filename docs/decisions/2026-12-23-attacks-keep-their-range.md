### 2026-12-23 — Attacks keep to their range on the map (VTTER-240)

**In short:** GM guide **v0.13** (core rules stay at v0.37). A foe's attack reaches Reach unless its stat block says otherwise. In the
app, whoever acts picks a target by its token, and nobody attacks out of range on a map, the GM included.

**Decision:** The rule in point 1 was approved by Cameron on 2026-12-23. The rest is how the app applies the ranges we have, as the
ticket asks.

1. **A foe's attack reaches Reach unless its stat block says otherwise:** *(Near)* or *(Far)*, or a ranged weapon.
2. **Range is counted in hexes between the two tokens**, in the GameSet's bands (`pieces.ranges` in `map.json`). How far each action
   goes is the GameSet's too: `aims` in `combat.json`, with the weapon's `range` in the version's tables.
3. **Out of range is refused for everyone, with no override for the GM.** They move the token instead. The API decides, and
   the app shows the same answer first: who can be picked, and why the others can't.
4. **What the app can't tell, it allows, and says so:** no map up, a fighter with no token, or a line on the sheet that names no known weapon.
5. **An area is placed on the map**, and the API works out who is in it. It catches only tokens its user may see.
6. **A hidden token is treated exactly like no token**, in what a player is offered and in every refusal, so neither tells of it.
7. **Everyone sees an arrow from the attacker to each target** whose token they are shown, until the turn moves on.
8. **No line of sight and no cover.** Those stay the GM's to judge.

**Why:**
- The bestiary writes *(Near)* or *(Far)* only on foes that hit from a distance, so the rest already read as melee. At Near by default, foes would hit
  characters with melee weapons from 2 hexes away before they could hit back. To-hit and damage odds don't change.
- With three foes alike, a list of names doesn't say which one stands in front of you.
- A refusal that named a hidden foe's distance would give it away.

**Affects:** `rules/gm-guide.md` §2, `playtest/v0.32/`, `README.md`, `data/gamesets/emberreach/combat.json` and version 0.35.16,
`tools/importer/src/gameset/combat.ts`, `app/src/engine/reach.ts`, `aiming.ts` and `gameset/fight.ts`, `app/src/useAim.ts`, `FightTracker.tsx`
and `maps/`, `api/src/fight.ts`, [ADR 0020](../adr/0020-fights-on-the-live-table.md).
