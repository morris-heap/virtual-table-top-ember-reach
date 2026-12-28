### 2026-12-28 — Earning a foe's counter (VTTER-370)

**In short:** Core rules **v0.48**, GM guide **v0.18**. A foe's counter is earned with clues, by studying the foe, by fighting it and before the fight. No
chip reveals it.

**Decision:** Cameron approved points 1 to 9 on 2026-12-28, and chose the word *counter* for foes and Sparks alike.

1. **Study** is a basic action. It takes your Action: a Test with Insight, Notice, Arcana or Nature, whichever the foe's block says.
2. The DC is **16** for a Boss, or a rival in its final fight, and **12** for any other foe.
3. A Success or a Success at a cost earns **1 clue**, a Strong success **2**, a failure none.
4. **3 clues** and the GM tells the table the counter. Clues are the party's, and last until the adventure ends.
5. Talking, scouting and research earn clues before a fight, or the adventure gives them.
6. A fight gives 1 clue the first time the foe changes phase, and 1 if someone hits the counter by luck.
7. Clues inform and never unlock. A player who guesses the counter can use it at once.
8. Every Boss and rival has a counter. Any other foe has one only if its block says so. The four Bosses of the bestiary have theirs written (GM guide §2.3, §3).
9. No chip reveals a counter. The 1 Heat effect is *Learn a foe's remaining Grit*.

**In the app:**

10. A foe's counter, its clues and how many the party has are **the GM's alone** until the GM uses *Show counter*, filtered by the API. Then everyone reads the counter.
    The number of clues is never sent to a player, though each player reads what a *Study* earned.
11. What the engine does for one counter (*Upend* and *Shake*) is offered only once it is shown, because offering it gives it away. For a good guess, the GM shows it.
12. Clues in a fight are counted on the foe. Those from before it are on the adventure's own track, and the GM sets them on the foe by hand.
13. The counter, its clues, the DCs and the 3 are the GameSet's. A GameSet with no such fields has none of this.

**Why:** Buying a weakness for a chip was too easy: it should take fighting or intelligence. Exact odds for a level 1 party against a Boss (DC 16):

| Clues still needed | Actions on average, Test bonus +5 | At +3 | Found within 4 Actions at +5 |
|---|---|---|---|
| 3 | 3.7 | 4.6 | 76% |
| 2 | 2.5 | 3.1 | 92% |
| 1 | 1.5 | 1.8 | 98% |

**Worked example:** four characters have about 4 Actions a round, and the Pocketwarden falls in 1.4 to 1.7 rounds today. From nothing, studying him costs most of that. A
party with one clue from an earlier scene needs 2.5 Actions, and one that won over the Grubbins needs none. VTTER-371 aims for 4 to 5 rounds, which leaves room to start from
nothing. At DC 12 a +5 party would need 2.6 Actions from nothing, too easy for a Boss. The simulator doesn't play Study.

**Affects:** `rules/core-rules.md` §6.2, §6.7, §6.12 and §10.1, `rules/gm-guide.md` §2, §2.3, §3 and §5, `rules/quickstart.md`, `playtest/v0.32/`, `README.md`,
`data/core.json`, `data/adventures/pocketwarden.json`, `data/gamesets/emberreach/` (`adventure.json`, `combat.json`, `library.json`, `tokens.json`, version 0.35.47),
`tools/importer/`, `app/src/engine/gameset/fight.ts`, `app/src/engine/library.ts`, [ADR 0020](../adr/0020-fights-on-the-live-table.md).
