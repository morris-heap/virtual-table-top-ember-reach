### 2026-12-03 — Death rolls, stabilizing and the Last Stand (VTTER-131)

**In short:** Core rules **v0.6**. A death roll is a Spirit Test, so Spirit Wounds give it a Bane. Stabilizing is a DC 12 Wits + Medicine Test costing the ally's Action. A stable hero stays Down until the battle ends or someone heals them, then gets up. The Last Stand's turn has three Actions plus your Fast action and Move.

**Decision:** A change to core rules §6.6. Core rules go to **v0.6**; the GM guide stays at **v0.2**.

1. **A death roll is a Spirit Test** (d20 + Spirit), so every Spirit Wound gives it a Bane, as for any other Test.
   10+ still holds on, three failures still kill, and a Natural 20 still gets you up with 1 Grit.
2. **Stabilizing is a DC 12 Wits + Medicine Test, and it costs the ally their Action.**
3. **A stable hero stays Down until the battle ends or someone heals them, then gets back up.** Healing a Down hero
   gets them up with the Grit it gives. A hero who gets up at the end of a battle has 0 Grit until healed or rested.
4. **The Last Stand's turn has three Actions, plus your Fast action and Move.**

**Why:**
- Writing death rolls and the Last Stand as tables (VTTER-131,
  [paper test C](../object-model/paper-tests.md#c-emberreach-death-rolls-and-the-last-stand-core-rules-66-83)) found
  four places where §6.6 didn't say enough for a program. The designer answered all four.
- A death roll counting as a Test keeps one core roll (pillar 3). With Spirit +1 a hero holds on 60% of the time
  (d20 ≥ 9). One Spirit Wound, a d4 Bane, drops that to 47.5% (the average of 11, 10, 9 and 8 in 20). So a hero Down
  from Spirit Wounds is in more danger, as the Wound rules intend.
- A Medicine Test costing an Action makes saving a friend a real choice against attacking. Before, the rules didn't
  say what it cost.
- Getting up only after the battle or on healing keeps stabilizing from being a free revive. Healing still brings a
  hero straight back.

**Affects:** rules/core-rules.md (§6.6, title v0.6), data/core.json, data/character.json and data/creation.json
(`version` 0.6), README.md (status and roadmap), docs/object-model/paper-tests.md (section C). No numbers in the
sheet, the GM guide or the app change: the sheet already has three death-roll boxes.
