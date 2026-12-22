### 2026-12-08 — A ninth basic action, `note` (VTTER-172)

**In short:** Shows the GM text to apply by hand, without pausing. One effect format for Sparks, spells and talents.

**Decision:** Product design for GameSets. This amends point 1 of the
[effect rules](2026-12-03-gameset-effect-rules.md), which allowed eight basic actions. The ninth is **`note`**: it
shows text to the GM, who applies it by hand, and logs it. It doesn't pause the action.

Sparks, spells and talents use this one effect format. There is no second one.

**Why:** Many Spark effects need a GM's judgment. `ask` would stop the action to wait for an answer.

**Affects:** docs/object-model/effects.md. Later: the checker and the table engine (VTTER-176).
