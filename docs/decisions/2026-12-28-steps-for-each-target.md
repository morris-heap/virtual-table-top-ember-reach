### 2026-12-28 — The step limit counts for each target (VTTER-359)

**Decision:** Amends point 2 of the [effect rules](2026-12-03-gameset-effect-rules.md). An action aimed at many targets may take at most **200 steps for
each of them**, and 200 for what it does before and after them. Any other action still has 200 in all. The limit of 100 dice is unchanged.
An action that reaches a limit is still undone in full.

**Why:** The limit is there to stop a rule that loops. It was set before a rule could hit every foe within Far: *Cauldron* or *Thunderclap* on more than about
seven foes would have been refused as a loop. A loop is still stopped, because it runs away on a single target.

**Affects:** `app/src/engine/gameset/run.ts`, `app/src/engine/gameset/battle.ts`, [effects](../object-model/effects.md).
