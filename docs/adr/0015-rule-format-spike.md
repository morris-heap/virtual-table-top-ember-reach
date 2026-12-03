# ADR 0015: Results of the rule format spike

- **Status:** Proposed (2026-11-29). Accepting it accepts the recommendation. VTTER-131 settles the format. VTTER-132
  adds [shared definitions, named checks and live instances](../decisions/2026-12-03-shared-definitions.md).
- **Jira:** VTTER-103. Follows [ADR 0014](0014-gamesets-and-property-tables.md), whose effects draft it tests.

## Context

ADR 0014 stores rules as tables of steps. That had been tried on two rules. VTTER-103 asked whether one format can express
the mechanics of games with different dice well enough to drive a character sheet and to be a training target for a
model. We made the draft checkable, rated 250 sampled rules from four games, changed the format once and rated again.
Numbers, method and limits are in the [results](../object-model/rule-format-results.md).

| | First draft | After the change |
|---|---|---|
| `full` | 20% | 35% |
| `partial` | 56% | 57% |
| `manual` | 24% | 8% |

35% of the rules need a person under any format. The ratings are an AI model's. A person checked a random 30 and
disagreed with 16: 5 ratings were wrong, and 11 rules written for them were wrong or incomplete. The fixes left the
`full` share where it was. A second check of 30 new records disagreed with 24 (80%): 20 were labeling errors the
format could already express, and 18 are written differently under the design that check led to. The labeling-only
fixes moved the shares by a point. The design changes it led to are in
[design-round2.md](../object-model/design-round2.md).

A [coverage test](../object-model/coverage-test.md) then wrote three areas of Emberreach whole. Every computed number
on the character sheet has a formula except attack damage, but most creation rules are `partial`. Terrain values are
written, and movement, sight and layering stay in code. Of 16 spells, 3 are `full`.

## Recommendation

**Change the format, and don't start the baseline or any model work yet.**

- **For the engine (VTTER-140): continue.** Emberreach is at 54% `full` in the sample, and its gaps are known
  constructs. Build on the tables, with a manual result wherever the format stops, and expect most spells to need one at
  first. Nothing found calls for another shape.
- **For importing other games and training a model (VTTER-101, milestones 3 to 5): not yet.** About a third of other
  games' rules can be written in full, D&D spells none. Labels in a format that is about to change would be thrown away.

Come back to the baseline when:

1. VTTER-131 has settled targeting, typed damage and variable dice, events with a before, rule changes and filtered picks.
2. An engine runs labeled rules, so `full` means they work (VTTER-133, VTTER-134).
3. A person has labeled or checked a new sample under the settled format. The spot-checks disagreed with 53% and then
   80%, two thirds of round 2 being labeling errors, so a model's labels can't be used unchecked.

A suggested bar, which is the user's to set: at least 50% `full` on that new sample for each game to be imported.

## For VTTER-131

| Finding | Question to settle |
|---|---|
| A character sheet needs Property declarations, a Property named by a value, rows computed from rows, and creation limits | How each is written ([coverage test](../object-model/coverage-test.md)) |
| Movement, sight and layering are map code | Which values a table hands to that code |
| `modifiers` and `conditions` raised `full` the most | Their order and stacking, what a roll name matches, and what `once` ends |
| Actions and action economies are drafted ([rule format](../object-model/rule-format.md#action-economies-and-actions)), tested on invented three-action and standard/move/swift games only | Whether the shape holds for a game we build with one, how reactions order with other events, and who may take an action for a missing player |
| 51 rules need range, area or sight | What the format names and what code works out |
| Dice sizes from Properties, naturals, margins, zero-dice pools | The DiceCheck's fields |
| Properties are trusted | Whether every Property must be declared, which the GameSet check needs (VTTER-132) |
| `roll` results are read by name | How a natural die and the total are both read |
| Formulas | Our own parser or CEL ([comparison](../object-model/formulas.md)). Proposed: our own |

**Answered on 2026-12-03** ([decision](../decisions/2026-12-03-gameset-effect-rules.md)). The table above is kept as
it was asked:

- Property declarations with types, and `boolean` and `reference`, are settled. `lookup(self, name)` reads a Property
  named by a value. Creation limits use a filtered `ask`. Rows computed from rows, and requiring every Property to be
  declared, go to VTTER-132.
- Modifiers stack by each Property's own rule, `set` then `add` then the limits. `roll:name` matches a DiceCheck's name,
  and `once` ends only its own modifier.
- Reactions order through `rolled:<check>` and the handler order. The GM, or the Host with no GM, answers for a Player
  who is away.
- Naturals and margins are `.natural` and `.margin`, and a `dice-pool` may set `zero`. Dice sizes from Properties wait
  for the weapons table (VTTER-132).
- Formulas use our own parser.
- The checker enforces the settled format, and the 250 records were rewritten to pass it: 92 / 138 / 20
  ([results](../object-model/rule-format-results.md#after-the-format-was-settled-vtter-131)). The baseline bar above
  still needs a new, checked sample.
- What a table hands to map code, and range and area, are VTTER-132's shared definitions (areas, section 3.3 of the
  [round 2 update](../object-model/design-round2.md)), not this decision.

## Consequences

- The effects draft and the [rule format](../object-model/rule-format.md) are one format. This adds `modifiers`,
  `conditions`, `with` and `for` on `apply`, `from` and `count` on `ask`, local values with `as`, actions and an action economy for each GameSet, required `events`
  names, and conditions that must be defined or listed in `uses`.
- Nothing runs in the app, and no rule of any game changes.
- Third-party labels are committed without their text, so checking them needs the downloads.

## Alternatives considered

- **Continue to a baseline now.** It would give early scores, against a format known to be missing constructs.
- **Stop.** Most rules are at least partly expressible, and Emberreach more than half in full, so the tables are worth
  building for our own GameSets.
- **A scripting language.** It would express more, and it is out of scope: no user code runs.
- **Foundry-style rule elements, one kind for each behavior.** Closer to how the d20 games write rules, but every new kind
  is app code, which ADR 0014 set out to avoid.
