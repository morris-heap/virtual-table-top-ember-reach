# Paper tests: can rules be tables? (VTTER-130, VTTER-131)

Three rules written entirely as [effects](effects.md), then traced by hand. Back to the [object model](README.md).
**All three work.** They changed the design in the ways listed under [What we learned](#what-we-learned). A and B were
written for VTTER-130. C was added, and A and B traced again, under the
[2026-12-03 decision](../decisions/2026-12-03-gameset-effect-rules.md) (VTTER-131).

## A. Emberreach Wounds (core rules §6.6)

```json
{ "conditions": { "down": {} },
  "tables": {
    "wound-attribute": { "rows": {
      "1": "Might", "2": "Grace", "3": "Wits", "4": "Lore", "5": "Spirit", "6": "Presence" } } },
  "effects": {
    "damage": [
      { "do": "apply", "effect": "wound", "when": "amount > grit" },
      { "do": "set", "property": "grit", "value": "max(0, grit - amount)" } ],
    "wound": [
      { "do": "roll", "as": "r", "dice": "1d6", "by": "player" },
      { "do": "add", "property": "wounds", "row": { "attribute": "lookup(wound-attribute, r)" } } ],
    "down": [
      { "do": "apply", "condition": "down", "when": "not has(down)" } ] },
  "handlers": [
    { "on": "changed:wounds", "when": "count(wounds) >= woundSlots", "apply": "down" } ],
  "formulas": {
    "perils": "count(wounds, attribute, test.attribute) + test.perils",
    "net":   "test.plunders - perils",
    "step":  "min(abs(net), 3)" } }
```

`amount > grit` covers both halves of the rule. Above 0 Grit it means damage took you below 0. At 0 Grit it means the hit
dealt any damage.

| Grit | Damage | `amount > grit` | Result | Rule says |
|---|---|---|---|---|
| 5 | 3 | no | Grit 2 | Comes off Grit |
| 5 | 5 | no | Grit 0, no Wound | Not below 0 |
| 5 | 8 | yes | Grit 0, 1 Wound | Below 0: 1 Wound |
| 0 | 1 | yes | 1 Wound | Every hit that deals damage |
| 0 | 0 (half of 1) | no | Nothing | 0 damage is no Wound |

Two Wounds that both roll 2: `count(wounds, attribute, Grace)` is 2, so a Grace Test with no Plunder has `step` 2, a **d6**
Peril. One Plunder makes `net` −1, a **d4** Peril. Both match §6.6 and the rule that Plunders and Perils cancel one for one. With
3 Wound slots, the third Wound fires the handler and the hero is Down.

**Heat** (§6.7): `{ "on": "scene-end", "apply": [{ "do": "set", "target": "game", "property": "heat", "value": 0 }] }`.

Death rolls and the Last Stand are [C](#c-emberreach-death-rolls-and-the-last-stand-core-rules-66-83). C changes
`down` to `"when": "not has(down) and not has(last-stand)"`, so a Wound taken during a Last Stand doesn't put the hero
back Down.

## B. Fissionbreak Break check (§7)

```json
{ "events": ["activation-skipped"],
  "conditions": { "shutdown": {} },
  "effects": {
    "damage": [
      { "do": "add", "property": "hull", "value": "-max(1, amount - armor)" },
      { "do": "apply", "effect": "wreck", "when": "hull <= 0" } ],
    "break-check": [
      { "do": "roll", "as": "r", "dice": "1d6", "add": "flux - containment" },
      { "do": "pick", "from": "r", "bands": [[4, "scram"], [6, "breach"], [null, "meltdown"]] } ],
    "scram": [
      { "do": "set", "property": "flux", "value": 0 },
      { "do": "set", "property": "dice", "value": [] },
      { "do": "apply", "condition": "shutdown", "until": "activation-skipped" } ],
    "breach": [
      { "do": "add", "property": "hull", "value": -3 },
      { "do": "set", "property": "flux", "value": "floor(containment / 2)" },
      { "do": "apply", "effect": "wreck", "when": "hull <= 0" } ],
    "meltdown": [
      { "do": "apply", "effect": "wreck" },
      { "do": "apply", "effect": "damage", "target": "within 2", "amount": 4 } ],
    "wreck": [
      { "do": "set", "property": "wrecked", "value": true } ] },
  "handlers": [
    { "on": "changed:flux", "when": "flux > containment and not wrecked", "apply": "break-check" } ],
  "diceChecks": {
    "pull": { "dice": "rods d6", "again": 6 } } }
```

A Cadmium (Containment 6, Armor 2, Hull 16) at Flux 5 is hit by a Neutron lamp, beating its Guard by 5 (a Jolt):

| Step | Result |
|---|---|
| Damage 2 − Armor 2, minimum 1 | Hull 15 |
| Neutron lamp: +2 Flux. Jolt: +1 Flux | Flux 8 |
| The attack ends. `changed:flux` fires **once** | 8 > 6, so one Break check |
| d6 rolls 1 or 2, + 2 over | 3–4: Scram. Flux 0, next activation skipped |
| d6 rolls 3 or 4 | 5–6: Breach. Hull 12, Flux 3 |
| d6 rolls 5 or 6 | 7–8: Meltdown. Wrecked, and a Monolith 2 hexes away takes 4 − 3 = 1 |

That is 33% each, which matches §10's "two over". A Meltdown can't set off another through damage, because damage doesn't
change Flux. A Breach does change Flux, but to half of Containment, so the handler's `when` is false and it stops there.

## C. Emberreach death rolls and the Last Stand (core rules §6.6, §8.3)

Core rules **v0.6** ([decision](../decisions/2026-12-03-death-rolls-and-last-stand.md)). Builds on A: A's handler
applies `down` when the Wound slots fill, and `test` is Emberreach's Test, whose Wound Perils are A's formulas (its shared
definition is VTTER-132). `oath` is a `boolean` Property, true while the hero has an Oath.

```json
{ "uses": ["test"],
  "events": ["phase-start", "turn-end", "battle-end"],
  "conditions": {
    "down": {
      "modifiers": [
        { "on": "slot:action",   "op": "set", "value": 0 },
        { "on": "slot:fast",     "op": "set", "value": 0 },
        { "on": "slot:move",     "op": "set", "value": 0 },
        { "on": "slot:reaction", "op": "set", "value": 0 } ],
      "handlers": [
        { "on": "phase-start", "when": "game.phase == 'heroes' and not has(stable)", "apply": "death-roll" },
        { "on": "changed:grit", "when": "grit > 0", "apply": [
          { "do": "remove", "condition": "down" } ] } ] },
    "stable": {
      "handlers": [ { "on": "battle-end", "apply": [ { "do": "remove", "condition": "down" } ] } ] },
    "last-stand": {
      "modifiers": [ { "on": "slot:action", "op": "set", "value": 3 } ],
      "handlers": [ { "on": "turn-end", "apply": "dies" } ] },
    "dead": {} },
  "effects": {
    "down": [
      { "do": "apply", "condition": "down", "with": { "failures": 0 },
        "when": "not has(down) and not has(last-stand)" } ],
    "death-roll": [
      { "do": "roll", "as": "deathRoll", "check": "test", "add": "spirit", "by": "player" },
      { "do": "apply", "effect": "rise", "when": "deathRoll.natural == 20" },
      { "do": "pick", "from": "deathRoll", "bands": [[9, "death-failure"], [null, null]],
        "when": "deathRoll.natural != 20" } ],
    "death-failure": [
      { "do": "add", "target": "condition", "property": "failures", "value": 1 },
      { "do": "apply", "effect": "dies", "when": "condition.failures >= 3" } ],
    "rise": [
      { "do": "remove", "condition": "down" },
      { "do": "set", "property": "grit", "value": 1 } ],
    "dies": [
      { "do": "remove", "condition": "down", "when": "has(down)" },
      { "do": "remove", "condition": "last-stand", "when": "has(last-stand)" },
      { "do": "apply", "condition": "dead" } ] },
  "actions": {
    "stabilize": {
      "cost": { "slots": { "action": 1 } }, "grantedBy": "basic", "when": "has(target, down)",
      "steps": [
        { "do": "roll", "as": "medicineRoll", "check": "test", "add": "wits + medicine", "by": "player" },
        { "do": "apply", "condition": "stable", "target": "target", "until": "changed:down",
          "when": "medicineRoll >= 12" } ] },
    "last-stand": {
      "cost": {}, "grantedBy": "basic", "when": "has(down) and oath",
      "steps": [
        { "do": "set", "property": "oath", "value": false },
        { "do": "remove", "condition": "down" },
        { "do": "apply", "condition": "last-stand" } ] } } }
```

A hero with Spirit +1 fills their last Wound slot and is Down, with 0 failures:

| Moment | Result | Rule says |
|---|---|---|
| Heroes' Phase starts, d20 rolls 12 | 13: the last band, which does nothing | 10+ holds on |
| Next phase, d20 rolls 9 | 10: holds on. The band `[9, …]` includes 9, so a total of 9 fails and 10 holds | 10+ holds on |
| d20 rolls 4, then 2, then 7 | Failures 1, 2, 3. The third applies `dies` | Three failures: the hero dies |
| d20 rolls a natural 20 | `rise`: Down removed, Grit 1. `pick` is skipped | Back up with 1 Grit |
| The hero has a Spirit Wound | The death roll is a Test, so it takes a d4 Peril: 47.5% to hold on instead of 60% | A death roll is a Spirit Test |
| An ally heals 3 Grit | `changed:grit` fires once after the heal. Grit 3 > 0, so Down is removed: up with 3 Grit | Healing gets you back up |
| An ally spends their Action on a Wits + Medicine Test totalling 12 | `stable`. No more death rolls | DC 12, costs an Action |
| The battle ends while the hero is stable | `battle-end`: Down removed, up with 0 Grit. `stable` ends at `changed:down` | Up when the battle ends |
| The stable hero is healed before then | Up at once, with the Grit healed | Or when someone heals you |
| On their turn, the Down hero takes `last-stand` | Oath spent for good, Down removed: 3 Actions, plus the Fast action and Move | Three Actions, plus your Fast action and Move |
| An attack hits them during the Last Stand | A Wound row is added, and `down` is not applied again | They act until the turn ends |
| `turn-end` | `dies`: Last Stand removed, `dead` applied | Then the hero dies heroically |

Every step is a basic action, nothing is spent by hand, and the death-failure count lives on the `down` condition, not
on the hero. The roll pauses for the hero's player. If they are away, the GM rolls for them, and the log says so.

**Questions about the rules.** Writing C raised four questions §6.6 didn't answer. The designer settled them on
2026-12-03, and core rules went to v0.6: a death roll is a Spirit Test; stabilizing is Wits + Medicine and costs an
Action; a stable hero gets up when the battle ends or on healing; and the Last Stand's turn keeps the Fast action and
Move.

## What we learned

| Found | Change |
|---|---|
| Bands and a row lookup choose the next effect | `pick` became a basic action |
| A Wound is a new row, not a number | `add` also adds a row to a table |
| A Peril counts matching Wounds | `count` takes a column and a value |
| 6s roll again | A DiceCheck may have `again`, limited to 100 dice |
| One attack changed Flux twice | `changed` events wait, then fire once |
| Breach changes Flux, the event that starts a Break check | Event loops are allowed, listed for review, and stopped by `when` and the step cap |
| Heat belongs to no Entity | The Game has its own PropertyTable, reached by `target: game` |
| The [rule format](rule-format.md) names every event a rule listens for | Table B lists `events` (added by VTTER-103) |
| The rule format names every condition a rule applies or tests | Tables A and B define `down` and `shutdown`, with no modifiers of their own (added by VTTER-103) |
| Break checks on a wrecked Frame | Handlers need `not wrecked`. A forgotten check is a bug the CI cases must catch |
| §9 doesn't say who scores a Frame wrecked by its own Meltdown, or with three Sides | Open question in [Fissionbreak](../../rules/fissionbreak.md#open-questions) |
| *Under VTTER-131:* A and B traced again with one `changed` per Entity and Property, `pick` bands and the new `boolean` type (`wrecked`) | Both unchanged |
| A death-failure count belongs to Down, not to the hero | A condition's own values are written with `target: "condition"` and read as `condition.<name>`. An effect a condition's handler starts keeps that condition |
| Down sets the Action slot to 0 and the Last Stand sets it to 3 | Two `set` modifiers on one Property: the one applied last wins. C avoids the clash by removing Down first |
| A Wound during the Last Stand would make the hero Down again | A's `down` effect also checks `not has(last-stand)` |
| Natural 20 is read beside the total | `deathRoll.natural`, and the name alone is the total |
| Stable must end if the hero gets up | `until: "changed:down"`. The removal of Down fires it |
| A stable hero gets up when the battle ends | `stable` has its own handler on `battle-end`, a GameSet event |
| §6.6 left four things unsaid | Settled by the designer as core rules v0.6 |
| "After that turn" needs an end-of-turn moment | `turn-end` is a GameSet event, like `phase-start` |
