### 2026-12-06 — Fixes the playtest packet needed (VTTER-11)

**In short:** Core rules **v0.8**, GM guide v0.4. Soot pits are Difficult terrain (no more "Bane on movement"). The Soot King is a Boss for a level 1–2 party, numbers unchanged. Ash Crown blinds every hero beyond Reach unless they see in darkness (Stoneborn, Wildkin night eyes); no "darkvision". A kit gives your Supply die at d8, not "3 Supply".

**Decision:** Core rules go to **v0.8**; the GM guide goes to **v0.4**.

1. **Soot pits are Difficult terrain.** In *The Soot King's Hearth* (GM guide §5, Scene 5), entering a soot pit
   costs 2 zones of Speed (core rules §6.3). This replaces "Bane on movement" and overrides the note in the
   [terrain decision](2026-11-26-terrain.md) that the soot pits keep their Bane.
2. **The Soot King is a Boss for a level 1–2 party** (was level 2–3). His numbers don't change.
3. **Ash Crown** says who can still see: below 35 Grit, every hero is Blinded beyond Reach unless they can see in
   darkness (a Stoneborn, or a Wildkin with night eyes). "Darkvision" is not one of our terms.
4. **A Calling kit gives your Supply die at d8** (core rules §7.3, §8.1), not "3 Supply". `data/creation.json`
   drops `startingSupply`; the app's kit text names the die from `data/character.json` `supplyDice`.

**Why:**
- The playtest packet has to run from the page alone, and each of these would stop a new group:
  - A Bane applies to a Test, and moving isn't a Test, so "Bane on movement" meant nothing. Difficult terrain
    already exists for exactly this.
  - The one-shot is level 1, but its boss said level 2–3. The [allies decision](2026-12-06-allies.md) already did
    the math for a level-1 party:
    - Three heroes deal about 15 a round, so his 70 Grit lasts about **4.7 rounds** (about 3 with goblin allies).
    - His Boss turns give him one attack per hero turn. A hero with Dodge +3 against Attack DC 13 takes about
      **3.0 damage a round**, so about **14 over the fight**, against level-1 Grit of about 11–22. That's hard but
      survivable, and a hero who goes Down makes death rolls before anyone dies.
    - The ember twist (Spirit Test DC 14, 10 damage) is 50% for a hero with Spirit +3, about **5.0 a round**, and
      about 62% with Oswin's sliver. It's on a par with attacking, so it's a real choice, not a trap.
  - "Darkvision" is another game's term (guardrail: original content only). Our own sight-in-darkness abilities
    are the Stoneborn's *Bedrock* and the Wildkin's *night eyes* perk.
  - Supply is one die (§8.1), so "3 Supply" had no meaning. The importer's coverage test asked the same question
    ([coverage test](../object-model/coverage-test.md), question 2), and its kit rule already set the die to d8.

**Affects:** rules/core-rules.md (§7.3, title v0.8), rules/gm-guide.md (§3 the Soot King, §5 Scene 5, title v0.4),
data/bestiary.json (`soot-king`: levels 1–2, Ash Crown), data/adventures/soot-kings-hearth.json (Scene 5, the Soot
King), data/creation.json (no `startingSupply`, `version` 0.8), data/core.json and data/character.json (`version`
0.8), app/src/engine/sheet.ts and help.ts (kit text), app/src/engine/sheet.test.ts, README.md (status and roadmap),
docs/object-model/coverage-test.md (question 2 answered), CLAUDE.md (the packet joins the ripple check), and the
[playtest packet](../../playtest/README.md) with its heroes in data/pregens.json, checked by
app/src/engine/pregens.test.ts.
