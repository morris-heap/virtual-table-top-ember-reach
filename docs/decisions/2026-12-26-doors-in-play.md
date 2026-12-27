### 2026-12-26 — Doors in play (VTTER-209)

**In short:** core rules **v0.43**, §6.2 and §6.3. Opening a door is free, picking a lock takes an Action and a Test, and a secret door has to be
spotted first. The app plays it on the stage map.

**Decision**

Points 1 to 5 were decided by Cameron on 2026-12-23 and 2026-12-26. The rest is how the app applies them.

1. **Opening an unlocked door is free**, and so is shutting one. "Door" covers whatever opens: gates, trap doors, chests.
2. **A locked door takes an Action and a Test** vs the lock's DC, by default Grace + Sleight vs 12. A success unlocks and opens it. A Success at a cost
   opens it too, with the usual Complication or white Dread chip.
3. **A failed try spends the Action, the door stays locked, and anyone may try again.** A Fumble adds a Complication, as always.
4. **A secret door can't be opened until someone spots it.** The GM then shows it, and everyone at the table sees it.
5. **Outside a fight none of it costs an Action.**
6. **A player opens, shuts or tries a door their own character stands beside**, in a fight on their own turn. The GM opens, shuts, unlocks, locks,
   shows and hides any of them at any time.
7. **The saved map never changes.** What happened to a door is the Game's, in the live state's `doors`, and ends with the adventure.
8. **Opening a door shows the hidden room behind it.** Finding the door doesn't. A trap inside stays hidden.
9. **A player never learns of a door nobody has found**: it isn't sent, and asking for it reads like asking for one that doesn't exist. Nor are they
   sent what a lock asks for. The DC shows only by the Game's setting ([roll results](2026-12-24-roll-results.md)). Until now the map sent it.
10. **A player's Move that ends on a linked magic portal comes out at its partner**, or on the nearest free hex. A token the GM drops there stays.
11. **All of it is the GameSet's:** what opens and what a lock asks for (`map.json`), how near one must be and what trying is called (`pieces.doors`),
    and the action a try takes (`turns.<table>.unlock` in `combat.json`). Without `pieces.doors` only the GM handles doors. A lock whose value names no
    Attribute and DC has no Test in the app, so the GM opens it.

**Why:** a door had a state only when the map started, so a shut one stopped play until the GM moved tokens past it by hand. Free opening
keeps a fight moving, and the Action makes a lock a real choice. A starting character with Grace +2 and Sleight 1 (+3) vs DC 12 succeeds 60% of the
time, succeeds at a cost 15% and fails 25%: 75% on the first try and 94% within two.

**Left out:** a shut door blocking sight (VTTER-111), spotting by who is near (VTTER-211; until then the GM calls for the Test and shows it), and a
scene that starts when a door opens (VTTER-282).

**Affects:** `rules/core-rules.md`, `README.md`, the playtest packet, `docs/map-model/`, Emberreach's `map.json`, `combat.json` and
version 0.35.32, `tools/importer/src/gameset/combat.ts`, `app/src/engine/doors.ts`, `pieceRules.ts` and `gameset/fight.ts`, `app/src/maps/StageMap.tsx`,
and `api/src/doors.ts`, `handler.ts`, `live.ts`, `live-store.ts` and `map.ts`.
