# Paper tests: can rules be tables? (VTTER-130)

Two rules written entirely as [effects](effects.md), then traced by hand. Back to the [object model](README.md).
**Both work.** They changed the design in the ways listed under [What we learned](#what-we-learned).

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
    "banes": "count(wounds, attribute, test.attribute) + test.banes",
    "net":   "test.boons - banes",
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

Two Wounds that both roll 2: `count(wounds, attribute, Grace)` is 2, so a Grace Test with no Boon has `step` 2, a **d6**
Bane. One Boon makes `net` −1, a **d4** Bane. Both match §6.6 and the rule that Boons and Banes cancel one for one. With
3 Wound slots, the third Wound fires the handler and the hero is Down.

**Momentum** (§6.7): `{ "on": "scene-end", "apply": [{ "do": "set", "target": "game", "property": "momentum", "value": 0 }] }`.

**Not covered:** death rolls and the Last Stand. They use `phase-start`, `roll` and `ask`, and aren't traced here.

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

## What we learned

| Found | Change |
|---|---|
| Bands and a row lookup choose the next effect | `pick` became a basic action |
| A Wound is a new row, not a number | `add` also adds a row to a table |
| A Bane counts matching Wounds | `count` takes a column and a value |
| 6s roll again | A DiceCheck may have `again`, limited to 100 dice |
| One attack changed Flux twice | `changed` events wait, then fire once |
| Breach changes Flux, the event that starts a Break check | Event loops are allowed, listed for review, and stopped by `when` and the step cap |
| Momentum belongs to no Entity | The Game has its own PropertyTable, reached by `target: game` |
| The [rule format](rule-format.md) names every event a rule listens for | Table B lists `events` (added by VTTER-103) |
| The rule format names every condition a rule applies or tests | Tables A and B define `down` and `shutdown`, with no modifiers of their own (added by VTTER-103) |
| Break checks on a wrecked Frame | Handlers need `not wrecked`. A forgotten check is a bug the CI cases must catch |
| §9 doesn't say who scores a Frame wrecked by its own Meltdown, or with three Sides | Open question in [Fissionbreak](../../rules/fissionbreak.md#open-questions) |
